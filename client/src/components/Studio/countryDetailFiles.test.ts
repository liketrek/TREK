/**
 * FE-STUDIO-DETAIL-010
 *
 * The finer outline replaces the coarse one on a regional map, so it may never
 * lose an island the coarse set draws: a route to an atoll would cross empty sea.
 */
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

import { COUNTRY_SHAPES, countryParts, type CountryShape } from './countryShapes';

const DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..', 'public', 'country-detail');

function detail(code: string): CountryShape | null {
  const file = path.join(DIR, `${code}.json`);
  return existsSync(file) ? (JSON.parse(readFileSync(file, 'utf8')) as CountryShape) : null;
}

describe('the committed detail files', () => {
  it('FE-STUDIO-DETAIL-010: draw every island of the coarse outline they replace', () => {
    const missing: string[] = [];
    let compared = 0;
    for (const [code, coarse] of Object.entries(COUNTRY_SHAPES)) {
      const fine = detail(code);
      if (!fine) continue;
      compared += 1;
      const span = Math.max(coarse.b[2] - coarse.b[0], coarse.b[3] - coarse.b[1]);
      const slack = span * 0.01;
      const parts = countryParts(fine);
      for (const [x0, y0, x1, y1] of countryParts(coarse)) {
        const x = (x0 + x1) / 2;
        const y = (y0 + y1) / 2;
        const covered = parts.some(
          ([a, b, c, d]) => x >= a - slack && x <= c + slack && y >= b - slack && y <= d + slack
        );
        if (!covered) missing.push(`${code} ${x.toFixed(2)},${y.toFixed(2)}`);
      }
    }
    expect(compared).toBeGreaterThan(150);
    expect(missing).toEqual([]);
  });
});
