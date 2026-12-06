import { ADDON_IDS } from '../../addons';
import { canRead, canReadTrips, canWrite } from '../../mcp/scopes';
import {
  McpController,
  Tool,
  TOOL_ANNOTATIONS_DELETE,
  TOOL_ANNOTATIONS_READONLY,
  TOOL_ANNOTATIONS_WRITE,
  ok,
  type McpContext,
} from '../../nest-mcp';
import { addonGate } from '../addons/addon-gate';
import { AddonsService } from '../addons/addons.service';
import { McpToolGuardsService } from '../mcp-shared/mcp-tool-guards.service';
import { PlaceActivitiesLibraryService } from './place-activities-library.service';
import { ACTIVITY_FIELDS } from './place-activities.mcp';
import { PlaceActivitiesService } from './place-activities.service';
import {
  idSchema,
  placeLibraryActivitiesRequestSchema,
  savedPlaceActivityLinkRequestSchema,
  type PlaceLibraryActivitiesRequest,
} from '@trek/shared';

/** A saved place's kept tours are the list's. */
const readsList = (ctx: McpContext) => canRead(ctx.scopes, 'collections');
const writesList = (ctx: McpContext) => canWrite(ctx.scopes, 'collections');
/** An entry of All places spans trips (with their bookings) and lists. */
const readsEntry = (ctx: McpContext) =>
  canRead(ctx.scopes, 'collections') &&
  canReadTrips(ctx.scopes) &&
  canRead(ctx.scopes, 'places') &&
  canRead(ctx.scopes, 'reservations');

const savedPlaceInput = { collection_place_id: idSchema };
const savedLinkInput = { ...savedPlaceInput, ...savedPlaceActivityLinkRequestSchema.shape };

/**
 * PLC-18 over MCP, the list side: the same services, permissions and addon
 * rules as `/api/addons/collections/places/:placeId/activities` and the All
 * places reads. The assistant loads these with the collections; the trip
 * tools are PlaceActivitiesMcp.
 */
@McpController()
export class SavedPlaceActivitiesMcp {
  constructor(
    private readonly activities: PlaceActivitiesService,
    private readonly library: PlaceActivitiesLibraryService,
    private readonly guards: McpToolGuardsService,
    // Read by the addon gate of every tool here.
    readonly addons: AddonsService,
  ) {}

  @Tool({
    name: 'list_saved_place_activities',
    description: `The tours kept in a list that one of its saved places is linked to; a place moved in from another list brings none of that list's tours along. ${ACTIVITY_FIELDS} can_link says whether you may link more (any list role but viewer, and Tours on).`,
    inputSchema: savedPlaceInput,
    annotations: TOOL_ANNOTATIONS_READONLY,
    when: addonGate(ADDON_IDS.COLLECTIONS),
    access: readsList,
  })
  async listSavedPlaceActivities({ collection_place_id }: { collection_place_id: number }, ctx: McpContext) {
    return ok(await this.activities.savedPlace(ctx.userId, collection_place_id));
  }

  @Tool({
    name: 'list_saved_place_activity_candidates',
    description:
      'The tours kept in the list of a saved place not linked to it yet, which link_saved_place_tour can link. None while Tours is off.',
    inputSchema: savedPlaceInput,
    annotations: TOOL_ANNOTATIONS_READONLY,
    when: addonGate(ADDON_IDS.COLLECTIONS),
    access: readsList,
  })
  async listSavedPlaceActivityCandidates({ collection_place_id }: { collection_place_id: number }, ctx: McpContext) {
    return ok(await this.activities.savedCandidates(ctx.userId, collection_place_id));
  }

  @Tool({
    name: 'link_saved_place_tour',
    description:
      'Link a tour kept in the same list to a saved place. Changes neither. Needs a list role other than viewer and the Tours addon.',
    inputSchema: savedLinkInput,
    annotations: TOOL_ANNOTATIONS_WRITE,
    when: addonGate(ADDON_IDS.COLLECTIONS),
    access: writesList,
  })
  async linkSavedPlaceTour(
    { collection_place_id, collection_tour_id }: { collection_place_id: number; collection_tour_id: number },
    ctx: McpContext,
  ) {
    return ok(await this.activities.linkSaved(ctx.userId, collection_place_id, { collection_tour_id }));
  }

  @Tool({
    name: 'unlink_saved_place_tour',
    description:
      'Take the link of a saved place to a kept tour off; the tour stays in the list. Needs a list role other than viewer and the Tours addon.',
    inputSchema: savedLinkInput,
    annotations: TOOL_ANNOTATIONS_DELETE,
    when: addonGate(ADDON_IDS.COLLECTIONS),
    access: writesList,
  })
  async unlinkSavedPlaceTour(
    { collection_place_id, collection_tour_id }: { collection_place_id: number; collection_tour_id: number },
    ctx: McpContext,
  ) {
    return ok(await this.activities.unlinkSaved(ctx.userId, collection_place_id, collection_tour_id));
  }

  @Tool({
    name: 'get_library_place_activities',
    description: `The bookings and tours of one entry of All places, opened from a trip place (kind trip, place_id) or a saved place (kind list, collection_place_id), over the trips and lists of the entry you can open; each activity once. ${ACTIVITY_FIELDS} source names the trip place or saved place it belongs to. sources lists the origins of the entry with can_link, to link more with link_place_activity or link_saved_place_tour.`,
    inputSchema: placeLibraryActivitiesRequestSchema.shape,
    annotations: TOOL_ANNOTATIONS_READONLY,
    when: addonGate(ADDON_IDS.COLLECTIONS),
    access: readsEntry,
  })
  async getLibraryPlaceActivities(input: PlaceLibraryActivitiesRequest, ctx: McpContext) {
    const role = (await this.guards.isAdminUser(ctx.userId)) ? 'admin' : 'user';
    return ok(await this.library.entry({ id: ctx.userId, role }, input.kind, input.id));
  }
}
