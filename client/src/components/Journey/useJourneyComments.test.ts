// FE-JRN-COMMENTS-HOOK-001 to FE-JRN-COMMENTS-HOOK-004
//
// #1702: the comments under a journey's entries as both views read them,
// grouped by entry, written through the repo, and read again whenever
// somebody on the journey changes one.
import type { JourneyComment } from '@trek/shared';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook, waitFor } from '../../../tests/helpers/render';
import { useJourneyComments } from './useJourneyComments';

const repo = vi.hoisted(() => ({
  comments: vi.fn(),
  addComment: vi.fn(),
  setCommentHidden: vi.fn(),
  deleteComment: vi.fn(),
}));
vi.mock('../../repo/journeySocialRepo', () => ({ journeySocialRepo: repo }));

const pings = vi.hoisted(() => ({ handlers: new Map<string, () => Promise<void>>() }));
vi.mock('../../sync/useServerPing', () => ({
  useServerPing: (event: string, enabled: boolean, reload: () => Promise<void>) => {
    if (enabled) pings.handlers.set(event, reload);
  },
}));

const comment = (over: Partial<JourneyComment> = {}): JourneyComment => ({
  id: 1,
  entry_id: 10,
  user_id: 3,
  author_name: 'ana',
  avatar_url: null,
  is_guest: false,
  body: 'Lovely',
  hidden: false,
  created_at: '2026-11-30T10:00:00Z',
  own: true,
  ...over,
});

beforeEach(() => {
  for (const fn of Object.values(repo)) fn.mockReset();
  pings.handlers.clear();
});

describe('useJourneyComments', () => {
  it('FE-JRN-COMMENTS-HOOK-001: reads the comments and groups them by entry', async () => {
    repo.comments.mockResolvedValue({
      comments: [comment(), comment({ id: 2, entry_id: 11 }), comment({ id: 3 })],
      can_moderate: true,
    });
    const { result } = renderHook(() => useJourneyComments(7));
    await waitFor(() => expect(result.current.status).toBe('ready'));
    expect(repo.comments).toHaveBeenCalledWith(7);
    expect(result.current.canModerate).toBe(true);
    expect(result.current.byEntry.get(10)?.map((c) => c.id)).toEqual([1, 3]);
    expect(result.current.byEntry.get(11)?.map((c) => c.id)).toEqual([2]);
  });

  it('FE-JRN-COMMENTS-HOOK-002: adds, hides and deletes, each shown once the server took it', async () => {
    repo.comments.mockResolvedValue({ comments: [comment()], can_moderate: true });
    repo.addComment.mockResolvedValue(comment({ id: 5, body: 'New' }));
    repo.setCommentHidden.mockResolvedValue(undefined);
    repo.deleteComment.mockResolvedValue(undefined);
    const { result } = renderHook(() => useJourneyComments(7));
    await waitFor(() => expect(result.current.status).toBe('ready'));

    let ok: boolean | undefined;
    await act(async () => {
      ok = await result.current.add(10, 'New');
    });
    expect(ok).toBe(true);
    expect(repo.addComment).toHaveBeenCalledWith(7, 10, 'New');
    expect(result.current.comments.map((c) => c.id)).toEqual([1, 5]);

    await act(async () => {
      await result.current.setHidden(1, true);
    });
    expect(result.current.comments[0]?.hidden).toBe(true);

    await act(async () => {
      await result.current.remove(5);
    });
    expect(result.current.comments.map((c) => c.id)).toEqual([1]);

    // An empty comment is not sent at all.
    await act(async () => {
      ok = await result.current.add(10, '   ');
    });
    expect(ok).toBe(false);
    expect(repo.addComment).toHaveBeenCalledTimes(1);
  });

  it('FE-JRN-COMMENTS-HOOK-003: a refused write leaves the thread as it was and resolves false', async () => {
    repo.comments.mockResolvedValue({ comments: [comment()], can_moderate: false });
    repo.addComment.mockRejectedValue(new Error('offline'));
    repo.setCommentHidden.mockRejectedValue(new Error('403'));
    repo.deleteComment.mockRejectedValue(new Error('403'));
    const { result } = renderHook(() => useJourneyComments(7));
    await waitFor(() => expect(result.current.status).toBe('ready'));
    const outcomes: boolean[] = [];
    await act(async () => {
      outcomes.push(await result.current.add(10, 'x'));
      outcomes.push(await result.current.setHidden(1, true));
      outcomes.push(await result.current.remove(1));
    });
    expect(outcomes).toEqual([false, false, false]);
    expect(result.current.comments).toEqual([comment()]);
  });

  it('keeps a confirmed comment when the initial response is older, and merges it only once', async () => {
    type CommentsResult = { comments: JourneyComment[]; can_moderate: boolean };
    let resolveInitial!: (data: CommentsResult) => void;
    const initial = new Promise<CommentsResult>((resolve) => {
      resolveInitial = resolve;
    });
    repo.comments.mockReturnValueOnce(initial);
    const added = comment({ id: 5, body: 'New' });
    repo.addComment.mockResolvedValue(added);
    const { result } = renderHook(() => useJourneyComments(7));

    await act(async () => {
      expect(await result.current.add(10, 'New')).toBe(true);
    });
    expect(result.current.comments).toEqual([added]);

    await act(async () => {
      resolveInitial({ comments: [comment()], can_moderate: true });
    });
    expect(result.current.comments).toEqual([comment(), added]);
    expect(result.current.canModerate).toBe(true);

    repo.comments.mockResolvedValue({ comments: [comment(), added], can_moderate: true });
    await act(async () => {
      await pings.handlers.get('journey:entry:commented')?.();
    });
    expect(result.current.comments).toEqual([comment(), added]);
  });

  it('shows a confirmed comment after a failed first read', async () => {
    repo.comments.mockRejectedValue(new Error('down'));
    const added = comment({ id: 5, body: 'New' });
    repo.addComment.mockResolvedValue(added);
    const { result } = renderHook(() => useJourneyComments(7));
    await waitFor(() => expect(result.current.status).toBe('failed'));

    await act(async () => {
      expect(await result.current.add(10, 'New')).toBe(true);
    });
    expect(result.current.comments).toEqual([added]);
    expect(result.current.status).toBe('ready');
  });

  it('FE-JRN-COMMENTS-HOOK-004: reads again on a ping, keeps what it had when a read fails, and idles without a journey', async () => {
    repo.comments.mockRejectedValueOnce(new Error('down'));
    const { result } = renderHook(() => useJourneyComments(7));
    await waitFor(() => expect(result.current.status).toBe('failed'));

    repo.comments.mockResolvedValue({ comments: [comment()], can_moderate: false });
    await act(async () => {
      await pings.handlers.get('journey:entry:commented')?.();
    });
    expect(result.current.status).toBe('ready');
    expect(result.current.comments).toHaveLength(1);

    const idle = renderHook(() => useJourneyComments(null));
    expect(idle.result.current.status).toBe('idle');
    expect(await idle.result.current.add(1, 'x')).toBe(false);
  });
});
