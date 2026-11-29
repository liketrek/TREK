import { PlaceImportService } from '../../src/nest/place-import/place-import.service';
import { CollectionGpxProvider } from '../../src/nest/place-import/providers/collection-gpx.provider';
import { CollectionKmlProvider } from '../../src/nest/place-import/providers/collection-kml.provider';
import { GoogleDirectionsProvider } from '../../src/nest/place-import/providers/google-directions.provider';
import { GoogleListProvider } from '../../src/nest/place-import/providers/google-list.provider';
import { GoogleMapsShortLinkProvider } from '../../src/nest/place-import/providers/google-maps-short-link.provider';
import { GpxProvider } from '../../src/nest/place-import/providers/gpx.provider';
import { KmlProvider } from '../../src/nest/place-import/providers/kml.provider';
import { NaverListProvider } from '../../src/nest/place-import/providers/naver-list.provider';

/**
 * PlaceImportService built by hand the way PlaceImportModule wires it: real
 * providers over the global fetch a test stubs.
 */
export function buildPlaceImportService(): PlaceImportService {
  const kml = new KmlProvider();
  return new PlaceImportService(
    new GpxProvider(),
    new CollectionGpxProvider(),
    kml,
    new CollectionKmlProvider(kml),
    new GoogleListProvider(),
    new GoogleDirectionsProvider(),
    new NaverListProvider(),
    new GoogleMapsShortLinkProvider(),
  );
}
