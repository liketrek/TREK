import { JourneyEntryPhotos } from '../../db/entities/JourneyEntryPhotos.entity';
import { JourneyPhotos } from '../../db/entities/JourneyPhotos.entity';
import type { JourneyEntryPhotosRepository } from '../../db/repositories/JourneyEntryPhotos.repository';
import type { JourneyPhotoOffEntryRow, JourneyPhotosRepository } from '../../db/repositories/JourneyPhotos.repository';
import { getCountryFromCoords } from '../../utils/country-borders';
import { forbidden, notFound } from '../common/domain-error';
import { UnitOfWork } from '../database/unit-of-work';
import { MapsService } from '../maps/maps.service';
import { JourneyDomainService } from './journey-domain.service';
import {
  clusterCaptures,
  fallbackTitle,
  localCaptures,
  summarizeCluster,
  type ClusterSummary,
  type FromPhotosPhoto,
  type LocalCapture,
} from './journey-entries-from-photos.helpers';
import { InjectRepository } from '@mikro-orm/nestjs';
import { Injectable, Logger } from '@nestjs/common';
import {
  JOURNEY_FROM_PHOTOS_DEFAULT_DISTANCE_KM,
  JOURNEY_FROM_PHOTOS_DEFAULT_GAP_MINUTES,
  type JourneyEntriesFromPhotosCluster,
  type JourneyEntriesFromPhotosCreateRequest,
  type JourneyEntriesFromPhotosCreateResponse,
  type JourneyEntriesFromPhotosPreviewRequest,
  type JourneyEntriesFromPhotosPreviewResponse,
} from '@trek/shared';

/** The most groups one preview asks the geocoder to name; the rest are named by country or day. */
export const FROM_PHOTOS_MAX_GEOCODED = 25;
/** How long one preview spends naming places before it names the rest by country or day. */
const FROM_PHOTOS_GEOCODE_BUDGET_MS = 20_000;
/** The deadline of one place lookup, after the geocoder's own rate-limit wait. */
const GEOCODE_TIMEOUT_MS = 8_000;

type CreatedEntry = NonNullable<Awaited<ReturnType<JourneyDomainService['createEntry']>>>;

/** The country a point falls in, from the bundled borders; null without a point or without the asset. */
function countryOf(lat: number | null, lng: number | null): string | null {
  if (lat === null || lng === null) return null;
  try {
    return getCountryFromCoords(lat, lng);
  } catch {
    return null;
  }
}

/** The photos of the gallery on no entry, as the clustering reads them; the ones without a capture time apart. */
function capturedOf(rows: readonly JourneyPhotoOffEntryRow[]): { captured: FromPhotosPhoto[]; withoutTime: number } {
  const captured: FromPhotosPhoto[] = [];
  let withoutTime = 0;
  for (const row of rows) {
    if (!row.taken_at) {
      withoutTime++;
      continue;
    }
    captured.push({ id: row.id, takenAt: row.taken_at, lat: row.lat, lng: row.lng, mediaType: row.media_type });
  }
  return { captured, withoutTime };
}

/**
 * Journal entries made from the photos of a journey's gallery (#1920).
 *
 * The preview reads the gallery photos on no entry that know when they were
 * taken, puts each on the clock of its local day (the helpers say which zone
 * that is), groups them by day and, inside a day, by time and distance, and
 * names every group: a place name from the geocoder (the same client, cache
 * and rate limit as everywhere else, capped per preview), else the country,
 * else the day. It writes nothing.
 *
 * The create takes the groups the traveller kept, each a list of gallery
 * photo ids with an optional title, and writes one draft entry per group with
 * its photos linked, all in one transaction. The photos are read again inside
 * it, so one put on an entry since the preview (or named twice) is left out
 * and reported instead of linked twice, and a group left with none writes no
 * entry. Entries that existed before are never touched. The new entries are
 * announced after the commit, as every entry creation is.
 *
 * The journey's `photo_location` switch is not consulted: it decides whether
 * an existing entry without a place takes one from a photo added to it, and
 * these entries are written with their place from the start.
 */
@Injectable()
export class JourneyEntriesFromPhotosService {
  private readonly logger = new Logger(JourneyEntriesFromPhotosService.name);

  constructor(
    private readonly journeys: JourneyDomainService,
    private readonly maps: MapsService,
    private readonly uow: UnitOfWork,
    @InjectRepository(JourneyPhotos) private readonly photosRepo: JourneyPhotosRepository,
    @InjectRepository(JourneyEntryPhotos) private readonly entryPhotosRepo: JourneyEntryPhotosRepository,
  ) {}

  /** The journey's people may read it; only those who may edit it make entries. */
  private async requireEditable(journeyId: number, userId: number): Promise<void> {
    if (!(await this.journeys.canAccessJourney(journeyId, userId))) throw notFound('Journey not found');
    if (!(await this.journeys.canEdit(journeyId, userId))) throw forbidden('Not allowed');
  }

