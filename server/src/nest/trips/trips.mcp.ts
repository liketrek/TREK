import { ADDON_IDS } from '../../addons';
import { canRead, canReadTrips, canDeleteTrips, staysForScopes } from '../../mcp/scopes';
import { noAccess, permissionDenied } from '../../mcp/tools/_shared';
import {
  ANY_SESSION,
  McpController,
  Tool,
  Resource,
  ResourceTemplate,
  Prompt,
  type McpContext,
  TOOL_ANNOTATIONS_READONLY,
  TOOL_ANNOTATIONS_WRITE,
  TOOL_ANNOTATIONS_OPEN_WORLD_READONLY,
  TOOL_ANNOTATIONS_DELETE,
  TOOL_ANNOTATIONS_NON_IDEMPOTENT,
  errorResult,
  ok,
} from '../../nest-mcp';
import { AddonsService } from '../addons/addons.service';
import { CalendarService } from '../calendar/calendar.service';
import { CollabService } from '../collab/collab.service';
import { DomainError } from '../common/domain-error';
import { uriRowId } from '../common/row-id';
import { McpToolGuardsService } from '../mcp-shared/mcp-tool-guards.service';
import { tripIdPromptArg } from '../mcp-shared/prompt-args';
import { TodoService } from '../todo/todo.service';
import { TripMemberWritesService } from '../trip-members/trip-member-writes.service';
import { TripMembersService } from '../trip-members/trip-members.service';
import { TripReadModelService } from '../trip-read-model/trip-read-model.service';
import { TripWritesService, type TripListWriter } from './trip-writes.service';
import { tripUpdatePermissions } from './trips.helpers';
import { TripsService, NotFoundError, ValidationError } from './trips.service';
import {
  idSchema,
  MAX_TRIP_DAYS,
  tripCalendarDayEventsSchema,
  tripUpdateRequestSchema,
  tripTagNamesSchema,
  tripTagNameSchema,
  tripTagKey,
  type TripCostsMode,
} from '@trek/shared';

import { z } from 'zod';

function accessDenied(uri: string) {
  return {
    contents: [
      {
        uri,
        mimeType: 'application/json',
        text: JSON.stringify({ error: 'Trip not found or access denied' }),
      },
    ],
  };
}

function jsonContent(uri: string, data: unknown) {
  return {
    contents: [
      {
        uri,
        mimeType: 'application/json',
        text: JSON.stringify(data, null, 2),
      },
    ],
  };
}

/**
 * Trip MCP surface — ported 1:1 from the legacy registrars: ten tools from
 * src/mcp/tools/trips.ts (the three share-link tools moved to
 * src/nest/share/share.mcp.ts), the trek://trips, trek://trips/{tripId} and
 * trek://trips/{tripId}/members resources from src/mcp/resources.ts, and the
 * trip-summary prompt from src/mcp/tools/prompts.ts (identical names,
 * descriptions, schemas, annotations, error/payload shapes and broadcasts).
 *
 * Access markers deviate from the declarative default in two places, on
 * purpose (parity with the legacy registration-time gates):
 *  - the legacy `R` was canReadTrips(), which also accepts trips:delete /
 *    trips:share tokens — a declarative { group: 'trips', mode: 'read' }
 *    would silently deny those, so reads use the predicate escape hatch;
 *  - delete_trip's trips:delete gate has no declarative mode, so it is a
 *    predicate too. list_trips / get_trip_summary stay unconditionally
 *    registered (navigation tools — the legacy comment applies unchanged).
 */
@McpController()
export class TripsMcp {
  constructor(
    private readonly trips: TripsService,
    private readonly todos: TodoService,
    private readonly collab: CollabService,
    // Appended, not inserted: the hand-wired MCP test harnesses build this
    // positionally, so an earlier slot would silently shift every one of them.
    private readonly calendar: CalendarService,
    private readonly members: TripMembersService,
    private readonly readModel: TripReadModelService,
    private readonly addons: AddonsService,
    private readonly guards: McpToolGuardsService,
    private readonly tripWrites: TripWritesService,
    private readonly memberWrites: TripMemberWritesService,
  ) {}

  /**
   * The caller adding a trip to their own list. Only the admin role changes what
   * the trip_create check answers. No socket to leave out: every tab of the
   * caller hears that the list changed.
   */
  private async listWriter(userId: number): Promise<TripListWriter> {
    return { userId, role: (await this.guards.isAdminUser(userId)) ? 'admin' : 'user', socketId: undefined };
  }

  // --- TRIPS ---

