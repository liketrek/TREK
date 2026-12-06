import type { VisitStatus } from '@trek/shared';

export interface AtlasRegionRow {
  code: string;
  name: string;
  placeCount: number;
  status: VisitStatus;
  manuallyMarked?: boolean;
  placeStatus?: VisitStatus;
}

/** State the client needs when a mark is removed while offline. */
export function atlasCountryOfflineState(
  include: boolean,
  source: string | undefined,
  placeStatus: VisitStatus | null,
) {
  return include ? { offline: { directMark: source !== undefined && source !== 'region', placeStatus } } : {};
}
