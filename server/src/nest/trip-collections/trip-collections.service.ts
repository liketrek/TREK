import { TripCollectionLinks } from '../../db/entities/TripCollectionLinks.entity';
import type { TripCollectionLinksRepository } from '../../db/repositories/TripCollectionLinks.repository';
import type { User } from '../../types';
import { CollectionsService } from '../collections/collections.service';
import { notFound } from '../common/domain-error';
import { requireTripWrite, restTripWriter, tripNotFound, type TripWriter } from '../common/trip-writer';
import { PermissionsService } from '../permissions/permissions.service';
import { RealtimeService } from '../realtime/realtime.service';
import { TripAccessService } from '../trip-membership/trip-access.service';
import { InjectRepository } from '@mikro-orm/nestjs';
import { Injectable } from '@nestjs/common';
import {
  collectionStatusSchema,
  TRIP_COLLECTION_ROLES,
  type TripCollectionLayerResponse,
  type TripCollectionLink,
  type TripCollectionLinksResponse,
} from '@trek/shared';

/** Who reads: their id and their account role, for the admin bypass of trip permissions. */
interface TripCollectionsReader {
  id: number;
  role: string;
}

/**
 * Linking a list to a trip or unlinking it changes the trip's places panel
 * for everyone on it, so it takes 'place_edit': the right to change the
 * trip's places, which copying a saved place into the trip already needs.
 * 'trip_edit' (the trip's own settings, owner-only by default) would keep
 * the members who plan the places from using their own lists.
 */
const LINK_PERMISSION = 'place_edit';

const collectionNotFound = () => notFound('Collection not found');

/**
 * PLC-15/PLC-16: the lists of saved places a trip draws on. A link gives no
 * one access: each member sees a linked list, its count included, only while
 * the list is open to them on their own (owner or accepted member), and
 * nothing of a list that is not. Linking takes 'place_edit' on the trip and
 * a list the caller can see (a list they cannot see is not found); unlinking
 * takes 'place_edit' alone. A trip or list deleted takes its links along
 * (ON DELETE CASCADE), and a member leaving or taken off the trip takes the
 * links nobody left on it can open (`TripMembersRepository.dropUnseenCollectionLinks`).
 * Nothing here writes a trip place or a saved place.
 */
@Injectable()
export class TripCollectionsService {
  constructor(
    @InjectRepository(TripCollectionLinks) private readonly links: TripCollectionLinksRepository,
    private readonly collections: CollectionsService,
    private readonly trips: TripAccessService,
    private readonly permissions: PermissionsService,
    private readonly realtime: RealtimeService,
  ) {}

  /** The REST caller of a link write: skips the sender's socket. */
  restWriter(tripId: number, user: User, socketId: string | undefined): TripWriter {
    return restTripWriter(this.realtime, tripId, user, socketId);
  }

  private async requireTrip(tripId: number, userId: number) {
    const trip = await this.trips.findAccessible(tripId, userId);
    if (!trip) throw tripNotFound();
    return trip;
  }

  /** The trip's linked lists the reader can open, with their role there, and whether they may change the links. */
  async list(tripId: number, reader: TripCollectionsReader): Promise<TripCollectionLinksResponse> {
    const trip = await this.requireTrip(tripId, reader.id);
    const canLink = await this.permissions.checkPermission(
      LINK_PERMISSION,
      reader.role,
      trip.user_id,
      reader.id,
      trip.user_id !== reader.id,
    );
    const visible = new Set(await this.collections.accessibleCollectionIds(reader.id));
    const rows = (await this.links.listForTrip(tripId)).filter((row) => visible.has(row.collection_id));
    const roles = await Promise.all(
      rows.map(async (row) =>
        row.owner_id === reader.id ? 'owner' : await this.collections.roleOf(reader.id, row.collection_id),
      ),
    );
    const links = rows.flatMap((row, index): TripCollectionLink[] => {
      const role = TRIP_COLLECTION_ROLES.find((known) => known === roles[index]);
      if (!role) return [];
      return [
        {
          collection_id: row.collection_id,
          name: row.name,
          color: row.color,
          role,
          place_count: row.place_count,
          linked_by: row.linked_by,
          created_at: row.created_at,
        },
      ];
    });
    return { links, can_link: canLink };
  }

  /** Links a list the writer can open to the trip. Linking it again changes nothing and sends nothing. */
  async link(tripId: number, collectionId: number, writer: TripWriter): Promise<TripCollectionLinksResponse> {
    await this.gate(tripId, collectionId, writer);
    const before = (await this.links.listForTrip(tripId)).some((row) => row.collection_id === collectionId);
    if (!before) {
      await this.links.link(tripId, collectionId, writer.userId);
      writer.events.emit('tripCollections:changed', {});
    }
    return this.list(tripId, { id: writer.userId, role: writer.role });
  }

  /**
   * Unlinks a list from the trip; the list itself stays as it is. 'place_edit'
   * on the trip is enough, so a link to a list the writer cannot open (its
   * owner left the trip, the list was unshared) can still be taken off; a list
   * not linked answers the same whether the writer could open it or not.
   */
  async unlink(tripId: number, collectionId: number, writer: TripWriter): Promise<TripCollectionLinksResponse> {
    await this.requireLinkWrite(tripId, writer);
    if (!(await this.links.unlink(tripId, collectionId))) throw notFound('This list is not linked to the trip');
    writer.events.emit('tripCollections:changed', {});
    return this.list(tripId, { id: writer.userId, role: writer.role });
  }

  /**
   * The saved places with a position of every linked list the reader can
   * open, for the trip map, each with whether the trip already has it.
   */
  async layer(tripId: number, reader: TripCollectionsReader): Promise<TripCollectionLayerResponse> {
    await this.requireTrip(tripId, reader.id);
    const visible = new Set(await this.collections.accessibleCollectionIds(reader.id));
    const linked = (await this.links.listForTrip(tripId))
      .map((row) => row.collection_id)
      .filter((id) => visible.has(id));
    const rows = linked.length > 0 ? await this.links.layerPlaces(tripId, linked) : [];
    return {
      places: rows.map((row) => ({
        id: row.id,
        collection_id: row.collection_id,
        name: row.name,
        lat: row.lat,
        lng: row.lng,
        category:
          row.category_id === null || row.category_name === null
            ? null
            : { id: row.category_id, name: row.category_name, color: row.category_color, icon: row.category_icon },
        status: collectionStatusSchema.parse(row.status),
        in_trip: row.trip_place_id !== null,
        trip_place_id: row.trip_place_id,
      })),
    };
  }

  /** The trip with 'place_edit' (404, 403) and a list the writer can see (404). */
  private async gate(tripId: number, collectionId: number, writer: TripWriter): Promise<void> {
    await this.requireLinkWrite(tripId, writer);
    if ((await this.collections.roleOf(writer.userId, collectionId)) === null) throw collectionNotFound();
  }

  /** The trip with 'place_edit' (404, 403). */
  private async requireLinkWrite(tripId: number, writer: TripWriter): Promise<void> {
    await requireTripWrite({ access: this.trips, permissions: this.permissions }, LINK_PERMISSION, tripId, writer);
  }
}
