import { ADDON_IDS } from '../../addons';
import { canRead, canReadTrips, canWrite } from '../../mcp/scopes';
import {
  McpController,
  Tool,
  TOOL_ANNOTATIONS_NON_IDEMPOTENT,
  TOOL_ANNOTATIONS_READONLY,
  TOOL_ANNOTATIONS_WRITE,
  ok,
  type McpContext,
} from '../../nest-mcp';
import { addonGate } from '../addons/addon-gate';
import { AddonsService } from '../addons/addons.service';
import { McpToolGuardsService } from '../mcp-shared/mcp-tool-guards.service';
import { PlaceDuplicatesService } from './place-duplicates.service';
import { PlaceIdentitiesService } from './place-identities.service';
import type { LibraryUser } from './places-library.service';
import {
  PLACES_LIBRARY_DUPLICATES_PAGE_DEFAULT,
  PLACES_LIBRARY_DUPLICATES_PAGE_MAX,
  placesLibraryDuplicatesQuerySchema,
  placesLibraryLinkRequestSchema,
  placesLibraryMergeRequestSchema,
  placesLibraryPairRequestSchema,
  placesLibraryUndoMergeRequestSchema,
  placesLibraryUnlinkRequestSchema,
  type PlacesLibraryDuplicatesQuery,
  type PlacesLibraryLinkRequest,
  type PlacesLibraryMergeRequest,
  type PlacesLibraryPairRequest,
  type PlacesLibraryUndoMergeRequest,
  type PlacesLibraryUse,
} from '@trek/shared';

/** The own places group trips and lists, so a token reads trips and lists. */
const readsTripsAndLists = (ctx: McpContext) =>
  canRead(ctx.scopes, 'collections') && canReadTrips(ctx.scopes) && canRead(ctx.scopes, 'places');
/** Changing them writes only the user's own grouping, under the lists' write scope. */
const writesOwnPlaces = (ctx: McpContext) => canWrite(ctx.scopes, 'collections') && readsTripsAndLists(ctx);

const OWN_ONLY =
  'Only your own view of All places changes: no trip place and no saved place is renamed, moved or deleted, and no one else sees it.';

/**
 * D5/PLC-13 over the same services and checks as the REST routes under
 * /api/addons/collections/library: the user's own places, the duplicate
 * suggestions and merges.
 */
@McpController()
export class PlaceIdentitiesMcp {
  constructor(
    private readonly identities: PlaceIdentitiesService,
    private readonly duplicates: PlaceDuplicatesService,
    private readonly guards: McpToolGuardsService,
    // Read by the addon gate of every tool here.
    readonly addons: AddonsService,
  ) {}

  private async user(userId: number): Promise<LibraryUser> {
    return { id: userId, role: (await this.guards.isAdminUser(userId)) ? 'admin' : 'user' };
  }

  @Tool({
    name: 'link_library_places',
    description: `Put trip places and saved places together as one place of your own in All places (list_all_places then shows them as one entry, key own:<id>). Name each by kind trip (place_id) or kind list (collection_place_id). With identity_id they join that own place; without it a new one is made, named and placed like the first one listed. A place that was part of another own place of yours moves. ${OWN_ONLY}`,
    inputSchema: placesLibraryLinkRequestSchema.shape,
    annotations: TOOL_ANNOTATIONS_WRITE,
    when: addonGate(ADDON_IDS.COLLECTIONS),
    access: writesOwnPlaces,
  })
  async linkLibraryPlaces(input: PlacesLibraryLinkRequest, ctx: McpContext) {
    return ok(await this.identities.link(await this.user(ctx.userId), input));
  }

  @Tool({
    name: 'unlink_library_place',
    description: `Take one trip place (kind trip) or saved place (kind list) out of the own place of yours it is part of; it is an entry of its own again. Works also for a place in a trip or list you can no longer open; the answer then holds no entry. Answers the entry it belongs to now. ${OWN_ONLY}`,
    inputSchema: placesLibraryUnlinkRequestSchema.shape,
    annotations: TOOL_ANNOTATIONS_WRITE,
    when: addonGate(ADDON_IDS.COLLECTIONS),
    access: writesOwnPlaces,
  })
  async unlinkLibraryPlace(input: PlacesLibraryUse, ctx: McpContext) {
    return ok(await this.identities.unlink(await this.user(ctx.userId), input));
  }

  @Tool({
    name: 'list_library_duplicates',
    description: `Likely duplicates in All places, ${PLACES_LIBRARY_DUPLICATES_PAGE_DEFAULT} pairs at a time unless limit says otherwise (at most ${PLACES_LIBRARY_DUPLICATES_PAGE_MAX}): two entries that share a provider id (reason provider_id) or carry the same name a few metres apart (reason name_nearby). Each pair has both entries (key, name, position, address, category, provider ids, origins), the fields they differ in and can_merge (false while one side holds a place you can no longer open). Pairs you dismissed stay out. Go on with next_cursor.`,
    inputSchema: placesLibraryDuplicatesQuerySchema.shape,
    annotations: TOOL_ANNOTATIONS_READONLY,
    when: addonGate(ADDON_IDS.COLLECTIONS),
    access: readsTripsAndLists,
  })
  async listLibraryDuplicates(input: PlacesLibraryDuplicatesQuery, ctx: McpContext) {
    return ok(await this.duplicates.list(await this.user(ctx.userId), input));
  }

  @Tool({
    name: 'dismiss_library_duplicate',
    description:
      'Turn a duplicate suggestion of list_library_duplicates down by the keys of its two entries, so it is not suggested again. Changes nothing else.',
    inputSchema: placesLibraryPairRequestSchema.shape,
    annotations: TOOL_ANNOTATIONS_WRITE,
    when: addonGate(ADDON_IDS.COLLECTIONS),
    access: writesOwnPlaces,
  })
  async dismissLibraryDuplicate(input: PlacesLibraryPairRequest, ctx: McpContext) {
    return ok(await this.identities.dismiss(ctx.userId, input.a, input.b));
  }

  @Tool({
    name: 'merge_library_places',
    description: `Merge two entries of All places (by their keys) into one own place that keeps the name and position of leading; every trip place and saved place of both stays where it is and now shows under the merged entry. Refused while either side holds a place you can no longer open. Answers merge_id for undo_library_merge and the merged entry. ${OWN_ONLY}`,
    inputSchema: placesLibraryMergeRequestSchema.shape,
    annotations: TOOL_ANNOTATIONS_NON_IDEMPOTENT,
    when: addonGate(ADDON_IDS.COLLECTIONS),
    access: writesOwnPlaces,
  })
  async mergeLibraryPlaces(input: PlacesLibraryMergeRequest, ctx: McpContext) {
    return ok(await this.identities.merge(await this.user(ctx.userId), input.leading, input.other));
  }

  @Tool({
    name: 'undo_library_merge',
    description:
      'Take a merge of merge_library_places back by its merge_id: both entries are as they were before it. The places the merged entry brought along are its own again, and an own place the merge made for an entry that was none goes again; a place moved since stays where it is now.',
    inputSchema: placesLibraryUndoMergeRequestSchema.shape,
    annotations: TOOL_ANNOTATIONS_NON_IDEMPOTENT,
    when: addonGate(ADDON_IDS.COLLECTIONS),
    access: writesOwnPlaces,
  })
  async undoLibraryMerge(input: PlacesLibraryUndoMergeRequest, ctx: McpContext) {
    return ok(await this.identities.undoMerge(await this.user(ctx.userId), input.merge_id));
  }
}
