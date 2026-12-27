import { afterEach, describe, expect, it } from 'vitest';
import { isMeteredConnection } from './meteredConnection';

const connect = (connection: object | undefined) =>
  Object.defineProperty(navigator, 'connection', { value: connection, configurable: true });

afterEach(() => {
  Reflect.deleteProperty(navigator, 'connection');
});

describe('isMeteredConnection', () => {
  it('FE-SYNC-METERED-001: is true on mobile data and with data saving on', () => {
    connect({ type: 'cellular' });
    expect(isMeteredConnection()).toBe(true);
    connect({ type: 'wifi', saveData: true });
    expect(isMeteredConnection()).toBe(true);
  });

  it('FE-SYNC-METERED-002: is false on other networks and where the browser cannot tell', () => {
    connect({ type: 'wifi', saveData: false });
    expect(isMeteredConnection()).toBe(false);
    connect({ effectiveType: '3g' });
    expect(isMeteredConnection()).toBe(false);
    Reflect.deleteProperty(navigator, 'connection');
    expect(isMeteredConnection()).toBe(false);
  });
});
