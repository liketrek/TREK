import { noAccess, permissionDenied } from '../../mcp/tools/_shared';
import {
  McpController,
  Tool,
  type McpContext,
  TOOL_ANNOTATIONS_OPEN_WORLD_NON_IDEMPOTENT,
  TOOL_ANNOTATIONS_OPEN_WORLD_READONLY,
  ok,
} from '../../nest-mcp';
import { RateLimitService } from '../common/rate-limit.service';
import { DaysService } from '../days/days.service';
import { McpToolGuardsService } from '../mcp-shared/mcp-tool-guards.service';
import { ReservationWritesService } from '../reservations/reservation-writes.service';
import { TripAccessService } from '../trip-membership/trip-access.service';
import {
  buildTransitReservationParts,
  cleanTransitItineraryNames,
  fitTransitGeometry,
  transitCoordinatesMatch,
  transitCoordinatesSchema,
  transitItinerarySchema,
  transitPlaceSchema,
} from './transit-itinerary.helpers';
import { SCHEDULED_TRANSIT_MODES, type TransitItinerary } from './transit.helpers';
import { TransitService } from './transit.service';
import {
  adminTransitProviderRequestSchema,
  bookingBudgetCategorySchema,
  bookingPriceSchema,
  idSchema,
  type TransitProvider,
} from '@trek/shared';

import { z } from 'zod';

const TRANSIT_RATE_WINDOW = 15 * 60 * 1000;

const transitModes = z.enum(['TRANSIT', ...SCHEDULED_TRANSIT_MODES]);

// Local 2-arg variant (the src/nest-mcp errorResult takes a string only):
// surface the provider/validation message when there is one, else the fallback.
function errorResult(err: unknown, fallback: string) {
  return {
    content: [{ type: 'text' as const, text: err instanceof Error ? err.message : fallback }],
    isError: true,
  };
}

async function rateLimit(limiter: RateLimitService, userId: number, bucket: string, max: number) {
  if (await limiter.check(bucket, String(userId), max, TRANSIT_RATE_WINDOW, Date.now())) return null;
  return {
    content: [{ type: 'text' as const, text: 'Too many transit requests. Please try again later.' }],
    isError: true,
  };
}

/**
 * Transit MCP surface — ported 1:1 from the legacy registrar
 * src/mcp/tools/transit.ts (identical names, descriptions, schemas,
 * annotations, error/payload shapes, rate limits and broadcasts). The
 * registration-time gates map to the declarative access markers: the
 * `canRead(scopes, 'geo')` wrap on the two search tools ('geo' is a read-only
 * scope group — there is no geo:write) and the `canWrite(scopes,
 * 'reservations')` early return on create_transit_journey. The
 * days/reservations bridge imports became injected services; the itinerary
 * schemas/helpers live in the colocated transit-itinerary.helpers.ts.
 */
// The shared place schema stays open for REST; a tool refuses a key it did not declare.
const transitPlaceInput = z.strictObject(transitPlaceSchema.shape);

@McpController()
export class TransitMcp {
  constructor(
    private readonly transit: TransitService,
    private readonly days: DaysService,
    private readonly writes: ReservationWritesService,
    // Plan 4 Task 2 — canAccessTrip's own DatabaseService delegation is gone:
    // this injects TripAccessService (trip-membership) (same constructor slot) and
    // calls findAccessible.
    private readonly trips: TripAccessService,
    private readonly guards: McpToolGuardsService,
    // The limiter RateLimitModule provides, so its store is the one every
    // other caller counts in. The MCP buckets (mcp_transit_*) are keyed by
    // user and the REST ones (transit_*) by address, so they never share a
    // count. A hand-built instance (the MCP test harness) gets its own.
    private readonly rl: RateLimitService = new RateLimitService(),
  ) {}

