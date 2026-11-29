import { ADDON_IDS } from '../../addons';
import type { User } from '../../types';
import { AddonGuard } from '../addons/addon.guard';
import { RequireAddon } from '../addons/require-addon.decorator';
import { CurrentUser } from '../auth-core/current-user.decorator';
import { JwtAuthGuard } from '../auth-core/jwt-auth.guard';
import { notFound } from '../common/domain-error';
import { ResponseContract } from '../common/response-contract';
import { rowId } from '../common/row-id.pipe';
import { TripAccessGuard } from '../permissions/trip-access.guard';
import { PlacesService } from '../places/places.service';
import type { VoteEvents } from './place-votes.service';
import { PlaceVotesService } from './place-votes.service';
import { PlaceRatingDto, PlacesLibraryRateDto, PlacesLibraryUnrateQueryDto } from './places-library.dto';
import { Body, Controller, Delete, Headers, Param, Put, Query, UseGuards } from '@nestjs/common';
import {
  collectionPlaceRateResponseSchema,
  placeRateResponseSchema,
  placesLibraryRateResponseSchema,
} from '@trek/shared';

/** REST's way out for a vote: each trip place to its trip's room, the caller's socket skipped on the copy voted on. */
function restEvents(places: PlacesService, socketId: string | undefined): VoteEvents {
  return {
    trip: (tripId, place, voted) =>
      places.broadcast(String(tripId), 'place:updated', { place }, voted ? socketId : undefined),
    socketId,
  };
}

/**
 * The vote on a saved place (#1435) and on an entry of All places, under the
 * Collections addon like every list route. A vote on one copy of a place is
 * the person's vote on all of its copies (PlaceVotesService); the route, its
 * check and its answer are the ones the list route always had.
 */
@Controller('api/addons/collections')
@UseGuards(AddonGuard, JwtAuthGuard)
@RequireAddon(ADDON_IDS.COLLECTIONS, 'Collections')
export class PlaceVotesListController {
  constructor(
    private readonly votes: PlaceVotesService,
    private readonly places: PlacesService,
  ) {}

  @Put('places/:pid/rating')
  @ResponseContract(collectionPlaceRateResponseSchema)
  setRating(
    @CurrentUser() user: User,
    @Param('pid', rowId('Place not found')) pid: number,
    @Body() body: PlaceRatingDto,
    @Headers('x-socket-id') socketId?: string,
  ) {
    return this.votes.voteOnSavedPlace(user.id, pid, body.rating, restEvents(this.places, socketId));
  }

  @Delete('places/:pid/rating')
  @ResponseContract(collectionPlaceRateResponseSchema)
  clearRating(
    @CurrentUser() user: User,
    @Param('pid', rowId('Place not found')) pid: number,
    @Headers('x-socket-id') socketId?: string,
  ) {
    return this.votes.voteOnSavedPlace(user.id, pid, null, restEvents(this.places, socketId));
  }

  /** The user's vote on an entry of All places, by its key, on every copy of it they may vote on. */
  @Put('library/places/rating')
  @ResponseContract(placesLibraryRateResponseSchema)
  rateEntry(@CurrentUser() user: User, @Body() body: PlacesLibraryRateDto, @Headers('x-socket-id') socketId?: string) {
    return this.votes.voteOnEntry(user.id, body.key, body.rating, restEvents(this.places, socketId));
  }

  @Delete('library/places/rating')
  @ResponseContract(placesLibraryRateResponseSchema)
  unrateEntry(
    @CurrentUser() user: User,
    @Query() query: PlacesLibraryUnrateQueryDto,
    @Headers('x-socket-id') socketId?: string,
  ) {
    return this.votes.voteOnEntry(user.id, query.key, null, restEvents(this.places, socketId));
  }
}

/**
 * The vote on a trip place (#1435), the routes and answers the trip's place
 * routes always had: every member may vote, place_edit is not asked, and the
 * vote lands on the person's other copies of the place too.
 */
@Controller('api/trips/:tripId/places')
@UseGuards(JwtAuthGuard)
export class PlaceVotesTripController {
  constructor(
    private readonly votes: PlaceVotesService,
    private readonly places: PlacesService,
  ) {}

  @Put(':id/rating')
  @ResponseContract(placeRateResponseSchema)
  async rate(
    @CurrentUser() user: User,
    @Param('tripId') tripId: string,
    @Param('id') id: string,
    @Body() body: PlaceRatingDto,
    @Headers('x-socket-id') socketId?: string,
  ) {
    // In the handler, not a guard: the body's 400 has always come before the trip's 404 here.
    if (!(await this.places.verifyTripAccess(tripId, user.id))) throw notFound('Trip not found');
    return this.vote(user, tripId, id, body.rating, socketId);
  }

  @Delete(':id/rating')
  @UseGuards(TripAccessGuard)
  @ResponseContract(placeRateResponseSchema)
  async unrate(
    @CurrentUser() user: User,
    @Param('tripId') tripId: string,
    @Param('id') id: string,
    @Headers('x-socket-id') socketId?: string,
  ) {
    return this.vote(user, tripId, id, null, socketId);
  }

  private async vote(user: User, tripId: string, id: string, rating: number | null, socketId: string | undefined) {
    const place = await this.votes.voteOnTripPlace(user.id, tripId, id, rating, restEvents(this.places, socketId));
    if (!place) throw notFound('Place not found');
    return { place };
  }
}
