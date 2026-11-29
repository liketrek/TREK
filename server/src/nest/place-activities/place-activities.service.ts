import { ADDON_IDS } from '../../addons';
import { PlaceActivityLinks } from '../../db/entities/PlaceActivityLinks.entity';
import type {
  ActivitySavedPlaceRow,
  PlaceActivityLinksRepository,
} from '../../db/repositories/PlaceActivityLinks.repository';
import type { User } from '../../types';
import { AddonsService } from '../addons/addons.service';
import { CollectionsService } from '../collections/collections.service';
import { badRequest, conflict, forbidden, notFound } from '../common/domain-error';
import { requireTripWrite, restTripWriter, tripNotFound, type TripWriter } from '../common/trip-writer';
import { UnitOfWork } from '../database/unit-of-work';
import { PermissionsService } from '../permissions/permissions.service';
import { RealtimeService } from '../realtime/realtime.service';
import { TripAccessService } from '../trip-membership/trip-access.service';
import {
  bookingCandidate,
  keptTourCandidate,
  remainingCandidates,
  savedPlaceActivities,
  tourCandidate,
  tripActivityTargetOf,
  tripPlaceActivities,
  type TripActivityRows,
  type TripActivityTarget,
} from './place-activities.helpers';
import { InjectRepository } from '@mikro-orm/nestjs';
import { Injectable } from '@nestjs/common';
import type {
  PlaceActivitiesResponse,
  PlaceActivity,
  PlaceActivityCandidatesResponse,
  PlaceActivitySource,
  SavedPlaceActivityLinkRequest,
  TripPlaceActivityLinkRequest,
} from '@trek/shared';

/** Who reads: their id and their account role, for the admin bypass of trip permissions. */
interface PlaceActivitiesReader {
  id: number;
  role: string;
}

/**
 * Linking a booking or a tour to a place changes what the place shows to
 * everyone on the trip, so it takes the right to change the trip's places.
 * Seeing the booking or the tour is the trip itself: every member sees every
 * booking and, while the trip has Tours on, every tour.
 */
const LINK_PERMISSION = 'place_edit';

const placeNotFound = () => notFound('Place not found');
const bookingNotFound = () => notFound('Booking not found');
const tourNotFound = () => notFound('Tour not found', { code: 'tour_not_found' });
const notLinked = () => notFound('This activity is not linked to the place');

/**
 * PLC-18: the bookings and tours a place is about. A trip place is linked to
 * bookings and tours of its own trip, a saved place to tours kept in its own
 * list; a booking that names the place itself (its place, a stay at the
 * place, a plan entry of the place) and a tour with a station standing for
 * the place belong to it without a link, are shown as such and cannot be
 * unlinked here. A link changes neither end and gives no
 * one access, and unlinking takes only the link: the booking or tour stays.
 *
 * Trip side: reading takes the trip; linking and unlinking take
 * 'place_edit' on it. Tours count only while the trip has the Tours addon on.
 * List side: reading takes any role on the list, linking and unlinking any
 * role but viewer, and kept tours count only while Tours is on. A trip or
 * list out of reach is not found, never hinted at.
 */
@Injectable()
export class PlaceActivitiesService {
  constructor(
    @InjectRepository(PlaceActivityLinks) private readonly links: PlaceActivityLinksRepository,
    private readonly trips: TripAccessService,
    private readonly permissions: PermissionsService,
    private readonly collections: CollectionsService,
    private readonly addons: AddonsService,
    private readonly realtime: RealtimeService,
    private readonly uow: UnitOfWork,
  ) {}

  /** The REST caller of a trip-side write: skips the sender's socket. */
  restWriter(tripId: number, user: User, socketId: string | undefined): TripWriter {
    return restTripWriter(this.realtime, tripId, user, socketId);
  }

  // ── Trip places ────────────────────────────────────────────────────────

  /** The activities of the trip place, and whether the reader may link more. */
  async tripPlace(tripId: number, placeId: number, reader: PlaceActivitiesReader): Promise<PlaceActivitiesResponse> {
    const canLink = await this.canLinkOnTrip(tripId, reader);
    await this.requireTripPlace(tripId, placeId);
    const source = { kind: 'trip', trip_id: tripId, place_id: placeId } as const;
    return {
      activities: tripPlaceActivities(source, await this.tripRows([placeId], [tripId]), canLink),
      can_link: canLink,
    };
  }

