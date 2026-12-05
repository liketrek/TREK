import type { JourneyComment } from '@trek/shared';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { journeySocialApi } from '../api/journeySocial';
import { journeySocialRepo } from './journeySocialRepo';
import { OnlineOnlyError } from './onlineOnly';

// FE-REPO-JOURNEY-SOCIAL-001 to FE-REPO-JOURNEY-SOCIAL-004

const network = vi.hoisted(() => ({ offline: false }));
vi.mock('../sync/networkMode', () => ({ isEffectivelyOffline: () => network.offline }));

const COMMENT: JourneyComment = {
  id: 1,
  entry_id: 2,
  user_id: 3,
  author_name: 'ana',
  avatar_url: null,
  is_guest: false,
  body: 'Lovely',
  hidden: false,
  created_at: '2026-11-30T10:00:00Z',
  own: true,
};

beforeEach(() => {
  network.offline = false;
  vi.restoreAllMocks();
});

describe('journeySocialRepo', () => {
  it('FE-REPO-JOURNEY-SOCIAL-001: the journey comments and followers need a connection', async () => {
    network.offline = true;
    const comments = vi.spyOn(journeySocialApi, 'comments');
    await expect(journeySocialRepo.comments(7)).rejects.toBeInstanceOf(OnlineOnlyError);
    await expect(journeySocialRepo.addComment(7, 2, 'x')).rejects.toBeInstanceOf(OnlineOnlyError);
    await expect(journeySocialRepo.setCommentHidden(7, 1, true)).rejects.toBeInstanceOf(OnlineOnlyError);
    await expect(journeySocialRepo.deleteComment(7, 1)).rejects.toBeInstanceOf(OnlineOnlyError);
    await expect(journeySocialRepo.subscribers(7)).rejects.toBeInstanceOf(OnlineOnlyError);
    await expect(journeySocialRepo.removeSubscriber(7, 1)).rejects.toBeInstanceOf(OnlineOnlyError);
    expect(comments).not.toHaveBeenCalled();
  });

  it('FE-REPO-JOURNEY-SOCIAL-002: reads and writes the comments, parsed against the contract', async () => {
    vi.spyOn(journeySocialApi, 'comments').mockResolvedValue({ comments: [COMMENT], can_moderate: true });
    vi.spyOn(journeySocialApi, 'addComment').mockResolvedValue({ comment: COMMENT });
    const hide = vi.spyOn(journeySocialApi, 'setCommentHidden').mockResolvedValue({ success: true });
    const del = vi.spyOn(journeySocialApi, 'deleteComment').mockResolvedValue({ success: true });
    expect(await journeySocialRepo.comments(7)).toEqual({ comments: [COMMENT], can_moderate: true });
    expect(await journeySocialRepo.addComment(7, 2, 'Lovely')).toEqual(COMMENT);
    await journeySocialRepo.setCommentHidden(7, 1, true);
    await journeySocialRepo.deleteComment(7, 1);
    expect(hide).toHaveBeenCalledWith(7, 1, true);
    expect(del).toHaveBeenCalledWith(7, 1);

    vi.spyOn(journeySocialApi, 'comments').mockResolvedValue({ comments: [{ id: 'x' }], can_moderate: true } as never);
    await expect(journeySocialRepo.comments(7)).rejects.toThrow();
  });

  it('FE-REPO-JOURNEY-SOCIAL-003: the owner reads and removes the followers', async () => {
    const list = { count: 1, pending: 0, subscribers: [] };
    vi.spyOn(journeySocialApi, 'subscribers').mockResolvedValue(list);
    const remove = vi.spyOn(journeySocialApi, 'removeSubscriber').mockResolvedValue({ success: true });
    expect(await journeySocialRepo.subscribers(7)).toEqual(list);
    await journeySocialRepo.removeSubscriber(7, 4);
    expect(remove).toHaveBeenCalledWith(7, 4);
  });

  it('FE-REPO-JOURNEY-SOCIAL-004: the reader of a link comments, follows, confirms and stops following', async () => {
    // The shared page keeps no offline copy: these go out and the answer says whether they landed.
    network.offline = true;
    const publicComment = { id: 1, entry_id: 2, author_name: 'Bo', is_guest: true, body: 'Hi', created_at: null };
    vi.spyOn(journeySocialApi, 'publicComments').mockResolvedValue({ comments: [publicComment] });
    const add = vi.spyOn(journeySocialApi, 'addPublicComment').mockResolvedValue({ success: true });
    const follow = vi.spyOn(journeySocialApi, 'subscribe').mockResolvedValue({ success: true });
    vi.spyOn(journeySocialApi, 'confirmSubscription').mockResolvedValue({ title: 'Azores', link: 'tok' });
    const stop = vi.spyOn(journeySocialApi, 'unsubscribe').mockResolvedValue({ success: true });

    expect(await journeySocialRepo.publicComments('tok')).toEqual({ comments: [publicComment] });
    await journeySocialRepo.addPublicComment('tok', 2, { name: 'Bo', body: 'Hi' });
    await journeySocialRepo.subscribe('tok', { email: 'bo@example.com', locale: 'de' });
    expect(await journeySocialRepo.confirmSubscription('c'.repeat(32))).toEqual({ title: 'Azores', link: 'tok' });
    await journeySocialRepo.unsubscribe('u'.repeat(32));
    expect(add).toHaveBeenCalledWith('tok', 2, { name: 'Bo', body: 'Hi' });
    expect(follow).toHaveBeenCalledWith('tok', { email: 'bo@example.com', locale: 'de' });
    expect(stop).toHaveBeenCalledWith('u'.repeat(32));
  });
});
