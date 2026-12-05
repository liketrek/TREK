// FE-JRN-PUBLIC-SOCIAL-001 to FE-JRN-PUBLIC-SOCIAL-004
//
// #1702, #1669: what a reader of a shared journey may do besides reading,
// and what each try came to.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook, waitFor } from '../../../tests/helpers/render';
import { publicSocialOutcomeOf } from './journeyPublicModel';
import { useJourneyPublicSocial } from './useJourneyPublicSocial';

const repo = vi.hoisted(() => ({ publicComments: vi.fn(), addPublicComment: vi.fn(), subscribe: vi.fn() }));
vi.mock('../../repo/journeySocialRepo', () => ({ journeySocialRepo: repo }));

const COMMENT = { id: 1, entry_id: 10, author_name: 'Bo', is_guest: true, body: 'Hi', created_at: null };

beforeEach(() => {
  for (const fn of Object.values(repo)) fn.mockReset();
});

describe('useJourneyPublicSocial', () => {
  it('FE-JRN-PUBLIC-SOCIAL-001: reads the comments only while they are open, grouped by entry', async () => {
    repo.publicComments.mockResolvedValue({ comments: [COMMENT] });
    const closed = renderHook(() => useJourneyPublicSocial('tok', { comments: false, subscribe: false }));
    expect(closed.result.current.commentsOpen).toBe(false);
    expect(repo.publicComments).not.toHaveBeenCalled();

    const { result } = renderHook(() => useJourneyPublicSocial('tok', { comments: true, subscribe: false }));
    await waitFor(() => expect(result.current.comments).toHaveLength(1));
    expect(result.current.byEntry.get(10)).toEqual([COMMENT]);
    expect(result.current.canSubscribe).toBe(false);
  });

  it('FE-JRN-PUBLIC-SOCIAL-002: a comment is sent, the thread read again, and refusals come back as outcomes', async () => {
    repo.publicComments.mockResolvedValue({ comments: [] });
    repo.addPublicComment.mockResolvedValue(undefined);
    const { result } = renderHook(() => useJourneyPublicSocial('tok', { comments: true, subscribe: false }));
    await waitFor(() => expect(repo.publicComments).toHaveBeenCalledTimes(1));

    let outcome: string | undefined;
    await act(async () => {
      outcome = await result.current.addComment(10, 'Bo', 'Hi');
    });
    expect(outcome).toBe('ok');
    expect(repo.addPublicComment).toHaveBeenCalledWith('tok', 10, { name: 'Bo', body: 'Hi' });
    expect(repo.publicComments).toHaveBeenCalledTimes(2);

    expect(await result.current.addComment(10, ' ', 'Hi')).toBe('invalid');
    repo.addPublicComment.mockRejectedValue({ response: { status: 429 } });
    await act(async () => {
      outcome = await result.current.addComment(10, 'Bo', 'Again');
    });
    expect(outcome).toBe('rate_limited');
  });

  it('FE-JRN-PUBLIC-SOCIAL-003: following sends the address with the page language', async () => {
    repo.subscribe.mockResolvedValue(undefined);
    const { result } = renderHook(() => useJourneyPublicSocial('tok', { comments: false, subscribe: true }));
    expect(result.current.canSubscribe).toBe(true);
    expect(await result.current.subscribe('bo@example.com', 'de')).toBe('ok');
    expect(repo.subscribe).toHaveBeenCalledWith('tok', { email: 'bo@example.com', locale: 'de' });
    expect(await result.current.subscribe('', 'de')).toBe('invalid');
    repo.subscribe.mockRejectedValue({ response: { status: 403 } });
    expect(await result.current.subscribe('bo@example.com', 'de')).toBe('closed');

    const off = renderHook(() => useJourneyPublicSocial('tok', undefined));
    expect(await off.result.current.subscribe('bo@example.com', 'de')).toBe('closed');
    expect(await off.result.current.addComment(10, 'Bo', 'Hi')).toBe('closed');
  });

  it('FE-JRN-PUBLIC-SOCIAL-004: every refusal has its outcome', () => {
    const of = (status?: number) =>
      publicSocialOutcomeOf(status === undefined ? new Error('x') : { response: { status } });
    expect([of(403), of(404), of(410), of(401), of(429), of(400), of(500), of()]).toEqual([
      'closed',
      'gone',
      'gone',
      'locked',
      'rate_limited',
      'invalid',
      'failed',
      'failed',
    ]);
  });
});