  @Tool({
    name: 'create_trip',
    description:
      'Create a new trip. Returns the created trip; its day_count is the number of days generated, one per day of the date range.',
    inputSchema: {
      title: z.string().min(1).max(200).describe('Trip title'),
      description: z.string().max(2000).optional().describe('Trip description'),
      start_date: z
        .string()
        .regex(/^\d{4}-\d{2}-\d{2}$/)
        .optional()
        .describe('Start date (YYYY-MM-DD)'),
      end_date: z
        .string()
        .regex(/^\d{4}-\d{2}-\d{2}$/)
        .optional()
        .describe('End date (YYYY-MM-DD)'),
      currency: z
        .string()
        .length(3)
        .optional()
        .describe(
          'Currency code (e.g. EUR, USD). Left out, the trip takes the display currency from the settings (see get_display_settings), or EUR when none is set.',
        ),
      day_count: z
        .number()
        .int()
        .min(1)
        .max(MAX_TRIP_DAYS)
        .optional()
        .describe(
          'How many days a trip without dates gets (default 7). Ignored when start_date and end_date are both set, because the range decides the count.',
        ),
      reminder_days: z
        .number()
        .int()
        .min(0)
        .max(30)
        .optional()
        .describe('How many days before departure the pre-trip reminder fires (default 3). 0 turns the reminder off.'),
      tags: tripTagNamesSchema.optional().describe('Custom tags for the trip itself, such as City break or Work'),
    },
    annotations: TOOL_ANNOTATIONS_NON_IDEMPOTENT,
    access: { group: 'trips', mode: 'write' },
  })
  async createTrip(
    {
      title,
      description,
      start_date,
      end_date,
      currency,
      day_count,
      reminder_days,
      tags,
    }: {
      title: string;
      description?: string;
      start_date?: string;
      end_date?: string;
      currency?: string;
      day_count?: number;
      reminder_days?: number;
      tags?: string[];
    },
    ctx: McpContext,
  ) {
    if (start_date) {
      const d = new Date(start_date + 'T00:00:00Z');
      if (Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== start_date)
        return {
          content: [{ type: 'text' as const, text: 'start_date is not a valid calendar date.' }],
          isError: true,
        };
    }
    if (end_date) {
      const d = new Date(end_date + 'T00:00:00Z');
      if (Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== end_date)
        return { content: [{ type: 'text' as const, text: 'end_date is not a valid calendar date.' }], isError: true };
    }
    if (start_date && end_date && new Date(end_date) < new Date(start_date)) {
      return { content: [{ type: 'text' as const, text: 'End date must be after start date.' }], isError: true };
    }
    try {
      const { trip } = await this.tripWrites.create(
        { title, description, start_date, end_date, currency, day_count, reminder_days, ...(tags ? { tags } : {}) },
        await this.listWriter(ctx.userId),
      );
      return ok({ trip });
    } catch (err) {
      if (err instanceof ValidationError) return errorResult(err.message);
      throw err;
    }
  }

