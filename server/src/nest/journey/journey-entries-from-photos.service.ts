import { JourneyEntryPhotos } from '../../db/entities/JourneyEntryPhotos.entity';
import { JourneyPhotos } from '../../db/entities/JourneyPhotos.entity';
import type { JourneyEntryPhotosRepository } from '../../db/repositories/JourneyEntryPhotos.repository';
import type { JourneyPhotoOffEntryRow, JourneyPhotosRepository } from '../../db/repositories/JourneyPhotos.repository';
import { getCountryFromCoords } from '../../utils/country-borders';
import { forEachInOrder } from '../../utils/for-each-in-order';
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
  JOURNEY_FROM_PHOTOS_GEOCODE_BUDGET_MS,
  type JourneyEntriesFromPhotosCluster,
  type JourneyEntriesFromPhotosCreateRequest,
  type JourneyEntriesFromPhotosCreateResponse,
  type JourneyEntriesFromPhotosPreviewRequest,
  type JourneyEntriesFromPhotosPreviewResponse,
} from '@trek/shared';

/** The most groups one preview asks the geocoder to name; the rest are named by country or day. */
export const FROM_PHOTOS_MAX_GEOCODED = 25;
/** The most time one place may use, including the geocoder's rate-limit wait. */
const GEOCODE_TIMEOUT_MS = 8_000;
/** The most place names kept between previews; the oldest goes first. */
const PLACE_NAME_CACHE_MAX = 5_000;

/**
 * Place names already found, by rounded point and language. The geocoder's
 * reverse lookup keeps no cache of its own, and a traveller who changes the
 * gap or opens the dialog again asks for the same towns: they come from here
 * instead of taking the shared Nominatim slot again. Only names are kept: a
 * lookup that failed or came back empty (Nominatim answers a refusal with no
 * name) is asked again by the next preview.
 */
const placeNameCache = new Map<string, string>();

/** Test seam: the suites start every case without names found by an earlier one. */
export function forgetFromPhotosPlaceNames(): void {
  placeNameCache.clear();
}

function rememberPlaceName(key: string, name: string): void {
  if (placeNameCache.size >= PLACE_NAME_CACHE_MAX) {
    const oldest = placeNameCache.keys().next().value;
    if (oldest !== undefined) placeNameCache.delete(oldest);
  }
  placeNameCache.set(key, name);
}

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

/** The photos of the gallery on no entry, as the clustering reads them; those without a capture time counted apart. */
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
    const deadline = performance.now() + JOURNEY_FROM_PHOTOS_GEOCODE_BUDGET_MS;
    await this.requireEditable(journeyId, userId);
    const thresholds = {
      maxGapMinutes: request.maxGapMinutes ?? JOURNEY_FROM_PHOTOS_DEFAULT_GAP_MINUTES,
      maxDistanceKm: request.maxDistanceKm ?? JOURNEY_FROM_PHOTOS_DEFAULT_DISTANCE_KM,
    };
    const { captured, withoutTime } = capturedOf(await this.photosRepo.listOffEntries(journeyId));
    const captures = localCaptures(captured, request.timezone ?? null);
    // A capture time that does not read as one leaves the photo out of every group like a missing one.
    const withoutCaptureTime = withoutTime + captured.length - captures.length;
    const summaries = clusterCaptures(captures, thresholds).map(summarizeCluster);
    const names = await this.placeNames(summaries, request.lang, deadline);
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
    return { clusters, withoutCaptureTime, ...thresholds };
  }

  /**
   * A place name for every group with a middle, from the geocoder, one point
   * asked once (and not again while it is in the cache). Best effort: at most {@link FROM_PHOTOS_MAX_GEOCODED} points
   * and {@link JOURNEY_FROM_PHOTOS_GEOCODE_BUDGET_MS} per preview, one after the other
   * so the geocoder's own rate limit is kept; a point it did not name (no
   * answer, an error, past the budget) gets null, and its group is named by
   * country or day instead.
   */
  private async placeNames(
    summaries: readonly ClusterSummary[],
    lang: string | undefined,
    deadline: number,
  ): Promise<(string | null)[]> {
    const byPoint = new Map<string, string | null>();
    const names: (string | null)[] = [];
    let asked = 0;
    await forEachInOrder(summaries, async (summary) => {
      if (summary.lat === null || summary.lng === null) {
        names.push(null);
        return;
      }
      // About a kilometre: two groups of the same town share one lookup.
      const key = `${summary.lat.toFixed(2)},${summary.lng.toFixed(2)}`;
      const cacheKey = `${key}|${lang ?? ''}`;
      const cached = placeNameCache.get(cacheKey);
      if (!byPoint.has(key) && cached !== undefined) byPoint.set(key, cached);
      if (!byPoint.has(key)) {
        const timeoutMs = Math.min(GEOCODE_TIMEOUT_MS, Math.ceil(deadline - performance.now()));
        const withinBudget = asked < FROM_PHOTOS_MAX_GEOCODED && timeoutMs > 0;
        if (withinBudget) asked++;
        const found = withinBudget ? await this.placeName(summary.lat, summary.lng, lang, timeoutMs) : null;
        if (found) rememberPlaceName(cacheKey, found);
        byPoint.set(key, found);
      }
      names.push(byPoint.get(key) ?? null);
    });
    return names;
  }

  private async placeName(
    lat: number,
    lng: number,
    lang: string | undefined,
    timeoutMs: number,
  ): Promise<string | null> {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const expired = new Promise<null>((resolve) => {
      timer = setTimeout(() => {
        resolve(null);
        controller.abort();
      }, timeoutMs);
    });
    try {
      const lookup = this.maps.reverseGeocode(String(lat), String(lng), lang, {
        lane: 'interactive',
        timeoutMs,
        locality: true,
        signal: controller.signal,
      });
      const where = await Promise.race([lookup, expired]);
      const name = where?.name?.trim();
      return name ? name.slice(0, 255) : null;
    } catch (err) {
      if (!controller.signal.aborted) {
        this.logger.warn(`place name for photos failed: ${err instanceof Error ? err.message : String(err)}`);
      }
      return null;
    } finally {
      clearTimeout(timer);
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
      await forEachInOrder(request.groups, async (group) => {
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
        if (!photos.length) return;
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
        await forEachInOrder(summary.photoIds, async (photoId, index) => {
          await this.entryPhotosRepo.insertIgnore(entry.id, photoId, index, now);
        });
        written.push({ entry, photoCount: summary.photoIds.length });
      });
      return { written, skipped };
    });

    await forEachInOrder(done.written, async ({ entry }) => {
      try {
        await this.journeys.broadcastJourneyEvent(journeyId, 'journey:entry:created', { entry }, socketId);
      } catch (err) {
        // The drafts are committed. A failed notification cannot undo the write.
        this.logger.warn(`draft entry event failed: ${err instanceof Error ? err.message : String(err)}`);
      }
    });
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
