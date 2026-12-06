import type { JourneyComment } from '@trek/shared';
import { useCallback, useMemo } from 'react';
import { journeySocialRepo } from '../../repo/journeySocialRepo';
import { useJourneyLiveData } from './useJourneyLiveData';

const NO_COMMENTS: JourneyComment[] = [];

interface JourneyCommentsState {
  /** Every comment the caller may see, oldest first. */
  comments: JourneyComment[];
  /** The comments under each entry, oldest first. */
  byEntry: ReadonlyMap<number, JourneyComment[]>;
  /** The caller may hide and delete every comment (an editor of the journey). */
  canModerate: boolean;
  status: 'idle' | 'loading' | 'ready' | 'failed';
  /** Comments under an entry; resolves whether it was saved. */
  add: (entryId: number, body: string) => Promise<boolean>;
  /** Hide a comment from everyone but the editors, or show it again. */
  setHidden: (commentId: number, hidden: boolean) => Promise<boolean>;
  remove: (commentId: number) => Promise<boolean>;
}

/**
 * The comments under a journey's entries (#1702), for the desktop page and the
 * phone screen alike, which draw their own thread under each entry card. Read
 * when the journey opens and again whenever somebody on it adds, hides, shows
 * or deletes one (`journey:entry:commented`). Online only, like the journey:
 * a failed write leaves the thread as it was and resolves false, so the view
 * can say so.
 */
export function useJourneyComments(journeyId: number | null): JourneyCommentsState {
  const { data, status, update } = useJourneyLiveData(journeyId, 'journey:entry:commented', journeySocialRepo.comments);
  const comments = data?.comments ?? NO_COMMENTS;

  const byEntry = useMemo(() => {
    const map = new Map<number, JourneyComment[]>();
    for (const comment of comments) map.set(comment.entry_id, [...(map.get(comment.entry_id) ?? []), comment]);
    return map;
  }, [comments]);

  const add = useCallback(
    async (entryId: number, body: string) => {
      if (journeyId === null || !body.trim()) return false;
      try {
        const comment = await journeySocialRepo.addComment(journeyId, entryId, body);
        update((prev) => {
          if (prev?.comments.some((existing) => existing.id === comment.id)) return prev;
          return { can_moderate: prev?.can_moderate ?? false, comments: [...(prev?.comments ?? []), comment] };
        });
        return true;
      } catch {
        return false;
      }
    },
    [journeyId, update]
  );

  const setHidden = useCallback(
    async (commentId: number, hidden: boolean) => {
      if (journeyId === null) return false;
      try {
        await journeySocialRepo.setCommentHidden(journeyId, commentId, hidden);
        update((prev) =>
          prev ? { ...prev, comments: prev.comments.map((c) => (c.id === commentId ? { ...c, hidden } : c)) } : null
        );
        return true;
      } catch {
        return false;
      }
    },
    [journeyId, update]
  );

  const remove = useCallback(
    async (commentId: number) => {
      if (journeyId === null) return false;
      try {
        await journeySocialRepo.deleteComment(journeyId, commentId);
        update((prev) => (prev ? { ...prev, comments: prev.comments.filter((c) => c.id !== commentId) } : null));
        return true;
      } catch {
        return false;
      }
    },
    [journeyId, update]
  );

  return { comments, byEntry, canModerate: data?.can_moderate ?? false, status, add, setHidden, remove };
}
