import { ADDON_IDS } from '../../addons';
import { Users } from '../../db/entities/Users.entity';
import type { UsersRepository } from '../../db/repositories/Users.repository';
import {
  McpController,
  Tool,
  type McpContext,
  TOOL_ANNOTATIONS_READONLY,
  TOOL_ANNOTATIONS_WRITE,
  TOOL_ANNOTATIONS_DELETE,
  TOOL_ANNOTATIONS_NON_IDEMPOTENT,
  ok,
  okCompact,
} from '../../nest-mcp';
import { addonGate } from '../addons/addon-gate';
import { AddonsService } from '../addons/addons.service';
import { McpToolGuardsService } from '../mcp-shared/mcp-tool-guards.service';
import { CollectionsItemsService } from './collections-items.service';
import { CollectionsPlacesPageService } from './collections-places-page.service';
import { CollectionsService } from './collections.service';
import { InjectRepository } from '@mikro-orm/nestjs';
import {
  collectionCreateRequestSchema,
  collectionUpdateRequestSchema,
  collectionSavePlaceRequestSchema,
  collectionPlaceUpdateRequestSchema,
  collectionCopyToTripRequestSchema,
  collectionPlacesReorderRequestSchema,
  collectionLabelCreateRequestSchema,
  collectionLabelUpdateRequestSchema,
  collectionLabelAssignRequestSchema,
  collectionInviteRequestSchema,
  collectionSetStatusFromTripRequestSchema,
  collectionItemsRequestSchema,
  collectionPlacesPageRequestSchema,
  collectionLinkSchema,
  COLLECTION_PLACES_PAGE_DEFAULT,
  COLLECTION_PLACES_PAGE_MAX,
  COLLECTION_STATUSES,
  COLLECTION_ROLES,
  idSchema,
} from '@trek/shared';
import type {
  CollectionCreateRequest,
  CollectionUpdateRequest,
  CollectionSavePlaceRequest,
  CollectionPlaceUpdateRequest,
  CollectionCopyToTripRequest,
  CollectionPlacesReorderRequest,
  CollectionInviteRequest,
  CollectionLabelCreateRequest,
  CollectionLabelUpdateRequest,
  CollectionLabelAssignRequest,
  CollectionSetStatusFromTripRequest,
  CollectionItemsRequest,
  CollectionPlacesPageRequest,
  CollectionStatus,
  CollectionRole,
} from '@trek/shared';

import { z } from 'zod';

/** Convert a thrown service error (httpError carries `.message`) into MCP error text. */
function errText(err: unknown): string {
  if (err instanceof Error) return err.message;
  if (typeof err === 'string') return err;
  return 'Operation failed';
}
function fail(err: unknown) {
  return { content: [{ type: 'text' as const, text: errText(err) }], isError: true };
}

/** Post-fold quirk fix: the legacy registrar registered unconditionally while
 *  REST (CollectionsAddonGuard) and the plugin host (requireAddon) gate on the
 *  collections addon — the decorator port now gates too. */
const collectionsAddonOn = addonGate(ADDON_IDS.COLLECTIONS);

/**
 * Collections MCP surface (#1435) — ported 1:1 from the legacy registrar
 * src/mcp/tools/collections.ts: the full set of actions a member can take on
 * a saved-places list (browse, CRUD lists + places, status, collaborative star
 * ratings, per-list labels, sharing, and copy-into-a-trip) with identical
 * names, descriptions, schemas, annotations and error/payload shapes. Every
 * service call enforces the caller's membership/role, so the tools stay thin
 * wrappers. The legacy `if (R)` / `if (W)` scope checks map to the declarative
 * collections read/write access markers (resolved by trekMcpAccessPolicy),
 * plus the `when:` collections-addon gate the legacy registrar lacked (fixed
 * in the trailing quirk commit — REST and the plugin host always gated).
 */
// The shared link schema stays open for REST; a tool refuses a key it did not declare.
const linksInput = z.array(z.strictObject(collectionLinkSchema.shape)).max(30).optional();

