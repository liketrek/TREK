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
