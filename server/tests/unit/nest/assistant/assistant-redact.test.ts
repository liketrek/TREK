/**
 * What tool answers carry to the provider: no contact details or booking
 * codes, no bulky pictures or geometry, the trip summary projected to the
 * plan, and anything too large cut down along its structure, never through
 * the middle of the JSON.
 */
import { fitToSize, toolOutputForProvider } from '../../../../src/nest/assistant/assistant-output';
import { redactForProvider } from '../../../../src/nest/assistant/assistant-redact';

import { describe, expect, it } from 'vitest';

describe('redactForProvider', () => {
  it('ASTRED-001: hides contact details and booking codes, drops pictures and geometry', () => {
    expect(
      redactForProvider({
        place: {
          name: 'Hotel',
          phone: '+81 75 000',
          email: 'desk@hotel.example',
          image_url: 'data:image/png;base64,AAAA',
          route_geometry: '[[1,2]]',
          notes: 'Write to anna@example.test before noon',
        },
        reservations: [{ confirmation_number: 'ABC123', title: 'Dinner' }, { confirmation_number: null }],
      }),
    ).toEqual({
      place: { name: 'Hotel', phone: '[hidden]', email: '[hidden]', notes: 'Write to [hidden] before noon' },
      reservations: [{ confirmation_number: '[hidden]', title: 'Dinner' }, { confirmation_number: null }],
    });
  });

  it('ASTRED-003: masks an address inside a long run of address characters, and reads a run without one quickly', () => {
    expect(redactForProvider('x'.repeat(50) + '.y@mail.example.test!')).toBe('[hidden]!');
    const started = Date.now();
    redactForProvider('a'.repeat(100000));
    redactForProvider('a@'.repeat(50000));
    expect(Date.now() - started).toBeLessThan(2000);
  });

  it("ASTRED-002: drops a booked place's picture and the trip's cover, wherever they sit", () => {
    expect(
      redactForProvider({
        reservations: [{ title: 'Ryokan', place_image: '/uploads/places/ryokan.jpg' }],
        trip: { title: 'Kyoto', trip_cover: '/uploads/covers/kyoto.jpg' },
      }),
    ).toEqual({ reservations: [{ title: 'Ryokan' }], trip: { title: 'Kyoto' } });
  });
});

describe('fitToSize', () => {
  it('ASTRED-010: leaves what fits alone', () => {
    const value = { places: [{ id: 1 }] };
    expect(fitToSize(value, 100)).toBe(value);
  });

  it('ASTRED-011: cuts arrays and long strings, says so, and stays valid JSON', () => {
    const value = {
      places: Array.from({ length: 500 }, (_, i) => ({ id: i, name: `Place ${i}`, about: 'x'.repeat(6000) })),
    };
    const fitted = fitToSize(value, 12_000) as { places: Array<{ about: string }>; truncated: boolean };
    expect(fitted.truncated).toBe(true);
    expect(fitted.places.length).toBeLessThan(500);
    // A string stops at 4 000 characters and an ellipsis.
    expect(fitted.places[0].about.length).toBe(4001);
    expect(JSON.stringify(fitted).length).toBeLessThanOrEqual(12_000);
  });

  it('ASTRED-012: an array at the top is wrapped, and what never fits says to ask for less', () => {
    expect(
      fitToSize(
        Array.from({ length: 100 }, (_, i) => i),
        160,
      ),
    ).toEqual({
      items: Array.from({ length: 12 }, (_, i) => i),
      truncated: true,
      note: 'Lists cut to their first 12 entries. Narrow the request (a search or a filter) to read the rest.',
    });
    expect(fitToSize({ blob: 'y'.repeat(5000) }, 50)).toEqual({
      truncated: true,
      note: 'The answer was too large. Ask for less at once.',
    });
  });

  it('ASTRED-013: a long list keeps as many entries as fit, and says how many that is', () => {
    const value = {
      places: Array.from({ length: 120 }, (_, i) => ({ id: i, name: `Place ${i}`, about: 'x'.repeat(380) })),
    };
    const fitted = fitToSize(value, 40_000) as { places: unknown[]; truncated: boolean; note: string };
    // Not stepped down to fifty: one more entry would not fit.
    expect(fitted.places.length).toBeGreaterThan(90);
    expect(JSON.stringify(fitted).length).toBeLessThanOrEqual(40_000);
    expect(fitToSize({ ...value, places: value.places.slice(0, fitted.places.length + 1) }, 40_000)).toHaveProperty(
      'truncated',
      true,
    );
    expect(fitted.note).toContain(`first ${fitted.places.length} entries`);
  });
});

