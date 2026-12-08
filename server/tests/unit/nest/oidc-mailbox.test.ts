import { sameMailbox } from '../../../src/nest/oidc/oidc-mailbox';

import { describe, expect, it } from 'vitest';

describe('sameMailbox', () => {
  it.each([
    ['Team@example.test', 'Team@example.test', true],
    ['Team@example.test', 'Team@EXAMPLE.TEST', true],
    ['Team@example.test', 'team@example.test', false],
    ['Team@example.test', 'Team@other.test', false],
    ['"team@work"@example.test', '"team@work"@EXAMPLE.TEST', true],
    ['', 'Team@example.test', false],
    ['Team@example.test', '', false],
    ['Team@', 'Team@example.test', false],
    ['Team@example.test', 'Team@', false],
  ] as const)('compares %s with %s', (stored, claimed, expected) => {
    expect(sameMailbox(stored, claimed)).toBe(expected);
  });
});
