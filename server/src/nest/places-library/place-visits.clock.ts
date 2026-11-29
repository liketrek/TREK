import { Injectable } from '@nestjs/common';

/**
 * The calendar day visits are counted up to: today in UTC, the server's own
 * clock, as YYYY-MM-DD. A provider of its own so a test can name the day.
 */
@Injectable()
export class PlaceVisitsClock {
  today(): string {
    return new Date().toISOString().slice(0, 10);
  }
}
