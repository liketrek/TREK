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
import { forbidden } from '../common/domain-error';
import { McpToolGuardsService } from '../mcp-shared/mcp-tool-guards.service';
import { tripActivityTargetOf } from './place-activities.helpers';
import { PlaceActivitiesService } from './place-activities.service';
import { idSchema, tripPlaceActivityLinkRequestSchema, type PlaceActivityCandidate } from '@trek/shared';

/** Reading a place's activities reads its places and its bookings. */
const readsActivities = (ctx: McpContext) => canRead(ctx.scopes, 'places') && canRead(ctx.scopes, 'reservations');
/** Linking changes the trip's places and names a booking or tour the caller reads. */
const linksActivities = (ctx: McpContext) => canWrite(ctx.scopes, 'places') && canRead(ctx.scopes, 'reservations');

const tripPlaceInput = { tripId: idSchema, placeId: idSchema };
const tripLinkInput = { ...tripPlaceInput, ...tripPlaceActivityLinkRequestSchema.shape };

type TripPlaceInput = { tripId: number; placeId: number };
type TripLinkInput = TripPlaceInput & { reservation_id?: number; tour_id?: number };

function readableActivities<T extends PlaceActivityCandidate>(items: T[], ctx: McpContext): T[] {
  return canReadTrips(ctx.scopes) ? items : items.filter((item) => item.type !== 'tour');
}

/** What every activity carries, shared with the list tools in saved-place-activities.mcp.ts. */
export const ACTIVITY_FIELDS =
  'Each activity has key, type (booking or tour), origin (the trip or list it lives in), target (to open it: trip_id with reservation_id or tour_id, or collection_id with collection_tour_id), title, booking_type and booking_status (bookings), tour_type (tours), starts_at, ends_at, date and day_number, explicit (someone linked it), implicit_via (place, stay or plan for a booking, station for a tour: it belongs to the place by itself, which cannot be undone here) and can_unlink.';

/**
 * PLC-18 over MCP, the trip side: the same service and permissions as
 * `/api/trips/:tripId/places/:placeId/activities`. The assistant loads these
 * with the bookings; the list and All places tools are SavedPlaceActivitiesMcp.
 */
@McpController()
export class PlaceActivitiesMcp {
  constructor(
    private readonly activities: PlaceActivitiesService,
    private readonly guards: McpToolGuardsService,
  ) {}

  @Tool({
    name: 'list_place_activities',
    description: `The bookings and tours of a trip a place of that trip is about: the ones linked to it, the bookings that belong to it by themselves (they name the place, a stay at it or a plan entry of it) and the tours with a station standing for it. Tours only while the trip has Tours on. ${ACTIVITY_FIELDS} can_link says whether you may link more.`,
    inputSchema: tripPlaceInput,
    annotations: TOOL_ANNOTATIONS_READONLY,
    access: readsActivities,
  })
  async listPlaceActivities({ tripId, placeId }: TripPlaceInput, ctx: McpContext) {
    const { role } = await this.guards.tripWriter(tripId, ctx.userId);
    const res = await this.activities.tripPlace(tripId, placeId, { id: ctx.userId, role });
    return ok({ ...res, activities: readableActivities(res.activities, ctx) });
  }

  @Tool({
    name: 'list_place_activity_candidates',
    description:
      'The bookings and tours of the trip not related to the place yet, which link_place_activity can link: same fields as list_place_activities without the link flags. The place itself, when it is a tour, is left out.',
    inputSchema: tripPlaceInput,
    annotations: TOOL_ANNOTATIONS_READONLY,
    access: readsActivities,
  })
  async listPlaceActivityCandidates({ tripId, placeId }: TripPlaceInput, ctx: McpContext) {
    const { role } = await this.guards.tripWriter(tripId, ctx.userId);
    const res = await this.activities.tripCandidates(tripId, placeId, { id: ctx.userId, role });
    return ok({ candidates: readableActivities(res.candidates, ctx) });
  }

  @Tool({
    name: 'link_place_activity',
    description:
      'Link a booking (reservation_id) or a tour (tour_id, the id of its place) of the same trip to a place of the trip, exactly one of the two. Changes neither the booking nor the tour. A booking or tour that already belongs to the place by itself is refused. Needs the permission to edit the trip places.',
    inputSchema: tripLinkInput,
    annotations: TOOL_ANNOTATIONS_WRITE,
    access: linksActivities,
  })
  async linkPlaceActivity({ tripId, placeId, reservation_id, tour_id }: TripLinkInput, ctx: McpContext) {
    if (tour_id !== undefined && !canReadTrips(ctx.scopes)) throw forbidden('Trip read access is required');
    const writer = await this.guards.tripWriter(tripId, ctx.userId);
    const res = await this.activities.linkTrip(tripId, placeId, { reservation_id, tour_id }, writer);
    return ok({ ...res, activities: readableActivities(res.activities, ctx) });
  }

  @Tool({
    name: 'unlink_place_activity',
    description:
      'Take the link of a place to a booking (reservation_id) or a tour (tour_id) off, exactly one of the two. The booking or tour stays as it is; what belongs to the place by itself is changed on the booking or the tour, not here. Needs the permission to edit the trip places.',
    inputSchema: tripLinkInput,
    annotations: TOOL_ANNOTATIONS_DELETE,
    access: linksActivities,
  })
  async unlinkPlaceActivity({ tripId, placeId, reservation_id, tour_id }: TripLinkInput, ctx: McpContext) {
    if (tour_id !== undefined && !canReadTrips(ctx.scopes)) throw forbidden('Trip read access is required');
    const writer = await this.guards.tripWriter(tripId, ctx.userId);
    const target = tripActivityTargetOf(reservation_id, tour_id);
    const res = await this.activities.unlinkTrip(tripId, placeId, target, writer);
    return ok({ ...res, activities: readableActivities(res.activities, ctx) });
  }
}
