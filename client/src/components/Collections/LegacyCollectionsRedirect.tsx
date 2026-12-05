import { Navigate, useLocation } from 'react-router';
import { PLACES_ROOT, placesPathForLegacy } from '../../utils/placesRoutes';

/** An old /collections link (a bookmark, a notification, an assistant card) lands in Places (PLC-07). */
export default function LegacyCollectionsRedirect() {
  const { pathname, search } = useLocation();
  return <Navigate to={placesPathForLegacy(pathname, search) ?? PLACES_ROOT} replace />;
}