  @Tool({
    name: 'search_transit_stops',
    description:
      'Search real public-transit stops and stations via the backend the instance is configured for (Transitous or Google), named in `provider`. Use the returned coordinates with search_transit_routes.',
    inputSchema: {
      query: z.string().min(2).max(200),
      language: z.string().min(2).max(5).optional(),
      near: z
        .strictObject(transitCoordinatesSchema.shape)
        .optional()
        .describe('Optional coordinates used to bias nearby results'),
    },
    annotations: TOOL_ANNOTATIONS_OPEN_WORLD_READONLY,
    access: { group: 'geo', mode: 'read' },
  })
  async searchTransitStops(
    { query, language, near }: { query: string; language?: string; near?: { lat: number; lng: number } },
    ctx: McpContext,
  ) {
    const limited = await rateLimit(this.rl, ctx.userId, 'mcp_transit_geocode', 300);
    if (limited) return limited;
    try {
      return ok(await this.transit.geocode(query, language, near ? `${near.lat},${near.lng}` : undefined, ctx.userId));
    } catch (err) {
      return errorResult(err, 'Transit stop search failed.');
    }
  }

  @Tool({
    name: 'search_transit_routes',
    description:
      'Search scheduled public-transit routes between two coordinates, via the backend the instance is configured for, falling back to the other backend when it finds no route. Returns itineraries that can be passed unchanged to create_transit_journey, and `provider`, the backend that answered. `dropped` counts provider itineraries that failed validation and are therefore absent from the results — a non-zero value means the provider offered routes this tool could not represent. A very long route line comes back simplified so the itinerary stays within what create_transit_journey accepts.',
    inputSchema: {
      from: transitPlaceInput,
      to: transitPlaceInput,
      time: z
        .string()
        .datetime({ offset: true })
        .optional()
        .describe('ISO 8601 departure or arrival time with timezone offset'),
      arriveBy: z.boolean().optional().default(false),
      modes: z.array(transitModes).max(14).optional(),
      maxTransfers: z.number().int().min(0).max(10).optional(),
    },
    annotations: TOOL_ANNOTATIONS_OPEN_WORLD_READONLY,
    access: { group: 'geo', mode: 'read' },
  })
  async searchTransitRoutes(
    {
      from,
      to,
      time,
      arriveBy,
      modes,
      maxTransfers,
    }: {
      from: z.infer<typeof transitPlaceSchema>;
      to: z.infer<typeof transitPlaceSchema>;
      time?: string;
      arriveBy?: boolean;
      modes?: z.infer<typeof transitModes>[];
      maxTransfers?: number;
    },
    ctx: McpContext,
  ) {
    const limited = await rateLimit(this.rl, ctx.userId, 'mcp_transit_plan', 60);
    if (limited) return limited;
    try {
      const result = await this.transit.plan(
        {
          from: `${from.lat},${from.lng}`,
          to: `${to.lat},${to.lng}`,
          time,
          arriveBy,
          modes: modes?.join(','),
          maxTransfers,
        },
        undefined,
        ctx.userId,
      );
      const itineraries = result.itineraries.flatMap((itinerary) => {
        // A long journey's route lines are thinned to the budget create_transit_journey
        // accepts, so it is offered (and can be saved) instead of being dropped.
        const fitted = fitTransitGeometry(cleanTransitItineraryNames(itinerary, from.name, to.name));
        const parsed = transitItinerarySchema.safeParse(fitted);
        if (!parsed.success) return [];
        const firstStop = parsed.data.legs[0].from;
        const lastStop = parsed.data.legs[parsed.data.legs.length - 1].to;
        return transitCoordinatesMatch(from, firstStop) && transitCoordinatesMatch(to, lastStop) ? [parsed.data] : [];
      });
      // A rejected itinerary is provider data we could not vouch for, but dropping it
      // silently is indistinguishable from "no routes exist" — report the count so the
      // caller knows the difference.
      return ok({ itineraries, dropped: result.itineraries.length - itineraries.length, provider: result.provider });
    } catch (err) {
      return errorResult(err, 'Transit route search failed.');
    }
  }