  async preview(
    userId: number,
    journeyId: number,
    request: JourneyEntriesFromPhotosPreviewRequest,
  ): Promise<JourneyEntriesFromPhotosPreviewResponse> {
    await this.requireEditable(journeyId, userId);
    const thresholds = {
      maxGapMinutes: request.maxGapMinutes ?? JOURNEY_FROM_PHOTOS_DEFAULT_GAP_MINUTES,
      maxDistanceKm: request.maxDistanceKm ?? JOURNEY_FROM_PHOTOS_DEFAULT_DISTANCE_KM,
    };
    const { captured, withoutTime } = capturedOf(await this.photosRepo.listOffEntries(journeyId));
    const summaries = clusterCaptures(localCaptures(captured, request.timezone ?? null), thresholds).map(
      summarizeCluster,
    );
    const names = await this.placeNames(summaries, request.lang);
    const clusters = summaries.map((summary, index): JourneyEntriesFromPhotosCluster => {
      const countryCode = countryOf(summary.lat, summary.lng);
      const placeName = names[index] ?? null;
      const fallback = fallbackTitle(countryCode, summary.date, request.lang);
      return {
        date: summary.date,
        startTime: summary.startTime,
        endTime: summary.endTime,
        timezone: summary.zone,
        lat: summary.lat,
        lng: summary.lng,
        countryCode,
        locationName: placeName,
        suggestedTitle: placeName ?? fallback.title,
        titleSource: placeName ? 'place' : fallback.source,
        photoIds: summary.photoIds,
        photoCount: summary.photoIds.length,
        coverPhotoId: summary.coverPhotoId,
      };
    });
    return { clusters, withoutCaptureTime: withoutTime, ...thresholds };
  }

  /**
   * A place name for every group with a middle, from the geocoder, one point
   * asked once. Best effort: at most {@link FROM_PHOTOS_MAX_GEOCODED} points
   * and {@link FROM_PHOTOS_GEOCODE_BUDGET_MS} per preview, one after the other
   * so the geocoder's own rate limit is kept; a point it did not name (no
   * answer, an error, past the budget) gets null, and its group is named by
   * country or day instead.
   */
  private async placeNames(summaries: readonly ClusterSummary[], lang: string | undefined): Promise<(string | null)[]> {
    const started = Date.now();
    const byPoint = new Map<string, string | null>();
    const names: (string | null)[] = [];
    for (const summary of summaries) {
      if (summary.lat === null || summary.lng === null) {
        names.push(null);
        continue;
      }
      // About a kilometre: two groups of the same town share one lookup.
      const key = `${summary.lat.toFixed(2)},${summary.lng.toFixed(2)}`;
      if (!byPoint.has(key)) {
        const withinBudget =
          byPoint.size < FROM_PHOTOS_MAX_GEOCODED && Date.now() - started < FROM_PHOTOS_GEOCODE_BUDGET_MS;
        byPoint.set(key, withinBudget ? await this.placeName(summary.lat, summary.lng, lang) : null);
      }
      names.push(byPoint.get(key) ?? null);
    }
    return names;
  }

  private async placeName(lat: number, lng: number, lang: string | undefined): Promise<string | null> {
    try {
      const where = await this.maps.reverseGeocode(String(lat), String(lng), lang, {
        lane: 'interactive',
        timeoutMs: GEOCODE_TIMEOUT_MS,
        locality: true,
      });
      const name = (where.name ?? '').trim();
      return name ? name.slice(0, 255) : null;
    } catch (err) {
      this.logger.warn(`place name for photos failed: ${err instanceof Error ? err.message : String(err)}`);
      return null;
    }
  }

  async create(
    userId: number,
    journeyId: number,
    request: JourneyEntriesFromPhotosCreateRequest,
    socketId?: string,
  ): Promise<JourneyEntriesFromPhotosCreateResponse> {
    await this.requireEditable(journeyId, userId);

    const done = await this.uow.transactional(async () => {
      // Read inside the transaction: a photo put on an entry since the preview is not on this list.
      const { captured } = capturedOf(await this.photosRepo.listOffEntries(journeyId));
      const captures = new Map<number, LocalCapture>(
        localCaptures(captured, request.timezone ?? null).map((capture) => [capture.id, capture]),
      );
      const claimed = new Set<number>();
      const skipped: number[] = [];
      const written: Array<{ entry: CreatedEntry; photoCount: number }> = [];
      for (const group of request.groups) {
        const photos: LocalCapture[] = [];
        for (const id of group.photoIds) {
          const capture = captures.get(id);
          if (!capture || claimed.has(id)) {
            skipped.push(id);
            continue;
          }
          claimed.add(id);
          photos.push(capture);
        }
        if (!photos.length) continue;
        const summary = summarizeCluster(photos);
        const countryCode = countryOf(summary.lat, summary.lng);
        const entry = await this.journeys.createEntry(
          journeyId,
          userId,
          {
            type: 'entry',
            title: group.title ?? fallbackTitle(countryCode, summary.date, request.lang).title,
            entry_date: summary.date,
            entry_time: summary.startTime,
            location_name: group.locationName || undefined,
            location_lat: summary.lat ?? undefined,
            location_lng: summary.lng ?? undefined,
            is_draft: true,
          },
          undefined,
          // Announced below, once every entry of the call is committed.
          false,
        );
        if (!entry) throw forbidden('Not allowed');
        const now = Date.now();
        for (const [index, photoId] of summary.photoIds.entries()) {
          await this.entryPhotosRepo.insertIgnore(entry.id, photoId, index, now);
        }
        written.push({ entry, photoCount: summary.photoIds.length });
      }
      return { written, skipped };
    });

    for (const { entry } of done.written) {
      await this.journeys.broadcastJourneyEvent(journeyId, 'journey:entry:created', { entry }, socketId);
    }
    return {
      entries: done.written.map(({ entry, photoCount }) => ({
        id: entry.id,
        title: entry.title ?? null,
        entry_date: entry.entry_date,
        entry_time: entry.entry_time ?? null,
        photoCount,
      })),
      skippedPhotoIds: [...new Set(done.skipped)],
    };
  }
}
