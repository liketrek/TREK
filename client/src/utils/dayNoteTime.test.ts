import { describe, expect, it } from 'vitest';
import { splitNoteTime, writeNoteTime } from './dayNoteTime';

describe('splitNoteTime', () => {
  it('reads a start time alone, before a line break or before the text', () => {
    expect(splitNoteTime('12:00')).toEqual({ time: '12:00', detail: '' });
    expect(splitNoteTime('9:30\n- Lunch')).toEqual({ time: '09:30', detail: '- Lunch' });
    expect(splitNoteTime('09:00 Museum')).toEqual({ time: '09:00', detail: 'Museum' });
    expect(splitNoteTime('09:00 Hotel')).toEqual({ time: '09:00', detail: 'Hotel' });
  });

  it('leaves a note that starts with a length untimed and as written', () => {
    for (const raw of [
      '1:30 h Wanderung',
      '1:30h',
      '2:00 hrs drive',
      '0:45 min walk',
      '1:15 Std. Fahrt',
      '0:20 Minuten',
    ]) {
      expect(splitNoteTime(raw)).toEqual({ time: null, detail: raw });
    }
  });

  it('keeps a time saved by the editor even when the detail starts like a unit', () => {
    for (const detail of ['H&M shopping', 'Min Jiang dinner', 'h: meet at lobby', 'Std. Pause']) {
      expect(splitNoteTime(writeNoteTime('09:00', detail))).toEqual({ time: '09:00', detail });
    }
  });

  it('reads a clock time written with h as a start time', () => {
    expect(splitNoteTime('20:00 h Dinner')).toEqual({ time: '20:00', detail: 'h Dinner' });
    expect(splitNoteTime('19:30 h Abendessen').time).toBe('19:30');
  });
});