describe('toolOutputForProvider', () => {
  it('ASTRED-020: the trip summary keeps the plan and leaves out members contacts, budget and shared notes', () => {
    const output = toolOutputForProvider('get_trip_summary', {
      trip: { id: 1, title: 'Kyoto', feed_token: 'secret', cover_image: '/uploads/c.jpg' },
      members: {
        owner: { id: 7, username: 'mia', email: 'mia@example.test' },
        collaborators: [{ id: 8, username: 'jon', email: 'j@x.test' }],
      },
      days: [
        {
          id: 31,
          date: '2026-06-11',
          assignments: [
            {
              id: 301,
              place_id: 12,
              place: { name: 'Market', image_url: 'data:image/png;base64,AA', lat: 1 },
              participants: [{ id: 7 }],
            },
          ],
          notes: [{ id: 41, text: 'Pass' }],
        },
      ],
      reservations: [{ id: 5, title: 'Dinner', confirmation_number: 'ABC', metadata: '{"price":"40"}' }],
      packing: { items: [{ id: 51, name: 'Umbrella', owner_id: 7 }], total: 1 },
      budget: { items: [{ id: 1, total_price: 30 }] },
      collab_notes: [{ id: 2, content: 'private' }],
      todos: [{ id: 61, name: 'Book', reminded_at: 'x' }],
      pollCount: 2,
    });
    expect(output).toEqual({
      trip: { id: 1, title: 'Kyoto' },
      members: [
        { id: 7, username: 'mia' },
        { id: 8, username: 'jon' },
      ],
      days: [
        {
          id: 31,
          date: '2026-06-11',
          assignments: [{ id: 301, place_id: 12, place: { name: 'Market', lat: 1 } }],
          notes: [{ id: 41, text: 'Pass' }],
        },
      ],
      accommodations: [],
      reservations: [{ id: 5, title: 'Dinner' }],
      packing: [{ id: 51, name: 'Umbrella' }],
      todos: [{ id: 61, name: 'Book' }],
    });
  });

  it('ASTRED-022: the place list keeps what the model plans and checks with, and how many places there are', () => {
    const output = toolOutputForProvider('list_places', {
      places: [
        {
          id: 1,
          trip_id: 3,
          name: 'Kinkaku-ji',
          description: null,
          lat: 35.04,
          lng: 135.73,
          address: '',
          category_id: 4,
          category: { id: 4, name: 'Temple', color: '#000000', icon: 'landmark' },
          tags: [{ id: 9, name: 'must see', color: '#ffffff' }],
          ratings: [{ user_id: 7, rating: 5 }],
          rating_avg: 5,
          rating_count: 1,
          opening_hours: '[{"closed":false,"open":"09:00","close":"17:00"}]',
          notes: 'Go early',
          google_ftid: '0x6001',
          route_color: '#ff0000',
          fill_percent: null,
          image_url: 'data:image/png;base64,AA',
          phone: '+81 75',
          created_at: '2026-11-01 10:00:00',
          updated_at: '2026-11-02 10:00:00',
        },
      ],
    });
    expect(output).toEqual({
      count: 1,
      places: [
        {
          id: 1,
          name: 'Kinkaku-ji',
          lat: 35.04,
          lng: 135.73,
          category_id: 4,
          category: 'Temple',
          tags: ['must see'],
          rating_avg: 5,
          rating_count: 1,
          opening_hours: '[{"closed":false,"open":"09:00","close":"17:00"}]',
          notes: 'Go early',
        },
      ],
    });
  });

  it('ASTRED-021: other tools are only redacted and fitted', () => {
    expect(toolOutputForProvider('search_place', { places: [{ name: 'A', phone: '1' }] })).toEqual({
      places: [{ name: 'A', phone: '[hidden]' }],
    });
    expect(toolOutputForProvider('list_places', 'Trip not found or access denied.')).toBe(
      'Trip not found or access denied.',
    );
  });
});
