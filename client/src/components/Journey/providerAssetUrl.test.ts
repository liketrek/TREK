// FE-JRN-ASSETURL-001 to FE-JRN-ASSETURL-003
import { describe, expect, it } from 'vitest';
import { providerAssetUrl } from './providerAssetUrl';

describe('providerAssetUrl', () => {
  it('FE-JRN-ASSETURL-001: a Synology thumbnail names the medium size, so the picker tile is sharp', () => {
    expect(providerAssetUrl('synologyphotos', '101_ck', 7, 'thumbnail')).toBe(
      '/api/integrations/memories/synologyphotos/assets/0/101_ck/7/thumbnail?size=m'
    );
  });

  it('FE-JRN-ASSETURL-002: an Immich thumbnail and any original name no size', () => {
    expect(providerAssetUrl('immich', 'a1', 7, 'thumbnail')).toBe(
      '/api/integrations/memories/immich/assets/0/a1/7/thumbnail'
    );
    expect(providerAssetUrl('synologyphotos', '101_ck', 7, 'original')).toBe(
      '/api/integrations/memories/synologyphotos/assets/0/101_ck/7/original'
    );
  });

  it('FE-JRN-ASSETURL-003: a shared album passes its passphrase along, encoded', () => {
    const src = providerAssetUrl('synologyphotos', '101_ck', 7, 'thumbnail', 'a b&c');
    expect(src).toContain('passphrase=a%20b%26c');
    const url = new URL(src, 'http://x');
    expect(url.searchParams.get('passphrase')).toBe('a b&c');
    expect(url.searchParams.get('size')).toBe('m');
    expect(providerAssetUrl('immich', 'a1', 7, 'original', null)).not.toContain('?');
  });
});