@McpController()
export class CollectionsMcp {
  constructor(
    private readonly collections: CollectionsService,
    @InjectRepository(Users) private readonly users: UsersRepository,
    readonly addons: AddonsService,
    private readonly guards: McpToolGuardsService,
    private readonly items: CollectionsItemsService,
    private readonly placesPage: CollectionsPlacesPageService,
  ) {}

  // ── Read ──────────────────────────────────────────────────────────────

  @Tool({
    name: 'list_collections',
    description:
      "List all saved-place collections (lists) the user owns or has accepted a share for, plus any pending incoming invites. Use get_collection for a list's places.",
    inputSchema: {},
    annotations: TOOL_ANNOTATIONS_READONLY,
    when: collectionsAddonOn,
    access: { group: 'collections', mode: 'read' },
  })
  async listCollections(_args: Record<string, never>, ctx: McpContext) {
    try {
      return ok(await this.collections.listCollections(ctx.userId));
    } catch (err) {
      return fail(err);
    }
  }

  @Tool({
    name: 'get_collection',
    description:
      'Get one collection with its members, labels, and all saved places. Each place includes rating_avg / rating_count and the per-member ratings (#1435) so you can plan around highly-rated spots. For a long list, page through it with list_collection_places instead.',
    inputSchema: { collectionId: idSchema },
    annotations: TOOL_ANNOTATIONS_READONLY,
    when: collectionsAddonOn,
    access: { group: 'collections', mode: 'read' },
  })
  async getCollection({ collectionId }: { collectionId: number }, ctx: McpContext) {
    try {
      return ok(await this.collections.getCollection(ctx.userId, collectionId));
    } catch (err) {
      return fail(err);
    }
  }

  @Tool({
    name: 'list_collection_places',
    description: `Page through one list's saved places in the list's own order (the order get_collection uses), ${COLLECTION_PLACES_PAGE_DEFAULT} at a time unless limit says otherwise (at most ${COLLECTION_PLACES_PAGE_MAX}). Each place as a compact row: id, name, status and label_ids, plus address, lat, lng, google_place_id, website and phone, every one left out when empty. Filter by status, by labelId (a label of this list) or with unlabeled: true for the places without any label. Next to the page: the list's labels, total (the places the filter matches) and next_cursor; pass it back as cursor for the next page, null on the last. A page of long rows can end before limit, so always go on at next_cursor. Labelling the places of a page while paging through unlabeled ones skips none. Pairs with assign_collection_labels and update_collection_place; get_collection_items reads a place in full.`,
    inputSchema: collectionPlacesPageRequestSchema.shape,
    annotations: TOOL_ANNOTATIONS_READONLY,
    when: collectionsAddonOn,
    access: { group: 'collections', mode: 'read' },
  })
  async listCollectionPlaces(request: CollectionPlacesPageRequest, ctx: McpContext) {
    try {
      // One line of JSON: the size of a long list is what this tool exists for (#2647).
      return okCompact(await this.placesPage.listPlaces(ctx.userId, request));
    } catch (err) {
      return fail(err);
    }
  }

  @Tool({
    name: 'available_collection_users',
    description:
      'List users who can still be invited to a collection (excludes current members and guests). Use the returned ids with invite_to_collection.',
    inputSchema: { collectionId: idSchema },
    annotations: TOOL_ANNOTATIONS_READONLY,
    when: collectionsAddonOn,
    access: { group: 'collections', mode: 'read' },
  })
  async availableCollectionUsers({ collectionId }: { collectionId: number }, ctx: McpContext) {
    try {
      // Owner-only, mirroring the REST gate — availableUsers() itself does no
      // access check, so without this any token could enumerate the user list.
      await this.collections.assertAccess(ctx.userId, collectionId);
      if (!(await this.collections.isOwner(ctx.userId, collectionId))) {
        return {
          content: [{ type: 'text' as const, text: 'Only the collection owner can view invitable users.' }],
          isError: true,
        };
      }
      return ok({ users: await this.collections.availableUsers(ctx.userId, collectionId) });
    } catch (err) {
      return fail(err);
    }
  }

