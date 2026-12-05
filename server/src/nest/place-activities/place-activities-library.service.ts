import { ADDON_IDS } from '../../addons';
import { AddonsService } from '../addons/addons.service';
import { PlacesLibraryService, placeNotFound, type LibraryUser } from '../places-library/places-library.service';
import { oncePerTarget, savedPlaceActivities, tripPlaceActivities } from './place-activities.helpers';
import { PlaceActivitiesService } from './place-activities.service';
import { Injectable } from '@nestjs/common';
import type {
  PlaceActivity,
  PlaceLibraryActivitiesResponse,
  PlaceLibraryActivitySource,
  PlacesLibraryKind,
} from '@trek/shared';

/**
 * PLC-18 in All places: the bookings and tours of an entry over every origin
 * of it the user reaches right now, read with the library's own reach for
 * every call (a trip place of a trip they can open, a saved place of a list
 * open to them). An activity of an origin out of reach is left out without
 * a trace, and one that several origins name is shown once, under the first.
 * With the entry come its origins and whether the user may link activities
 * on each, so a link is made through the trip place or saved place it goes to.
 * Read only.
 */
@Injectable()
export class PlaceActivitiesLibraryService {
  constructor(
    private readonly library: PlacesLibraryService,
    private readonly activities: PlaceActivitiesService,
    private readonly addons: AddonsService,
  ) {}

  async entry(user: LibraryUser, kind: PlacesLibraryKind, id: number): Promise<PlaceLibraryActivitiesResponse> {
    const reach = await this.library.reach(user.id);
    const anchor = await this.library.anchorOfUse(reach, kind, id);
    if (anchor === null) throw placeNotFound();
    const [rows] = await this.library.rows(reach, [anchor]);
    if (!rows) throw placeNotFound();
    const access = await this.library.access(user, rows.trips, rows.saved);
    const toursOn = await this.addons.isAddonEnabled(ADDON_IDS.TOURS);

    const tripRows = await this.activities.tripRows(
      rows.trips.map((row) => row.id),
      [...new Set(rows.trips.map((row) => row.trip_id))],
    );
    const keptRows = await this.activities.savedRows(rows.saved.map((row) => row.id));

    const activities: PlaceActivity[] = [];
    const sources: PlaceLibraryActivitySource[] = [];
    for (const row of rows.trips) {
      const canLink = access.canEditTrip(row);
      const source = { kind: 'trip', trip_id: row.trip_id, place_id: row.id } as const;
      activities.push(...tripPlaceActivities(source, tripRows, canLink));
      sources.push({
        source,
        origin: { kind: 'trip', trip_id: row.trip_id, trip_title: row.trip_title },
        can_link: canLink,
      });
    }
    for (const row of rows.saved) {
      const canLink = access.canEditList(row) && toursOn;
      const source = { kind: 'list', collection_id: row.collection_id, collection_place_id: row.id } as const;
      activities.push(...savedPlaceActivities(source, keptRows, canLink));
      sources.push({
        source,
        origin: { kind: 'list', collection_id: row.collection_id, collection_name: row.collection_name },
        can_link: canLink,
      });
    }
    return { activities: oncePerTarget(activities), sources };
  }
}
