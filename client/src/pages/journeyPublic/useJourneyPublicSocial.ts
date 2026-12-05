import type { JourneyPublicComment } from '@trek/shared';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { journeySocialRepo } from '../../repo/journeySocialRepo';
import { publicSocialOutcomeOf, type PublicSocialOutcome } from './journeyPublicModel';

/** What a reader may do on the shared page, as its payload says (`interaction`). */
interface PublicInteraction {
  comments: boolean;
  subscribe: boolean;
}

const NO_COMMENTS: JourneyPublicComment[] = [];

/**
 * What a reader of a shared journey may do besides reading (#1702, #1669),
 * for the public page on every screen size: read the comments under the
 * entries and leave one signed with a name, while the owner allows it, and
 * leave an address to follow the link by email, while the owner allows it and
 * the instance can send mail. Each write resolves what it came to, so the page
 * can say "thanks", "try again later" or "this link is closed" without
 * reading an error itself. The field the page leaves empty for people
 * (`website`) is never sent from here.
 */
export function useJourneyPublicSocial(token: string | undefined, interaction: PublicInteraction | undefined) {
  const commentsOpen = !!token && !!interaction?.comments;
  const [loaded, setLoaded] = useState<{ token: string | null; comments: JourneyPublicComment[] }>({
    token: null,
    comments: NO_COMMENTS,
  });
  const comments = commentsOpen && loaded.token === token ? loaded.comments : NO_COMMENTS;

  const read = useCallback(async () => {
    if (!token || !commentsOpen) return;
    try {
      const answer = await journeySocialRepo.publicComments(token);
      setLoaded({ token, comments: answer.comments });
    } catch {
      // The page still reads without comments; the next write reads again.
    }
  }, [token, commentsOpen]);

  useEffect(() => {
    if (!commentsOpen || !token) return;
    let active = true;
    void journeySocialRepo.publicComments(token).then(
      ({ comments }) => {
        if (active) setLoaded({ token, comments });
      },
      () => {}
    );
    return () => {
      active = false;
    };
  }, [commentsOpen, token]);

  const byEntry = useMemo(() => {
    const map = new Map<number, JourneyPublicComment[]>();
    for (const comment of comments) map.set(comment.entry_id, [...(map.get(comment.entry_id) ?? []), comment]);
    return map;
  }, [comments]);

  const addComment = useCallback(
    async (entryId: number, name: string, body: string): Promise<PublicSocialOutcome> => {
      if (!token || !commentsOpen) return 'closed';
      if (!name.trim() || !body.trim()) return 'invalid';
      try {
        await journeySocialRepo.addPublicComment(token, entryId, { name, body });
        await read();
        return 'ok';
      } catch (err) {
        return publicSocialOutcomeOf(err);
      }
    },
    [token, commentsOpen, read]
  );

  const subscribe = useCallback(
    async (email: string, locale: string): Promise<PublicSocialOutcome> => {
      if (!token || !interaction?.subscribe) return 'closed';
      if (!email.trim()) return 'invalid';
      try {
        await journeySocialRepo.subscribe(token, { email, locale });
        return 'ok';
      } catch (err) {
        return publicSocialOutcomeOf(err);
      }
    },
    [token, interaction?.subscribe]
  );

  return {
    commentsOpen,
    canSubscribe: !!token && !!interaction?.subscribe,
    comments,
    byEntry,
    addComment,
    subscribe,
  };
}
