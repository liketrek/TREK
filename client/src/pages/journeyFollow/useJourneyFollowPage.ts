import { useParams, useSearchParams } from 'react-router-dom';
import { useJourneyFollow } from './useJourneyFollow';

/**
 * The follower page's state: which mail link was opened (`/public/journey-follow/
 * confirm` or `/unsubscribe`) and what posting its token came to. An unknown
 * action reads as an unknown link.
 */
export function useJourneyFollowPage() {
  const { action } = useParams();
  const [params] = useSearchParams();
  const known = action === 'confirm' || action === 'unsubscribe' ? action : null;
  const state = useJourneyFollow(known ?? 'confirm', known ? params.get('token') : null);
  return { action: known, state };
}
