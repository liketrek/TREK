// FE-ATLAS2-PAINT-001 to FE-ATLAS2-PAINT-030: what the Atlas globe paints from the
// Atlas data, the comparison overlay and the region progress figures.
import { describe, expect, it } from 'vitest';
import { buildAtlasData, buildBucketItem } from '../../../tests/helpers/atlas';
import type { AtlasMeshManifest, GlobeEngine, RegionIndex } from '../../components/AtlasGlobe/GlobeEngine';
import { hexToRgb, rgbToBytes } from '../../components/AtlasGlobe/globeTheme';
import type { AtlasRegionRow } from '../../repo/atlasRepo';
import {
  COMPARE_COLORS,
  compareCounts,
  paintGlobe,
  PLUGIN_TONES,
  regionProgress,
  regionViewCountries,
  type GlobePaintInput,
} from './atlasGlobePaint';
import { countryColor, type AtlasCountry, type AtlasData, type BucketItem } from './atlasModel';

type Quad = [number, number, number, number];

interface StatusCall {
  i: number;
  color: Quad;
  fx?: Quad;
}

type ManifestCountry = AtlasMeshManifest['countries'][number];
type Feature = RegionIndex['features'][number];

interface FakeOptions {
  countries?: ManifestCountry[];
  regionIndex?: Record<string, Feature[]>;
  regionBase?: Record<string, number>;
  regions?: AtlasMeshManifest['regions'];
  /** Region layer keys the renderer reports as loaded, like "FR:r0". */
  loadedRegions?: string[];
  noManifest?: boolean;
}

/** A globe engine with just what the paint reads, and a renderer that records its writes. */
function fakeEngine(opts: FakeOptions = {}) {
  const calls: StatusCall[] = [];
  const cleared: Array<[number, number]> = [];
  const loaded = new Set(opts.loadedRegions ?? []);
  const renderer = {
    setStatus: (i: number, color: Quad, fx?: Quad) => {
      calls.push(fx === undefined ? { i, color } : { i, color, fx });
    },
    clearStatus: (from: number, to: number) => {
      cleared.push([from, to]);
    },
    hasRegion: (key: string) => loaded.has(key),
  };
  const regionIndex = new Map<string, RegionIndex>(
    Object.entries(opts.regionIndex ?? {}).map(([a2, features]) => [
      a2,
      { bbox: [], counted: features.filter((f) => f.counted).length, features, files: {} },
    ])
  );
  const manifest: AtlasMeshManifest | null = opts.noManifest
    ? null
    : {
        version: 1,
        lods: [],
        regionLods: [],
        world: {},
        countries: opts.countries ?? [],
        regions: opts.regions ?? {},
        attribution: [],
      };
  const engine = {
    manifest,
    renderer,
    regionIndex,
    regionBase: new Map<string, number>(Object.entries(opts.regionBase ?? {})),
  } as unknown as GlobeEngine;
  const at = (i: number) => calls.find((c) => c.i === i);
  return { engine, calls, cleared, at };
}

function mc(a2: string | null, a3: string): ManifestCountry {
  return { a2, a3, name: a3, anchor: [0, 0], bbox: [], area: 100 };
}

function feat(over: Partial<Feature> = {}): Feature {
  return { code: null, name: null, nameEn: null, anchor: null, counted: true, ...over };
}

function country(code: string, over: Partial<AtlasCountry> = {}): AtlasCountry {
  return { code, tripCount: 1, placeCount: 1, firstVisit: null, lastVisit: null, status: 'visited', ...over };
}

function region(code: string, name: string, status?: AtlasRegionRow['status']): AtlasRegionRow {
  return status ? { code, name, placeCount: 1, status } : { code, name, placeCount: 1 };
}

function input(over: Partial<GlobePaintInput> = {}): GlobePaintInput {
  return { data: null, regions: {}, bucket: [], showPlanned: false, colorMode: 'country', year: null, ...over };
}

function data(countries: AtlasCountry[]): AtlasData {
  return buildAtlasData({ countries });
}

const bytes = (hex: string) => rgbToBytes(hexToRgb(hex));
const lighten = (hex: string, f: number) => {
  const [r, g, b] = hexToRgb(hex);
  return rgbToBytes([r + (1 - r) * f, g + (1 - g) * f, b + (1 - b) * f]);
};

