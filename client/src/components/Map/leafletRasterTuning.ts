import { OPENFREEMAP_HOST } from '@trek/shared';
import L from 'leaflet';

import { templateHost } from '../../utils/tileUrl';

export function rasterUpdatesWhenIdle(template: string, mobile = L.Browser?.mobile ?? true): boolean {
  const host = templateHost(template);
  return mobile || (host !== 'tile.openstreetmap.de' && host !== OPENFREEMAP_HOST);
}
