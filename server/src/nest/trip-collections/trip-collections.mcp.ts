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
import { TripCollectionsService } from './trip-collections.service';
import { idSchema, tripCollectionLinkRequestSchema } from '@trek/shared';

/** Reading a trip's linked lists reads the trip and the lists. */
const readsTripAndLists = (ctx: McpContext) => canRead(ctx.scopes, 'collections') && canReadTrips(ctx.scopes);
/** Linking changes the trip's places panel and needs the list to be readable. */
const linksLists = (ctx: McpContext) => canWrite(ctx.scopes, 'places') && canRead(ctx.scopes, 'collections');

const tripInput = { tripId: idSchema };
const linkInput = { tripId: idSchema, collection_id: tripCollectionLinkRequestSchema.shape.collection_id };

/**
 * PLC-15/PLC-16 over MCP: the same service, the same 'place_edit' and list
 * checks as `/api/trips/:tripId/collections`, behind the Collections addon.
 */
@McpController()
export class TripCollectionsMcp {
  constructor(
    private readonly tripCollections: TripCollectionsService,
    private readonly guards: McpToolGuardsService,
    // Read by the addon gate of every tool here.
    readonly addons: AddonsService,
  ) {}

  @Tool({
    name: 'list_trip_collections',
    description:
      'The lists of saved places linked to a trip that you can open (lists linked by others that are closed to you are left out), with your role on each, how many places it holds, and whether you may link or unlink lists on this trip.',
    inputSchema: tripInput,
    annotations: TOOL_ANNOTATIONS_READONLY,
    when: addonGate(ADDON_IDS.COLLECTIONS),
    access: readsTripAndLists,
  })
  async listTripCollections({ tripId }: { tripId: number }, ctx: McpContext) {
    const { role } = await this.guards.tripWriter(tripId, ctx.userId);
    return ok(await this.tripCollections.list(tripId, { id: ctx.userId, role }));
  }

  @Tool({
    name: 'get_trip_collection_places',
    description:
      'The saved places with a position of every list linked to the trip that you can open, for the trip map: id, collection_id, name, lat, lng, category, status and in_trip (with trip_place_id) when the trip already has that place. Add one to the trip with copy_collection_places_to_trip.',
    inputSchema: tripInput,
    annotations: TOOL_ANNOTATIONS_READONLY,
    when: addonGate(ADDON_IDS.COLLECTIONS),
    access: readsTripAndLists,
  })
  async getTripCollectionPlaces({ tripId }: { tripId: number }, ctx: McpContext) {
    const { role } = await this.guards.tripWriter(tripId, ctx.userId);
    return ok(await this.tripCollections.layer(tripId, { id: ctx.userId, role }));
  }

  @Tool({
    name: 'link_collection_to_trip',
    description:
      'Link one of the lists of saved places you can open to a trip, so the trip can show its places. Gives no one access: members see the list only if it is open to them anyway. Needs the permission to edit the trip places.',
    inputSchema: linkInput,
    annotations: TOOL_ANNOTATIONS_WRITE,
    when: addonGate(ADDON_IDS.COLLECTIONS),
    access: linksLists,
  })
  async linkCollectionToTrip({ tripId, collection_id }: { tripId: number; collection_id: number }, ctx: McpContext) {
    const writer = await this.guards.tripWriter(tripId, ctx.userId);
    return ok(await this.tripCollections.link(tripId, collection_id, writer));
  }

  @Tool({
    name: 'unlink_collection_from_trip',
    description:
      'Unlink a list of saved places from a trip. The list and its places stay as they are. Needs the permission to edit the trip places; the list need not be open to you, so a link nobody on the trip can open any more can still be taken off.',
    inputSchema: linkInput,
    annotations: TOOL_ANNOTATIONS_DELETE,
    when: addonGate(ADDON_IDS.COLLECTIONS),
    access: linksLists,
  })
  async unlinkCollectionFromTrip(
    { tripId, collection_id }: { tripId: number; collection_id: number },
    ctx: McpContext,
  ) {
    const writer = await this.guards.tripWriter(tripId, ctx.userId);
    return ok(await this.tripCollections.unlink(tripId, collection_id, writer));
  }
}
