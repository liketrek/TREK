/**
 * The visit controllers (D7/PLC-10 to PLC-23) over stub services: each route
 * hands the user and its input to one service method and answers what it
 * returns. Every route reads; none writes. Guards, pipes and the response
 * contracts run in the e2e suite.
 */
import type { TripAccess } from '../../../../src/db/repositories/Trips.repository';
import { RESPONSE_CONTRACT_KEY } from '../../../../src/nest/common/response-contract';
import { PlaceMediaController } from '../../../../src/nest/places-library/place-media.controller';
import type { PlaceMediaService } from '../../../../src/nest/places-library/place-media.service';
import { PlaceVisitsTripController } from '../../../../src/nest/places-library/place-visits-trip.controller';
import { PlaceVisitsController } from '../../../../src/nest/places-library/place-visits.controller';
import type { PlaceVisitsService } from '../../../../src/nest/places-library/place-visits.service';
import type { User } from '../../../../src/types';
import {
  placeMediaResponseSchema,
  placeVisitsForPlaceResponseSchema,
  placeVisitsListResponseSchema,
  placeVisitTripVisitedResponseSchema,
} from '@trek/shared';

import { describe, expect, it, vi } from 'vitest';

const user = { id: 7, role: 'user', username: 'ann', email: 'ann@example.test' } as User;
const me = { id: 7, role: 'user' };
const trip = { id: 4, user_id: 7 } as TripAccess;
const contract = (handler: unknown) => Reflect.getMetadata(RESPONSE_CONTRACT_KEY, handler as object) as unknown;

/** The route handlers a controller class declares. */
const handlers = (proto: object) => Object.getOwnPropertyNames(proto).filter((name) => name !== 'constructor');

describe('place visit controllers', () => {
  it('PVC-001: every route reaches its service method with the user and the input', async () => {
    const service = {
      list: vi.fn().mockResolvedValue({ visits: [], total: 0 }),
      forPlace: vi.fn().mockResolvedValue({ visits: [], visit_count: 0, last_visit: null }),
      tripVisited: vi.fn().mockResolvedValue({ place_ids: [], places: [] }),
    };
    const c = new PlaceVisitsController(service as unknown as PlaceVisitsService);
    expect(await c.list(user, { trip_id: 4 })).toEqual({ visits: [], total: 0 });
    await c.forPlace(user, { kind: 'list', id: 9 });
    expect(service.list).toHaveBeenCalledWith(me, { trip_id: 4 });
    expect(service.forPlace).toHaveBeenCalledWith(me, 'list', 9);

    const tc = new PlaceVisitsTripController(service as unknown as PlaceVisitsService);
    await tc.mine(user, trip);
    expect(service.tripVisited).toHaveBeenCalledWith(4, me);

    const mediaService = { media: vi.fn().mockResolvedValue({ images: [], journey_photos: [], files: [] }) };
    const mc = new PlaceMediaController(mediaService as unknown as PlaceMediaService);
    await mc.tripPlace(user, 3);
    await mc.savedPlace(user, 9);
    expect(mediaService.media).toHaveBeenNthCalledWith(1, me, 'trip', 3);
    expect(mediaService.media).toHaveBeenNthCalledWith(2, me, 'list', 9);
  });

  it('PVC-002: only reads are left, each with its shared response contract', () => {
    expect(handlers(PlaceVisitsController.prototype).sort()).toEqual(['forPlace', 'list']);
    expect(handlers(PlaceVisitsTripController.prototype)).toEqual(['mine']);
    expect(contract(PlaceVisitsController.prototype.list)).toBe(placeVisitsListResponseSchema);
    expect(contract(PlaceVisitsController.prototype.forPlace)).toBe(placeVisitsForPlaceResponseSchema);
    expect(contract(PlaceVisitsTripController.prototype.mine)).toBe(placeVisitTripVisitedResponseSchema);
    expect(contract(PlaceMediaController.prototype.tripPlace)).toBe(placeMediaResponseSchema);
    expect(contract(PlaceMediaController.prototype.savedPlace)).toBe(placeMediaResponseSchema);
  });
});