  @Tool({
    name: 'update_trip',
    description:
      "Update an existing trip's details. Shortening a dated trip deletes its last days by position, with their planned places, notes and any stay that checks in or out on them; day plans move with the dates, so a later start with the same end also takes the last days. When a change removed days, the result lists them in removed_days (id, day_number and date as they stood before; reason overflow for a day past the new range, spare for an empty one).",
    inputSchema: {
      tripId: idSchema,
      title: z.string().min(1).max(200).optional(),
      description: z.string().max(2000).nullable().optional().describe('Trip description; null removes it'),
      start_date: z
        .string()
        .regex(/^\d{4}-\d{2}-\d{2}$/)
        .optional(),
      end_date: z
        .string()
        .regex(/^\d{4}-\d{2}-\d{2}$/)
        .optional(),
      clear_dates: z
        .boolean()
        .optional()
        .describe(
          'Drop both dates and turn the trip back into a dateless one. Cannot be combined with start_date or end_date; pair it with day_count to say how many days the dateless trip keeps',
        ),
      currency: z.string().length(3).optional(),
      is_archived: z.boolean().optional().describe('Archive (true) or unarchive (false) the trip'),
      cover_image: z
        .string()
        .max(2048)
        .nullable()
        .optional()
        .describe('Cover image path, e.g. /uploads/covers/abc.jpg; null removes the cover'),
      day_count: z
        .number()
        .int()
        .min(1)
        .max(MAX_TRIP_DAYS)
        .optional()
        .describe(
          'Resize a trip without dates to this many days. Days that still hold content are never trimmed. Ignored while the trip has a date range, because the range decides the count',
        ),
      reminder_days: z
        .number()
        .int()
        .min(0)
        .max(30)
        .optional()
        .describe('How many days before departure the pre-trip reminder fires. 0 turns the reminder off'),
      date_shift_mode: z
        .enum(['keep_bookings', 'shift_all'])
        .optional()
        .describe(
          'When changing dates: keep_bookings (default) leaves everything on its date when days are only added before the start or after the end, and when the trip moves keeps dated reservations/accommodations on their dates while day plans move; shift_all moves the whole itinerary, bookings included',
        ),
      costs_mode: tripUpdateRequestSchema.shape.costs_mode.describe(
        'How the trip keeps its costs: split (who paid and who shares each expense, with settling up) or totals (what the trip costs, nothing split). Who paid and the shares stay stored either way. Needs the budget_edit permission rather than trip_edit',
      ),
      tags: tripTagNamesSchema
        .optional()
        .describe(
          'Replace all custom tags on the trip. Send an empty array to clear them. Cannot be combined with add_tags or remove_tags',
        ),
      add_tags: tripTagNamesSchema
        .optional()
        .describe(
          'Assign existing or new custom tags to the trip, keeping its other tags. Tag names are matched case-insensitively',
        ),
      remove_tags: tripTagNamesSchema
        .optional()
        .describe(
          'Remove these custom tags from this trip only. Other tags stay assigned. Removals apply before additions',
        ),
      route_excluded_by_default: tripUpdateRequestSchema.shape.route_excluded_by_default.describe(
        "true: a place added to a day from now on starts out of the day's route (set_assignment_route_excluded false puts it on the route). Places already on a day keep their setting",
      ),
    },
    annotations: TOOL_ANNOTATIONS_WRITE,
    access: { group: 'trips', mode: 'write' },
  })
  async updateTrip(
    {
      tripId,
      title,
      description,
      start_date,
      end_date,
      clear_dates,
      currency,
      is_archived,
      cover_image,
      day_count,
      reminder_days,
      date_shift_mode,
      costs_mode,
      tags,
      add_tags,
      remove_tags,
      route_excluded_by_default,
    }: {
      tripId: number;
      title?: string;
      description?: string | null;
      start_date?: string;
      end_date?: string;
      clear_dates?: boolean;
      currency?: string;
      is_archived?: boolean;
      cover_image?: string | null;
      day_count?: number;
      reminder_days?: number;
      date_shift_mode?: 'keep_bookings' | 'shift_all';
      costs_mode?: TripCostsMode;
      tags?: string[];
      add_tags?: string[];
      remove_tags?: string[];
      route_excluded_by_default?: boolean | number;
    },
    ctx: McpContext,
  ) {
    if (!(await this.trips.canAccessTrip(tripId, ctx.userId))) return noAccess();
    // updateTrip reads every field with a `!== undefined` presence sentinel, so a
    // dated trip only goes back to dateless once an explicit null reaches it. A flag
    // rather than a nullable start_date/end_date: clients that serialise an omitted
    // optional as null would otherwise wipe the dates of every trip they touched.
    const dates: { start_date?: string | null; end_date?: string | null } = clear_dates
      ? { start_date: null, end_date: null }
      : { start_date, end_date };
    const fields = {
      title,
      description,
      ...dates,
      currency,
      is_archived,
      cover_image,
      day_count,
      reminder_days,
      costs_mode,
      route_excluded_by_default,
      ...(tags ? { tags } : {}),
    };
    // The rights PUT /api/trips/:id asks for, field by field: archiving, the cover and the costs mode have their own.
    const granted = await Promise.all(
      tripUpdatePermissions({ ...fields, tags: tags ?? add_tags ?? remove_tags }).map(({ action }) =>
        this.guards.hasTripPermission(action, tripId, ctx.userId),
      ),
    );
    if (granted.includes(false)) return permissionDenied();
    if (tags !== undefined && (add_tags !== undefined || remove_tags !== undefined))
      return errorResult('tags cannot be combined with add_tags or remove_tags.');
    if (clear_dates && (start_date || end_date))
      return errorResult('clear_dates cannot be combined with start_date or end_date.');
    if (start_date) {
      const d = new Date(start_date + 'T00:00:00Z');
      if (Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== start_date)
        return {
          content: [{ type: 'text' as const, text: 'start_date is not a valid calendar date.' }],
          isError: true,
        };
    }
    if (end_date) {
      const d = new Date(end_date + 'T00:00:00Z');
      if (Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== end_date)
        return { content: [{ type: 'text' as const, text: 'end_date is not a valid calendar date.' }], isError: true };
    }
    // update() re-anchors the budget before the trip row moves off the old
    // currency (#1543) and then runs the legacy updateTrip core. The caller's own
    // role, as REST hands it on, so an admin's edit of a trip they do not own is one.
    const { role } = await this.guards.tripWriter(tripId, ctx.userId);
    try {
      const { updatedTrip, removedDays, boundaries } = await this.trips.update(
        tripId,
        ctx.userId,
        { ...fields, date_shift_mode, add_tags, remove_tags },
        role,
      );
      this.guards.safeBroadcast(tripId, 'trip:updated', { trip: updatedTrip });
      if (boundaries) this.guards.safeBroadcast(tripId, 'roadtripBoundary:changed', { boundaries });
      // Only when days went, so the answer to a rename or a longer trip stays as it was.
      return ok({ trip: updatedTrip, ...(removedDays.length > 0 ? { removed_days: removedDays } : {}) });
    } catch (err) {
      if (err instanceof ValidationError) return errorResult(err.message);
      throw err;
    }
  }

