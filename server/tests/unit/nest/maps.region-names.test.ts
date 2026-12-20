/**
 * MAPS-RNAMES-001..002: the per-language country names behind the place
 * suggestions. The language comes from the request, so the cache of
 * Intl.DisplayNames it fills is held to a fixed size instead of keeping every
 * value it ever saw until restart.
 */
import { osmLayerRecord } from '../../../src/nest/maps/maps-index.helpers';
import type { TrekOsmPlace } from '../../../src/nest/maps/trek-places.client';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const berlin: TrekOsmPlace = {
  id: 'osm:node/1',
  osm_type: 'node',
  osm_id: 1,
  name: 'Brandenburger Tor',
  local_name: null,
  lat: 52.5163,
  lng: 13.3777,
  category: null,
  source: 'openstreetmap',
  locality: 'Berlin',
};

const RealDisplayNames = Intl.DisplayNames;
let built: string[] = [];

beforeEach(() => {
  // Counts every DisplayNames the cache builds, by locale; the real class still answers.
  const spy = vi.spyOn(Intl, 'DisplayNames');
  built = [];
  spy.mockImplementation(function (this: unknown, ...args: ConstructorParameters<typeof Intl.DisplayNames>) {
    built.push(String([args[0]].flat()[0]));
    return Reflect.construct(RealDisplayNames, args);
  } as never);
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('country names per language', () => {
  it('MAPS-RNAMES-001 — many different languages do not grow the cache without end', () => {
    expect(osmLayerRecord(berlin, 'de').address).toBe('Berlin, Deutschland');
    for (let i = 0; i < 500; i++) osmLayerRecord(berlin, `en-x-t${i}`);

    // The last language is still cached; 'de' was dropped along the way and is built again.
    osmLayerRecord(berlin, 'en-x-t499');
    expect(built.filter((l) => l === 'en-x-t499')).toHaveLength(1);
    expect(osmLayerRecord(berlin, 'de').address).toBe('Berlin, Deutschland');
    expect(built.filter((l) => l === 'de')).toHaveLength(2);
  });

  it('MAPS-RNAMES-002 — a language used again is answered from the cache', () => {
    osmLayerRecord(berlin, 'fr');
    expect(osmLayerRecord(berlin, 'fr').address).toBe('Berlin, Allemagne');
    expect(built.filter((l) => l === 'fr')).toHaveLength(1);
  });
});
