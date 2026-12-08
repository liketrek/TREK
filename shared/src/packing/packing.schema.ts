import { idSchema } from '../common/primitives.schema';

import { z } from 'zod';

/**
 * Packing API contract — single source of truth for the
 * /api/trips/:tripId/packing endpoints (items, bags, templates, assignees).
 *
 * Trip-scoped: every endpoint verifies trip access (404 "Trip not found") and
 * mutations additionally check the 'packing_edit' permission (403 "No
 * permission"). The legacy route (server/src/routes/packing.ts) wraps
 * services/packingService.ts; rows are DB-shaped and kept as open records here.
 * Mutations broadcast over WebSocket using the forwarded X-Socket-Id.
 */

/**
 * Packing item entity as returned by the packing endpoints
 * (server/src/services/packingService.ts -> SELECT * FROM packing_items).
 * `checked` is the raw SQLite INTEGER (0/1). Columns match the packing_items
 * table (see server DB): weight_grams/bag_id are nullable, quantity defaults 1.
 */
export const packingItemSchema = z.object({
  id: z.number(),
  trip_id: z.number(),
  name: z.string(),
  checked: z.number(),
  category: z.string().nullable().optional(),
  sort_order: z.number(),
  weight_grams: z.number().nullable().optional(),
  bag_id: z.number().nullable().optional(),
  quantity: z.number().optional(),
  // How many of `quantity` are already in the bag (#2296). Null when the
  // counter is not in use: the item is then simply checked or not.
  packed_quantity: z.number().nullable().optional(),
  // Three-tier sharing (#858). is_private is the raw SQLite INTEGER (0/1):
  // 0 = Common (group pool, visible to all), 1 = restricted. owner_id is the
  // "bringer". A restricted item with no recipients is Personal; with recipients
  // it's Shared-with-those-people. owner_username/recipients/contributors are
  // attached by the listing for display ("brought by X" / "taken care of by X").
  is_private: z.number().optional(),
  owner_id: z.number().nullable().optional(),
  owner_username: z.string().nullable().optional(),
  recipients: z.array(z.object({ user_id: z.number(), username: z.string() })).optional(),
  contributors: z.array(z.object({ user_id: z.number(), username: z.string(), status: z.string() })).optional(),
  created_at: z.string().optional(),
  // Optimistic-concurrency token for offline conflict detection (#1135). Added
  // by migration 98; older rows backfill from created_at.
  updated_at: z.string().nullable().optional(),
});
export type PackingItem = z.infer<typeof packingItemSchema>;

/**
 * Packing bag member embedded on a bag (server packingService -> listBags).
 * `avatar` is the resolved avatar URL.
 */
export const packingBagMemberSchema = z.object({
  user_id: z.number(),
  username: z.string(),
  avatar: z.string().nullable().optional(),
});
export type PackingBagMember = z.infer<typeof packingBagMemberSchema>;

/**
 * Packing bag entity (server packingService -> listBags). Columns of the
 * packing_bags table plus the embedded `members` array (and the optional
 * `assigned_username` join present on updateBag).
 */
export const packingBagSchema = z.object({
  id: z.number(),
  trip_id: z.number(),
  name: z.string(),
  color: z.string(),
  weight_limit_grams: z.number().nullable().optional(),
  sort_order: z.number(),
  user_id: z.number().nullable().optional(),
  assigned_username: z.string().nullable().optional(),
  created_at: z.string().optional(),
  members: z.array(packingBagMemberSchema).optional(),
  /**
   * What the bag really weighs, summed server-side over every member's items
   * (#2191). The client used to add this up from the item list it was allowed
   * to see, which silently dropped other members' private items and left the
   * figure measured against an absolute weight limit wrong for everyone but
   * its owner. Optional: an offline-cached bag from before #2191 has no such
   * field, and the surfaces fall back to their local sum when it is absent.
   */
  total_weight_grams: z.number().optional(),
});
export type PackingBag = z.infer<typeof packingBagSchema>;

// Three-tier sharing (#858): Common (group pool), Personal (private), or Shared
// with specific people.
export const packingVisibilitySchema = z.enum(['common', 'personal', 'shared']);
export type PackingVisibility = z.infer<typeof packingVisibilitySchema>;

export const packingCreateItemRequestSchema = z.object({
  name: z.string().min(1),
  category: z.string().optional(),
  // The legacy route accepted both boolean and 0/1 for checked — both stay valid.
  checked: z.union([z.boolean(), z.number().int().min(0).max(1)]).optional(),
  // Same shapes as the update schema below (#2154) — the create route used to
  // strip these three silently, forcing a second write to set them.
  weight_grams: z.number().int().nullable().optional(),
  bag_id: z.number().int().nullable().optional(),
  quantity: z.number().int().optional(),
  // Mark the new item private to its creator (#858, legacy flag).
  is_private: z.boolean().optional(),
  // Three-tier sharing (#858): which list the item belongs to, and — for 'shared' —
  // the people it covers ("taken care of by you").
  visibility: packingVisibilitySchema.optional(),
  recipient_ids: z.array(z.number().int()).optional(),
  // Who brings the item (#3321): a member of the trip. Defaults to the creator.
  owner_id: idSchema.optional(),
});
export type PackingCreateItemRequest = z.infer<typeof packingCreateItemRequestSchema>;

