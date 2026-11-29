// FE-UTIL-PLACESROUTES-001 to FE-UTIL-PLACESROUTES-002
import { describe, expect, it } from 'vitest';

import { placesPath, placesPathForLegacy } from './placesRoutes';

describe('placesRoutes', () => {
  it('FE-UTIL-PLACESROUTES-001: names the overview, the saved union and one list', () => {
    expect(placesPath('library')).toBe('/places');
    expect(placesPath(null)).toBe('/places');
    expect(placesPath('saved')).toBe('/places/saved');
    expect(placesPath(12)).toBe('/places/12');
  });

  it('FE-UTIL-PLACESROUTES-002: sends an old Collections link on, query kept, and leaves other paths alone', () => {
    expect(placesPathForLegacy('/collections')).toBe('/places');
    expect(placesPathForLegacy('/collections/7', '?place=3')).toBe('/places/7?place=3');
    expect(placesPathForLegacy('/collections/7/')).toBe('/places/7');
    expect(placesPathForLegacy('/trips/7')).toBeNull();
  });
});
