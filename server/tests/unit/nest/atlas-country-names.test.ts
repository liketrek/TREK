import { countryCodeFromName, getCountryFromAddress } from '../../../src/nest/atlas/atlas-geo';

import { describe, expect, it } from 'vitest';

describe('countryCodeFromName (#3394)', () => {
  it.each([
    ['United States of America', 'US'],
    ['united states of america', 'US'],
    ['Russian Federation', 'RU'],
    ['Republic of Korea', 'KR'],
    ['Viet Nam', 'VN'],
    ['Czechia', 'CZ'],
    ['Türkiye', 'TR'],
    ['Österreich', 'AT'],
    ['Germany', 'DE'],
  ])('%s resolves to %s', (name, code) => {
    expect(countryCodeFromName(name)).toBe(code);
  });

  it.each([
    ['Vanuatu', 'VU'],
    ['Curaçao', 'CW'],
    ['Simbabwe', 'ZW'],
    ['Myanmar (Burma)', 'MM'],
    ['Kosovo', 'XK'],
  ])('%s resolves to its current code %s, not a withdrawn one', (name, code) => {
    expect(countryCodeFromName(name)).toBe(code);
    expect(getCountryFromAddress(`Main Street 1, ${name}`, false)).toBe(code);
  });

  it('answers no name the platform knows with a withdrawn or a pseudo code', () => {
    const letters = [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'];
    const pseudo = ['AC', 'CP', 'CQ', 'DG', 'EA', 'EU', 'EZ', 'IC', 'QO', 'TA', 'UN', 'XA', 'XB', 'ZZ'];
    const wrong: string[] = [];
    for (const locale of ['en', 'de']) {
      const display = new Intl.DisplayNames([locale], { type: 'region', fallback: 'none' });
      for (const code of letters.flatMap((a) => letters.map((b) => a + b))) {
        const name = display.of(code);
        const found = name ? countryCodeFromName(name) : null;
        if (found && (pseudo.includes(found) || new Intl.Locale(`und-${found}`).region !== found)) {
          wrong.push(`${name}: ${found}`);
        }
      }
    }
    expect(wrong).toEqual([]);
  });

  it('returns null for unknown or empty names', () => {
    expect(countryCodeFromName('Absurdistan')).toBeNull();
    expect(countryCodeFromName('  ')).toBeNull();
    expect(countryCodeFromName(null)).toBeNull();
  });

  it('the address fallback understands official names too', () => {
    expect(getCountryFromAddress('1600 Pennsylvania Ave, Washington, United States of America', false)).toBe('US');
  });

  it('a bare two-letter segment still needs coordinates to count as a country', () => {
    expect(getCountryFromAddress('Main St, Springfield, US', false)).toBeNull();
    expect(getCountryFromAddress('Main St, Springfield, US', true)).toBe('US');
  });
});