const STATUS_VISITED = '#38bdf8';
const PLANNED = '#818cf8';
const WISH = '#fbbf24';
const CLEAR: Quad = [0, 0, 0, 0];

describe('paintGlobe: countries', () => {
  it('FE-ATLAS2-PAINT-001: paints nothing before the manifest has loaded', () => {
    const { engine, calls } = fakeEngine({ noManifest: true });
    paintGlobe(engine, input({ data: data([country('FR')]) }));
    expect(calls).toEqual([]);
  });

  it('FE-ATLAS2-PAINT-002: fills a visited country with its own colour and reveals countries in visit order', () => {
    const { engine, at } = fakeEngine({
      countries: [mc('FR', 'FRA'), mc('DE', 'DEU')],
      loadedRegions: ['FR:r1'],
    });
    paintGlobe(
      engine,
      input({
        data: data([country('DE', { firstVisit: '2021-05-01' }), country('FR', { firstVisit: '2019-03-01' })]),
      })
    );
    // France came first: reveal 0, and its regions are loaded.
    expect(at(0)).toEqual({ i: 0, color: [...bytes(countryColor('FRA')), 235], fx: [0, 0, 255, 0] });
    // Germany second of two: half way through the reveal, no regions.
    expect(at(1)).toEqual({ i: 1, color: [...bytes(countryColor('DEU')), 235], fx: [0, 128, 0, 0] });
  });

  it('FE-ATLAS2-PAINT-003: notices regions loaded at the first region detail too', () => {
    const { engine, at } = fakeEngine({ countries: [mc('FR', 'FRA')], loadedRegions: ['FR:r0'] });
    paintGlobe(engine, input({ data: data([country('FR')]) }));
    expect(at(0)?.fx?.[2]).toBe(255);
  });

  it('FE-ATLAS2-PAINT-004: colours every visited country alike when colouring by status', () => {
    const { engine, at } = fakeEngine({ countries: [mc('FR', 'FRA'), mc('DE', 'DEU')] });
    paintGlobe(engine, input({ colorMode: 'status', data: data([country('FR'), country('DE')]) }));
    expect(at(0)?.color).toEqual([...bytes(STATUS_VISITED), 235]);
    expect(at(1)?.color).toEqual([...bytes(STATUS_VISITED), 235]);
  });

  it('FE-ATLAS2-PAINT-005: runs the year colours from blue for the first year to magenta for the last', () => {
    const { engine, at } = fakeEngine({ countries: [mc('FR', 'FRA'), mc('DE', 'DEU'), mc('IT', 'ITA')] });
    paintGlobe(
      engine,
      input({
        colorMode: 'year',
        data: data([
          country('FR', { firstVisit: '2010-01-01' }),
          country('DE', { firstVisit: '2020-01-01' }),
          // No first visit: no year to colour by, so its country colour.
          country('IT', { firstVisit: null }),
        ]),
      })
    );
    expect(at(0)?.color).toEqual([80, 177, 226, 235]);
    expect(at(1)?.color).toEqual([226, 80, 177, 235]);
    expect(at(2)?.color).toEqual([...bytes(countryColor('ITA')), 235]);
  });

  it('FE-ATLAS2-PAINT-006: a single visit year takes the last colour of the scale', () => {
    const { engine, at } = fakeEngine({ countries: [mc('FR', 'FRA')] });
    paintGlobe(engine, input({ colorMode: 'year', data: data([country('FR', { firstVisit: '2015-06-01' })]) }));
    expect(at(0)?.color).toEqual([226, 80, 177, 235]);
  });

  it('FE-ATLAS2-PAINT-007: the time scrubber hides countries first visited after the chosen year', () => {
    const { engine, at } = fakeEngine({ countries: [mc('FR', 'FRA'), mc('DE', 'DEU'), mc('IT', 'ITA')] });
    paintGlobe(
      engine,
      input({
        year: 2020,
        data: data([
          country('FR', { firstVisit: '2019-01-01' }),
          country('DE', { firstVisit: '2021-01-01' }),
          country('IT', { firstVisit: null }),
        ]),
      })
    );
    expect(at(0)?.color).toEqual([...bytes(countryColor('FRA')), 235]);
    expect(at(1)?.color).toEqual(CLEAR);
    // Without a year it cannot be placed on the scrubber, so it stays hidden too.
    expect(at(2)?.color).toEqual(CLEAR);
  });

  it('FE-ATLAS2-PAINT-008: planned and idea countries show only with the planned switch on', () => {
    const countries = [mc('FR', 'FRA'), mc('ES', 'ESP')];
    const rows = data([country('FR', { status: 'planned' }), country('ES', { status: 'idea' })]);
    const on = fakeEngine({ countries });
    paintGlobe(on.engine, input({ showPlanned: true, data: rows }));
    expect(on.at(0)?.color).toEqual([...bytes(PLANNED), 95]);
    expect(on.at(1)?.color).toEqual([...bytes(PLANNED), 95]);

    const off = fakeEngine({ countries });
    paintGlobe(off.engine, input({ showPlanned: false, data: rows }));
    expect(off.at(0)?.color).toEqual(CLEAR);
    expect(off.at(1)?.color).toEqual(CLEAR);
  });

  it('FE-ATLAS2-PAINT-009: a plugin tint colours a country the user has no visit for', () => {
    const { engine, at } = fakeEngine({ countries: [mc('FR', 'FRA'), mc('PT', 'PRT')] });
    paintGlobe(
      engine,
      input({
        data: data([country('FR')]),
        pluginTint: new Map([
          ['PT', PLUGIN_TONES.success],
          ['FR', PLUGIN_TONES.danger],
        ]),
      })
    );
    expect(at(1)?.color).toEqual([...bytes(PLUGIN_TONES.success), 90]);
    // A visit wins over the plugin's tint.
    expect(at(0)?.color).toEqual([...bytes(countryColor('FRA')), 235]);
  });

  it('FE-ATLAS2-PAINT-010: a wished-for country hatches, a wished-for region does not hatch its country', () => {
    const { engine, at } = fakeEngine({
      countries: [mc('JP', 'JPN'), mc('US', 'USA'), mc('FR', 'FRA')],
      loadedRegions: ['JP:r0'],
    });
    const bucket: BucketItem[] = [
      buildBucketItem({ id: 1, country_code: 'JP' }),
      buildBucketItem({ id: 2, country_code: 'US', region_code: 'US-CA' }),
      buildBucketItem({ id: 3, country_code: null }),
    ];
    paintGlobe(engine, input({ bucket, data: data([country('FR', { firstVisit: '2020-01-01' })]) }));
    expect(at(0)).toEqual({ i: 0, color: [...bytes(WISH), 0], fx: [255, 0, 255, 0] });
    expect(at(1)).toEqual({ i: 1, color: CLEAR, fx: [0, 0, 0, 0] });
  });

  it('FE-ATLAS2-PAINT-011: a manifest country without an ISO code is left blank', () => {
    const { engine, at } = fakeEngine({ countries: [mc(null, 'XNC')] });
    paintGlobe(engine, input({ data: data([country('FR')]), pluginTint: new Map([['FR', '#ffffff']]) }));
    expect(at(0)).toEqual({ i: 0, color: CLEAR, fx: [0, 0, 0, 0] });
  });

  it('FE-ATLAS2-PAINT-012: paints from no data at all without a single coloured country', () => {
    const { engine, calls } = fakeEngine({ countries: [mc('FR', 'FRA'), mc('DE', 'DEU')] });
    paintGlobe(engine, input({ colorMode: 'year', data: null }));
    expect(calls.map((c) => c.color)).toEqual([CLEAR, CLEAR]);
  });
});

