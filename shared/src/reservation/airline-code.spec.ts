import { storedAirlineCode } from './airline-code';

import { describe, expect, it } from 'vitest';

describe('storedAirlineCode', () => {
  const chain = {
    airline: 'LATAM Brasil',
    airline_code: 'TAM',
    legs: [{ airline: 'LATAM Brasil' }, { airline: 'LATAM Chile', airline_code: 'LAN' }, null, 'broken'],
  };

  it('finds the code on the leg or on the booking that names the airline', () => {
    expect(storedAirlineCode(chain, 'LATAM Chile')).toBe('LAN');
    expect(storedAirlineCode(chain, 'LATAM Brasil')).toBe('TAM');
  });

  it('prefers the leg asked for over another one of the same name', () => {
    const own = { airline: 'LATAM Chile', airline_code: 'LPE' };
    expect(storedAirlineCode(chain, 'LATAM Chile', own)).toBe('LPE');
    expect(storedAirlineCode(chain, 'LATAM Brasil', own)).toBe('TAM');
  });

  it('has none for another airline, no airline or no code', () => {
    expect(storedAirlineCode(chain, 'Lufthansa')).toBeNull();
    expect(storedAirlineCode(chain, null)).toBeNull();
    expect(storedAirlineCode({ airline: 'Lufthansa', airline_code: ' ' }, 'Lufthansa')).toBeNull();
    expect(storedAirlineCode(null, 'Lufthansa')).toBeNull();
  });
});
