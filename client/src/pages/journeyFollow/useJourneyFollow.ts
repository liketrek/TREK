import { useEffect, useState } from 'react';
import { journeySocialRepo } from '../../repo/journeySocialRepo';

/** The two links in a follower's mails (#1669). */
type JourneyFollowAction = 'confirm' | 'unsubscribe';

type JourneyFollowState =
  | { status: 'working' }
  /** The address follows the journey now; `link` is its share token, to open it. */
  | { status: 'confirmed'; title: string; link: string }
  | { status: 'unsubscribed' }
  /** No token, or one the server does not know (a confirmation link of an address removed since). */
  | { status: 'invalid' }
  | { status: 'failed' };

const WORKING: JourneyFollowState = { status: 'working' };

/** What the answer of a mail link means for the page. */
export function followFailureOf(err: unknown): JourneyFollowState {
  const status = (err as { response?: { status?: number } } | null)?.response?.status;
  return status === 404 || status === 400 ? { status: 'invalid' } : { status: 'failed' };
}

/**
 * The page a follower's mail link opens (`/public/journey-follow/confirm?token=` or
 * `/public/journey-follow/unsubscribe?token=`): it posts the token once and says
 * what came of it. The page does the write, never the link itself, so a mail
 * scanner that fetches the link changes nothing.
 */
export function useJourneyFollow(action: JourneyFollowAction, token: string | null): JourneyFollowState {
  const [answered, setAnswered] = useState<{ key: string; state: JourneyFollowState } | null>(null);
  const key = `${action}:${token ?? ''}`;

  useEffect(() => {
    if (!token) return;
    let cancelled = false;
    const run = async (): Promise<JourneyFollowState> => {
      try {
        if (action === 'confirm') {
          const journey = await journeySocialRepo.confirmSubscription(token);
          return { status: 'confirmed', title: journey.title, link: journey.link };
        }
        await journeySocialRepo.unsubscribe(token);
        return { status: 'unsubscribed' };
      } catch (err) {
        return followFailureOf(err);
      }
    };
    void run().then((state) => {
      if (!cancelled) setAnswered({ key: `${action}:${token}`, state });
    });
    return () => {
      cancelled = true;
    };
  }, [action, token]);

  if (!token) return { status: 'invalid' };
  return answered?.key === key ? answered.state : WORKING;
}