  @Tool({
    name: 'find_place_in_collections',
    description:
      'Answer "is this place already on one of my lists?" across the whole library in one call, and name the lists it is on with its status in each. Prefer this over walking get_collection list by list: it applies the same provider-id and coordinate-proximity match the app\'s own saved indicator uses, which a name comparison over the returned places cannot reproduce. Identify the place by google_place_id / google_ftid (from search_place) or by lat+lng; without one of those there is no signal strong enough to claim it is the same place and nothing is reported as saved.',
    inputSchema: {
      google_place_id: z.string().max(200).optional().describe('Google Places id of the place to look up'),
      google_ftid: z.string().max(200).optional().describe('Google feature id (ftid) of the place to look up'),
      name: z
        .string()
        .max(200)
        .optional()
        .describe(
          'Place name. Carried for parity with the REST lookup and never matched on alone, since every repeated name (any "Starbucks") would answer to it.',
        ),
      lat: z.number().min(-90).max(90).optional().describe('Latitude; pass together with lng to match by location'),
      lng: z.number().min(-180).max(180).optional().describe('Longitude; pass together with lat to match by location'),
    },
    annotations: TOOL_ANNOTATIONS_READONLY,
    when: collectionsAddonOn,
    access: { group: 'collections', mode: 'read' },
  })
  async findPlaceInCollections(
    query: { google_place_id?: string; google_ftid?: string; name?: string; lat?: number; lng?: number },
    ctx: McpContext,
  ) {
    try {
      return ok(await this.collections.findMembership(ctx.userId, query));
    } catch (err) {
      return fail(err);
    }
  }

  @Tool({
    name: 'get_collection_items',
    description:
      'Read saved places and labels by their own ids across every list the user can see, without loading whole lists: each place with its status, labels, rating and notes, and the lists they sit in with their colour, size, labels and members. Saved place ids are collection place ids, never trip place ids. Ids the user cannot see are left out.',
    inputSchema: collectionItemsRequestSchema.shape,
    annotations: TOOL_ANNOTATIONS_READONLY,
    when: collectionsAddonOn,
    access: { group: 'collections', mode: 'read' },
  })
  async getCollectionItems(request: CollectionItemsRequest, ctx: McpContext) {
    try {
      return ok(await this.items.getItems(ctx.userId, request));
    } catch (err) {
      return fail(err);
    }
  }

  // ── Collections CRUD ─────────────────────────────────────────────────

  @Tool({
    name: 'create_collection',
    description: 'Create a new saved-place collection (list) owned by the user.',
    inputSchema: { ...collectionCreateRequestSchema.shape, links: linksInput },
    annotations: TOOL_ANNOTATIONS_NON_IDEMPOTENT,
    when: collectionsAddonOn,
    access: { group: 'collections', mode: 'write' },
  })
  async createCollection(body: CollectionCreateRequest, ctx: McpContext) {
    try {
      return ok({ collection: await this.collections.createCollection(ctx.userId, body) });
    } catch (err) {
      return fail(err);
    }
  }

  @Tool({
    name: 'update_collection',
    description:
      "Update a collection's name, description, colour, icon, cover, links, or sort order. Owner/admin only.",
    inputSchema: { collectionId: idSchema, ...collectionUpdateRequestSchema.shape, links: linksInput },
    annotations: TOOL_ANNOTATIONS_WRITE,
    when: collectionsAddonOn,
    access: { group: 'collections', mode: 'write' },
  })
  async updateCollection(
    { collectionId, ...body }: { collectionId: number } & CollectionUpdateRequest,
    ctx: McpContext,
  ) {
    try {
      return ok({ collection: await this.collections.updateCollection(ctx.userId, collectionId, body) });
    } catch (err) {
      return fail(err);
    }
  }

  @Tool({
    name: 'delete_collection',
    description: 'Permanently delete a collection and all its saved places. Owner only. This cannot be undone.',
    inputSchema: { collectionId: idSchema },
    annotations: TOOL_ANNOTATIONS_DELETE,
    when: collectionsAddonOn,
    access: { group: 'collections', mode: 'write' },
  })
  async deleteCollection({ collectionId }: { collectionId: number }, ctx: McpContext) {
    try {
      await this.collections.deleteCollection(ctx.userId, collectionId);
      return ok({ success: true });
    } catch (err) {
      return fail(err);
    }
  }

