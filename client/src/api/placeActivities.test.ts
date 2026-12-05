// FE-API-PLACE-ACTIVITIES-001
//
// PLC-18: each method pins its verb, its path and its body.
import { http, HttpResponse } from 'msw';
import { beforeEach, describe, expect, it } from 'vitest';
import { server } from '../../tests/helpers/msw/server';
import { placeActivitiesApi } from './placeActivities';

const activities = { activities: [], can_link: true };
const candidates = { candidates: [] };
const entry = { activities: [], sources: [] };
let calls: Array<[string, string, unknown]> = [];

beforeEach(() => {
  calls = [];
});

function record(data: object) {
  return async ({ request }: { request: Request }) => {
    const text = request.method === 'POST' ? await request.text() : '';
    calls.push([request.method, new URL(request.url).pathname, text ? JSON.parse(text) : null]);
    return HttpResponse.json(data);
  };
}

describe('placeActivitiesApi', () => {
  it('FE-API-PLACE-ACTIVITIES-001: reads, links and unlinks the activities of trip places, saved places and entries', async () => {
    server.use(
      http.get('/api/trips/4/places/7/activities', record(activities)),
      http.get('/api/trips/4/places/7/activities/candidates', record(candidates)),
      http.post('/api/trips/4/places/7/activities', record(activities)),
      http.delete('/api/trips/4/places/7/activities/reservations/9', record(activities)),
      http.delete('/api/trips/4/places/7/activities/tours/11', record(activities)),
      http.get('/api/addons/collections/places/8/activities', record(activities)),
      http.get('/api/addons/collections/places/8/activities/candidates', record(candidates)),
      http.post('/api/addons/collections/places/8/activities', record(activities)),
      http.delete('/api/addons/collections/places/8/activities/tours/5', record(activities)),
      http.get('/api/addons/collections/library/places/list/8/activities', record(entry))
    );
    expect(await placeActivitiesApi.tripPlace(4, 7)).toEqual(activities);
    expect(await placeActivitiesApi.tripCandidates(4, 7)).toEqual(candidates);
    expect(await placeActivitiesApi.linkTrip(4, 7, { reservation_id: 9 })).toEqual(activities);
    expect(await placeActivitiesApi.unlinkTripBooking(4, 7, 9)).toEqual(activities);
    expect(await placeActivitiesApi.unlinkTripTour(4, 7, 11)).toEqual(activities);
    expect(await placeActivitiesApi.savedPlace(8)).toEqual(activities);
    expect(await placeActivitiesApi.savedCandidates(8)).toEqual(candidates);
    expect(await placeActivitiesApi.linkSaved(8, 5)).toEqual(activities);
    expect(await placeActivitiesApi.unlinkSaved(8, 5)).toEqual(activities);
    expect(await placeActivitiesApi.libraryEntry('list', 8)).toEqual(entry);
    expect(calls).toEqual([
      ['GET', '/api/trips/4/places/7/activities', null],
      ['GET', '/api/trips/4/places/7/activities/candidates', null],
      ['POST', '/api/trips/4/places/7/activities', { reservation_id: 9 }],
      ['DELETE', '/api/trips/4/places/7/activities/reservations/9', null],
      ['DELETE', '/api/trips/4/places/7/activities/tours/11', null],
      ['GET', '/api/addons/collections/places/8/activities', null],
      ['GET', '/api/addons/collections/places/8/activities/candidates', null],
      ['POST', '/api/addons/collections/places/8/activities', { collection_tour_id: 5 }],
      ['DELETE', '/api/addons/collections/places/8/activities/tours/5', null],
      ['GET', '/api/addons/collections/library/places/list/8/activities', null],
    ]);
  });
});
