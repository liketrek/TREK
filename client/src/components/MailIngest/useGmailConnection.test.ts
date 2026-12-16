import { act, renderHook, waitFor } from '@testing-library/react';
import { createElement, StrictMode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { isNativeApp } from '../../native/platform';
import { TrekShell } from '../../native/trekShell';
import { mailIngestRepo } from '../../repo/mailIngestRepo';
import { useGmailConnection } from './useGmailConnection';

vi.mock('../../repo/mailIngestRepo', () => ({
  mailIngestRepo: { gmailStatus: vi.fn(), gmailConnect: vi.fn(), gmailComplete: vi.fn() },
}));
vi.mock('../../native/platform', () => ({ isNativeApp: vi.fn() }));
vi.mock('../../native/trekShell', () => ({
  APP_URL_SCHEME: 'com.liketrek.trek',
  TrekShell: { authenticate: vi.fn() },
}));

const disconnected = { configured: true, connected: false, email: null, last_scan: null, error: null };
const connected = { ...disconnected, connected: true, email: 'traveler@example.com' };

beforeEach(() => {
  vi.resetAllMocks();
  window.history.replaceState(null, '', '/travel-discovery');
  vi.mocked(isNativeApp).mockReturnValue(true);
  vi.mocked(mailIngestRepo.gmailStatus).mockResolvedValue(disconnected);
  vi.mocked(mailIngestRepo.gmailConnect).mockResolvedValue({ url: 'https://accounts.google.com/oauth' });
  vi.mocked(mailIngestRepo.gmailComplete).mockResolvedValue(connected);
});

describe('Gmail sign-in handoff', () => {
  it('opens native consent and completes through the signed-in repository', async () => {
    vi.mocked(TrekShell.authenticate).mockResolvedValue({
      url: 'com.liketrek.trek://gmail?state=native.test&code=code',
    });
    const { result } = renderHook(useGmailConnection);
    await waitFor(() => expect(result.current.status).toEqual(disconnected));
    await act(() => result.current.act('connect'));
    expect(mailIngestRepo.gmailConnect).toHaveBeenCalledWith(true);
    expect(TrekShell.authenticate).toHaveBeenCalledWith({
      url: 'https://accounts.google.com/oauth',
      callbackScheme: 'com.liketrek.trek',
    });
    expect(vi.mocked(mailIngestRepo.gmailComplete).mock.calls[0][0].get('state')).toBe('native.test');
    expect(result.current.status).toEqual(connected);
    expect(result.current.busy).toBe(false);
  });

  it('returns quietly when the user closes consent', async () => {
    vi.mocked(TrekShell.authenticate).mockRejectedValue({ code: 'CANCELLED' });
    const { result } = renderHook(useGmailConnection);
    await act(() => result.current.act('connect'));
    expect(mailIngestRepo.gmailComplete).not.toHaveBeenCalled();
    expect(result.current.error).toBe(false);
    expect(result.current.busy).toBe(false);
  });

  it('rejects a callback for another native feature', async () => {
    vi.mocked(TrekShell.authenticate).mockResolvedValue({ url: 'com.liketrek.trek://auth?code=other' });
    const { result } = renderHook(useGmailConnection);
    await act(() => result.current.act('connect'));
    expect(mailIngestRepo.gmailComplete).not.toHaveBeenCalled();
    expect(result.current.error).toBe(true);
  });

  it('removes browser callback parameters before authenticated completion', async () => {
    window.history.replaceState(null, '', '/travel-discovery#gmail?state=web-state&code=web-code');
    const { result } = renderHook(useGmailConnection);
    await waitFor(() => expect(result.current.status).toEqual(connected));
    expect(window.location.hash).toBe('');
    expect(vi.mocked(mailIngestRepo.gmailComplete).mock.calls[0][0].get('code')).toBe('web-code');
  });

  it('completes a browser callback once across Strict Mode effect replay', async () => {
    window.history.replaceState(null, '', '/travel-discovery#gmail?state=web-state&code=web-code');
    const { result } = renderHook(useGmailConnection, {
      wrapper: ({ children }) => createElement(StrictMode, null, children),
    });
    await waitFor(() => expect(result.current.status).toEqual(connected));
    expect(mailIngestRepo.gmailComplete).toHaveBeenCalledTimes(1);
    expect(mailIngestRepo.gmailStatus).not.toHaveBeenCalled();
  });
});