  @Tool({
    name: 'reorder_collections',
    description: "Reorder the user's collections. Pass every collection id in the desired order.",
    inputSchema: { orderedIds: z.array(idSchema).min(1) },
    annotations: TOOL_ANNOTATIONS_WRITE,
    when: collectionsAddonOn,
    access: { group: 'collections', mode: 'write' },
  })
  async reorderCollections({ orderedIds }: { orderedIds: number[] }, ctx: McpContext) {
    try {
      await this.collections.reorderCollections(ctx.userId, orderedIds);
      return ok({ success: true });
    } catch (err) {
      return fail(err);
    }
  }

  // ── Places ────────────────────────────────────────────────────────────

  @Tool({
    name: 'save_place_to_collection',
    description:
      'Save a place into a collection from a raw payload (name required; set google_place_id/osm_id from search_place for rich details). Returns a duplicate marker instead of saving when a similar place already exists, unless force is true.',
    inputSchema: { ...collectionSavePlaceRequestSchema.shape, links: linksInput },
    annotations: TOOL_ANNOTATIONS_NON_IDEMPOTENT,
    when: collectionsAddonOn,
    access: { group: 'collections', mode: 'write' },
  })
  async savePlaceToCollection(body: CollectionSavePlaceRequest, ctx: McpContext) {
    try {
      return ok(await this.collections.savePlace(ctx.userId, body));
    } catch (err) {
      return fail(err);
    }
  }

  @Tool({
    name: 'save_trip_places_to_collection',
    description:
      'Copy one or more existing trip places into a collection (the server reads each place). Their star ratings (#1435) travel along for members shared on both. Duplicates are skipped unless force is true.',
    inputSchema: {
      collectionId: idSchema,
      tripId: idSchema,
      placeIds: z.array(idSchema).min(1).max(1000),
      force: z.boolean().optional(),
    },
    annotations: TOOL_ANNOTATIONS_NON_IDEMPOTENT,
    when: collectionsAddonOn,
    access: { group: 'collections', mode: 'write' },
  })
  async saveTripPlacesToCollection(
    {
      collectionId,
      tripId,
      placeIds,
      force,
    }: { collectionId: number; tripId: number; placeIds: number[]; force?: boolean },
    ctx: McpContext,
  ) {
    try {
      return ok(await this.collections.saveFromTripPlaces(ctx.userId, collectionId, tripId, placeIds, force));
    } catch (err) {
      return fail(err);
    }
  }

  @Tool({
    name: 'update_collection_place',
    description:
      "Update a saved place's name, address, coordinates (lat/lng), description, notes, status, category, links, tags, labels, image, provider ids (google_place_id, google_ftid, osm_id), website, phone, price and currency, or move it to another collection (set collection_id). Only the fields you pass change; null clears one. A bare domain as website gets https://, any other scheme is refused. Moving a place out of a list needs the same role there as deleting it (owner or admin).",
    inputSchema: { placeId: idSchema, ...collectionPlaceUpdateRequestSchema.shape, links: linksInput },
    annotations: TOOL_ANNOTATIONS_WRITE,
    when: collectionsAddonOn,
    access: { group: 'collections', mode: 'write' },
  })
  async updateCollectionPlace(
    { placeId, ...body }: { placeId: number } & CollectionPlaceUpdateRequest,
    ctx: McpContext,
  ) {
    try {
      return ok({ place: await this.collections.updatePlace(ctx.userId, placeId, body) });
    } catch (err) {
      return fail(err);
    }
  }

  @Tool({
    name: 'set_collection_place_status',
    description:
      "Set a saved place's status: idea, want, visited, or revisit (been there and wants to go back; it counts as visited).",
    inputSchema: { placeId: idSchema, status: z.enum(COLLECTION_STATUSES) },
    annotations: TOOL_ANNOTATIONS_WRITE,
    when: collectionsAddonOn,
    access: { group: 'collections', mode: 'write' },
  })
  async setCollectionPlaceStatus({ placeId, status }: { placeId: number; status: CollectionStatus }, ctx: McpContext) {
    try {
      return ok({ place: await this.collections.setStatus(ctx.userId, placeId, status) });
    } catch (err) {
      return fail(err);
    }
  }

