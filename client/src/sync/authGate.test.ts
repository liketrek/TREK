import { afterEach, describe, expect, it } from 'vitest';

import { setSessionAccount, trackAccountRequest } from './authGate';

afterEach(() => setSessionAccount(null));

describe('account request lifetime', () => {
  it('keeps requests current when the same account is refreshed', () => {
    setSessionAccount(1);
    const isCurrent = trackAccountRequest();

    setSessionAccount(1);

    expect(isCurrent()).toBe(true);
  });

  it('ends work at sign-out even if the same account signs back in', () => {
    setSessionAccount(1);
    const isCurrent = trackAccountRequest();

    setSessionAccount(null);
    expect(isCurrent()).toBe(false);

    setSessionAccount(1);
    expect(isCurrent()).toBe(false);
    expect(trackAccountRequest()()).toBe(true);
  });
});
