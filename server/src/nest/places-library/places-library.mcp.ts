import { ADDON_IDS } from '../../addons';
import { canRead, canReadTrips } from '../../mcp/scopes';
import { McpController, Tool, TOOL_ANNOTATIONS_READONLY, ok, okCompact, type McpContext } from '../../nest-mcp';
import { addonGate } from '../addons/addon-gate';
import { AddonsService } from '../addons/addons.service';
import { McpToolGuardsService } from '../mcp-shared/mcp-tool-guards.service';
import { PlacesLibraryService, type LibraryUser } from './places-library.service';
import {
  PLACES_LIBRARY_PAGE_DEFAULT,
  PLACES_LIBRARY_PAGE_MAX,
  placesLibraryDetailRequestSchema,
  placesLibraryQuerySchema,
  type PlacesLibraryDetailRequest,
  type PlacesLibraryQuery,
} from '@trek/shared';

/**
 * How long a page may run as JSON. The in-app assistant cuts a tool answer at
 * 40,000 characters, so a page ends before that and next_cursor goes on after
 * its last entry, as list_collection_places does.
 */
const PAGE_CHARS = 30_000;

/** The list reads trips and lists alike, so a token needs to read both. */
const readsTripsAndLists = (ctx: McpContext) => canRead(ctx.scopes, 'collections') && canReadTrips(ctx.scopes);

export function librarySources(scopes: McpContext['scopes']) {
  return { trips: canReadTrips(scopes) && canRead(scopes, 'places'), lists: canRead(scopes, 'collections') };
}

/**
 * PLC-07/PLC-08 "All places" over the same service and the same checks as
 * REST: the lists and trips the user can open, read anew for every call.
 */
@McpController()
export class PlacesLibraryMcp {
  constructor(
    private readonly library: PlacesLibraryService,
    private readonly guards: McpToolGuardsService,
    // Read by the addon gate of every tool here.
    readonly addons: AddonsService,
  ) {}

  private async user(userId: number): Promise<LibraryUser> {
    return { id: userId, role: (await this.guards.isAdminUser(userId)) ? 'admin' : 'user' };
  }

  @Tool({
    name: 'list_all_places',
    description: `Page through every place the user has: the saved places of every list they can open and the places of every trip they can open, by name (sort: name, the default), last changed first (sort: updated) or by votes (sort: rating: the highest average first, entries without votes last), ${PLACES_LIBRARY_PAGE_DEFAULT} at a time unless limit says otherwise (at most ${PLACES_LIBRARY_PAGE_MAX}). Tours, tracks and road trip stops of the drive are left out; lodging counts as a place. A saved place and a trip place are one entry only when the saved place came from that trip place and both agree (the same provider id, or the same name at the same spot); otherwise they are separate entries, unless the user put them together as an own place of theirs (link_library_places, merge_library_places). Each entry has a key (trip:<place id>, list:<saved place id>, or own:<id> for an own place), identity_id (the own place's id, null for any other entry), name, address, lat, lng, category, image_url and its origins: kind trip (trip_id, trip_title, trip_start, trip_end, trip_cover, place_id, can_edit, read_only) or kind list (collection_id, collection_name, collection_color, collection_icon, collection_place_id, status, can_edit). Each entry also carries tags (name, color): the tags of the lists and trips it is in, a list's labels on its saved place and a trip's tags on its trip place, which everyone on that list or trip sees; a name stands once, whatever its case. They are changed in the list (update_collection_place label_ids) or the trip (update_place tags). Each entry carries rating too: average, count and mine over every person's one vote on the copies the user reaches, and votes (user_id, username, avatar_url, rating) naming each person counted. No notes; get_library_place reads one entry in full. Filter by q (name or address), category_id, kind, collection_id, trip_id, status (a list status) or tags (tag names, case ignored: entries carrying a tag of one of them in any of their lists or trips), and min_rating (1 to 5: only entries whose average vote is at least that, entries without votes left out); a list filter and a trip filter do not go together. Next to the page: total (what every filter matches), counts (all, trip, list for q, category_id, tags and min_rating alone) and next_cursor, passed back as cursor for the next page, null on the last. A page can end before limit, so always go on at next_cursor.`,
    inputSchema: placesLibraryQuerySchema.shape,
    annotations: TOOL_ANNOTATIONS_READONLY,
    when: addonGate(ADDON_IDS.COLLECTIONS),
    access: readsTripsAndLists,
  })
  async listAllPlaces(input: PlacesLibraryQuery, ctx: McpContext) {
    return okCompact(
      await this.library.list(await this.user(ctx.userId), input, {
        maxChars: PAGE_CHARS,
        sources: librarySources(ctx.scopes),
      }),
    );
  }

  @Tool({
    name: 'get_library_place',
    description:
      'One entry of list_all_places in full, named by one of its origins: kind trip with a trip place_id, or kind list with a collection_place_id. Answers the entry with every origin, and for each origin what it keeps on its own, in the same order: info (name, address, lat, lng, description, website, phone, image_url and category as that origin stores them, so two origins may differ), notes, rating (average, count, mine), tags (the labels of the list on the saved place, or the tags of the trip on the trip place, with id, name and color), available_tags (every tag of that list or trip) and can_edit_tags (whether you may put them on, take them off and add one there), for a list also labels (the same as its tags), for a trip the days the place is planned on (day number, date, title, time, end time) and whether a stay or a booking uses it. Changes nothing.',
    inputSchema: placesLibraryDetailRequestSchema.shape,
    annotations: TOOL_ANNOTATIONS_READONLY,
    when: addonGate(ADDON_IDS.COLLECTIONS),
    access: readsTripsAndLists,
  })
  async getLibraryPlace(input: PlacesLibraryDetailRequest, ctx: McpContext) {
    return ok(
      await this.library.detail(await this.user(ctx.userId), input.kind, input.id, {
        sources: librarySources(ctx.scopes),
        bookings: canRead(ctx.scopes, 'reservations'),
      }),
    );
  }
}
