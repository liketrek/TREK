import type { PlaceRatingVote, PlacesLibraryDetailResponse, PlacesLibraryVote } from '@trek/shared';
import { useState } from 'react';

import { placesLibraryRepo } from '../../repo/placesLibraryRepo';
import type { TranslationFn } from '../../types';
import { getApiErrorMessage } from '../../utils/apiError';
import { useToast } from '../shared/Toast';

/**
 * The votes on a place of All places, for the desktop dialog and the phone sheet.
 * A vote belongs to the person: one vote counts for every copy of the place in
 * their lists and trips, so the row shows the place's one rating (each person
 * once) and casts or takes back the reader's vote for all of those copies.
 */
export function usePlaceRating({
  data,
  onChanged,
  t,
}: {
  data: PlacesLibraryDetailResponse | null;
  onChanged: () => void;
  t: TranslationFn;
}) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const entry = data?.entry ?? null;
  const rating = entry ? (entry.rating ?? { average: null, count: 0, mine: null }) : null;
  const votes = (rating?.votes ?? []).map(voteOfEntry);

  const rate = async (value: number | null) => {
    if (!entry || busy) return;
    setBusy(true);
    try {
      await placesLibraryRepo.rateEntry(entry.key, value);
      onChanged();
    } catch (err) {
      toast.error(getApiErrorMessage(err, t('common.error')));
    } finally {
      setBusy(false);
    }
  };

  return { rating, votes, rate, busy };
}

export type PlaceRatingState = ReturnType<typeof usePlaceRating>;

/**
 * A voter of the entry as the shared rating row reads them: the server hands
 * the picture out resolved (`avatar_url`), the row resolves the stored value
 * itself (`avatarSrc`), so an uploaded picture goes back to its file name and
 * an SSO picture stays the URL it is.
 */
export function voteOfEntry(vote: PlacesLibraryVote): PlaceRatingVote {
  const url = vote.avatar_url;
  const avatar = url?.startsWith(UPLOADED_AVATAR) ? url.slice(UPLOADED_AVATAR.length) : url;
  return { user_id: vote.user_id, username: vote.username, avatar, rating: vote.rating };
}

const UPLOADED_AVATAR = '/uploads/avatars/';
