/**
 * The address of one asset of a connected photo library, as the picker shows it.
 *
 * Synology answers its smallest rendition (240 px) when the request names no
 * size, and the picker's tiles drew blurry with it (#2874), so a thumbnail asks
 * for 'm'. Immich has a single thumbnail size on this route and takes none. A
 * shared album's passphrase goes along, as the server needs it to reach the asset.
 */
export function providerAssetUrl(
  provider: string,
  assetId: string,
  userId: number,
  kind: 'thumbnail' | 'original',
  passphrase?: string | null
): string {
  const query: string[] = [];
  if (provider === 'synologyphotos' && kind === 'thumbnail') query.push('size=m');
  if (passphrase) query.push(`passphrase=${encodeURIComponent(passphrase)}`);
  const search = query.length > 0 ? `?${query.join('&')}` : '';
  return `/api/integrations/memories/${provider}/assets/0/${assetId}/${userId}/${kind}${search}`;
}