  @Tool({
    name: 'search_cover_images',
    description:
      "Search Unsplash for candidate cover photos and return their URLs, thumbnails and photographer credits. Use this when the user wants a cover image but has no URL of their own, then pass the chosen photo's url back as update_trip's cover_image. Nothing is saved to a trip here.",
    inputSchema: {
      query: z.string().min(1).max(200).describe('What the cover should show, e.g. "Lisbon rooftops at sunset"'),
    },
    annotations: TOOL_ANNOTATIONS_OPEN_WORLD_READONLY,
    access: (ctx) => canReadTrips(ctx.scopes),
  })
  async searchCoverImages({ query }: { query: string }, ctx: McpContext) {
    try {
      const result = await this.trips.searchCoverImages(query, ctx.userId);
      return ok({ photos: result.photos });
    } catch (err) {
      // A refusal (no query, Unsplash answering an error) keeps its own text;
      // the registry's error mapper turns it into the tool result.
      if (err instanceof DomainError) throw err;
      console.error('Unsplash cover image error:', err);
      return errorResult('Error searching for cover images');
    }
  }

  @Tool({
    name: 'delete_trip',
    description: 'Delete a trip. Only the trip owner can delete it.',
    inputSchema: {
      tripId: idSchema,
    },
    annotations: TOOL_ANNOTATIONS_DELETE,
    access: (ctx) => canDeleteTrips(ctx.scopes),
  })
  async deleteTrip({ tripId }: { tripId: number }, ctx: McpContext) {
    if (!(await this.trips.isOwner(tripId, ctx.userId))) return noAccess();
    // trip:deleted goes to the room as on REST, so open tabs leave the trip.
    await this.tripWrites.remove(tripId, await this.guards.tripWriter(tripId, ctx.userId));
    return ok({ success: true, tripId });
  }

  // list_trips and get_trip_summary are open to every session whatever its OAuth scopes:
  // they are navigation tools that any MCP client needs to discover trip IDs.
  // get_trip_summary gates each of its sections on the matching read scope.
  @Tool({
    name: 'list_trips',
    description:
      'List all trips the current user owns or is a member of. Use this for trip discovery before calling get_trip_summary. Without a trips scope each trip carries only its id, title and is_archived.',
    inputSchema: {
      include_archived: z.boolean().optional().describe('Include archived trips (default false)'),
      tag: tripTagNameSchema.optional().describe('Only include trips with this custom tag, matched case-insensitively'),
    },
    annotations: TOOL_ANNOTATIONS_READONLY,
    access: ANY_SESSION,
  })
  async listTrips({ include_archived, tag }: { include_archived?: boolean; tag?: string }, ctx: McpContext) {
    const notice = ctx.getDeprecationNotice ? ctx.getDeprecationNotice() : null;
    const accessible = await this.trips.list(ctx.userId, include_archived ? null : 0);
    const tagKey = tag ? tripTagKey(tag) : null;
    const matching = tagKey
      ? accessible.filter((trip) => trip.tags?.some((name) => tripTagKey(name) === tagKey))
      : accessible;
    // A session without a trips scope gets the list to find a trip by, not what
    // the trip holds: its description, dates, owner and counts need trips:read.
    const trips = canReadTrips(ctx.scopes)
      ? matching
      : matching.map(({ id, title, is_archived }) => ({ id, title, is_archived }));
    if (notice)
      return {
        isError: true as const,
        content: [
          { type: 'text' as const, text: notice },
          { type: 'text' as const, text: JSON.stringify({ trips }, null, 2) },
        ],
      };
    return ok({ trips });
  }

  // --- TRIP SUMMARY ---

