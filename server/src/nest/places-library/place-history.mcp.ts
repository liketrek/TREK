import { ADDON_IDS } from '../../addons';
import { canRead, canReadTrips } from '../../mcp/scopes';
import { McpController, Tool, TOOL_ANNOTATIONS_READONLY, ok, type McpContext } from '../../nest-mcp';
import { addonGate } from '../addons/addon-gate';
import { AddonsService } from '../addons/addons.service';
import { McpToolGuardsService } from '../mcp-shared/mcp-tool-guards.service';
import { PlaceHistoryService } from './place-history.service';
import { librarySources } from './places-library.mcp';
import {
  PLACE_HISTORY_PAGE_DEFAULT,
  PLACE_HISTORY_PAGE_MAX,
  placeHistoryRequestSchema,
  type PlaceHistoryRequest,
} from '@trek/shared';

/** The history spans the entry's trips and lists, so a token needs to read both. */
const readsTripsAndLists = (ctx: McpContext) => canRead(ctx.scopes, 'collections') && canReadTrips(ctx.scopes);

/**
 * PLC-14 over MCP: the same service and the same reach as
 * `GET /api/addons/collections/library/places/{trip|list}/:id/history`.
 */
@McpController()
export class PlaceHistoryMcp {
  constructor(
    private readonly history: PlaceHistoryService,
    private readonly guards: McpToolGuardsService,
    // Read by the addon gate of the tool.
    readonly addons: AddonsService,
  ) {}

  @Tool({
    name: 'get_library_place_history',
    description: `What changed in the details of one entry of All places, opened from a trip place (kind trip, place_id) or a saved place (kind list, collection_place_id): newest first, ${PLACE_HISTORY_PAGE_DEFAULT} at a time unless limit says otherwise (at most ${PLACE_HISTORY_PAGE_MAX}), over the trips and lists of the entry you can open. Each change has its origin (trip with trip_title, or list with collection_name), field (name, address, position as "lat,lng", category by name, description, notes, website, phone, image, opening_hours, status), old_value and new_value, editor (id, username; null when the account is gone or TREK filled the value in itself, then automatic is true) and changed_at (UTC). A value that was cleared leaves no change behind, and its earlier changes are gone too. next_cursor, passed back as cursor, goes on; null on the last page. Changes nothing.`,
    inputSchema: placeHistoryRequestSchema.shape,
    annotations: TOOL_ANNOTATIONS_READONLY,
    when: addonGate(ADDON_IDS.COLLECTIONS),
    access: readsTripsAndLists,
  })
  async getLibraryPlaceHistory(input: PlaceHistoryRequest, ctx: McpContext) {
    const role = (await this.guards.isAdminUser(ctx.userId)) ? 'admin' : 'user';
    return ok(
      await this.history.history(
        { id: ctx.userId, role },
        input.kind,
        input.id,
        {
          cursor: input.cursor,
          limit: input.limit,
        },
        librarySources(ctx.scopes),
      ),
    );
  }
}
