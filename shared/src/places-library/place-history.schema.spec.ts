import {
  PLACE_HISTORY_FIELDS,
  PLACE_HISTORY_PAGE_MAX,
  placeHistoryEntrySchema,
  placeHistoryPageResponseSchema,
  placeHistoryQuerySchema,
  placeHistoryRequestSchema,
} from './place-history.schema';

import { describe, expect, it } from 'vitest';

describe('placeHistoryQuerySchema', () => {
  it('PHIST-S-001: reads a cursor and a limit from a query string', () => {
    expect(placeHistoryQuerySchema.parse({ cursor: '42', limit: '10' })).toEqual({ cursor: '42', limit: 10 });
    expect(placeHistoryQuerySchema.parse({})).toEqual({});
  });

  it('PHIST-S-002: refuses a cursor that is no next_cursor, a limit out of range and unknown keys', () => {
    expect(placeHistoryQuerySchema.safeParse({ cursor: '0' }).success).toBe(false);
    expect(placeHistoryQuerySchema.safeParse({ cursor: 'abc' }).success).toBe(false);
    expect(placeHistoryQuerySchema.safeParse({ cursor: '0x5' }).success).toBe(false);
    expect(placeHistoryQuerySchema.safeParse({ limit: '0' }).success).toBe(false);
    expect(placeHistoryQuerySchema.safeParse({ limit: String(PLACE_HISTORY_PAGE_MAX + 1) }).success).toBe(false);
    expect(placeHistoryQuerySchema.safeParse({ sort: 'name' }).success).toBe(false);
  });
});

describe('placeHistoryRequestSchema', () => {
  it('PHIST-S-003: names an entry by one of its origins, with the page fields', () => {
    expect(placeHistoryRequestSchema.parse({ kind: 'list', id: 3, limit: 5 })).toEqual({
      kind: 'list',
      id: 3,
      limit: 5,
    });
    expect(placeHistoryRequestSchema.safeParse({ kind: 'own', id: 3 }).success).toBe(false);
    expect(placeHistoryRequestSchema.safeParse({ kind: 'trip' }).success).toBe(false);
  });
});

describe('placeHistoryPageResponseSchema', () => {
  const entry = {
    id: 7,
    origin: { kind: 'trip', trip_id: 1, trip_title: 'Rome', place_id: 9 },
    field: 'address',
    old_value: null,
    new_value: 'Via Roma 1',
    editor: { id: 2, username: 'anna', avatar_url: null },
    automatic: false,
    changed_at: '2026-11-29 10:00:00',
  };

  it('PHIST-S-004: describes a page of changes of both origin kinds', () => {
    const list = {
      ...entry,
      id: 6,
      origin: { kind: 'list', collection_id: 4, collection_name: 'Ideas', collection_place_id: 11 },
      field: 'status',
      editor: null,
      automatic: true,
    };
    expect(placeHistoryPageResponseSchema.parse({ entries: [entry, list], next_cursor: '6' }).entries).toHaveLength(2);
  });

  it('PHIST-S-005: knows only the fields the history follows', () => {
    expect(PLACE_HISTORY_FIELDS).toContain('position');
    expect(placeHistoryEntrySchema.safeParse({ ...entry, field: 'price' }).success).toBe(false);
  });
});