  @Tool({
    name: 'get_trip_summary',
    description:
      'Get a full denormalized summary of a trip in a single call: metadata, members, days with assignments and notes, accommodations, budget line items (when enabled), packing list (when enabled), reservations, collab notes and poll/message counts (when enabled), and to-do items (when enabled). Use this as a context loader before planning or modifying a trip.',
    inputSchema: {
      tripId: idSchema,
    },
    annotations: TOOL_ANNOTATIONS_READONLY,
    access: ANY_SESSION,
  })
  async getTripSummary({ tripId }: { tripId: number }, ctx: McpContext) {
    if (!(await this.trips.canAccessTrip(tripId, ctx.userId))) return noAccess();
    const summary = await this.readModel.getTripSummary(tripId, ctx.userId);
    if (!summary) return noAccess();
    const R = canReadTrips(ctx.scopes);
    // Addon availability gates, as they apply to this trip
    const packingEnabled = await this.addons.isEnabledForTrip(tripId, ADDON_IDS.PACKING);
    const budgetEnabled = await this.addons.isEnabledForTrip(tripId, ADDON_IDS.BUDGET);
    const collabEnabled = await this.addons.isEnabledForTrip(tripId, ADDON_IDS.COLLAB);
    const collabFeatures = collabEnabled ? await this.addons.getCollabFeatures() : null;
    // Scope gates — sections not covered by the client's OAuth scopes are omitted.
    // Core trip data (metadata, days, members, accommodations) is always included
    // because this tool is always registered and needed for navigation.
    const canReadBudget = budgetEnabled && canRead(ctx.scopes, 'budget');
    const canReadPacking = packingEnabled && canRead(ctx.scopes, 'packing');
    const canReadCollab = collabEnabled && canRead(ctx.scopes, 'collab');
    const canReadTodos = packingEnabled && canRead(ctx.scopes, 'todos');
    const canReadRes = canRead(ctx.scopes, 'reservations');
    const todos = canReadTodos ? await this.todos.listItems(tripId) : [];
    let pollCount = 0;
    let messageCount = 0;
    if (canReadCollab) {
      if (collabFeatures?.polls) pollCount = (await this.collab.listPolls(tripId)).length;
      if (collabFeatures?.chat) messageCount = await this.collab.countMessages(tripId);
    }
    const notice = ctx.getDeprecationNotice ? ctx.getDeprecationNotice() : null;
    // The core bucket (trip metadata, members WITH email, days with place
    // coordinates, accommodations) carries confidential PII and itinerary data,
    // so it is gated on trips:read just like the sub-sections below. Without a
    // read scope the tool still resolves trip id + title so it stays usable for
    // navigation (list_trips already covers discovery). trek_ PATs (null scopes)
    // and any trips:read holder keep the full payload — no behaviour change.
    const summaryData = {
      trip: R ? summary.trip : { id: summary.trip.id, title: summary.trip.title },
      members: R ? summary.members : undefined,
      days: R ? summary.days : undefined,
      // Accommodations are "accommodation details" under reservations:read too
      // (see SCOPE_INFO) and pair with reservations in the share payload, so a
      // reservations-scoped token keeps them — gate on either read scope. The
      // booking reference and notes of a stay need reservations read.
      accommodations: R || canReadRes ? staysForScopes(summary.accommodations, ctx.scopes) : undefined,
      reservations: canReadRes ? summary.reservations : undefined,
      packing: canReadPacking ? summary.packing : undefined,
      budget: canReadBudget ? summary.budget : undefined,
      collab_notes: canReadCollab && collabFeatures?.notes ? summary.collab_notes : [],
      todos,
      pollCount,
      messageCount,
    };
    if (notice)
      return {
        isError: true as const,
        content: [
          { type: 'text' as const, text: notice },
          { type: 'text' as const, text: JSON.stringify(summaryData, null, 2) },
        ],
      };
    return ok(summaryData);
  }

  // --- TRIP MEMBERS, COPY, ICS ---

  @Tool({
    name: 'list_trip_members',
    description: 'List all members of a trip (owner + collaborators).',
    inputSchema: {
      tripId: idSchema,
    },
    annotations: TOOL_ANNOTATIONS_READONLY,
    access: (ctx) => canReadTrips(ctx.scopes),
  })
  async listTripMembers({ tripId }: { tripId: number }, ctx: McpContext) {
    if (!(await this.trips.canAccessTrip(tripId, ctx.userId))) return noAccess();
    const ownerRow = await this.trips.getOwner(tripId);
    if (!ownerRow) return noAccess();
    const { owner, members } = await this.members.listMembers(tripId, ownerRow.user_id);
    return ok({ owner, members });
  }

  @Tool({
    name: 'add_trip_member',
    description:
      'Add a user to a trip by their username or email address. Needs the member_manage permission, which by default only the trip owner holds. Use create_trip_guest instead for a companion who has no TREK account.',
    inputSchema: {
      tripId: idSchema,
      identifier: z.string().min(1).describe('Username or email of the user to add'),
    },
    annotations: TOOL_ANNOTATIONS_NON_IDEMPOTENT,
    access: { group: 'trips', mode: 'write' },
  })
  async addTripMember({ tripId, identifier }: { tripId: number; identifier: string }, ctx: McpContext) {
    if (!(await this.trips.canAccessTrip(tripId, ctx.userId))) return noAccess();
    const ownerRow = await this.trips.getOwner(tripId);
    if (!ownerRow) return noAccess();
    // member_manage rather than a hardcoded owner test: the action is admin-lowerable
    // in the permission matrix, and POST /api/trips/:id/members has always honoured
    // that setting (and the admin bypass inside checkPermission) where this did not.
    if (!(await this.guards.hasTripPermission('member_manage', tripId, ctx.userId))) return permissionDenied();
    const writer = await this.guards.tripWriter(tripId, ctx.userId);
    try {
      // Invited the way the planner invites: the room hears of the member, the person gets the notification.
      const result = await this.memberWrites.addMember(tripId, identifier, ownerRow.user_id, writer);
      return ok({ member: result.member });
    } catch (err) {
      const msg =
        err instanceof ValidationError || err instanceof NotFoundError ? err.message : 'Failed to add member.';
      return { content: [{ type: 'text' as const, text: msg }], isError: true };
    }
  }

