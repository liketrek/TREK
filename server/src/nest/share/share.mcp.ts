import { canRead, canShareTrips, type ScopeGroup } from '../../mcp/scopes';
import { noAccess, permissionDenied } from '../../mcp/tools/_shared';
import {
  McpController,
  Tool,
  type McpContext,
  TOOL_ANNOTATIONS_READONLY,
  TOOL_ANNOTATIONS_WRITE,
  TOOL_ANNOTATIONS_DELETE,
  ok,
} from '../../nest-mcp';
import { McpToolGuardsService } from '../mcp-shared/mcp-tool-guards.service';
import { ShareService, type SharePermissions } from './share.service';
import { idSchema } from '@trek/shared';

import { z } from 'zod';

/**
 * The sections of a share link whose data sits behind a read scope of its own.
 * A link serves them to anyone holding it, so a session may only switch on, or
 * take the token of a link that serves, the sections it may read itself:
 * trips:share publishes the trip, not its bookings, packing, budget or chat.
 */
const SECTION_READ_SCOPES = {
  share_bookings: 'reservations',
  share_packing: 'packing',
  share_budget: 'budget',
  share_collab: 'collab',
} as const satisfies Partial<Record<keyof SharePermissions, ScopeGroup>>;

type ScopedSection = keyof typeof SECTION_READ_SCOPES;

/** The sections `flags` switches on that the session may not read. */
function unreadableSections(scopes: string[] | null, flags: SharePermissions): ScopedSection[] {
  return (Object.keys(SECTION_READ_SCOPES) as ScopedSection[]).filter(
    (section) => flags[section] === true && !canRead(scopes, SECTION_READ_SCOPES[section]),
  );
}

/**
 * Share-link MCP surface — ported 1:1 from the three share tools that lived in
 * the legacy src/mcp/tools/trips.ts registrar (identical names, descriptions,
 * schemas, annotations and error/payload shapes). They stayed behind when the
 * share domain migrated because the `trips:share` scope gate has no
 * declarative `access: { group, mode }` equivalent — all three use the
 * predicate escape hatch instead, preserving the legacy `if (S)` gate exactly.
 */
@McpController()
export class ShareMcp {
  constructor(
    private readonly share: ShareService,
    private readonly guards: McpToolGuardsService,
  ) {}

  @Tool({
    name: 'get_share_link',
    description:
      'Get the current public share link for a trip, including its permission flags. Returns null if no share link exists. The token is null, and `withheld` names the sections, when the link shares something this session may not read.',
    inputSchema: {
      tripId: idSchema,
    },
    annotations: TOOL_ANNOTATIONS_READONLY,
    access: (ctx) => canShareTrips(ctx.scopes),
  })
  async getShareLink({ tripId }: { tripId: number }, ctx: McpContext) {
    // Read parity with the REST route GET /api/trips/:tripId/share-link, which
    // requires share_manage on every verb including this one: the payload is the
    // token itself, and a token is an anonymous copy of the trip. Leaving this
    // one on membership alone would just move the same hole to MCP.
    if (!(await this.share.verifyTripAccess(String(tripId), ctx.userId))) return noAccess();
    if (!(await this.guards.hasTripPermission('share_manage', tripId, ctx.userId))) return permissionDenied();
    const link = await this.share.get(String(tripId));
    const withheld = link ? unreadableSections(ctx.scopes, link) : [];
    if (link && withheld.length > 0) return ok({ link: { ...link, token: null }, withheld });
    return ok({ link });
  }

  @Tool({
    name: 'create_share_link',
    description:
      'Create or update the public share link for a trip. Set permission flags to control what is visible to guests. A section this session may not read stays off and is named in `withheld`.',
    inputSchema: {
      tripId: idSchema,
      share_map: z.boolean().optional().default(true).describe('Share the map and places'),
      share_bookings: z.boolean().optional().default(true).describe('Share reservations'),
      share_packing: z.boolean().optional().default(false).describe('Share packing list'),
      share_budget: z.boolean().optional().default(false).describe('Share budget'),
      share_collab: z.boolean().optional().default(false).describe('Share collab messages'),
      share_travel_only: z
        .boolean()
        .optional()
        .default(false)
        .describe(
          'Narrow the shared plan to transport and stays: no activities, no day notes, only transport and hotel bookings',
        ),
      share_hide_images: z
        .boolean()
        .optional()
        .default(false)
        .describe('Leave the place photos out of the shared page'),
    },
    annotations: TOOL_ANNOTATIONS_WRITE,
    access: (ctx) => canShareTrips(ctx.scopes),
  })
  async createShareLink(
    {
      tripId,
      share_map,
      share_bookings,
      share_packing,
      share_budget,
      share_collab,
      share_travel_only,
      share_hide_images,
    }: {
      tripId: number;
      share_map?: boolean;
      share_bookings?: boolean;
      share_packing?: boolean;
      share_budget?: boolean;
      share_collab?: boolean;
      share_travel_only?: boolean;
      share_hide_images?: boolean;
    },
    ctx: McpContext,
  ) {
    if (!(await this.share.verifyTripAccess(String(tripId), ctx.userId))) return noAccess();
    if (!(await this.guards.hasTripPermission('share_manage', tripId, ctx.userId))) return permissionDenied();
    // The zod .default()s above fill omitted flags, and ShareService applies
    // the same defaults again for undefined — no re-defaulting needed here.
    const requested: SharePermissions = { share_bookings, share_packing, share_budget, share_collab };
    const withheld = unreadableSections(ctx.scopes, requested);
    const off = Object.fromEntries(withheld.map((section) => [section, false]));
    const { token, created } = await this.share.createOrUpdate(String(tripId), ctx.userId, {
      share_map,
      share_bookings,
      share_packing,
      share_budget,
      share_collab,
      share_travel_only,
      share_hide_images,
      ...off,
    });
    return ok(withheld.length > 0 ? { token, created, withheld } : { token, created });
  }

  @Tool({
    name: 'delete_share_link',
    description: 'Revoke the public share link for a trip. Guests will no longer be able to access the shared view.',
    inputSchema: {
      tripId: idSchema,
    },
    annotations: TOOL_ANNOTATIONS_DELETE,
    access: (ctx) => canShareTrips(ctx.scopes),
  })
  async deleteShareLink({ tripId }: { tripId: number }, ctx: McpContext) {
    if (!(await this.share.verifyTripAccess(String(tripId), ctx.userId))) return noAccess();
    if (!(await this.guards.hasTripPermission('share_manage', tripId, ctx.userId))) return permissionDenied();
    await this.share.remove(String(tripId));
    return ok({ success: true });
  }
}
