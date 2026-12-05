import { PluginGuards } from '../../nest-rpc/plugin-guards.service';
import { BadParams, ForbiddenResource } from '../../nest-rpc/rpc-errors';
import { PluginController, PluginMethod } from '../../nest-rpc/rpc-kit/decorators';
import type { PluginRpcContext } from '../../nest-rpc/rpc-kit/types';
import { optionalRowIdParam, rowIdParam, schemaMessage } from '../../nest-rpc/rpc-params';
import { RealtimeService } from '../realtime/realtime.service';
import { AccommodationsService } from './accommodations.service';
import { accommodationCreateRequestSchema, accommodationUpdateRequestSchema } from '@trek/shared';

/**
 * Accommodations hold db:write:accommodations but are gated on 'day_edit', NOT on
 * reservation_edit. The blocks live in the accommodation service and the REST path guards them
 * the same way; the decorator makes the mismatch visible instead of burying it.
 */
const ACCOMMODATION_EDIT_ACTION = 'day_edit';

type AccommodationInput = {
  place_id?: number | string;
  start_day_id?: number | string;
  end_day_id?: number | string;
  check_in?: string | null;
  check_in_end?: string | null;
  check_out?: string | null;
  confirmation?: string | null;
  notes?: string | null;
};

/**
 * The lodging-block surface a plugin may reach (#plugins).
 *
 * Everything delegates to AccommodationsService, so the auto-created partner hotel reservation,
 * the metadata sync on update and the delete cascade behave exactly like the
 * accommodations REST controller, cascade broadcasts included -- the day stop a booking
 * puts on the route among them.
 */
@PluginController()
export class AccommodationsRpc {
  constructor(
    private readonly days: AccommodationsService,
    private readonly realtime: RealtimeService,
    private readonly guards: PluginGuards,
  ) {}

  @PluginMethod('accommodations.create', { permission: 'db:write:accommodations' })
  async create(params: Record<string, unknown>, ctx: PluginRpcContext): Promise<unknown> {
    const tripId = rowIdParam(params.tripId, 'tripId');
    const actor = this.guards.requireActor(ctx, 'accommodation');
    const parsed = accommodationCreateRequestSchema.safeParse(params.input);
    if (!parsed.success) throw new BadParams(`invalid accommodation: ${schemaMessage(parsed.error)}`);
    await this.guards.requireTripEdit(tripId, actor, ACCOMMODATION_EDIT_ACTION);
    const input = parsed.data as AccommodationInput;
    // The schema took only a whole number or its digits for each.
    const placeId = rowIdParam(input.place_id, 'place_id');
    const startDayId = rowIdParam(input.start_day_id, 'start_day_id');
    const endDayId = rowIdParam(input.end_day_id, 'end_day_id');
    if (!placeId || !startDayId || !endDayId)
      throw new BadParams('place_id, start_day_id, and end_day_id are required');
    // Verifies the place and both days belong to this trip.
    const errors = await this.days.validateAccommodationRefs(tripId, placeId, startDayId, endDayId);
    if (errors.length > 0) throw new ForbiddenResource(errors[0].message);
    const { accommodation, mirror } = await this.days.createAccommodation(tripId, {
      place_id: placeId,
      start_day_id: startDayId,
      end_day_id: endDayId,
      check_in: input.check_in ?? undefined,
      check_in_end: input.check_in_end ?? undefined,
      check_out: input.check_out ?? undefined,
      confirmation: input.confirmation ?? undefined,
      notes: input.notes ?? undefined,
    });
    this.realtime.broadcast(tripId, 'accommodation:created', { accommodation });
    // The block creates a partner hotel reservation, so the bookings view refreshes too.
    this.realtime.broadcast(tripId, 'reservation:created', {});
    await this.days.announceMirror(tripId, mirror, (event, payload) => this.realtime.broadcast(tripId, event, payload));
    return accommodation;
  }

  @PluginMethod('accommodations.update', { permission: 'db:write:accommodations' })
  async update(params: Record<string, unknown>, ctx: PluginRpcContext): Promise<unknown> {
    const tripId = rowIdParam(params.tripId, 'tripId');
    const accommodationId = rowIdParam(params.accommodationId, 'accommodationId');
    const actor = this.guards.requireActor(ctx, 'accommodation');
    const parsed = accommodationUpdateRequestSchema.safeParse(params.input);
    if (!parsed.success) throw new BadParams(`invalid accommodation: ${schemaMessage(parsed.error)}`);
    await this.guards.requireTripEdit(tripId, actor, ACCOMMODATION_EDIT_ACTION);
    const existing = await this.days.getAccommodation(accommodationId, tripId);
    if (!existing) throw new ForbiddenResource(`no accommodation ${accommodationId} on trip ${tripId}`);
    const fields = parsed.data as {
      check_in?: string;
      check_in_end?: string;
      check_out?: string;
      confirmation?: string | null;
      notes?: string;
    };
    // The input is open: a ref is read like a plugin RPC id, so '0x1' or 1.5 is BAD_PARAMS, not bound.
    const refs = {
      place_id: optionalRowIdParam(parsed.data.place_id, 'place_id'),
      start_day_id: optionalRowIdParam(parsed.data.start_day_id, 'start_day_id'),
      end_day_id: optionalRowIdParam(parsed.data.end_day_id, 'end_day_id'),
    };
    const errors = await this.days.validateAccommodationRefs(tripId, refs.place_id, refs.start_day_id, refs.end_day_id);
    if (errors.length > 0) throw new ForbiddenResource(errors[0].message);
    const { accommodation, mirror } = await this.days.updateAccommodation(accommodationId, existing, {
      ...fields,
      ...refs,
    });
    this.realtime.broadcast(tripId, 'accommodation:updated', { accommodation });
    await this.days.announceMirror(tripId, mirror, (event, payload) => this.realtime.broadcast(tripId, event, payload));
    return accommodation;
  }

  @PluginMethod('accommodations.delete', { permission: 'db:write:accommodations' })
  async delete(params: Record<string, unknown>, ctx: PluginRpcContext): Promise<unknown> {
    const tripId = rowIdParam(params.tripId, 'tripId');
    const accommodationId = rowIdParam(params.accommodationId, 'accommodationId');
    const actor = this.guards.requireActor(ctx, 'accommodation');
    await this.guards.requireTripEdit(tripId, actor, ACCOMMODATION_EDIT_ACTION);
    if (!(await this.days.getAccommodation(accommodationId, tripId))) {
      throw new ForbiddenResource(`no accommodation ${accommodationId} on trip ${tripId}`);
    }
    // Deleting a block can take its partner reservation and budget item with it.
    const { linkedReservationIds, deletedBudgetItemIds, mirror } = await this.days.deleteAccommodation(accommodationId);
    await this.days.announceMirror(tripId, mirror, (event, payload) => this.realtime.broadcast(tripId, event, payload));
    for (const reservationId of linkedReservationIds)
      this.realtime.broadcast(tripId, 'reservation:deleted', { reservationId });
    for (const itemId of deletedBudgetItemIds) this.realtime.broadcast(tripId, 'budget:deleted', { itemId });
    this.realtime.broadcast(tripId, 'accommodation:deleted', { accommodationId });
    return { deleted: true };
  }
}