describe('paintGlobe: regions', () => {
  const US = mc('US', 'USA');

  it('FE-ATLAS2-PAINT-013: fills visited regions a shade lighter than their country, matched by code, name or English name', () => {
    const { engine, at } = fakeEngine({
      countries: [US],
      regionIndex: {
        US: [
          feat({ code: 'US-CA', name: 'California' }),
          feat({ code: null, name: 'Téxas' }),
          feat({ code: 'US-NY', name: 'Nouvelle-York', nameEn: 'New York' }),
          feat({ code: 'US-OR', name: 'Oregon' }),
        ],
      },
      regionBase: { US: 300 },
    });
    paintGlobe(
      engine,
      input({
        regions: {
          US: [region('US-CA', 'California', 'visited'), region('X-1', 'Texas'), region('X-2', 'New York')],
        },
      })
    );
    const fill = [...lighten(countryColor('USA'), 0.18), 245];
    expect(at(300)?.color).toEqual(fill);
    expect(at(301)?.color).toEqual(fill);
    expect(at(302)?.color).toEqual(fill);
    expect(at(303)).toEqual({ i: 303, color: CLEAR });
  });

  it('FE-ATLAS2-PAINT-013b: the time scrubber hides the visited regions of a country not yet visited that year', () => {
    const regions = { US: [region('US-CA', 'California', 'visited')] };
    const options = {
      countries: [US],
      regionIndex: { US: [feat({ code: 'US-CA', name: 'California' })] },
      regionBase: { US: 40 },
      loadedRegions: ['US:r0'],
    };
    const rows = data([country('US', { firstVisit: '2022-05-01' })]);

    const before = fakeEngine(options);
    paintGlobe(before.engine, input({ year: 2018, regions, regionView: true, data: rows }));
    expect(before.at(40)?.color).toEqual(CLEAR);
    expect(before.at(0)).toEqual({ i: 0, color: CLEAR, fx: [0, 0, 255, 0] });

    const after = fakeEngine(options);
    paintGlobe(after.engine, input({ year: 2022, regions, regionView: true, data: rows }));
    expect(after.at(40)?.color).toEqual([...lighten(countryColor('USA'), 0.18), 245]);
    expect(after.at(0)?.fx?.[3]).toBe(255);
  });

  it('FE-ATLAS2-PAINT-014: planned regions show with the switch on and hatch as a wish otherwise', () => {
    const features = [feat({ code: 'US-TX', name: 'Texas' }), feat({ code: 'US-WA', name: 'Washington' })];
    const regions = { US: [region('US-TX', 'Texas', 'planned')] };
    const bucket = [buildBucketItem({ country_code: 'US', region_code: 'us-wa' })];

    const on = fakeEngine({ countries: [US], regionIndex: { US: features }, regionBase: { US: 10 } });
    paintGlobe(on.engine, input({ regions, bucket, showPlanned: true }));
    expect(on.at(10)?.color).toEqual([...bytes(PLANNED), 110]);
    expect(on.at(11)).toEqual({ i: 11, color: [...bytes(WISH), 0], fx: [255, 0, 0, 0] });

    const off = fakeEngine({ countries: [US], regionIndex: { US: features }, regionBase: { US: 10 } });
    paintGlobe(off.engine, input({ regions, bucket, showPlanned: false }));
    expect(off.at(10)?.color).toEqual(CLEAR);
  });

  it('FE-ATLAS2-PAINT-015: regions of a country missing from the manifest fall back to the status colour', () => {
    const { engine, at } = fakeEngine({
      countries: [US],
      regionIndex: { GL: [feat({ code: 'GL-AV', name: 'Avannaata' })] },
      regionBase: { GL: 50 },
    });
    paintGlobe(engine, input({ regions: { GL: [region('GL-AV', 'Avannaata')] } }));
    expect(at(50)?.color).toEqual([...lighten(STATUS_VISITED, 0.18), 245]);
  });

  it('FE-ATLAS2-PAINT-016: skips a region index that has no status block reserved yet', () => {
    const { engine, calls } = fakeEngine({
      countries: [US],
      regionIndex: { US: [feat({ code: 'US-CA', name: 'California' })] },
    });
    paintGlobe(engine, input({ regions: { US: [region('US-CA', 'California')] } }));
    // Only the one country write, nothing for the region.
    expect(calls).toHaveLength(1);
    expect(calls[0].i).toBe(0);
  });

  it('FE-ATLAS2-PAINT-017: a country with a region index but no region rows leaves every region blank', () => {
    const { engine, at } = fakeEngine({
      countries: [US],
      regionIndex: { US: [feat({ code: 'US-CA' }), feat({ name: null })] },
      regionBase: { US: 20 },
    });
    paintGlobe(engine, input());
    expect(at(20)?.color).toEqual(CLEAR);
    expect(at(21)?.color).toEqual(CLEAR);
  });
});