  @Tool({
    name: 'remove_trip_member',
    description:
      'Remove somebody else from a trip. Needs the member_manage permission, which by default only the trip owner holds. When the user means themselves, prefer leave_trip: it says so plainly and needs no permission.',
    inputSchema: {
      tripId: idSchema,
      memberId: idSchema.describe('User ID of the member to remove'),
    },
    annotations: TOOL_ANNOTATIONS_DELETE,
    access: { group: 'trips', mode: 'write' },
  })
  async removeTripMember({ tripId, memberId }: { tripId: number; memberId: number }, ctx: McpContext) {
    if (!(await this.trips.canAccessTrip(tripId, ctx.userId))) return noAccess();
    // Giving up your own access is not member management, so it carries no permission
    // requirement: the same self-removal bypass DELETE /api/trips/:id/members/:userId has.
    if (memberId !== ctx.userId && !(await this.guards.hasTripPermission('member_manage', tripId, ctx.userId)))
      return permissionDenied();
    await this.memberWrites.removeMember(tripId, memberId, await this.guards.tripWriter(tripId, ctx.userId));
    return ok({ success: true });
  }

  @Tool({
    name: 'leave_trip',
    description:
      'Leave a trip you were invited to, giving up your own access to it. Prefer this over remove_trip_member whenever the user means themselves. The owner cannot leave their own trip.',
    inputSchema: {
      tripId: idSchema,
    },
    annotations: TOOL_ANNOTATIONS_DELETE,
    access: { group: 'trips', mode: 'write' },
  })
  async leaveTrip({ tripId }: { tripId: number }, ctx: McpContext) {
    if (!(await this.trips.canAccessTrip(tripId, ctx.userId))) return noAccess();
    const ownerRow = await this.trips.getOwner(tripId);
    if (!ownerRow) return noAccess();
    // removeMember only deletes a trip_members row, and the owner has none, so an
    // owner calling this would get a success that changed nothing. Say so instead.
    if (ownerRow.user_id === ctx.userId)
      return errorResult('You own this trip, so you cannot leave it. Hand it to another member first, or delete it.');
    await this.memberWrites.removeMember(tripId, ctx.userId, await this.guards.tripWriter(tripId, ctx.userId));
    return ok({ success: true });
  }

  // --- GUESTS (#1362) ---
  //
  // add_trip_member resolves an existing account by username or email, so a
  // travelling companion who has never signed up could be put on a trip in the
  // planner and not through an assistant. These three mirror the owner-only
  // /api/trips/:id/guests routes (trip-members.controller.ts): a guest is a
  // credential-less users row assignable to budget splits, packing and day
  // participants exactly like a member, so importing a past trip no longer has
  // to drop who was on it.

  @Tool({
    name: 'create_trip_guest',
    description:
      'Add a travelling companion who has no TREK account to a trip. Use this when the person cannot be found by username or email. A guest can be assigned to budget splits, packing items, to-dos and day participants like any member, but never signs in and is never emailed. Only the trip owner can do this.',
    inputSchema: {
      tripId: idSchema,
      name: z.string().min(1).max(50).describe('Display name of the guest, e.g. "Anna"'),
    },
    annotations: TOOL_ANNOTATIONS_NON_IDEMPOTENT,
    access: { group: 'trips', mode: 'write' },
  })
  async createTripGuest({ tripId, name }: { tripId: number; name: string }, ctx: McpContext) {
    if (!(await this.trips.canAccessTrip(tripId, ctx.userId))) return noAccess();
    const ownerRow = await this.trips.getOwner(tripId);
    if (!ownerRow || ownerRow.user_id !== ctx.userId)
      return { content: [{ type: 'text' as const, text: 'Only the trip owner can manage guests.' }], isError: true };
    const writer = await this.guards.tripWriter(tripId, ctx.userId);
    try {
      const { member } = await this.memberWrites.createGuest(tripId, name, writer);
      return ok({ member });
    } catch (err) {
      const msg = err instanceof ValidationError ? err.message : 'Failed to create guest.';
      return { content: [{ type: 'text' as const, text: msg }], isError: true };
    }
  }

