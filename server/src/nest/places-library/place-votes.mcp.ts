import { ADDON_IDS } from '../../addons';
import { canWrite, placeCopyReach } from '../../mcp/scopes';
import { McpController, Tool, TOOL_ANNOTATIONS_WRITE, ok, type McpContext } from '../../nest-mcp';
import { addonGate } from '../addons/addon-gate';
import { AddonsService } from '../addons/addons.service';
import { McpToolGuardsService } from '../mcp-shared/mcp-tool-guards.service';
import { TripAccessService } from '../trip-membership/trip-access.service';
import { PlaceVotesService, type VoteEvents } from './place-votes.service';
import {
  collectionPlaceRateToolInputSchema,
  placeRateToolInputSchema,
  placesLibraryRateToolInputSchema,
  type CollectionPlaceRateToolInput,
  type PlaceRateToolInput,
  type PlacesLibraryRateToolInput,
} from '@trek/shared';

const collectionsAddonOn = addonGate(ADDON_IDS.COLLECTIONS);

/** A vote on an entry lands in lists and trips alike, so a token needs to write both. */
const votesInListsAndTrips = (ctx: McpContext) => canWrite(ctx.scopes, 'collections') && canWrite(ctx.scopes, 'places');

const ONE_VOTE =
  'A vote belongs to the person: it is the same on every copy of the place they have (the copies list_all_places shows as one entry, in the lists they belong to and the trips they are on), so it is set or cleared on all of them at once, on the trip copies with the places:write scope and on the list copies with collections:write. Each list and trip shows only its own members their votes.';

/** A refusal as the tool answers it: the text alone, marked as an error. */
function refusal(text: string) {
  return { content: [{ type: 'text' as const, text }], isError: true };
}

/**
 * MCP's way out for a vote: each trip place to its trip's room, no socket to
 * skip, and onto the person's other copies only of the kinds the token may
 * write: trip places with `places:write`, saved places with `collections:write`.
 */
function mcpEvents(guards: McpToolGuardsService, ctx: McpContext): VoteEvents {
  return {
    trip: (tripId, place) => guards.safeBroadcast(tripId, 'place:updated', { place }),
    reach: placeCopyReach(ctx.scopes),
  };
}

/**
 * The vote on a trip place over PlaceVotesService and the check of its route:
 * any member of the trip, place_edit not asked. With the trip's place tools
 * in the assistant's core.
 */
@McpController()
export class PlaceVotesMcp {
  constructor(
    private readonly votes: PlaceVotesService,
    private readonly trips: TripAccessService,
    private readonly guards: McpToolGuardsService,
  ) {}

  @Tool({
    name: 'rate_place',
    description: `Set or clear the current user's 1-5 star rating on a trip place (#1435). Every trip member rates independently; the place shows the average. Omit rating (or pass null) to remove the user's vote. ${ONE_VOTE} Use the ratings to capture the user's preferences and shape the itinerary around highly-rated places.`,
    inputSchema: placeRateToolInputSchema.shape,
    annotations: TOOL_ANNOTATIONS_WRITE,
    access: { group: 'places', mode: 'write' },
  })
  async ratePlace({ tripId, placeId, rating }: PlaceRateToolInput, ctx: McpContext) {
    // Rating is a personal vote: any trip member may cast one, place_edit not required.
    if (!(await this.trips.findAccessible(tripId, ctx.userId))) return refusal('Trip not found or access denied.');
    const place = await this.votes.voteOnTripPlace(
      ctx.userId,
      String(tripId),
      String(placeId),
      rating ?? null,
      mcpEvents(this.guards, ctx),
    );
    if (!place) return refusal('Place not found.');
    return ok({ place });
  }
}

/**
 * The votes on a saved place (any member of the list, viewers too) and on an
 * entry of All places, over PlaceVotesService and the checks of their routes,
 * behind the Collections addon like the rest of the lists.
 */
@McpController()
export class PlaceVotesLibraryMcp {
  constructor(
    private readonly votes: PlaceVotesService,
    private readonly guards: McpToolGuardsService,
    // Read by the addon gate of every tool here.
    readonly addons: AddonsService,
  ) {}

  @Tool({
    name: 'rate_collection_place',
    description: `Set or clear the current user's 1-5 star rating on a saved collection place (#1435). Every member rates independently; the place shows the average. Pass null (or omit rating) to remove the user's vote. ${ONE_VOTE} Ratings a member casts here follow the place into any trip it is later copied to. Use the ratings to capture the user's preferences.`,
    inputSchema: collectionPlaceRateToolInputSchema.shape,
    annotations: TOOL_ANNOTATIONS_WRITE,
    when: collectionsAddonOn,
    access: { group: 'collections', mode: 'write' },
  })
  async rateCollectionPlace({ placeId, rating }: CollectionPlaceRateToolInput, ctx: McpContext) {
    try {
      return ok({
        place: await this.votes.voteOnSavedPlace(ctx.userId, placeId, rating ?? null, mcpEvents(this.guards, ctx)),
      });
    } catch (err) {
      return refusal(err instanceof Error ? err.message : 'Operation failed');
    }
  }

  @Tool({
    name: 'rate_library_place',
    description: `Set or clear the current user's 1-5 star rating on an entry of All places, named by its key from list_all_places (own:<id>, trip:<place_id> or list:<collection_place_id>). Pass null (or omit rating) to remove the vote. ${ONE_VOTE} Answers the entry's rating: average and count over every person's one vote on the copies the user can see, and mine.`,
    inputSchema: placesLibraryRateToolInputSchema.shape,
    annotations: TOOL_ANNOTATIONS_WRITE,
    when: collectionsAddonOn,
    access: votesInListsAndTrips,
  })
  async rateLibraryPlace({ key, rating }: PlacesLibraryRateToolInput, ctx: McpContext) {
    return ok(await this.votes.voteOnEntry(ctx.userId, key, rating ?? null, mcpEvents(this.guards, ctx)));
  }
}