// Re-set an item's sharing tier + the people a 'shared' item covers (#858).
export const packingSetSharingRequestSchema = z.object({
  visibility: packingVisibilitySchema,
  recipient_ids: z.array(z.number().int()).optional(),
});
export type PackingSetSharingRequest = z.infer<typeof packingSetSharingRequestSchema>;

// Who brings a Common item (#3098): without a body the caller pledges themselves,
// with user_id anyone on the trip can be put down as a bringer.
export const packingAddContributorRequestSchema = z.object({
  user_id: z.number().int().positive().optional(),
});
export type PackingAddContributorRequest = z.infer<typeof packingAddContributorRequestSchema>;

export const packingSetBringersRequestSchema = z.object({
  user_ids: z.array(idSchema).describe('User IDs of the trip members who bring this item'),
});

export const packingUpdateItemRequestSchema = z.object({
  name: z.string().optional(),
  // The legacy route accepted both boolean and 0/1 for checked — both stay valid.
  checked: z.union([z.boolean(), z.number().int().min(0).max(1)]).optional(),
  category: z.string().optional(),
  weight_grams: z.number().int().nullable().optional(),
  bag_id: z.number().int().nullable().optional(),
  quantity: z.number().int().optional(),
  // Count packed pieces of a multi-piece item (#2296). Reaching the quantity
  // checks the item; null or 0 clears the count. Ticking `checked` resets it.
  packed_quantity: z.number().int().min(0).max(999).nullable().optional(),
  // Toggle the item's privacy (#858).
  is_private: z.boolean().optional(),
  // Hand the item to another trip member as its bringer (#3321). A restricted
  // item can only be handed over by its owner.
  owner_id: idSchema.optional(),
});
export type PackingUpdateItemRequest = z.infer<typeof packingUpdateItemRequestSchema>;

export const packingImportRequestSchema = z.object({
  // Each row stays open, as the legacy import read it; only the bringer (#3321)
  // is checked here, so it is a real id before the service looks it up.
  items: z.array(z.looseObject({ owner_id: idSchema.optional() })),
});
export type PackingImportRequest = z.infer<typeof packingImportRequestSchema>;

export const packingReorderRequestSchema = z.object({
  orderedIds: z.array(z.number().int()),
});
export type PackingReorderRequest = z.infer<typeof packingReorderRequestSchema>;

export const packingCreateBagRequestSchema = z.object({
  name: z.string().min(1),
  color: z.string().optional(),
  // Same shape as the update schema below (#2154) — POST used to strip it.
  weight_limit_grams: z.number().int().nullable().optional(),
});
export type PackingCreateBagRequest = z.infer<typeof packingCreateBagRequestSchema>;

export const packingUpdateBagRequestSchema = z.object({
  name: z.string().optional(),
  color: z.string().optional(),
  weight_limit_grams: z.number().int().nullable().optional(),
  user_id: z.number().int().nullable().optional(),
});
export type PackingUpdateBagRequest = z.infer<typeof packingUpdateBagRequestSchema>;

export const packingBagMembersRequestSchema = z.object({
  user_ids: z.array(z.number().int()),
});
export type PackingBagMembersRequest = z.infer<typeof packingBagMembersRequestSchema>;

export const packingSaveTemplateRequestSchema = z.object({
  name: z.string().min(1),
});
export type PackingSaveTemplateRequest = z.infer<typeof packingSaveTemplateRequestSchema>;

// The whole body is optional: the legacy route accepted a body-less POST
// (visibility then defaults to 'common' in the controller).
export const packingApplyTemplateRequestSchema = z
  .object({
    visibility: z.enum(['common', 'personal']).optional(),
  })
  .optional();
export type PackingApplyTemplateRequest = z.infer<typeof packingApplyTemplateRequestSchema>;

export const packingTemplateSummarySchema = z.object({
  id: z.number(),
  name: z.string(),
  item_count: z.number(),
});
export type PackingTemplateSummary = z.infer<typeof packingTemplateSummarySchema>;

export const packingTemplatesResponseSchema = z.object({
  templates: z.array(packingTemplateSummarySchema),
});
export type PackingTemplatesResponse = z.infer<typeof packingTemplatesResponseSchema>;

export const packingCategoryAssigneesRequestSchema = z.object({
  user_ids: z.array(z.number().int()),
});
export type PackingCategoryAssigneesRequest = z.infer<typeof packingCategoryAssigneesRequestSchema>;

/**
 * What the assistant's `list_packing_items` reads: the items of the trip's
 * packing list the caller may see, narrowed to one category, one bag (null:
 * the items in no bag) or a packed state. `group_by` filters nothing; it says
 * how the answer is meant to be shown, the way the packing list groups it.
 */
export const packingListItemsRequestSchema = z.object({
  category: z.string().min(1).max(100).optional(),
  bag_id: idSchema.nullable().optional(),
  status: z.enum(['all', 'open', 'packed']).optional(),
  group_by: z.enum(['category', 'bag']).optional(),
});
export type PackingListItemsRequest = z.infer<typeof packingListItemsRequestSchema>;
