import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { expiryDay, expiryIso, useJourneyShareAccess } from './useJourneyShareAccess';
import type { JourneyShareLink } from './useJourneyShareLink';

const mocks = vi.hoisted(() => ({
  toast: { success: vi.fn(), error: vi.fn() },
  useSubscribers: vi.fn(),
  remove: vi.fn(),
}));
vi.mock('../../i18n', () => ({ useTranslation: () => ({ t: (key: string) => key, locale: 'en' }) }));
vi.mock('../shared/Toast', () => ({ useToast: () => mocks.toast }));
vi.mock('./useJourneySubscribers', () => ({ useJourneySubscribers: mocks.useSubscribers }));

const LINK: JourneyShareLink = {
  token: 'abc',
  share_timeline: true,
  share_gallery: true,
  share_map: true,
  has_password: true,
  view_count: 4,
  last_viewed_at: '2026-11-30T12:00:00Z',
  allow_subscriptions: true,
};

beforeEach(() => {
  vi.clearAllMocks();
  mocks.useSubscribers.mockReturnValue({ remove: mocks.remove });
});

describe('owner access settings', () => {
  it('uses the end of the owner’s local day for the share deadline', () => {
    const date = '2026-11-30';
    const expires = expiryIso(date);
    expect(expires).toBe(new Date('2026-11-30T23:59:59').toISOString());
    expect(expiryDay(expires)).toBe(date);
    expect(expiryIso('')).toBeNull();
    expect(expiryIso('invalid')).toBeNull();
    expect(expiryDay(undefined)).toBe('');
    expect(expiryDay('invalid')).toBe('');
  });

  it('keeps the dialog open after a refused password write and closes it after a retry', async () => {
    const write = vi.fn().mockResolvedValueOnce(false).mockResolvedValue(true);
    const { result } = renderHook(() => useJourneyShareAccess(7, LINK, write));
    expect(result.current.hasPassword).toBe(true);
    expect(result.current.views).toBe(4);
    expect(result.current.lastViewed).toBeTruthy();
    expect(mocks.useSubscribers).toHaveBeenCalledWith(7, true);
    act(() => result.current.setPasswordOpen(true));
    await act(async () => expect(await result.current.savePassword('abcd')).toBe(false));
    expect(result.current.passwordOpen).toBe(true);
    await act(async () => expect(await result.current.savePassword('abcde')).toBe(true));
    expect(result.current.passwordOpen).toBe(false);
    expect(mocks.toast.success).toHaveBeenCalledWith('journey.share.passwordSaved');
    await act(async () => result.current.removePassword());
    expect(write).toHaveBeenLastCalledWith({ password: null });
    await act(async () => {
      result.current.setExpiry('');
    });
    expect(write).toHaveBeenLastCalledWith({ expires_at: null });
  });

  it('explains a failed removal of a subscriber', async () => {
    mocks.remove.mockResolvedValue(false);
    const { result } = renderHook(() => useJourneyShareAccess(7, null, vi.fn()));
    expect(result.current.lastViewed).toBeNull();
    expect(result.current.views).toBe(0);
    expect(mocks.useSubscribers).toHaveBeenCalledWith(7, false);
    await act(async () => result.current.removeFollower(2));
    await waitFor(() => expect(mocks.toast.error).toHaveBeenCalledWith('journey.share.followerRemoveFailed'));
  });
});
