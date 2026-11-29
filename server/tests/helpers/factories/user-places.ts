import { TripCollectionLinks } from '../../../src/db/entities/TripCollectionLinks.entity';
import { UserPlaceLinks } from '../../../src/db/entities/UserPlaceLinks.entity';
import { UserPlaces } from '../../../src/db/entities/UserPlaces.entity';
import { nextSeq, type FactoryOrm } from './context';
import { createRow } from './rows';
import type { EntityData, EntityDTO } from '@mikro-orm/core';

export type UserPlaceRow = EntityDTO<UserPlaces>;
export type UserPlaceLinkRow = EntityDTO<UserPlaceLinks>;

/** An own place (D5) of `userId`. */
export function makeUserPlace(
  orm: FactoryOrm,
  userId: number,
  overrides: EntityData<UserPlaces> = {},
): Promise<UserPlaceRow> {
  return createRow(orm, UserPlaces, { user: userId, name: `Own place ${nextSeq('user-place')}` }, overrides);
}

/** Links one use (a trip place or a saved place) of `userId` to the own place. */
export function linkUserPlace(
  orm: FactoryOrm,
  userId: number,
  userPlaceId: number,
  use: { place?: number; collectionPlace?: number },
): Promise<UserPlaceLinkRow> {
  return createRow(orm, UserPlaceLinks, {
    userPlace: userPlaceId,
    user: userId,
    place: use.place ?? null,
    collectionPlace: use.collectionPlace ?? null,
  });
}

/** Links a list to a trip (PLC-15). */
export function linkTripCollection(
  orm: FactoryOrm,
  tripId: number,
  collectionId: number,
  linkedBy: number | null = null,
): Promise<EntityDTO<TripCollectionLinks>> {
  return createRow(orm, TripCollectionLinks, { trip: tripId, collection: collectionId, linkedByRef: linkedBy });
}
