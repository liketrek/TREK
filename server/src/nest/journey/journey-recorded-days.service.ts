import { JourneyRecordedDays } from '../../db/entities/JourneyRecordedDays.entity';
import { Journeys } from '../../db/entities/Journeys.entity';
import { JOURNEY_RECORDED_DAY_SEGMENTS } from '../../db/json-columns';
import type {
  JourneyRecordedDayRow,
  JourneyRecordedDaysRepository,
} from '../../db/repositories/JourneyRecordedDays.repository';
import type { JourneysRepository } from '../../db/repositories/Journeys.repository';
import { parseDbTimestamp } from '../../db/types';
import { decodeJson } from '../../utils/json-column';
import { UnitOfWork } from '../database/unit-of-work';
import { InjectRepository } from '@mikro-orm/nestjs';
import { Injectable } from '@nestjs/common';
import {
  recordingStats,
  type DawarichTrackSegment,
  type JourneyGpxImportResult,
  type JourneyRecordedDay,
  type JourneyRecordingSource,
} from '@trek/shared';

import crypto from 'crypto';

/** A day's recording as it is handed over to be kept. */
interface RecordingToKeep {
  date: string;
  sourceKind: 'tracks' | 'points';
  utcOffsetMinutes: number;
  window: { from: string; to: string };
  segments: DawarichTrackSegment[];
  truncated: boolean;
  fetchedAt: string;
  contentHash: string;
}

/** The source a day is read, kept and dropped for when the caller names none: the first there was. */
const DEFAULT_SOURCE: JourneyRecordingSource = 'dawarich';

/**
 * The recorded days a journey keeps (JRN-01). The journey owns them, so its
 * map can draw them without the integration they came from; taking a day
 * over from Dawarich or reading it from a GPX file is `journey-recordings`'
 * part. A journey keeps one version of a day per source; each source reads,
 * replaces and drops only its own.
 */
@Injectable()
export class JourneyRecordedDaysService {
  constructor(
    @InjectRepository(JourneyRecordedDays) private readonly days: JourneyRecordedDaysRepository,
    @InjectRepository(Journeys) private readonly journeys: JourneysRepository,
    private readonly uow: UnitOfWork,
  ) {}

  /**
   * What a recording says, as one value: equal hashes are the same line cut in
   * the same zone, so taking it over again keeps nothing new.
   */
  hashOf(segments: DawarichTrackSegment[], utcOffsetMinutes: number): string {
    return crypto
      .createHash('sha256')
      .update(`${utcOffsetMinutes}|${JSON.stringify(segments)}`)
      .digest('hex');
  }

  async list(journeyId: number): Promise<JourneyRecordedDay[]> {
    return (await this.days.listForJourney(journeyId)).map(toRecordedDay);
  }

  async find(
    journeyId: number,
    date: string,
    source: JourneyRecordingSource = DEFAULT_SOURCE,
  ): Promise<JourneyRecordedDay | null> {
    const row = await this.days.findDay(journeyId, date, source);
    return row ? toRecordedDay(row) : null;
  }

  /**
   * Keeps a day's recording and answers it as kept. With `replace` it takes the
   * place of what the journey kept for that day; without, it is kept only while
   * the journey keeps none, and null says another version got there first.
   */
  async keep(
    journeyId: number,
    userId: number,
    recording: RecordingToKeep,
    replace: boolean,
  ): Promise<JourneyRecordedDay | null> {
    const row = rowOf(journeyId, userId, DEFAULT_SOURCE, recording);
    if (replace) await this.days.upsertDay(row);
    else if ((await this.days.insertDayIfAbsent(row)) === undefined) return null;
    const kept = await this.find(journeyId, recording.date);
    if (!kept) throw new Error(`Recorded day ${recording.date} of journey ${journeyId} vanished after its write`);
    return kept;
  }