  @Tool({
    name: 'set_collection_place_status_from_trip',
    description:
      'Set a status on every saved copy of the given TRIP places, in every list they are on. Use this after a day out to mark places visited: set_collection_place_status takes one collection_places id, so the same trip place saved to three lists would need three calls and a lookup to find them. Ids here are trip place ids. Lists the user may only read are skipped rather than refused. Returns how many saved places changed and how many of the trip places were found in at least one list.',
    inputSchema: collectionSetStatusFromTripRequestSchema.shape,
    annotations: TOOL_ANNOTATIONS_WRITE,
    when: collectionsAddonOn,
    access: { group: 'collections', mode: 'write' },
  })
  async setCollectionPlaceStatusFromTrip(
    { trip_id, place_ids, status }: CollectionSetStatusFromTripRequest,
    ctx: McpContext,
  ) {
    try {
      return ok(await this.collections.setStatusFromTrip(ctx.userId, trip_id, place_ids, status));
    } catch (err) {
      return fail(err);
    }
  }

  @Tool({
    name: 'rate_collection_place',
    description:
      "Set or clear the current user's 1-5 star rating on a saved collection place (#1435). Every member rates independently; the place shows the average. Pass null (or omit rating) to remove the user's vote. Ratings a member casts here follow the place into any trip it is later copied to. Use the ratings to capture the user's preferences.",
    inputSchema: {
      placeId: idSchema,
      rating: z.number().int().min(1).max(5).nullable().optional().describe('1-5 stars; null/omitted clears the vote'),
    },
    annotations: TOOL_ANNOTATIONS_WRITE,
    when: collectionsAddonOn,
    access: { group: 'collections', mode: 'write' },
  })
  async rateCollectionPlace({ placeId, rating }: { placeId: number; rating?: number | null }, ctx: McpContext) {
    try {
      return ok({ place: await this.collections.setRating(ctx.userId, placeId, rating ?? null) });
    } catch (err) {
      return fail(err);
    }
  }

  @Tool({
    name: 'delete_collection_place',
    description: 'Remove a saved place from its collection. Requires delete permission on the list.',
    inputSchema: { placeId: idSchema },
    annotations: TOOL_ANNOTATIONS_DELETE,
    when: collectionsAddonOn,
    access: { group: 'collections', mode: 'write' },
  })
  async deleteCollectionPlace({ placeId }: { placeId: number }, ctx: McpContext) {
    try {
      await this.collections.deletePlace(ctx.userId, placeId);
      return ok({ success: true });
    } catch (err) {
      return fail(err);
    }
  }

  @Tool({
    name: 'copy_collection_places_to_trip',
    description:
      "Copy one or more saved collection places into a trip (dedup precheck on the server). Ratings (#1435) travel into the trip; trip members keep voting there. A saved place's notes and tags stay in the list unless asked for: include_notes: true copies the notes, tag_ids names the tags (of those the places carry) to bring, each as a tag of the trip, reusing a trip tag of the same name. Without either field, neither is copied. Your personal tags (list_tags) stay private too: personal_tag_ids names the ones to share, each put on every copied place as a tag of the trip the same way; the trip tag and your personal tag are separate from then on. Requires edit access to the target trip.",
    inputSchema: collectionCopyToTripRequestSchema.shape,
    annotations: TOOL_ANNOTATIONS_NON_IDEMPOTENT,
    when: collectionsAddonOn,
    access: { group: 'collections', mode: 'write' },
  })
  async copyCollectionPlacesToTrip(body: CollectionCopyToTripRequest, ctx: McpContext) {
    try {
      // The copies reach every tab of the trip, the asking one included.
      return ok(await this.collections.copyToTrip(ctx.userId, body, this.guards.tripEvents(body.trip_id)));
    } catch (err) {
      return fail(err);
    }
  }

