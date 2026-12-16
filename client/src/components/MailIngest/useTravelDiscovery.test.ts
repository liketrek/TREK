import { act, renderHook, waitFor } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { gmailDiscoveryEventSchema } from '@trek/shared';
import { mailIngestRepo } from '../../repo/mailIngestRepo';
import { useTravelDiscovery } from './useTravelDiscovery';

vi.mock('react-router', () => ({ useNavigate: () => vi.fn() }));
vi.mock('../../repo/mailIngestRepo', () => ({ mailIngestRepo: { gmailDiscover: vi.fn() } }));

function deferredDiscovery() {
  type Result = Awaited<ReturnType<typeof mailIngestRepo.gmailDiscover>>;
  let resolve!: (result: Result) => void;
  const promise = new Promise<Result>((complete) => { resolve = complete; });
  return { promise, resolve };
}

it('targets the announced scan when normal Sync joins background work', async () => {
  const discover = vi.mocked(mailIngestRepo.gmailDiscover).mockClear();
  const scan = deferredDiscovery();
  const id = crypto.randomUUID();
  discover.mockReturnValueOnce(scan.promise).mockResolvedValueOnce({ previews: [], truncated: false });
  const { result } = renderHook(() => useTravelDiscovery('failure'));
  act(() => { void result.current.search(); });
  act(() => discover.mock.calls[0][0](gmailDiscoveryEventSchema.parse({ type: 'phase', phase: 'flights', discovery_id: id })));
  act(() => result.current.cancel());
  expect(discover.mock.calls[1].slice(3)).toEqual(['stop', id]);
  scan.resolve({ previews: [], truncated: false });
  discover.mockClear();
});

it('reattaches and cancels using the active scan ID', async () => {
  const discover = vi.mocked(mailIngestRepo.gmailDiscover).mockClear();
  const scan = deferredDiscovery();
  const id = crypto.randomUUID();
  discover.mockReturnValueOnce(scan.promise).mockResolvedValueOnce({ previews: [], truncated: false });
  const { result } = renderHook(() => useTravelDiscovery('failure', id));
  await waitFor(() => expect(discover).toHaveBeenCalledTimes(1));
  expect(discover.mock.calls[0].slice(3)).toEqual(['background', id]);
  act(() => result.current.cancel());
  expect(discover.mock.calls[1].slice(3)).toEqual(['stop', id]);
  scan.resolve({ previews: [], truncated: false });
  discover.mockClear();
});

it('shows live mail, clears it on cancel and ignores late progress and completion after retry', async () => {
  const discover = vi.mocked(mailIngestRepo.gmailDiscover);
  const first = deferredDiscovery();
  const next = deferredDiscovery();
  discover.mockReturnValueOnce(first.promise).mockReturnValueOnce(next.promise);
  const { result } = renderHook(() => useTravelDiscovery('failure'));
  act(() => { void result.current.search(); });
  const [emit, signal] = discover.mock.calls[0];
  act(() => {
    emit({ type: 'phase', phase: 'flights', checked: 3 });
    emit(gmailDiscoveryEventSchema.parse({
      type: 'booking', item: { type: 'flight', title: 'Manila', source: { fileName: 'mail', index: 0 } },
      mail: { subject: 'Ticket', snippet: 'Departing Friday' },
    }));
  });
  expect(result.current.matches[0].mail?.snippet).toBe('Departing Friday');
  expect(result.current.checked).toBe(3);
  act(() => { result.current.cancel(); void result.current.search(); });
  expect(signal?.aborted).toBe(true);
  await act(async () => {
    emit({ type: 'phase', phase: 'review', checked: 99 });
    first.resolve({ previews: [], truncated: true });
  });
  expect(result.current).toMatchObject({ scanning: true, checked: 0, matches: [], searched: false });
  await act(async () => { next.resolve({ previews: [], truncated: false }); });
  expect(result.current).toMatchObject({ scanning: false, truncated: false, searched: true, error: null });
});

it('shows the latest six bookings immediately with reduced motion', () => {
  vi.stubGlobal('matchMedia', () => ({ matches: true }));
  const discover = vi.mocked(mailIngestRepo.gmailDiscover);
  discover.mockReturnValueOnce(deferredDiscovery().promise);
  const { result, unmount } = renderHook(() => useTravelDiscovery('failure'));
  try {
    act(() => { void result.current.search(); });
    const [emit] = discover.mock.calls[discover.mock.calls.length - 1];
    act(() => {
      for (let index = 1; index <= 8; index++) {
        emit(gmailDiscoveryEventSchema.parse({
          type: 'booking', item: { type: 'hotel', title: `Stay ${index}`, source: { fileName: 'mail', index } },
        }));
      }
    });
    expect(result.current.matches.map((event) => event.sequence)).toEqual([3, 4, 5, 6, 7, 8]);
    expect(result.current.flightCount).toBe(0);
  } finally {
    unmount();
    vi.unstubAllGlobals();
  }
});

it('paces a burst without making review wait for the entire queue', async () => {
  vi.stubGlobal('matchMedia', () => ({ matches: false }));
  vi.useFakeTimers();
  try {
    vi.mocked(mailIngestRepo.gmailDiscover).mockImplementationOnce(async (emit) => {
      for (let index = 1; index <= 8; index++) {
        emit(gmailDiscoveryEventSchema.parse({
          type: 'booking', item: { type: 'flight', title: 'Manila', source: { fileName: 'mail', index } },
          mail: { subject: `Ticket ${index}`, snippet: 'Departing Friday' },
        }));
      }
      emit({ type: 'phase', phase: 'review', checked: 20 });
      return { previews: [], truncated: false };
    });
    const { result } = renderHook(() => useTravelDiscovery('failure'));
    await act(async () => { void result.current.search(); });
    expect(result.current).toMatchObject({ scanning: true, searched: false, checked: 20, flightCount: 8 });
    expect(result.current.matches.map((event) => event.mail?.subject)).toEqual(['Ticket 1']);
    await act(async () => { await vi.advanceTimersByTimeAsync(900); });
    expect(result.current.matches).toHaveLength(2);
    await act(async () => { await vi.advanceTimersByTimeAsync(300); });
    expect(result.current.matches[result.current.matches.length - 1]?.mail?.subject).toBe('Ticket 8');
    await act(async () => { await vi.advanceTimersByTimeAsync(800); });
    expect(result.current).toMatchObject({ scanning: false, searched: true, matches: [], checked: 20, flightCount: 8 });
    expect(vi.getTimerCount()).toBe(0);
  } finally {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  }
});