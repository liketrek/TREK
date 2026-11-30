import { describe, expect, it } from 'vitest';

import { mapDeviceTier } from './deviceTier';

const chromium = { userAgent: 'AppleWebKit/537.36 Chrome/132.0', hardwareConcurrency: 8, deviceMemory: 8 };

describe('mapDeviceTier', () => {
  it('uses the full tier on capable Chromium and desktop Firefox', () => {
    expect(mapDeviceTier(chromium, false, true)).toBe('full');
    expect(mapDeviceTier({ userAgent: 'Firefox/135.0', hardwareConcurrency: 8 }, false, true)).toBe('full');
  });

  it('uses the lite tier on a WebView, WebKit, constrained devices and data saver', () => {
    expect(mapDeviceTier(chromium, true, true)).toBe('lite');
    expect(mapDeviceTier({ ...chromium, userAgent: 'AppleWebKit/605.1 Safari/605.1' }, false, true)).toBe('lite');
    expect(mapDeviceTier({ ...chromium, deviceMemory: 4 }, false, true)).toBe('lite');
    expect(mapDeviceTier({ ...chromium, hardwareConcurrency: 4 }, false, true)).toBe('lite');
    expect(mapDeviceTier({ ...chromium, connection: { saveData: true } }, false, true)).toBe('lite');
  });
});