  @Tool({
    name: 'reorder_collection_places',
    description:
      "Put a list's saved places in a new order, the order every member sees and get_collection and list_collection_places read. Pass the list's place ids (collection place ids) first to last; places left out follow in the order they had. Every id must be a place of that list. Needs edit rights on the list (owner, admin or editor).",
    inputSchema: { collectionId: idSchema, ...collectionPlacesReorderRequestSchema.shape },
    annotations: TOOL_ANNOTATIONS_WRITE,
    when: collectionsAddonOn,
    access: { group: 'collections', mode: 'write' },
  })
  async reorderCollectionPlaces(
    { collectionId, orderedIds }: { collectionId: number } & CollectionPlacesReorderRequest,
    ctx: McpContext,
  ) {
    try {
      await this.collections.reorderPlaces(ctx.userId, collectionId, orderedIds);
      return ok({ success: true });
    } catch (err) {
      return fail(err);
    }
  }

  // ── Labels ────────────────────────────────────────────────────────────

  @Tool({
    name: 'create_collection_label',
    description: 'Create a custom per-collection label (name + optional hex colour) for grouping/filtering places.',
    inputSchema: collectionLabelCreateRequestSchema.shape,
    annotations: TOOL_ANNOTATIONS_NON_IDEMPOTENT,
    when: collectionsAddonOn,
    access: { group: 'collections', mode: 'write' },
  })
  async createCollectionLabel({ collection_id, name, color }: CollectionLabelCreateRequest, ctx: McpContext) {
    try {
      return ok({ label: await this.collections.createLabel(ctx.userId, collection_id, name, color) });
    } catch (err) {
      return fail(err);
    }
  }

  @Tool({
    name: 'update_collection_label',
    description: 'Rename or recolour a collection label, or change its sort order.',
    inputSchema: { labelId: idSchema, ...collectionLabelUpdateRequestSchema.shape },
    annotations: TOOL_ANNOTATIONS_WRITE,
    when: collectionsAddonOn,
    access: { group: 'collections', mode: 'write' },
  })
  async updateCollectionLabel(
    { labelId, ...body }: { labelId: number } & CollectionLabelUpdateRequest,
    ctx: McpContext,
  ) {
    try {
      return ok({ label: await this.collections.updateLabel(ctx.userId, labelId, body) });
    } catch (err) {
      return fail(err);
    }
  }

  @Tool({
    name: 'delete_collection_label',
    description: 'Delete a collection label; its assignments on places are cleared.',
    inputSchema: { labelId: idSchema },
    annotations: TOOL_ANNOTATIONS_DELETE,
    when: collectionsAddonOn,
    access: { group: 'collections', mode: 'write' },
  })
  async deleteCollectionLabel({ labelId }: { labelId: number }, ctx: McpContext) {
    try {
      await this.collections.deleteLabel(ctx.userId, labelId);
      return ok({ success: true });
    } catch (err) {
      return fail(err);
    }
  }

  @Tool({
    name: 'assign_collection_labels',
    description:
      "Add (or with remove=true, take away) one or more labels across a set of saved places. Only labels belonging to each place's own list are applied.",
    inputSchema: { ...collectionLabelAssignRequestSchema.shape, remove: z.boolean().optional() },
    annotations: TOOL_ANNOTATIONS_WRITE,
    when: collectionsAddonOn,
    access: { group: 'collections', mode: 'write' },
  })
  async assignCollectionLabels(
    { label_ids, place_ids, remove }: CollectionLabelAssignRequest & { remove?: boolean },
    ctx: McpContext,
  ) {
    try {
      return ok(await this.collections.assignLabels(ctx.userId, label_ids, place_ids, remove ?? false));
    } catch (err) {
      return fail(err);
    }
  }

  // ── Sharing ───────────────────────────────────────────────────────────

  @Tool({
    name: 'invite_to_collection',
    description:
      'Invite a user (by id, from available_collection_users) to collaborate on a collection, with a role of viewer, editor, or admin (default editor). Owner only.',
    inputSchema: collectionInviteRequestSchema.shape,
    annotations: TOOL_ANNOTATIONS_NON_IDEMPOTENT,
    when: collectionsAddonOn,
    access: { group: 'collections', mode: 'write' },
  })
  async inviteToCollection({ collection_id, user_id, role }: CollectionInviteRequest, ctx: McpContext) {
    // try/catch added with the post-fold quirk pass — the legacy handler was one
    // of two where an unexpected throw escaped to the SDK instead of isError.
    try {
      const me = await this.users.findUsernameEmail(ctx.userId);
      await this.collections.sendInvite(collection_id, ctx.userId, me?.username ?? '', user_id, role);
      return ok({ success: true });
    } catch (err) {
      return fail(err);
    }
  }