  @Tool({
    name: 'create_transit_journey',
    description:
      'Add one itinerary returned by search_transit_routes to a trip day as a first-class automated public-transit journey. Pass the search response provider unchanged so fallback routes retain their source. Set price to record the fare; it will appear on the journey and in the Budget tab.',
    inputSchema: {
      tripId: idSchema,
      dayId: idSchema.describe('Trip day on which the journey departs'),
      from: transitPlaceInput,
      to: transitPlaceInput,
      itinerary: transitItinerarySchema,
      provider: adminTransitProviderRequestSchema.shape.provider
        .optional()
        .describe('Provider returned by search_transit_routes'),
      notes: z.string().max(1000).optional(),
      price: bookingPriceSchema.optional().describe('Fare — shown on the journey and linked in the Budget tab'),
      budget_category: bookingBudgetCategorySchema
        .optional()
        .describe('Budget category for the fare entry (defaults to transport)'),
    },
    annotations: TOOL_ANNOTATIONS_OPEN_WORLD_NON_IDEMPOTENT,
    access: { group: 'reservations', mode: 'write' },
  })
  async createTransitJourney(
    {
      tripId,
      dayId,
      from,
      to,
      itinerary,
      provider,
      notes,
      price,
      budget_category,
    }: {
      tripId: number;
      dayId: number;
      from: z.infer<typeof transitPlaceSchema>;
      to: z.infer<typeof transitPlaceSchema>;
      // The schema validates exactly the wire TransitItinerary shape; its
      // z.infer prints looser optionals, so name the contract type directly.
      itinerary: TransitItinerary;
      provider?: TransitProvider;
      notes?: string;
      price?: number;
      budget_category?: string;
    },
    ctx: McpContext,
  ) {
    if (!(await this.trips.findAccessible(tripId, ctx.userId))) return noAccess();
    if (!(await this.guards.hasTripPermission('reservation_edit', tripId, ctx.userId))) return permissionDenied();
    const day = await this.days.getDay(dayId, tripId);
    if (!day) {
      return { content: [{ type: 'text' as const, text: 'dayId does not belong to this trip.' }], isError: true };
    }

    const cleaned = cleanTransitItineraryNames(itinerary, from.name, to.name);
    const firstStop = cleaned.legs[0].from;
    const lastStop = cleaned.legs[cleaned.legs.length - 1].to;
    if (!transitCoordinatesMatch(from, firstStop) || !transitCoordinatesMatch(to, lastStop)) {
      return {
        content: [
          { type: 'text' as const, text: 'The itinerary does not match the requested origin and destination.' },
        ],
        isError: true,
      };
    }
    // New callers carry the actual search source; omission keeps legacy callers working.
    const itineraryProvider = provider ?? (await this.transit.activeProvider(ctx.userId));
    let reservationParts: ReturnType<typeof buildTransitReservationParts>;
    try {
      reservationParts = buildTransitReservationParts(from, to, cleaned, itineraryProvider);
    } catch (err) {
      return errorResult(err, 'Unable to resolve the transit journey timezones.');
    }
    const { endpoints, metadata } = reservationParts;
    const departure = endpoints[0];
    const arrival = endpoints[endpoints.length - 1];
    if (!day.date) {
      return {
        content: [{ type: 'text' as const, text: 'Automated transit requires a dated trip day.' }],
        isError: true,
      };
    }
    if (departure.local_date !== day.date) {
      return {
        content: [
          {
            type: 'text' as const,
            text: `The journey departs on ${departure.local_date}, but dayId is ${day.date}.`,
          },
        ],
        isError: true,
      };
    }
    const endDay = (await this.days.list(tripId)).days.find((d) => d.date === arrival.local_date);
    if (!endDay) {
      return {
        content: [{ type: 'text' as const, text: `No trip day exists for the arrival date ${arrival.local_date}.` }],
        isError: true,
      };
    }
    // The fare files the linked expense in the booking's own transaction and
    // rides along in the metadata, as create_transport's price does. `transit`
    // is no Costs category of its own, so a fare defaults to the one every rail
    // and bus booking maps to (typeToCostCategory('transit') says the same).
    const linkedCost =
      price != null && price > 0 ? { total_price: price, category: budget_category || 'transport' } : undefined;
    const { reservation } = await this.writes.createBooking(
      String(tripId),
      {
        title: `${from.name} → ${to.name}`,
        type: 'transit',
        status: 'confirmed',
        day_id: dayId,
        end_day_id: endDay.id,
        reservation_time: `${departure.local_date}T${departure.local_time}`,
        reservation_end_time: `${arrival.local_date}T${arrival.local_time}`,
        notes,
        metadata: price != null ? { ...metadata, price: String(price) } : metadata,
        endpoints,
        needs_review: false,
      },
      linkedCost,
      await this.guards.tripWriter(tripId, ctx.userId),
    );
    return ok({ reservation });
  }
}
