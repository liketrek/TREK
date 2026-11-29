/**
 * PlaceCopiesService over stand-ins for its collaborators: the edges the end
 * to end suite (tests/e2e/place-copies.e2e.test.ts) does not reach, a use
 * outside All places, the Collections addon off, a copy gone meanwhile, the
 * origin gone after the write, and what goes out after the commit.
 */
import { PlacesLibraryRepository } from '../../../../src/db/repositories/PlacesLibrary.repository';
import { AddonsService } from '../../../../src/nest/addons/addons.service';
import { CollectionsService } from '../../../../src/nest/collections/collections.service';
import { PlaceCopiesSlot } from '../../../../src/nest/common/place-copies.port';
import { UnitOfWork } from '../../../../src/nest/database/unit-of-work';
import { PlaceCopiesService } from '../../../../src/nest/places-library/place-copies.service';
import { PlacesLibraryService } from '../../../../src/nest/places-library/places-library.service';
import { PlacesService } from '../../../../src/nest/places/places.service';
import { Test } from '@nestjs/testing';

import { describe, expect, it, vi } from 'vitest';

const ME = { id: 7, role: 'user' };
const facts = {
  name: 'Café',
  address: null,
  lat: 1,
  lng: 2,
  image_url: null,
  description: null,
  website: null,
  phone: null,
  category_id: null,
};
const trip = (id: number, tripId: number, extra = {}) => ({
  ...facts,
  id,
  trip_id: tripId,
  trip_owner_id: 7,
  ...extra,
});
const saved = (id: number, collectionId: number, extra = {}) => ({
  ...facts,
  id,
  collection_id: collectionId,
  ...extra,
});

async function build(options: { addonOn?: boolean; anchor?: number | null } = {}) {
  const entry = {
    anchor: 1,
    identity: null,
    trips: [trip(3, 9), trip(4, 10)],
    saved: [saved(20, 5)],
    linked: new Set(),
  };
  const library = {
    reach: vi.fn(async () => ({ userId: ME.id, tripIds: [9, 10], collectionIds: [5] })),
    anchorOfUse: vi.fn(async () => (options.anchor === undefined ? 1 : options.anchor)),
    rows: vi.fn(async (): Promise<unknown[]> => [entry]),
    access: vi.fn(async () => ({ canEditTrip: () => true, canEditList: () => true })),
  };
  const repo = {
    tripPlaces: vi.fn(async (): Promise<unknown[]> => [trip(3, 9, { name: 'Central' })]),
    savedPlaces: vi.fn(async (): Promise<unknown[]> => []),
  };
  const places = {
    copies: new PlaceCopiesSlot(),
    writeCopy: vi.fn(async (): Promise<{ previousImage: string | null } | null> => ({ previousImage: null })),
    get: vi.fn(async (tripId: string, placeId: string): Promise<unknown> => ({
      id: Number(placeId),
      trip_id: Number(tripId),
    })),
    broadcast: vi.fn(),
    onUpdated: vi.fn(async () => undefined),
  };
  const collections = {
    copies: new PlaceCopiesSlot(),
    writeCopy: vi.fn(async () => ({ collectionId: 5, previousImage: '/uploads/places/old.jpg' })),
    notifyCollectionUsers: vi.fn(async () => undefined),
  };
  const addons = { isAddonEnabled: vi.fn(async () => options.addonOn ?? true) };
  const uow = { transactional: vi.fn(async <T>(fn: () => Promise<T>) => fn()) };
  const moduleRef = await Test.createTestingModule({
    providers: [
      PlaceCopiesService,
      { provide: PlacesLibraryService, useValue: library },
      { provide: PlacesLibraryRepository, useValue: repo },
      { provide: CollectionsService, useValue: collections },
      { provide: PlacesService, useValue: places },
      { provide: AddonsService, useValue: addons },
      { provide: UnitOfWork, useValue: uow },
    ],
  }).compile();
  return { copies: moduleRef.get(PlaceCopiesService), library, repo, places, collections, addons };
}

describe('PlaceCopiesService', () => {
  it('registers with both services and follows an edit through their slots', async () => {
    const t = await build();
    t.copies.onModuleInit();
    const step = await t.places.copies.plan({ editor: ME }, { kind: 'trip', id: 3 });
    if (!step) throw new Error('expected a plan');
    const followed = await step();
    expect(t.places.writeCopy).toHaveBeenCalledWith(10, 4, { name: 'Central' }, ME.id);
    expect(t.collections.writeCopy).toHaveBeenCalledWith(20, { name: 'Central' }, ME.id);
    expect(followed).toEqual({
      trips: [{ tripId: 10, placeId: 4 }],
      lists: [{ collectionId: 5, placeId: 20 }],
      previousImages: [null, '/uploads/places/old.jpg'],
    });
    await t.places.copies.announce(followed);
    expect(t.places.broadcast).toHaveBeenCalledWith(
      '10',
      'place:updated',
      { place: { id: 4, trip_id: 10 } },
      undefined,
    );
    expect(t.places.onUpdated).toHaveBeenCalledWith(4);
    expect(t.collections.notifyCollectionUsers).toHaveBeenCalledWith(5, undefined, 'collections:updated');
  });

  it('plans nothing outside All places, for a use the rows lost, or with nothing to follow onto', async () => {
    expect(await (await build({ anchor: null })).copies.plan({ editor: ME }, { kind: 'trip', id: 3 })).toBeNull();
    const lost = await build();
    lost.library.rows.mockResolvedValueOnce([]);
    expect(await lost.copies.plan({ editor: ME }, { kind: 'trip', id: 3 })).toBeNull();
    const gone = await build();
    expect(await gone.copies.plan({ editor: ME }, { kind: 'list', id: 99 })).toBeNull();
    const narrow = await build({ addonOn: false });
    const plan = await narrow.copies.plan(
      { editor: ME, reach: { trips: false, lists: true } },
      { kind: 'trip', id: 3 },
    );
    expect(plan).toBeNull();
  });

  it('writes nothing when the origin is gone or unchanged, and skips a trip copy gone meanwhile', async () => {
    const t = await build();
    const plan = await t.copies.plan({ editor: ME }, { kind: 'list', id: 20 });
    if (!plan) throw new Error('expected a plan');
    expect(plan.targets.map((target) => target.placeId)).toEqual([3, 4]);
    expect(await t.copies.apply(plan)).toEqual({ trips: [], lists: [], previousImages: [] });
    t.repo.savedPlaces.mockResolvedValueOnce([saved(20, 5)]);
    expect(await t.copies.apply(plan)).toEqual({ trips: [], lists: [], previousImages: [] });
    t.repo.savedPlaces.mockResolvedValueOnce([saved(20, 5, { phone: '+43' })]);
    t.places.writeCopy.mockResolvedValueOnce(null);
    expect((await t.copies.apply(plan)).trips).toEqual([{ tripId: 10, placeId: 4 }]);
    t.places.get.mockResolvedValueOnce(null);
    await t.copies.announce({ trips: [{ tripId: 10, placeId: 4 }], lists: [], previousImages: [] });
    expect(t.places.broadcast).not.toHaveBeenCalled();
  });
});
