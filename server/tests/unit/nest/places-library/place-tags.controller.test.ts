/**
 * PlaceTagsController (PLC-21) over a stub service: each route hands the user
 * and its body to one service method and answers what it returns. Guards,
 * pipes and the response contracts run in the e2e suite.
 */
import { RESPONSE_CONTRACT_KEY } from '../../../../src/nest/common/response-contract';
import { PlaceTagsController } from '../../../../src/nest/places-library/place-tags.controller';
import type { PlaceTagsService } from '../../../../src/nest/places-library/place-tags.service';
import type { User } from '../../../../src/types';
import { placesLibraryBulkTagsResponseSchema, placesLibraryEntryTagsResponseSchema } from '@trek/shared';

import { describe, expect, it, vi } from 'vitest';

const user = { id: 7, role: 'user', username: 'ann', email: 'ann@example.test' } as User;
const me = { id: 7, role: 'user' };

describe('PlaceTagsController', () => {
  it('PTAGC-001: set and bulk hand the body on with the user', async () => {
    const setForEntry = vi.fn().mockResolvedValue({ entry: null });
    const bulk = vi.fn().mockResolvedValue({ entries: [] });
    const c = new PlaceTagsController({ setForEntry, bulk } as unknown as PlaceTagsService);
    expect(await c.setForEntry(user, { key: 'trip:3', tag_ids: [1] })).toEqual({ entry: null });
    expect(await c.bulk(user, { keys: ['list:4'], add: [2] })).toEqual({ entries: [] });
    expect(setForEntry).toHaveBeenCalledWith(me, { key: 'trip:3', tag_ids: [1] });
    expect(bulk).toHaveBeenCalledWith(me, { keys: ['list:4'], add: [2] });
  });

  it('PTAGC-002: declares the shared response contracts', () => {
    const proto = PlaceTagsController.prototype;
    expect(Reflect.getMetadata(RESPONSE_CONTRACT_KEY, proto.setForEntry)).toBe(placesLibraryEntryTagsResponseSchema);
    expect(Reflect.getMetadata(RESPONSE_CONTRACT_KEY, proto.bulk)).toBe(placesLibraryBulkTagsResponseSchema);
  });
});
