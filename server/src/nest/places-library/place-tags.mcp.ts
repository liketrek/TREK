import { ADDON_IDS } from '../../addons';
import { canReadTrips, canWrite } from '../../mcp/scopes';
import { McpController, Tool, TOOL_ANNOTATIONS_WRITE, ok, type McpContext } from '../../nest-mcp';
import { addonGate } from '../addons/addon-gate';
import { AddonsService } from '../addons/addons.service';
import { McpToolGuardsService } from '../mcp-shared/mcp-tool-guards.service';
import { PlaceTagsService } from './place-tags.service';
import type { LibraryUser } from './places-library.service';
import {
  PLACES_LIBRARY_TAG_KEYS_MAX,
  PLACES_LIBRARY_TAGS_MAX,
  placesLibraryBulkTagsRequestSchema,
  placesLibraryEntryTagsRequestSchema,
  type PlacesLibraryBulkTagsRequest,
  type PlacesLibraryEntryTagsRequest,
} from '@trek/shared';

/** Tagging writes only the user's own rows, under the lists' write scope, over trips and lists alike. */
const writesOwnTags = (ctx: McpContext) => canWrite(ctx.scopes, 'collections') && canReadTrips(ctx.scopes);

const PRIVATE =
  'The tags are your personal tags (list_tags, create_tag) and stay private: no trip place and no saved place changes, and no one else sees them. To share some with a trip, copy the place with copy_collection_places_to_trip and personal_tag_ids.';

/**
 * PLC-21 over the same service and checks as the REST routes under
 * /api/addons/collections/library/places/tags: the user's personal tags on
 * the entries of All places.
 */
@McpController()
export class PlaceTagsMcp {
  constructor(
    private readonly tags: PlaceTagsService,
    private readonly guards: McpToolGuardsService,
    // Read by the addon gate of every tool here.
    readonly addons: AddonsService,
  ) {}

  private async user(userId: number): Promise<LibraryUser> {
    return { id: userId, role: (await this.guards.isAdminUser(userId)) ? 'admin' : 'user' };
  }

  @Tool({
    name: 'set_library_place_tags',
    description: `Set which of your personal tags an entry of All places carries, by its key from list_all_places (own:<id>, trip:<place id> or list:<saved place id>): exactly tag_ids from now on (at most ${PLACES_LIBRARY_TAGS_MAX}), an empty list takes every tag off. Answers the entry with its tags. ${PRIVATE}`,
    inputSchema: placesLibraryEntryTagsRequestSchema.shape,
    annotations: TOOL_ANNOTATIONS_WRITE,
    when: addonGate(ADDON_IDS.COLLECTIONS),
    access: writesOwnTags,
  })
  async setLibraryPlaceTags(input: PlacesLibraryEntryTagsRequest, ctx: McpContext) {
    return ok(await this.tags.setForEntry(await this.user(ctx.userId), input));
  }

  @Tool({
    name: 'tag_library_places',
    description: `Put personal tags on several entries of All places at once (add) and take others off them (remove), by their keys from list_all_places (at most ${PLACES_LIBRARY_TAG_KEYS_MAX} keys); a tag already on an entry stays. Every key must name an entry you reach and every id one of your personal tags, else nothing changes. Answers the entries with their tags. ${PRIVATE}`,
    inputSchema: placesLibraryBulkTagsRequestSchema.shape,
    annotations: TOOL_ANNOTATIONS_WRITE,
    when: addonGate(ADDON_IDS.COLLECTIONS),
    access: writesOwnTags,
  })
  async tagLibraryPlaces(input: PlacesLibraryBulkTagsRequest, ctx: McpContext) {
    return ok(await this.tags.bulk(await this.user(ctx.userId), input));
  }
}