  /** The bookings and tours of the trip not related to the place yet, the place itself left out. */
  async tripCandidates(
    tripId: number,
    placeId: number,
    reader: PlaceActivitiesReader,
  ): Promise<PlaceActivityCandidatesResponse> {
    const { activities } = await this.tripPlace(tripId, placeId, reader);
    const tours = (await this.addons.isEnabledForTrip(tripId, ADDON_IDS.TOURS))
      ? (await this.links.tripTours(tripId)).filter((row) => row.tour_id !== placeId)
      : [];
    const bookings = await this.links.tripBookings(tripId);
    return {
      candidates: remainingCandidates([...bookings.map(bookingCandidate), ...tours.map(tourCandidate)], activities),
    };
  }

  /**
   * Links a booking or a tour of the same trip to the place. Linking it again
   * changes nothing and sends nothing; a booking that already belongs to the
   * place on its own is refused, since its own place, stay or plan entry says so.
   */
  async linkTrip(
    tripId: number,
    placeId: number,
    body: TripPlaceActivityLinkRequest,
    writer: TripWriter,
  ): Promise<PlaceActivitiesResponse> {
    const target = tripActivityTargetOf(body.reservation_id, body.tour_id);
    await this.requireLinkWrite(tripId, writer);
    const linked = await this.uow.transactional(async () => {
      await this.requireTripPlace(tripId, placeId);
      if ('reservation_id' in target) {
        if (!(await this.links.bookingInTrip(tripId, target.reservation_id))) throw bookingNotFound();
        const own = await this.links.implicitBookings([placeId]);
        if (own.some((row) => row.reservation_id === target.reservation_id)) {
          throw conflict('This booking already belongs to the place', { code: 'implicit_activity' });
        }
        return this.links.link({ place_id: placeId, reservation_id: target.reservation_id }, writer.userId);
      }
      if (target.tour_id === placeId) throw badRequest('A tour cannot be linked to itself');
      if (!(await this.addons.isEnabledForTrip(tripId, ADDON_IDS.TOURS))) throw tourNotFound();
      if (!(await this.links.tourInTrip(tripId, target.tour_id))) throw tourNotFound();
      const stations = await this.links.implicitTours([placeId]);
      if (stations.some((row) => row.tour_id === target.tour_id)) {
        throw conflict('This tour already belongs to the place', { code: 'implicit_activity' });
      }
      return this.links.link({ place_id: placeId, tour_place_id: target.tour_id }, writer.userId);
    });
    if (linked) writer.events.emit('placeActivities:changed', { placeId });
    return this.tripPlace(tripId, placeId, { id: writer.userId, role: writer.role });
  }

  /** Takes the link of the place to a booking or tour off; the booking or tour stays as it is. */
  async unlinkTrip(
    tripId: number,
    placeId: number,
    target: TripActivityTarget,
    writer: TripWriter,
  ): Promise<PlaceActivitiesResponse> {
    await this.requireLinkWrite(tripId, writer);
    await this.requireTripPlace(tripId, placeId);
    const removed = await this.links.unlinkTrip(
      placeId,
      'reservation_id' in target ? { reservation_id: target.reservation_id } : { tour_place_id: target.tour_id },
    );
    if (!removed) throw notLinked();
    writer.events.emit('placeActivities:changed', { placeId });
    return this.tripPlace(tripId, placeId, { id: writer.userId, role: writer.role });
  }

  /**
   * The trip-side activity rows of `placeIds`, read once for all of them;
   * the linked tours only of those of the trips `tripIds` that have Tours on.
   */
  async tripRows(placeIds: number[], tripIds: number[]): Promise<TripActivityRows> {
    const toursOn = new Set(await this.addons.tripsWithAddon(tripIds, ADDON_IDS.TOURS));
    const linkedBookings = await this.links.linkedBookings(placeIds);
    const implicitBookings = await this.links.implicitBookings(placeIds);
    const linkedTours = toursOn.size > 0 ? await this.links.linkedTours(placeIds) : [];
    const stationTours = toursOn.size > 0 ? await this.links.implicitTours(placeIds) : [];
    const shown = (row: { trip_id: number }) => toursOn.has(row.trip_id);
    return {
      linkedBookings,
      implicitBookings,
      linkedTours: linkedTours.filter(shown),
      stationTours: stationTours.filter(shown),
    };
  }

  /** Whether the reader may change the links of the trip's places; the trip they cannot reach is not found. */
  private async canLinkOnTrip(tripId: number, reader: PlaceActivitiesReader): Promise<boolean> {
    const trip = await this.trips.findAccessible(tripId, reader.id);
    if (!trip) throw tripNotFound();
    return this.permissions.checkPermission(
      LINK_PERMISSION,
      reader.role,
      trip.user_id,
      reader.id,
      trip.user_id !== reader.id,
    );
  }