  @Tool({
    name: 'rename_trip_guest',
    description: 'Rename a guest on a trip. Only the trip owner can do this.',
    inputSchema: {
      tripId: idSchema,
      guestId: idSchema.describe('User ID of the guest, from list_trip_members'),
      name: z.string().min(1).max(50).describe('New display name'),
    },
    annotations: TOOL_ANNOTATIONS_WRITE,
    access: { group: 'trips', mode: 'write' },
  })
  async renameTripGuest({ tripId, guestId, name }: { tripId: number; guestId: number; name: string }, ctx: McpContext) {
    if (!(await this.trips.canAccessTrip(tripId, ctx.userId))) return noAccess();
    const ownerRow = await this.trips.getOwner(tripId);
    if (!ownerRow || ownerRow.user_id !== ctx.userId)
      return { content: [{ type: 'text' as const, text: 'Only the trip owner can manage guests.' }], isError: true };
    const writer = await this.guards.tripWriter(tripId, ctx.userId);
    try {
      if (!(await this.memberWrites.renameGuest(tripId, guestId, name, writer)))
        return { content: [{ type: 'text' as const, text: 'Guest not found.' }], isError: true };
    } catch (err) {
      const msg = err instanceof ValidationError ? err.message : 'Failed to rename guest.';
      return { content: [{ type: 'text' as const, text: msg }], isError: true };
    }
    return ok({ success: true });
  }

  @Tool({
    name: 'delete_trip_guest',
    description:
      'Remove a guest from a trip. This deletes the guest outright (they exist only for this trip) and hands their share of any expense to the others in its split. Refused while the guest paid for an expense or is part of a recorded payment: change the payer or delete the payment first. Only the trip owner can do this.',
    inputSchema: {
      tripId: idSchema,
      guestId: idSchema.describe('User ID of the guest, from list_trip_members'),
    },
    annotations: TOOL_ANNOTATIONS_DELETE,
    access: { group: 'trips', mode: 'write' },
  })
  async deleteTripGuest({ tripId, guestId }: { tripId: number; guestId: number }, ctx: McpContext) {
    if (!(await this.trips.canAccessTrip(tripId, ctx.userId))) return noAccess();
    const ownerRow = await this.trips.getOwner(tripId);
    if (!ownerRow || ownerRow.user_id !== ctx.userId)
      return { content: [{ type: 'text' as const, text: 'Only the trip owner can manage guests.' }], isError: true };
    // The member goes, then every expense the guest shared, split anew.
    if (!(await this.memberWrites.deleteGuest(tripId, guestId, await this.guards.tripWriter(tripId, ctx.userId))))
      return { content: [{ type: 'text' as const, text: 'Guest not found.' }], isError: true };
    return ok({ success: true });
  }

  @Tool({
    name: 'copy_trip',
    description:
      'Duplicate a trip (all days, places, itinerary, packing, budget, reservations, day notes). Packing items and to-dos are reset to unchecked. Returns the new trip.',
    inputSchema: {
      tripId: idSchema.describe('Source trip ID to duplicate'),
      title: z.string().min(1).max(200).optional().describe('Title for the new trip (defaults to source title)'),
    },
    annotations: TOOL_ANNOTATIONS_NON_IDEMPOTENT,
    access: { group: 'trips', mode: 'write' },
  })
  async copyTrip({ tripId, title }: { tripId: number; title?: string }, ctx: McpContext) {
    if (!(await this.trips.canAccessTrip(tripId, ctx.userId))) return noAccess();
    try {
      const newTripId = await this.tripWrites.copy(tripId, title, await this.listWriter(ctx.userId));
      const newTrip = await this.trips.canAccessTrip(newTripId, ctx.userId);
      return ok({ trip: { id: newTripId, ...newTrip } });
    } catch (err) {
      // A refusal (no trip_create) keeps its own words; anything else stays the generic failure.
      if (err instanceof DomainError) throw err;
      return { content: [{ type: 'text' as const, text: 'Failed to copy trip.' }], isError: true };
    }
  }

  @Tool({
    name: 'export_trip_ics',
    description:
      "Export a trip's itinerary and reservations as iCalendar (.ics) format text. Useful for importing into calendar apps. The reservations are left out unless the session may read them (reservations:read).",
    inputSchema: {
      tripId: idSchema,
      dayEvents: tripCalendarDayEventsSchema
        .optional()
        .describe(
          'false leaves out the all-day summary each day with untimed places or notes gets ("Day 1", ...), the same as days=0 on the download; the trip itself, timed stops and bookings stay. Default true.',
        ),
    },
    annotations: TOOL_ANNOTATIONS_READONLY,
    access: (ctx) => canReadTrips(ctx.scopes),
  })
  async exportTripIcs({ tripId, dayEvents }: { tripId: number; dayEvents?: boolean }, ctx: McpContext) {
    if (!(await this.trips.canAccessTrip(tripId, ctx.userId))) return noAccess();
    try {
      const includeReservations = canRead(ctx.scopes, 'reservations');
      const { ics, filename } = await this.calendar.exportICS(tripId, { dayEvents, includeReservations });
      return ok({ ics, filename });
    } catch {
      return { content: [{ type: 'text' as const, text: 'Trip not found.' }], isError: true };
    }
  }