describe('paintGlobe: comparison overlay', () => {
  const countries = [mc('FR', 'FRA'), mc('DE', 'DEU'), mc('IT', 'ITA'), mc('ES', 'ESP'), mc(null, 'XNC')];
  const mine = data([country('FR'), country('IT'), country('ES', { status: 'planned' })]);

  it('FE-ATLAS2-PAINT-018: shared countries mint, theirs only hatched violet, yours only blue', () => {
    const { engine, at } = fakeEngine({ countries });
    paintGlobe(engine, input({ data: mine, compare: ['FR', 'DE'] }));
    expect(at(0)).toEqual({ i: 0, color: [...bytes(COMPARE_COLORS.both), 240] });
    expect(at(1)).toEqual({ i: 1, color: [...bytes(COMPARE_COLORS.theirs), 60], fx: [255, 0, 0, 0] });
    expect(at(2)).toEqual({ i: 2, color: [...bytes(COMPARE_COLORS.mine), 150] });
    // A planned country is not one of yours in the comparison.
    expect(at(3)?.color).toEqual(CLEAR);
    expect(at(4)?.color).toEqual(CLEAR);
  });

  it('FE-ATLAS2-PAINT-019: the gaps view shows only the countries neither has been to', () => {
    const { engine, at } = fakeEngine({ countries });
    paintGlobe(engine, input({ data: mine, compare: ['FR', 'DE'], gaps: true }));
    expect(at(0)?.color).toEqual(CLEAR);
    expect(at(1)?.color).toEqual(CLEAR);
    expect(at(2)?.color).toEqual(CLEAR);
    expect(at(3)?.color).toEqual([...bytes(WISH), 70]);
    // No ISO code: not a country anyone could go to.
    expect(at(4)?.color).toEqual(CLEAR);
  });

  it('FE-ATLAS2-PAINT-020: clears every loaded region block while comparing and ignores the region rows', () => {
    const { engine, cleared, calls } = fakeEngine({
      countries,
      regionIndex: { FR: [feat({ code: 'FR-IDF' }), feat({ code: 'FR-PAC' })], DE: [feat({ code: 'DE-BY' })] },
      regionBase: { FR: 100 },
    });
    paintGlobe(engine, input({ data: null, compare: [], regions: { FR: [region('FR-IDF', 'Île-de-France')] } }));
    expect(cleared).toEqual([[100, 102]]);
    expect(calls).toHaveLength(countries.length);
    expect(calls.every((c) => c.color.every((v) => v === 0))).toBe(true);
  });
});

