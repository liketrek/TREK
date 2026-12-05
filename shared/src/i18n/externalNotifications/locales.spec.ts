import { SUPPORTED_LANGUAGE_CODES } from '../languages';
import { EMAIL_I18N, EVENT_TEXTS, JOURNEY_SUBSCRIPTION_I18N } from './index';

import { describe, expect, it } from 'vitest';

describe('notification locales', () => {
  it('cover every language the app ships, so no user gets English mail by omission', () => {
    expect(Object.keys(EMAIL_I18N).sort()).toEqual([...SUPPORTED_LANGUAGE_CODES].sort());
    expect(Object.keys(EVENT_TEXTS).sort()).toEqual([...SUPPORTED_LANGUAGE_CODES].sort());
    expect(EMAIL_I18N.ca?.manage).toBe('Gestiona les preferències');
  });

  it('count texts take the form the number asks for, not "photo(s)"', () => {
    const en = EVENT_TEXTS.en;
    const shared = (count: string) => en?.photos_shared?.({ actor: 'Ana', trip: 'Lisboa', count });
    expect(shared('1')).toEqual({ title: '1 photo shared', body: 'Ana shared 1 photo in "Lisboa".' });
    expect(shared('3')).toEqual({ title: '3 photos shared', body: 'Ana shared 3 photos in "Lisboa".' });
    const failure = (suppressed: string) =>
      en?.replica_failure?.({ backend: 's3', op: 'put', key: 'k', error: 'timeout', suppressed }).body;
    expect(failure('0')).not.toContain('suppressed');
    expect(failure('1')).toContain(' 1 more failure was suppressed');
    expect(failure('4')).toContain(' 4 more failures were suppressed');
  });

  it('the mails to a follower of a journey link exist in every language and name the journey (#1669)', () => {
    expect(Object.keys(JOURNEY_SUBSCRIPTION_I18N).sort()).toEqual([...SUPPORTED_LANGUAGE_CODES].sort());
    for (const [lang, strings] of Object.entries(JOURNEY_SUBSCRIPTION_I18N)) {
      for (const key of ['confirmSubject', 'confirmBody', 'digestSubject', 'digestIntro'] as const) {
        expect(strings[key], `${lang}.${key}`).toContain('{journey}');
      }
      for (const value of Object.values(strings)) expect(value.trim().length, lang).toBeGreaterThan(0);
    }
  });

  it('a comment and a new entry have their texts in every language', () => {
    for (const [lang, texts] of Object.entries(EVENT_TEXTS)) {
      const comment = texts.journey_comment({ actor: 'Ana', entry: 'Alfama', journey: 'Lisboa', journeyId: '1' });
      expect(comment.body, lang).toContain('Ana');
      expect(comment.body, lang).toContain('Alfama');
      expect(texts.journey_entry_published({ journey: 'Lisboa', journeyId: '1' }).body, lang).toContain('Lisboa');
    }
  });
});
