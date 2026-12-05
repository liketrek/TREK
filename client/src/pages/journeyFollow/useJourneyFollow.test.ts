// FE-JRN-FOLLOW-001 to FE-JRN-FOLLOW-003
//
// #1669: the page a follower's mail link opens posts its token once and says what came of it.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderHook, waitFor } from '../../../tests/helpers/render';
import { followFailureOf, useJourneyFollow } from './useJourneyFollow';

const repo = vi.hoisted(() => ({ confirmSubscription: vi.fn(), unsubscribe: vi.fn() }));
vi.mock('../../repo/journeySocialRepo', () => ({ journeySocialRepo: repo }));

beforeEach(() => {
  repo.confirmSubscription.mockReset();
  repo.unsubscribe.mockReset();
});

describe('useJourneyFollow', () => {
  it('FE-JRN-FOLLOW-001: confirms once and names the journey to open', async () => {
    repo.confirmSubscription.mockResolvedValue({ title: 'Azores', link: 'tok' });
    const { result } = renderHook(() => useJourneyFollow('confirm', 'c-token'));
    expect(result.current).toEqual({ status: 'working' });
    await waitFor(() => expect(result.current).toEqual({ status: 'confirmed', title: 'Azores', link: 'tok' }));
    expect(repo.confirmSubscription).toHaveBeenCalledTimes(1);
    expect(repo.confirmSubscription).toHaveBeenCalledWith('c-token');
  });

  it('FE-JRN-FOLLOW-002: unsubscribes, and a link without a token is invalid without asking', async () => {
    repo.unsubscribe.mockResolvedValue(undefined);
    const { result } = renderHook(() => useJourneyFollow('unsubscribe', 'u-token'));
    await waitFor(() => expect(result.current).toEqual({ status: 'unsubscribed' }));

    const empty = renderHook(() => useJourneyFollow('confirm', null));
    expect(empty.result.current).toEqual({ status: 'invalid' });
    expect(repo.confirmSubscription).not.toHaveBeenCalled();
  });

  it('FE-JRN-FOLLOW-003: an unknown token is invalid, anything else a failure', async () => {
    repo.confirmSubscription.mockRejectedValue({ response: { status: 404 } });
    const { result } = renderHook(() => useJourneyFollow('confirm', 'gone-token'));
    await waitFor(() => expect(result.current).toEqual({ status: 'invalid' }));
    expect(followFailureOf({ response: { status: 400 } })).toEqual({ status: 'invalid' });
    expect(followFailureOf({ response: { status: 500 } })).toEqual({ status: 'failed' });
    expect(followFailureOf(new Error('network'))).toEqual({ status: 'failed' });
  });
});
