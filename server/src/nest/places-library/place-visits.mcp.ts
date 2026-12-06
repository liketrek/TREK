import { ADDON_IDS } from '../../addons';
import { canRead } from '../../mcp/scopes';
import { McpController, Tool, TOOL_ANNOTATIONS_READONLY, ok, type McpContext } from '../../nest-mcp';
import { addonGate } from '../addons/addon-gate';
import { AddonsService } from '../addons/addons.service';
import { McpToolGuardsService } from '../mcp-shared/mcp-tool-guards.service';
import { PlaceMediaService } from './place-media.service';
import { PlaceVisitsService } from './place-visits.service';
import { librarySources } from './places-library.mcp';
import type { LibraryUser } from './places-library.service';
import {
  idSchema,
  placesLibraryDetailRequestSchema,
  placeVisitsForPlaceQuerySchema,
  placeVisitsListQuerySchema,
  type PlaceVisitsForPlaceQuery,
  type PlaceVisitsListQuery,
  type PlacesLibraryDetailRequest,
} from '@trek/shared';

const DERIVED =
  'Visits are read from the trips, never entered: a place counts as visited on a dated day up to today it is planned on, in a trip you own or are a member of, when the stop names no one or names you. Each place counts once per day.';

const tripInput = { tripId: idSchema };
const readsTripVisits = (ctx: McpContext) => librarySources(ctx.scopes).trips;

/**
 * D7/PLC-10, PLC-19, PLC-20, PLC-23 over the same services and checks as
 * /api/place-visits, /api/trips/:tripId/place-visits and the media route of
 * All places. The full visit histories include trip and day information and
 * the roster, so they require trip and place read access. The media of an entry of All places sits behind the Collections
 * addon like the rest of the library.
 */
@McpController()
export class PlaceVisitsMcp {
  constructor(
    private readonly visits: PlaceVisitsService,
    private readonly media: PlaceMediaService,
    private readonly guards: McpToolGuardsService,
    // Read by the addon gate of the media tool.
    readonly addons: AddonsService,
  ) {}

  private async user(userId: number): Promise<LibraryUser> {
    return { id: userId, role: (await this.guards.isAdminUser(userId)) ? 'admin' : 'user' };
  }

  @Tool({
    name: 'list_place_visits',
    description: `Your visits, newest day first, of one trip (trip_id) or of all, paged with limit and offset, each with its day, time, trip, trip place, day and who it counts for. ${DERIVED}`,
    inputSchema: placeVisitsListQuerySchema.shape,
    annotations: TOOL_ANNOTATIONS_READONLY,
    access: readsTripVisits,
  })
  async listPlaceVisits(input: PlaceVisitsListQuery, ctx: McpContext) {
    return ok(await this.visits.list(await this.user(ctx.userId), input, librarySources(ctx.scopes)));
  }

  @Tool({
    name: 'get_place_visit_history',
    description: `Your visits at one place of All places, opened from a trip place (kind trip) or a saved place (kind list), newest first, plus visit_count and last_visit. A day counts once however many trips or lists hold the place. ${DERIVED}`,
    inputSchema: placeVisitsForPlaceQuerySchema.shape,
    annotations: TOOL_ANNOTATIONS_READONLY,
    access: readsTripVisits,
  })
  async getPlaceVisitHistory(input: PlaceVisitsForPlaceQuery, ctx: McpContext) {
    return ok(
      await this.visits.forPlace(await this.user(ctx.userId), input.kind, input.id, librarySources(ctx.scopes)),
    );
  }

  @Tool({
    name: 'list_my_visited_trip_places',
    description: `The trip's places you visited (place_ids), counting the days at each trip place and at the same place on your other trips, with visit_count and last_visit. ${DERIVED}`,
    inputSchema: tripInput,
    annotations: TOOL_ANNOTATIONS_READONLY,
    access: { group: 'places', mode: 'read' },
  })
  async listMyVisitedTripPlaces({ tripId }: { tripId: number }, ctx: McpContext) {
    return ok(await this.visits.tripVisited(tripId, await this.user(ctx.userId)));
  }

  @Tool({
    name: 'get_library_place_media',
    description:
      'The pictures, journey photos and trip files of one entry of All places, opened from a trip place or a saved place, each with the trip, list or journey it comes from. Only journeys and trips you can open contribute.',
    inputSchema: placesLibraryDetailRequestSchema.shape,
    annotations: TOOL_ANNOTATIONS_READONLY,
    when: addonGate(ADDON_IDS.COLLECTIONS),
    access: { group: 'collections', mode: 'read' },
  })
  async getLibraryPlaceMedia(input: PlacesLibraryDetailRequest, ctx: McpContext) {
    return ok(
      await this.media.media(await this.user(ctx.userId), input.kind, input.id, {
        sources: librarySources(ctx.scopes),
        journey: canRead(ctx.scopes, 'journey'),
        files: canRead(ctx.scopes, 'files'),
      }),
    );
  }
}
