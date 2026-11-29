// FE-COMP-PLACEEXTRAS-001 to FE-COMP-PLACEEXTRAS-009: the words of the history and
// activities sections of All places (PLC-14, PLC-18).
import { describe, expect, it } from 'vitest';

import { activityCandidate, historyEntry, listTour, placeActivity } from '../../../tests/helpers/placeExtras';
import type { TranslationFn } from '../../types';
import { activityLine, historyEditor, historyLine, historyMeta, historyWhen } from './placeExtrasText';

const t: TranslationFn = (k, p) => (p ? `${k}${JSON.stringify(p)}` : k);

describe('historyLine', () => {
  it('FE-COMP-PLACEEXTRAS-001: a text detail shows its old and new value as they were', () => {
    expect(historyLine(historyEntry({ field: 'address', old_value: 'Via A', new_value: 'Via B' }), t)).toEqual({
      field: 'placeHistory.field.address',
      from: 'Via A',
      to: 'Via B',
    });
    expect(historyLine(historyEntry({ old_value: null, new_value: 'Colosseum' }), t)).toEqual({
      field: 'placeHistory.field.name',
      from: null,
      to: 'Colosseum',
    });
  });

  it('FE-COMP-PLACEEXTRAS-002: a picture or opening hours only say that they changed', () => {
    for (const field of ['image', 'opening_hours'] as const) {
      expect(historyLine(historyEntry({ field, old_value: '/a.jpg', new_value: '/b.jpg' }), t)).toEqual({
        field: `placeHistory.field.${field}`,
        from: null,
        to: null,
      });
    }
  });

  it('FE-COMP-PLACEEXTRAS-003: a status reads as the status words, an empty side stays empty', () => {
    expect(historyLine(historyEntry({ field: 'status', old_value: 'want', new_value: 'visited' }), t)).toEqual({
      field: 'placeHistory.field.status',
      from: 'collections.status.want',
      to: 'collections.status.visited',
    });
    expect(historyLine(historyEntry({ field: 'status', old_value: null, new_value: 'idea' }), t).from).toBeNull();
  });
});

describe('historyEditor', () => {
  it('FE-COMP-PLACEEXTRAS-004: names the person, TREK itself, or a former member', () => {
    expect(historyEditor(historyEntry(), t)).toBe('anna');
    expect(historyEditor(historyEntry({ automatic: true }), t)).toBe('placeHistory.automatic');
    expect(historyEditor(historyEntry({ editor: null }), t)).toBe('placeHistory.formerMember');
  });
});

describe('historyWhen', () => {
  it('FE-COMP-PLACEEXTRAS-005: a stored UTC time reads as a short date with the year', () => {
    const when = historyWhen(historyEntry({ changed_at: '2026-12-02 14:30:00' }), 'en-GB');
    expect(when).toMatch(/Dec/);
    expect(when).toMatch(/2026/);
    // An ISO stamp that already names its zone reads the same way.
    expect(historyWhen(historyEntry({ changed_at: '2026-12-02T14:30:00Z' }), 'en-GB')).toBe(when);
  });

  it('FE-COMP-PLACEEXTRAS-006: no time or an unreadable one says nothing', () => {
    expect(historyWhen(historyEntry({ changed_at: null }), 'en-GB')).toBe('');
    expect(historyWhen(historyEntry({ changed_at: 'yesterday' }), 'en-GB')).toBe('');
  });
});

describe('activityLine', () => {
  it('FE-COMP-PLACEEXTRAS-007: a booking names its kind, its trip and its day', () => {
    expect(activityLine(placeActivity({ date: '2026-12-02' }), 'en-GB', t)).toMatch(
      /^placeActivities\.booking, Rome 2026, Wed,? 2 Dec$/
    );
  });

  it('FE-COMP-PLACEEXTRAS-008: without a date the day number stands in, and a list tour names its list', () => {
    expect(activityLine(activityCandidate({ day_number: 3 }), 'en-GB', t)).toBe(
      'placeActivities.booking, Rome 2026, collections.library.day{"day":3}'
    );
    expect(activityLine(listTour(), 'en-GB', t)).toBe('placeActivities.tour, Favourites');
  });

  it('FE-COMP-PLACEEXTRAS-009: an unreadable date falls back to the day number', () => {
    expect(activityLine(placeActivity({ date: 'soon', day_number: 1 }), 'en-GB', t)).toBe(
      'placeActivities.booking, Rome 2026, collections.library.day{"day":1}'
    );
  });
});

describe('historyMeta', () => {
  it('joins where, who and when, and leaves out an unknown time', () => {
    const when = historyWhen(historyEntry({ changed_at: '2026-12-02 14:30:00' }), 'en-GB');
    expect(historyMeta(historyEntry({ changed_at: '2026-12-02 14:30:00' }), t, 'en-GB')).toBe(
      `Rome 2026, anna, ${when}`
    );
    expect(historyMeta(historyEntry({ changed_at: null }), t, 'en-GB')).toBe('Rome 2026, anna');
  });
});