  /**
   * Keeps the days read from one GPX file (#3085), all or none: each replaces
   * the GPX version the journey kept for its date, a day kept already exactly
   * so is left as it was, and a day another source keeps is never touched.
   * Answers every day as kept, in the order given.
   */
  async keepGpxDays(
    journeyId: number,
    userId: number,
    recordings: RecordingToKeep[],
  ): Promise<JourneyGpxImportResult['days']> {
    const outcomes = await this.uow.transactional(async () => {
      const stored = new Map(
        (await this.days.listForJourney(journeyId))
          .filter((row) => row.source === 'gpx')
          .map((row) => [row.local_date, row.content_hash]),
      );
      const changed = recordings.filter((recording) => stored.get(recording.date) !== recording.contentHash);
      await this.days.upsertDays(changed.map((recording) => rowOf(journeyId, userId, 'gpx', recording)));
      return recordings.map(({ date, contentHash }) => ({ date, outcome: outcomeOf(stored.get(date), contentHash) }));
    });
    const kept = new Map(
      (await this.days.listForJourney(journeyId))
        .filter((row) => row.source === 'gpx')
        .map((row) => [row.local_date, toRecordedDay(row)]),
    );
    return outcomes.map(({ date, outcome }) => {
      const day = kept.get(date);
      if (!day) throw new Error(`Recorded day ${date} of journey ${journeyId} vanished after its write`);
      return { day, outcome };
    });
  }

  /** Drops the day a journey keeps from one source; false when it kept none. */
  async remove(journeyId: number, date: string, source: JourneyRecordingSource = DEFAULT_SOURCE): Promise<boolean> {
    return await this.days.deleteDay(journeyId, date, source);
  }

  /** How many people besides `userId` can open the journey, and so would see its map. */
  async audience(journeyId: number, userId: number): Promise<number> {
    return (await this.journeys.listRecipientUserIds(journeyId)).filter((id) => id !== userId).length;
  }
}

/** What keeping a day did, given the hash the journey kept for its date and source before. */
function outcomeOf(storedHash: string | undefined, hash: string): JourneyGpxImportResult['days'][number]['outcome'] {
  if (storedHash === undefined) return 'created';
  return storedHash === hash ? 'unchanged' : 'replaced';
}

function rowOf(journeyId: number, userId: number, source: JourneyRecordingSource, recording: RecordingToKeep) {
  const stats = recordingStats(recording.segments);
  return {
    journey_id: journeyId,
    local_date: recording.date,
    source,
    source_kind: recording.sourceKind,
    utc_offset_minutes: recording.utcOffsetMinutes,
    window_from: recording.window.from,
    window_to: recording.window.to,
    segments: JSON.stringify(recording.segments),
    point_count: stats.pointCount,
    distance_m: stats.distanceMeters,
    content_hash: recording.contentHash,
    truncated: recording.truncated ? 1 : 0,
    fetched_at: recording.fetchedAt,
    imported_by: userId,
  };
}

function toRecordedDay(row: JourneyRecordedDayRow): JourneyRecordedDay {
  const segments = decodeJson(JOURNEY_RECORDED_DAY_SEGMENTS, row.segments, `recorded day ${row.id}`);
  return {
    id: row.id,
    date: row.local_date,
    // A row of a source this build does not know reads as the first one, as every row did before there were two.
    source: row.source === 'gpx' ? 'gpx' : DEFAULT_SOURCE,
    sourceKind: row.source_kind === 'tracks' ? 'tracks' : 'points',
    utcOffsetMinutes: row.utc_offset_minutes,
    window: { from: row.window_from, to: row.window_to },
    segments,
    stats: recordingStats(segments),
    truncated: row.truncated === 1,
    provisional: Date.parse(row.fetched_at) < Date.parse(row.window_to),
    fetchedAt: row.fetched_at,
    contentHash: row.content_hash,
    importedBy:
      row.imported_by !== null && row.imported_by_username !== null
        ? { id: row.imported_by, username: row.imported_by_username }
        : null,
    savedAt: (parseDbTimestamp(row.updated_at) ?? new Date(0)).toISOString(),
  };
}
