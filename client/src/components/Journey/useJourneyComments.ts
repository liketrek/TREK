import type { JourneyComment } from '@trek/shared';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { journeySocialRepo } from '../../repo/journeySocialRepo';
import { useServerPing } from '../../sync/useServerPing';

interface Loaded {
  journeyId: number | null;
  comments: JourneyComment[];
  canModerate: boolean;
}

const NOTHING: Loaded = { journeyId: null, comments: [], canModerate: false };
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
  const [loaded, setLoaded] = useState<Loaded>(NOTHING);
  const [failedFor, setFailedFor] = useState<number | null>(null);
  const current = loaded.journeyId === journeyId ? loaded : null;
  const comments = current?.comments ?? NO_COMMENTS;
  const status = journeyId === null ? 'idle' : current ? 'ready' : failedFor === journeyId ? 'failed' : 'loading';

  const read = useCallback(async (): Promise<Loaded | null> => {
    if (journeyId === null) return null;
    try {
      const answer = await journeySocialRepo.comments(journeyId);
      return { journeyId, comments: answer.comments, canModerate: answer.can_moderate };
    } catch {
      // What was read before stays: a thread does not vanish because one read failed.
      return null;
    }
  }, [journeyId]);

  useEffect(() => {
    let cancelled = false;
    void read().then((next) => {
      if (cancelled) return;
      if (next) setLoaded(next);
      else setFailedFor(journeyId);
    });
    return () => {
      cancelled = true;
    };
  }, [read, journeyId]);

  const reload = useCallback(async () => {
    const next = await read();
    if (next) setLoaded(next);
  }, [read]);

  useServerPing('journey:entry:commented', journeyId !== null, reload);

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
        setLoaded((prev) => (prev.journeyId === journeyId ? { ...prev, comments: [...prev.comments, comment] } : prev));
        return true;
      } catch {
        return false;
      }
    },
    [journeyId]
  );

  const setHidden = useCallback(
    async (commentId: number, hidden: boolean) => {
      if (journeyId === null) return false;
      try {
        await journeySocialRepo.setCommentHidden(journeyId, commentId, hidden);
        setLoaded((prev) => ({
          ...prev,
          comments: prev.comments.map((c) => (c.id === commentId ? { ...c, hidden } : c)),
        }));
        return true;
      } catch {
        return false;
      }
    },
    [journeyId]
  );

  const remove = useCallback(
    async (commentId: number) => {
      if (journeyId === null) return false;
      try {
        await journeySocialRepo.deleteComment(journeyId, commentId);
        setLoaded((prev) => ({ ...prev, comments: prev.comments.filter((c) => c.id !== commentId) }));
        return true;
      } catch {
        return false;
      }
    },
    [journeyId]
  );

  return { comments, byEntry, canModerate: current?.canModerate ?? false, status, add, setHidden, remove };
}
