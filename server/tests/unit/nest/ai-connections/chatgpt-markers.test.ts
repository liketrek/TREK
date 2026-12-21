/**
 * The inline references of a ChatGPT plan's answer (#3442): a citation says
 * nothing in the text, an entity reads as its name, a span split between
 * deltas waits for its end, and one that never closes goes out without its marks.
 */
import { ChatgptMarkerFilter } from '../../../../src/nest/ai-connections/providers/chatgpt-markers';

import { describe, expect, it } from 'vitest';

const streamed = (...deltas: string[]) => {
  const filter = new ChatgptMarkerFilter();
  const out = deltas.map((delta) => filter.push(delta));
  return { out, rest: filter.flush() };
};

describe('ChatgptMarkerFilter', () => {
  it('CGMK-001: a citation goes, an entity reads as its name, other text stays as written', () => {
    const { out, rest } = streamed(
      'A tour citeturn0search5turn0search7 at entity["place","Belém Tower","Lisbon"] ',
      'and navlistNewsturn0news1more.',
    );
    expect(out).toEqual(['A tour  at Belém Tower ', 'and more.']);
    expect(rest).toBe('');
  });

  it('CGMK-002: a span split between deltas is held back until it closes', () => {
    const { out, rest } = streamed('Go ci', 'teturn1', 'search2now');
    expect(out).toEqual(['Go ', '', 'now']);
    expect(rest).toBe('');
  });

  it('CGMK-003: a span that never closes, a stray mark and a broken entity leave no mark behind', () => {
    expect(streamed('End citeturn3')).toEqual({ out: ['End '], rest: '' });
    expect(streamed('End  of the line').rest).toBe(' of the line');
    expect(streamed('abc').out).toEqual(['abc']);
    expect(streamed('xentity[not jsony').out).toEqual(['xy']);
    const long = `${'z'.repeat(2100)}`;
    expect(streamed(long).out).toEqual(['z'.repeat(2100)]);
  });
});