  private async requireTripPlace(tripId: number, placeId: number): Promise<void> {
    if (!(await this.links.tripPlace(tripId, placeId))) throw placeNotFound();
  }

  /** The trip with 'place_edit' (404, 403). */
  private async requireLinkWrite(tripId: number, writer: TripWriter): Promise<void> {
    await requireTripWrite({ access: this.trips, permissions: this.permissions }, LINK_PERMISSION, tripId, writer);
  }

  // ── Saved places ───────────────────────────────────────────────────────

  /** The kept tours linked to the saved place, and whether the user may link more. */
  async savedPlace(userId: number, collectionPlaceId: number): Promise<PlaceActivitiesResponse> {
    const { place, role } = await this.readableSavedPlace(userId, collectionPlaceId);
    const canLink = role !== 'viewer' && (await this.toursOn());
    return {
      activities: await this.savedActivities(place, canLink),
      can_link: canLink,
    };
  }

  /** The tours kept in the list not linked to the saved place yet; none while Tours is off. */
  async savedCandidates(userId: number, collectionPlaceId: number): Promise<PlaceActivityCandidatesResponse> {
    const { place } = await this.readableSavedPlace(userId, collectionPlaceId);
    if (!(await this.toursOn())) return { candidates: [] };
    const linked = await this.savedActivities(place, false);
    const kept = await this.links.keptTours(place.collection_id);
    return { candidates: remainingCandidates(kept.map(keptTourCandidate), linked) };
  }

  /** Links a tour kept in the same list to the saved place; linking it again changes nothing and sends nothing. */
  async linkSaved(
    userId: number,
    collectionPlaceId: number,
    body: SavedPlaceActivityLinkRequest,
    socketId?: string,
  ): Promise<PlaceActivitiesResponse> {
    const place = await this.writableSavedPlace(userId, collectionPlaceId);
    const linked = await this.uow.transactional(async () => {
      if (!(await this.links.keptTourInList(place.collection_id, body.collection_tour_id))) throw tourNotFound();
      return this.links.link(
        { collection_place_id: collectionPlaceId, collection_tour_id: body.collection_tour_id },
        userId,
      );
    });
    if (linked) await this.collections.notifyCollectionUsers(place.collection_id, socketId);
    return this.savedPlace(userId, collectionPlaceId);
  }

  /**
   * Takes the link of the saved place to a kept tour off; the tour stays in the list. A link the place left
   * behind in its old list is no link here, as it reads none.
   */
  async unlinkSaved(
    userId: number,
    collectionPlaceId: number,
    collectionTourId: number,
    socketId?: string,
  ): Promise<PlaceActivitiesResponse> {
    const place = await this.writableSavedPlace(userId, collectionPlaceId);
    if (!(await this.links.keptTourInList(place.collection_id, collectionTourId))) throw notLinked();
    if (!(await this.links.unlinkSaved(collectionPlaceId, collectionTourId))) throw notLinked();
    await this.collections.notifyCollectionUsers(place.collection_id, socketId);
    return this.savedPlace(userId, collectionPlaceId);
  }

  /** The kept tours linked to the saved places of `sources`, none while Tours is off. */
  async savedRows(collectionPlaceIds: number[]) {
    return (await this.toursOn()) ? this.links.linkedKeptTours(collectionPlaceIds) : [];
  }

  private async savedActivities(place: ActivitySavedPlaceRow, canUnlink: boolean): Promise<PlaceActivity[]> {
    const source: Extract<PlaceActivitySource, { kind: 'list' }> = {
      kind: 'list',
      collection_id: place.collection_id,
      collection_place_id: place.id,
    };
    return savedPlaceActivities(source, await this.savedRows([place.id]), canUnlink);
  }

  /** The saved place with the user's role on its list; one on a list they cannot see is not found. */
  private async readableSavedPlace(userId: number, collectionPlaceId: number) {
    const place = await this.links.savedPlace(collectionPlaceId);
    const role = place ? await this.collections.roleOf(userId, place.collection_id) : null;
    if (!place || role === null) throw placeNotFound();
    return { place, role };
  }

  /** The saved place on a list the user may change (404, 403), with Tours on (404). */
  private async writableSavedPlace(userId: number, collectionPlaceId: number): Promise<ActivitySavedPlaceRow> {
    const { place, role } = await this.readableSavedPlace(userId, collectionPlaceId);
    if (role === 'viewer') throw forbidden('You have read-only access to this list');
    if (!(await this.toursOn())) throw tourNotFound();
    return place;
  }

  /** Kept tours live behind the Tours addon as well as the Collections addon. */
  private async toursOn(): Promise<boolean> {
    return this.addons.isAddonEnabled(ADDON_IDS.TOURS);
  }
}