describe('compareCounts', () => {
  it('FE-ATLAS2-PAINT-021: counts shared, theirs only and yours only, each country once', () => {
    expect(compareCounts(['FR', 'DE', 'IT', 'FR'], ['FR', 'ES', 'PT', 'ES'])).toEqual({
      both: 1,
      theirsOnly: 2,
      mineOnly: 2,
    });
  });

  it('FE-ATLAS2-PAINT-022: two empty lists share nothing', () => {
    expect(compareCounts([], [])).toEqual({ both: 0, theirsOnly: 0, mineOnly: 0 });
  });

  it('FE-ATLAS2-PAINT-023: exposes the overlay and plugin palettes as hex colours', () => {
    for (const hex of [...Object.values(COMPARE_COLORS), ...Object.values(PLUGIN_TONES)]) {
      expect(hex).toMatch(/^#[0-9a-f]{6}$/);
    }
    expect(Object.keys(PLUGIN_TONES).sort()).toEqual(['danger', 'default', 'success', 'warn']);
  });
});

describe('regionProgress', () => {
  const regions: AtlasMeshManifest['regions'] = {
    US: { bbox: [], counted: 3, total: 4, index: 'us.json' },
    DE: { bbox: [], counted: 2, total: 2, index: 'de.json' },
  };

  it('FE-ATLAS2-PAINT-024: has no answer for a country without region files', () => {
    const { engine } = fakeEngine({ regions });
    expect(regionProgress(engine, 'FR', [region('FR-IDF', 'Île-de-France')])).toBeNull();
  });

  it('FE-ATLAS2-PAINT-025: has no answer before the manifest has loaded', () => {
    const { engine } = fakeEngine({ noManifest: true });
    expect(regionProgress(engine, 'US', [])).toBeNull();
  });

  it('FE-ATLAS2-PAINT-026: before the index loads it counts the visited rows, at most the counted total', () => {
    const { engine } = fakeEngine({ regions });
    expect(
      regionProgress(engine, 'DE', [
        region('DE-BY', 'Bayern'),
        region('DE-BE', 'Berlin', 'visited'),
        region('DE-HH', 'Hamburg', 'visited'),
        region('DE-NW', 'NRW', 'planned'),
      ])
    ).toEqual({ visited: 2, total: 2 });
    expect(regionProgress(engine, 'DE', [region('DE-BY', 'Bayern'), region('DE-NW', 'NRW', 'idea')])).toEqual({
      visited: 1,
      total: 2,
    });
  });

  it('FE-ATLAS2-PAINT-027: with the index it counts only counted regions, matched by code, name or English name', () => {
    const { engine } = fakeEngine({
      regions,
      regionIndex: {
        US: [
          feat({ code: 'US-CA', name: 'California' }),
          feat({ code: null, name: 'Téxas' }),
          feat({ code: 'US-NY', name: 'Nouvelle-York', nameEn: 'New York' }),
          feat({ code: 'US-OR', name: 'Oregon' }),
          // Not counted (a territory): never in the figure even when visited.
          feat({ code: 'US-PR', name: 'Puerto Rico', counted: false }),
          feat({ code: null, name: null, nameEn: null }),
        ],
      },
    });
    const rows = [
      region('US-CA', 'California'),
      region('X-1', 'texas', 'visited'),
      region('X-2', 'New York'),
      region('US-OR', 'Oregon', 'planned'),
      region('US-PR', 'Puerto Rico'),
    ];
    expect(regionProgress(engine, 'US', rows, 3)).toEqual({ visited: 3, total: 3 });
  });

  it('FE-ATLAS2-PAINT-028: with the index and no visited rows the figure is zero of the total', () => {
    const { engine } = fakeEngine({ regions, regionIndex: { US: [feat({ code: 'US-CA', name: 'California' })] } });
    expect(regionProgress(engine, 'US', [region('US-CA', 'California', 'planned')])).toEqual({
      visited: 0,
      total: 3,
    });
  });
});

describe('the regions view', () => {
  const FR = mc('FR', 'FRA');
  const DE = mc('DE', 'DEU');

  it('FE-ATLAS2-PAINT-031: counts a country by its regions only when one of them is visited', () => {
    expect(
      regionViewCountries({
        FR: [region('FR-IDF', 'Ile-de-France')],
        DE: [region('DE-BY', 'Bavaria', 'planned')],
        CA: [region('CA-AB', 'Alberta', 'planned'), region('CA-BC', 'British Columbia', 'visited')],
      })
    ).toEqual(['FR', 'CA']);
  });

  it('FE-ATLAS2-PAINT-032: a visited country with visited regions steps far back once zoomed in, others do not', () => {
    const { engine, at } = fakeEngine({ countries: [FR, DE], loadedRegions: ['FR:r0'] });
    const data = buildAtlasData({ countries: [country('FR'), country('DE')] });
    paintGlobe(engine, input({ data, regions: { FR: [region('FR-IDF', 'Ile-de-France')] } }));
    expect(at(0)?.fx?.[3]).toBe(255);
    expect(at(0)?.color[3]).toBe(235);
    expect(at(1)?.fx?.[3]).toBe(0);
  });

  it('FE-ATLAS2-PAINT-033: in the regions view the country only tints faintly beneath its drawn regions', () => {
    const regions = { FR: [region('FR-IDF', 'Ile-de-France')] };
    const data = buildAtlasData({ countries: [country('FR')] });
    const drawn = fakeEngine({ countries: [FR], loadedRegions: ['FR:r0'] });
    paintGlobe(drawn.engine, input({ data, regions, regionView: true }));
    expect(drawn.at(0)?.color[3]).toBe(40);
    // Until its regions are on the GPU the country keeps its full colour, so it never goes blank.
    const waiting = fakeEngine({ countries: [FR] });
    paintGlobe(waiting.engine, input({ data, regions, regionView: true }));
    expect(waiting.at(0)?.color[3]).toBe(235);
  });
});
