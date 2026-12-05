import { DomainError } from '../common/domain-error';
import { JourneyDomainService } from '../journey/journey-domain.service';
import { JourneyRecordedDaysService } from '../journey/journey-recorded-days.service';
import { PlaceImportService } from '../place-import/place-import.service';
import { cutGpxDays, recordedZoneOffsets } from './journey-gpx-days.helpers';
import { JourneyRecordingsService } from './journey-recordings.service';
import { Injectable } from '@nestjs/common';
import { JOURNEY_GPX_MAX_DAYS, type JourneyGpxImportOptions, type JourneyGpxImportResult } from '@trek/shared';

/**
 * Recorded days from a GPX file (#3085), the second source beside Dawarich: a
 * car's or a watch's track, cut into the local days of the journey and kept
 * like a day taken over from Dawarich, so the journey map draws it.
 *
 * Needs the right to edit the journey and no integration. A file read again
 * replaces the GPX version of each day it covers and leaves every other day,
 * and every day Dawarich keeps, as it was. Nothing is written before the
 * whole file is read and cut, and the days are kept in one transaction.
 */
@Injectable()
export class JourneyGpxImportService {
  constructor(
    private readonly recordings: JourneyRecordingsService,
    private readonly recordedDays: JourneyRecordedDaysService,
    private readonly journeys: JourneyDomainService,
    private readonly placeImport: PlaceImportService,
  ) {}

  async importGpx(
    userId: number,
    journeyId: number,
    file: Buffer,
    options: JourneyGpxImportOptions,
    socketId?: string,
  ): Promise<JourneyGpxImportResult> {
    await this.recordings.requireEditable(journeyId, userId);
    const read = this.placeImport.readGpxTrackPoints(file);
    if (!read) throw gpxRefused('The file is not a GPX file', 'gpx_unreadable');

    const cut = cutGpxDays(read, options, recordedZoneOffsets());
    if (cut.timedPoints === 0) {
      throw gpxRefused('The GPX file holds no track points with times', 'gpx_no_times');
    }
    if (cut.days.length === 0) throw gpxRefused('The GPX file recorded nothing on that day', 'recording_empty');
    if (cut.days.length > JOURNEY_GPX_MAX_DAYS) {
      throw gpxRefused(`A GPX file may cover at most ${JOURNEY_GPX_MAX_DAYS} days`, 'gpx_too_many_days');
    }

    const readAt = new Date().toISOString();
    const days = await this.recordedDays.keepGpxDays(
      journeyId,
      userId,
      cut.days.map((day) => ({
        ...day,
        sourceKind: 'tracks' as const,
        truncated: false,
        fetchedAt: readAt,
        contentHash: this.recordedDays.hashOf(day.segments, day.utcOffsetMinutes),
      })),
    );
    // One ping per day that changed, after the commit; a reader reads the days again once for the burst.
    await Promise.all(
      days
        .filter(({ outcome }) => outcome !== 'unchanged')
        .map(({ day }) =>
          this.journeys.broadcastJourneyEvent(journeyId, 'journey:recording:updated', { date: day.date }, socketId),
        ),
    );
    return { days, untimedPoints: cut.untimedPoints };
  }
}

function gpxRefused(message: string, code: string): DomainError {
  return new DomainError(422, message, { details: { code } });
}
