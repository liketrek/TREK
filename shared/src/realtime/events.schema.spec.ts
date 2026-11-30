import {
  TREK_WS_EVENTS,
  TREK_WS_EVENT_NAMES,
  TREK_WS_TRIP_EVENT_NAMES,
  TREK_WS_USER_EVENT_NAMES,
  type TrekWsEventName,
} from './events.schema';

import { describe, it, expect } from 'vitest';

/**
 * One representative wire payload per event, transcribed from the emitting
 * server call sites. The completeness guard below fails the moment a registry
 * event has no fixture (or a fixture goes stale), i18n-parity style — so the
 * fixture map cannot silently shrink relative to the registry.
 */
const FIXTURES: Record<TrekWsEventName, Record<string, unknown>> = {
  'roadtripPreferences:changed': { preferences: { roadtrip_day_start: '08:00' } },
  'tripAddons:changed': {
    addons: [{ id: 'budget', name: 'Costs', icon: 'Wallet', enabled: false, instanceEnabled: true, overridden: true }],
  },
  'place:created': { place: { id: 3, name: 'Louvre' } },
  'place:updated': { place: { id: 3, name: 'Louvre' } },
  'place:deleted': { placeId: 3 },
  'tripTags:changed': {},
  'tripCollections:changed': {},
  'placeActivities:changed': { placeId: 3 },
  'tours:changed': { placeIds: [3] },
  'tours:visits': { assignmentId: 9, visits: [{ assignment_id: 9, station_key: 'abcdef', status: 'visited' }] },
  'assignment:created': { assignment: { id: 9, day_id: 2 } },
  'assignment:updated': { assignment: { id: 9, day_id: 2 } },
  'assignment:deleted': { assignmentId: 9, dayId: 2 },
  'assignment:moved': { assignment: { id: 9, day_id: 4 }, oldDayId: 2, newDayId: 4 },
  'assignment:reordered': { dayId: 2, orderedIds: [3, 1, 2] },
  'assignment:participants': { assignmentId: 9, participants: [{ user_id: 1 }] },
  'day:created': { day: { id: 2, date: '2026-06-11' } },
  'day:updated': { day: { id: 2, date: '2026-06-11' } },
  'day:deleted': { dayId: 2 },
  'day:reordered': { orderedIds: [2, 1] },
  'roadtripVia:changed': { dayId: 2, vias: [{ id: 9, lat: 53.5, lng: 9.9 }] },
  'roadtripTrack:changed': { dayId: 2, track: null },
  'roadtripBoundary:changed': {
    boundaries: [{ day_number: 1, from_assignment_id: 9, to_assignment_id: null, fraction: 1 }],
  },
  'dayNote:created': { dayId: 2, note: { id: 5 } },
  'dayNote:updated': { dayId: 2, note: { id: 5 } },
  'dayNote:deleted': { noteId: 5, dayId: 2 },
  'packing:created': { item: { id: 7 } },
  'packing:updated': { item: { id: 7 } },
  'packing:deleted': { itemId: 7 },
  'packing:reordered': { orderedIds: [7, 8] },
  'packing:bag-created': { bag: { id: 1 } },
  'packing:bag-updated': { bag: { id: 1 } },
  'packing:bag-deleted': { bagId: 1 },
  'packing:bag-members-updated': { bagId: 1, members: [{ user_id: 1 }] },
  'packing:assignees': { category: 'clothes', assignees: [1, 2] },
  'packing:template-applied': { items: [{ id: 7 }] },
  'packing:bag-totals': {},
  'todo:created': { item: { id: 4 } },
  'todo:updated': { item: { id: 4 } },
  'todo:deleted': { itemId: 4 },
  'todo:assignees': { category: 'before', assignees: [1] },
  'todo:reordered': { orderedIds: [4, 3] },
  'budget:created': { item: { id: 11 } },
  'budget:updated': { item: { id: 11 } },
  'budget:deleted': { itemId: 11 },
  'budget:reordered': { orderedIds: [11, 12] },
  'budget:members-updated': { itemId: 11, members: [{ user_id: 1 }], persons: 2 },
  'budget:member-paid-updated': { itemId: 11, userId: 1, paid: true },
  'budget:settlement-created': { settlement: { id: 2 } },
  'budget:settlement-updated': { settlement: { id: 2 } },
  'budget:settlement-deleted': { settlementId: 2 },
  'reservation:created': { reservation: { id: 6 } },
  'reservation:updated': { reservation: { id: 6 } },
  'reservation:deleted': { reservationId: 6 },
  'reservation:positions': { positions: [{ id: 6, position: 0 }], day_id: 2 },
  'reservation:travelers-updated': { reservationId: 6, travelers: [{ user_id: 1 }] },
  'flight:live': {
    flights: [
      {
        reservation_id: 6,
        leg_index: 0,
        callsign: 'DLH400',
        flight_number: 'LH 400',
        service_date: '2026-06-11',
        origin: { code: 'FRA', name: 'Frankfurt', lat: 50.03, lng: 8.57, timezone: 'Europe/Berlin' },
        destination: { code: 'JFK', name: 'New York JFK', lat: 40.64, lng: -73.78, timezone: 'America/New_York' },
        phase: 'airborne',
        scheduled_departure: '2026-06-11T11:50:00.000Z',
        scheduled_arrival: '2026-06-11T20:35:00.000Z',
        departed_at: '2026-06-11T12:14:00.000Z',
        landed_at: null,
        estimated_arrival: '2026-06-11T20:51:00.000Z',
        departure_delay_min: 24,
        arrival_delay_min: 16,
        progress: 0.42,
        distance_total_km: 6200,
        distance_remaining_km: 3596,
        position: {
          lat: 55.1,
          lng: -20.4,
          altitude_ft: 37000,
          ground_speed_kt: 470,
          track_deg: 285,
          vertical_rate_fpm: 0,
          on_ground: false,
        },
        aircraft: { registration: 'D-AIXA', type: 'A359' },
        last_seen_at: '2026-06-11T15:40:00.000Z',
        fetched_at: '2026-06-11T15:40:10.000Z',
        stale: false,
        source: 'adsb.lol',
      },
    ],
  },
  'accommodation:created': { accommodation: { id: 8 } },
  'accommodation:updated': { accommodation: { id: 8 } },
  'accommodation:deleted': { accommodationId: 8 },
  'trip:updated': { trip: { id: 1, name: 'Paris' } },
  'trip:deleted': { id: 1 },
  'member:added': { member: { user_id: 2 } },
  'member:removed': { userId: 2 },
  'member:updated': { member: { id: 2, username: 'Guest Ana' } },
  'trip:journal:changed': {},
  'docsync:changed': { linkId: 4, pulled: 2, pushed: 1 },
  'file:created': { file: { id: 13 } },
  'file:updated': { file: { id: 13 } },
  'file:deleted': { fileId: 13 },
  'collab:note:created': { note: { id: 3 } },
  'collab:note:updated': { note: { id: 3 } },
  'collab:note:deleted': { noteId: 3 },
  'collab:link:created': { link: { id: 4, title: 'Ferry', url: 'https://example.com' } },
  'collab:link:updated': { link: { id: 4, title: 'Ferry', url: 'https://example.com' } },
  'collab:link:deleted': { linkId: 4 },
  'collab:poll:created': { poll: { id: 2 } },
  'collab:poll:voted': { poll: { id: 2 } },
  'collab:poll:closed': { poll: { id: 2 } },
  'collab:poll:deleted': { pollId: 2 },
  'collab:message:created': { message: { id: 14 } },
  'collab:message:reacted': { messageId: 14, reactions: { '👍': [1] } },
  'collab:message:deleted': { messageId: 14, username: 'ana' },
  'memories:updated': { userId: 1 },
  'notification:new': { notification: { id: 21, sender_username: 'ana' } },
  'notification:updated': { notification: { id: 21 } },
  'notification:read-all': {},
  'trips:changed': {},
  'settings:updated': { keys: ['temperature_unit', 'dark_mode'] },
  'tags:changed': {},
  'atlas:changed': {},
  'collections:updated': { collectionId: 4 },
  'collections:accepted': { collectionId: 4 },
  'collections:declined': { collectionId: 4 },
  'collections:left': { collectionId: 4 },
  'collections:deleted': { collectionId: 4 },
  'collections:cancelled': { collectionId: 4 },
  'collections:removed': { collectionId: 4 },
  'collections:invite': { from: { id: 1, username: 'ana' }, collectionId: 4 },
  'vacay:update': {},
  'vacay:settings': {},
  'vacay:accepted': {},
  'vacay:declined': {},
  'vacay:cancelled': {},
  'vacay:dissolved': {},
  'vacay:invite': { from: { id: 1, username: 'ana' }, planId: 2 },
  'vacay:share': { from: { id: 1 } },
  'vacay:share-removed': {},
  'vacay:shared-update': {},
  'journey:updated': { journeyId: 3 },
  'journey:deleted': { journeyId: 3 },
  'journey:trip:synced': { journeyId: 3, tripId: 1 },
  'journey:entry:created': { journeyId: 3, entry: { id: 5 } },
  'journey:entry:updated': { journeyId: 3, entry: { id: 5 } },
  'journey:entry:deleted': { journeyId: 3, entryId: 5 },
  'journey:entry:commented': { journeyId: 3, entryId: 5, commentId: 9, change: 'added' },
  'journey:entries:reordered': { journeyId: 3, orderedIds: [5, 4] },
  'journey:book:saved': { journeyId: 7, version: 4, savedBy: 1 },
  'journey:book:peers': {
    journeyId: 7,
    peers: [{ socketId: 3, userId: 2, username: 'ada', avatar: null }],
  },
  'journey:book:cursor': { journeyId: 7, socketId: 3, userId: 2, spreadIndex: 0, x: 105.5, y: 60 },
  'journey:contributor:changed': { journeyId: 3, targetUserId: 2, role: 'editor' },
  'journey:photos:updated': { journeyId: 3 },
  'journey:recording:updated': { journeyId: 3, date: '2026-05-14' },
  'mailInbox:changed': { pending: 3 },
  'mailInbox:settings': {},
  'import:progress': { jobId: 'j1', tripId: 1, status: 'running', done: 1, total: 3, fileName: 'a.pdf' },
  'import:done': { jobId: 'j1', tripId: 1, result: { items: [] } },
  'import:error': { jobId: 'j1', tripId: 1, message: 'boom' },
};