  // --- RESOURCES ---

  @Resource({
    name: 'trips',
    uri: 'trek://trips',
    description: 'All trips the user owns or is a member of',
    mimeType: 'application/json',
    access: (ctx) => canReadTrips(ctx.scopes),
  })
  async tripsResource(uri: URL, ctx: McpContext) {
    const trips = await this.trips.list(ctx.userId, 0);
    return jsonContent(uri.href, trips);
  }

  @ResourceTemplate({
    name: 'trip',
    uriTemplate: 'trek://trips/{tripId}',
    description: 'A single trip with metadata and member count',
    mimeType: 'application/json',
    access: (ctx) => canReadTrips(ctx.scopes),
  })
  async tripResource(uri: URL, { tripId }: { tripId: string | string[] }, ctx: McpContext) {
    const id = uriRowId(tripId);
    if (id === null || !(await this.trips.canAccessTrip(id, ctx.userId))) return accessDenied(uri.href);
    const trip = await this.trips.get(id, ctx.userId);
    return jsonContent(uri.href, trip);
  }

  @ResourceTemplate({
    name: 'trip-members',
    uriTemplate: 'trek://trips/{tripId}/members',
    description: 'Owner and collaborators of a trip',
    mimeType: 'application/json',
    access: (ctx) => canReadTrips(ctx.scopes),
  })
  async tripMembersResource(uri: URL, { tripId }: { tripId: string | string[] }, ctx: McpContext) {
    const id = uriRowId(tripId);
    if (id === null || !(await this.trips.canAccessTrip(id, ctx.userId))) return accessDenied(uri.href);
    const ownerRow = await this.trips.getOwner(id);
    if (!ownerRow) return accessDenied(uri.href);
    const { owner, members } = await this.members.listMembers(id, ownerRow.user_id);
    return jsonContent(uri.href, { owner, members });
  }

  // --- PROMPTS ---

  @Prompt({
    name: 'trip-summary',
    title: 'Trip Summary',
    description: 'Load a full summary of a trip for context before planning or modifications',
    argsSchema: {
      tripId: tripIdPromptArg.describe('Trip ID to summarize'),
    },
    access: (ctx) => canReadTrips(ctx.scopes),
  })
  async tripSummaryPrompt({ tripId }: { tripId: number }, ctx: McpContext) {
    if (!(await this.trips.canAccessTrip(tripId, ctx.userId))) {
      return {
        messages: [
          { role: 'user' as const, content: { type: 'text' as const, text: 'Trip not found or access denied.' } },
        ],
      };
    }
    const summary = await this.readModel.getTripSummary(tripId, ctx.userId);
    if (!summary) {
      return { messages: [{ role: 'user' as const, content: { type: 'text' as const, text: 'Trip not found.' } }] };
    }
    const { trip, days, members, budget, packing, reservations, collab_notes } = summary as any;
    const memberList = [members?.owner, ...(members?.collaborators || [])].filter(Boolean);
    // A section whose addon is off for this trip, or whose read scope the session
    // lacks, is left out, as get_trip_summary leaves it out.
    const [packingOn, budgetOn, collabOn] = await Promise.all(
      [ADDON_IDS.PACKING, ADDON_IDS.BUDGET, ADDON_IDS.COLLAB].map((id) => this.addons.isEnabledForTrip(tripId, id)),
    );
    const showPacking = packingOn && canRead(ctx.scopes, 'packing');
    const showBudget = budgetOn && canRead(ctx.scopes, 'budget');
    const showNotes = collabOn && canRead(ctx.scopes, 'collab');
    const sections = [
      showPacking ? `Packing: ${packing?.checked || 0}/${packing?.total || 0} items packed\n` : '',
      showBudget ? `Budget: ${budget?.total || 0} ${trip?.currency || 'EUR'} total\n` : '',
      canRead(ctx.scopes, 'reservations') ? `Reservations: ${reservations?.length || 0}\n` : '',
    ].join('');
    const notes = showNotes ? `Collab Notes: ${collab_notes?.length || 0}\n` : '';
    const text = `Trip: ${trip?.title || 'Untitled'}${trip?.description ? `\n${trip.description}` : ''}
Dates: ${trip?.start_date || '?'} to ${trip?.end_date || '?'}
Members: ${memberList.length} (${memberList.map((m: any) => m.name || m.email).join(', ') || 'none'})
Days: ${days?.length || 0}
${sections}${notes}${days?.map((d: any, i: number) => `Day ${i + 1} (${d.date}): ${d.assignments?.length || 0} places${d.title ? ` - ${d.title}` : ''}`).join('\n') || 'No days yet'}`;
    return {
      description: `Summary of trip "${trip?.title || tripId}"`,
      messages: [{ role: 'user' as const, content: { type: 'text' as const, text } }],
    };
  }
}
