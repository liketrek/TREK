import { http, HttpResponse } from 'msw';

/**
 * The finer country outlines a regional book map asks for
 * (src/components/Studio/countryDetail.ts), answered as missing, so a map in a
 * test draws its coarse outline as it does when a file cannot be fetched. A
 * test about the finer outline overrides this with server.use().
 */
export const countryDetailHandlers = [http.get('/country-detail/:file', () => new HttpResponse(null, { status: 404 }))];