  @Tool({
    name: 'set_collection_member_role',
    description: "Change an accepted member's permission role (viewer, editor, or admin). Owner only.",
    inputSchema: {
      collectionId: idSchema,
      userId: idSchema,
      role: z.enum(COLLECTION_ROLES),
    },
    annotations: TOOL_ANNOTATIONS_WRITE,
    when: collectionsAddonOn,
    access: { group: 'collections', mode: 'write' },
  })
  async setCollectionMemberRole(
    { collectionId, userId: targetUserId, role }: { collectionId: number; userId: number; role: CollectionRole },
    ctx: McpContext,
  ) {
    try {
      await this.collections.setMemberRole(ctx.userId, collectionId, targetUserId, role);
      return ok({ success: true });
    } catch (err) {
      return fail(err);
    }
  }

  @Tool({
    name: 'remove_collection_member',
    description: 'Remove an accepted member from a shared collection (a kick). Owner only.',
    inputSchema: { collectionId: idSchema, userId: idSchema },
    annotations: TOOL_ANNOTATIONS_DELETE,
    when: collectionsAddonOn,
    access: { group: 'collections', mode: 'write' },
  })
  async removeCollectionMember(
    { collectionId, userId: targetUserId }: { collectionId: number; userId: number },
    ctx: McpContext,
  ) {
    try {
      await this.collections.removeMember(ctx.userId, collectionId, targetUserId);
      return ok({ success: true });
    } catch (err) {
      return fail(err);
    }
  }

  @Tool({
    name: 'cancel_collection_invite',
    description: 'Cancel a pending invite you sent to a user for a collection. Owner only.',
    inputSchema: { collectionId: idSchema, userId: idSchema },
    annotations: TOOL_ANNOTATIONS_WRITE,
    when: collectionsAddonOn,
    access: { group: 'collections', mode: 'write' },
  })
  async cancelCollectionInvite(
    { collectionId, userId: targetUserId }: { collectionId: number; userId: number },
    ctx: McpContext,
  ) {
    try {
      await this.collections.cancelInvite(collectionId, ctx.userId, targetUserId);
      return ok({ success: true });
    } catch (err) {
      return fail(err);
    }
  }

  @Tool({
    name: 'accept_collection_invite',
    description: 'Accept a pending invite to join a shared collection.',
    inputSchema: { collectionId: idSchema },
    annotations: TOOL_ANNOTATIONS_WRITE,
    when: collectionsAddonOn,
    access: { group: 'collections', mode: 'write' },
  })
  async acceptCollectionInvite({ collectionId }: { collectionId: number }, ctx: McpContext) {
    // try/catch added with the post-fold quirk pass (see inviteToCollection).
    try {
      await this.collections.acceptInvite(ctx.userId, collectionId, undefined);
      return ok({ success: true });
    } catch (err) {
      return fail(err);
    }
  }

  @Tool({
    name: 'decline_collection_invite',
    description: 'Decline a pending invite to a shared collection.',
    inputSchema: { collectionId: idSchema },
    annotations: TOOL_ANNOTATIONS_WRITE,
    when: collectionsAddonOn,
    access: { group: 'collections', mode: 'write' },
  })
  async declineCollectionInvite({ collectionId }: { collectionId: number }, ctx: McpContext) {
    try {
      await this.collections.declineInvite(ctx.userId, collectionId, undefined);
      return ok({ success: true });
    } catch (err) {
      return fail(err);
    }
  }

  @Tool({
    name: 'leave_collection',
    description: 'Leave a shared collection you are a member of. The owner cannot leave (delete the list instead).',
    inputSchema: { collectionId: idSchema },
    annotations: TOOL_ANNOTATIONS_WRITE,
    when: collectionsAddonOn,
    access: { group: 'collections', mode: 'write' },
  })
  async leaveCollection({ collectionId }: { collectionId: number }, ctx: McpContext) {
    try {
      await this.collections.leaveCollection(ctx.userId, collectionId, undefined);
      return ok({ success: true });
    } catch (err) {
      return fail(err);
    }
  }
}