/** Divergent shapes emitted for the same event today (see DRIFT notes in the registry). */
const DRIFT_VARIANTS: Partial<Record<TrekWsEventName, Record<string, unknown>[]>> = {
  'day:reordered': [{ day: { id: 2 } }],
  'budget:reordered': [{ orderedCategories: ['food', 'transport'] }],
  'reservation:created': [{}],
  'reservation:updated': [{}],
  'reservation:positions': [{ positions: [], dayId: 2 }],
  'accommodation:created': [{}],
  'accommodation:updated': [{}],
  'accommodation:deleted': [{}, { id: 8, linkedReservationId: 6 }],
  'journey:entry:updated': [{ journeyId: 3, entryId: 5 }],
  'journey:book:peers': [{ journeyId: 7, peers: [] }],
  // Off the page: the arrow goes, the person stays.
  'journey:book:cursor': [{ journeyId: 7, socketId: 3, userId: 2, spreadIndex: 4, x: null, y: null }],
};

describe('@trek/shared realtime event registry', () => {
  it('WSEVT-REG-001: pins the authoritative inventory counts (84 trip + 44 user = 128)', () => {
    // 67th to 69th trip event: the three collab:link:* a shared link emits.
    // 70th and 71st: the road trip's vias and tracks, which used to be written silently.
    // 74th: docsync:changed, so a sync run that moved documents refreshes the
    // panel without every member polling for it.
    // 76th: trip:journal:changed, so the trip's Journal tab and Settings follow
    // a journal being linked, changed or unlinked.
    // 77th: tours:visits, so the stops of a city walk checked off on one of its
    // days show the same for every member of the trip.
    // 33rd user event: journey:photos:updated, so the gallery re-sorts once the
    // capture times of an import have landed (#1587).
    // 34th: journey:recording:updated, so every map of a journey shows a day's
    // recorded route once somebody took it over (JRN-01).
    // 78th and 79th trip event, 35th to 41st user event: what the broadcast
    // parity work found no event for (todo:reordered, member:updated;
    // notification:read-all, trips:changed, settings:updated, tags:changed,
    // atlas:changed, journey:updated, journey:deleted). Registered first, the
    // writes that send them follow.
    // 42nd and 43rd user event: mailInbox:changed and mailInbox:settings, the
    // inbox of forwarded booking mails and its settings card.
    // 81st trip event: tripTags:changed, so a tag a member adds to the trip,
    // renames or deletes shows the same for everyone on it.
    // 82nd trip event: tripAddons:changed, so a trip addon its owner switches on
    // or off for the trip shows or hides for every member at once.
    // 83rd trip event: tripCollections:changed, so the lists a trip draws on
    // follow a link or unlink for every member, each with their own rights.
    // 84th trip event: placeActivities:changed, so a booking or tour linked to a
    // place of the trip or unlinked shows in its place detail for every member.
    // 44th user event: journey:entry:commented, so a comment under a journal
    // entry shows for everyone on the journey with their own rights (#1702).
    expect(TREK_WS_TRIP_EVENT_NAMES).toHaveLength(84);
    expect(TREK_WS_USER_EVENT_NAMES).toHaveLength(44);
    expect(TREK_WS_EVENT_NAMES).toHaveLength(128);
  });

  it('WSEVT-REG-002: every name is domain:action shaped and outside the reserved plugin: namespace', () => {
    for (const name of TREK_WS_EVENT_NAMES) {
      expect(name).toMatch(/^[a-zA-Z]+(:[a-zA-Z-]+)+$/);
      expect(name.startsWith('plugin:')).toBe(false);
    }
  });

  it('WSEVT-REG-003: trip/user scopes partition the registry', () => {
    const union = new Set<string>([...TREK_WS_TRIP_EVENT_NAMES, ...TREK_WS_USER_EVENT_NAMES]);
    expect(union.size).toBe(TREK_WS_EVENT_NAMES.length);
  });

  it('WSEVT-REG-004: the fixture map covers every registry event (completeness guard)', () => {
    expect(Object.keys(FIXTURES).sort()).toEqual([...TREK_WS_EVENT_NAMES].sort());
  });

  it('WSEVT-REG-005: every event schema parses its representative server payload', () => {
    for (const name of TREK_WS_EVENT_NAMES) {
      const result = TREK_WS_EVENTS[name].payload.safeParse(FIXTURES[name]);
      expect(result.success, `${name} rejected its fixture: ${JSON.stringify(FIXTURES[name])}`).toBe(true);
    }
  });

  it('WSEVT-REG-006: drift unions accept every shape the server emits today', () => {
    for (const [name, variants] of Object.entries(DRIFT_VARIANTS)) {
      for (const variant of variants ?? []) {
        const result = TREK_WS_EVENTS[name as TrekWsEventName].payload.safeParse(variant);
        expect(result.success, `${name} rejected drift variant ${JSON.stringify(variant)}`).toBe(true);
      }
    }
  });

  it('WSEVT-REG-007: payload schemas tolerate the MCP _source marker (strip, not reject)', () => {
    const result = TREK_WS_EVENTS['place:created'].payload.safeParse({
      place: { id: 3 },
      _source: 'mcp',
    });
    expect(result.success).toBe(true);
    const strict = TREK_WS_EVENTS['settings:updated'].payload.safeParse({ keys: ['dark_mode'], _source: 'mcp' });
    expect(strict.success).toBe(true);
  });

  it('WSEVT-REG-008: settings:updated never carries a value, and member:updated no more than who and the name', () => {
    const settings = TREK_WS_EVENTS['settings:updated'].payload;
    expect(settings.safeParse({ keys: ['dark_mode'], values: { dark_mode: 'on' } }).success).toBe(false);
    const member = TREK_WS_EVENTS['member:updated'].payload;
    expect(member.safeParse({ member: { id: 2, username: 'Guest Ana', email: 'ana@example.org' } }).success).toBe(
      false,
    );
  });

  it('WSEVT-REG-009: mailInbox:changed carries a count and nothing negative', () => {
    const changed = TREK_WS_EVENTS['mailInbox:changed'].payload;
    expect(changed.safeParse({ pending: 0 }).success).toBe(true);
    expect(changed.safeParse({ pending: -1 }).success).toBe(false);
    expect(changed.safeParse({ pending: 1.5 }).success).toBe(false);
    expect(changed.safeParse({}).success).toBe(false);
  });
});
