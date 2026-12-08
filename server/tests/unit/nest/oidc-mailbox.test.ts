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

  it.each([
    ['john.doe@example.test', 'John.Doe@EXAMPLE.test', true],
    ['john.doe@example.test', 'john.doe@other.test', false],
    ['john.doe@example.test', 'jane.doe@example.test', false],
  ] as const)('ignoring the case of the local part compares %s with %s', (stored, claimed, expected) => {
    expect(sameMailbox(stored, claimed, true)).toBe(expected);
  });
});
