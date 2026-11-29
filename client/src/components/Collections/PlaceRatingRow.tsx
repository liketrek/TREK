import React from 'react';
import PlaceRating from '../shared/StarRating';
import type { PlaceRatingState } from './usePlaceRating';

/**
 * The votes on a place of All places beside it, as one bar: the rating row the
 * lists show (stars to vote with, the average, how many voted and who, with
 * their votes on hover). The vote counts in every list and trip the place is
 * in. The phone sheet uses it as it is.
 */
export default function PlaceRatingRow({ rating }: { rating: PlaceRatingState }): React.ReactElement | null {
  if (!rating.rating) return null;
  return (
    <div className="place-rating">
      <PlaceRating
        ratings={rating.votes}
        ratingAvg={rating.rating.average}
        onRate={(value) => void rating.rate(value)}
      />
    </div>
  );
}
