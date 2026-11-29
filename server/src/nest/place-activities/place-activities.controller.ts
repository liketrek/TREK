import type { TripAccess } from '../../db/repositories/Trips.repository';
import type { User } from '../../types';
import { CurrentUser } from '../auth-core/current-user.decorator';
import { JwtAuthGuard } from '../auth-core/jwt-auth.guard';
import { ResponseContract } from '../common/response-contract';
import { rowId } from '../common/row-id.pipe';
import { RequirePermission, TripAccessGuard } from '../permissions/trip-access.guard';
import { Trip } from '../permissions/trip.decorator';
import { TripPlaceActivityLinkDto } from './place-activities.dto';
import { PlaceActivitiesService } from './place-activities.service';
import { Body, Controller, Delete, Get, Headers, HttpCode, Param, Post, UseGuards } from '@nestjs/common';
import { placeActivitiesResponseSchema, placeActivityCandidatesResponseSchema } from '@trek/shared';

/**
 * PLC-18 at /api/trips/:tripId/places/:placeId/activities: the bookings and
 * tours of the trip a place is about. Every member reads them; linking and
 * unlinking take 'place_edit'. Unlinking takes only the link off, the
 * booking or tour stays as it is.
 */
@Controller('api/trips/:tripId/places/:placeId/activities')
@UseGuards(JwtAuthGuard, TripAccessGuard)
export class PlaceActivitiesController {
  constructor(private readonly activities: PlaceActivitiesService) {}

  @Get()
  @ResponseContract(placeActivitiesResponseSchema)
  async list(
    @CurrentUser() user: User,
    @Trip() trip: TripAccess,
    @Param('placeId', rowId('Place not found')) placeId: number,
  ) {
    return this.activities.tripPlace(trip.id, placeId, { id: user.id, role: user.role });
  }

  @Get('candidates')
  @ResponseContract(placeActivityCandidatesResponseSchema)
  async candidates(
    @CurrentUser() user: User,
    @Trip() trip: TripAccess,
    @Param('placeId', rowId('Place not found')) placeId: number,
  ) {
    return this.activities.tripCandidates(trip.id, placeId, { id: user.id, role: user.role });
  }

  @Post()
  @HttpCode(200)
  @RequirePermission('place_edit')
  @ResponseContract(placeActivitiesResponseSchema)
  async link(
    @CurrentUser() user: User,
    @Trip() trip: TripAccess,
    @Param('placeId', rowId('Place not found')) placeId: number,
    @Body() body: TripPlaceActivityLinkDto,
    @Headers('x-socket-id') socketId?: string,
  ) {
    return this.activities.linkTrip(trip.id, placeId, body, this.activities.restWriter(trip.id, user, socketId));
  }

  @Delete('reservations/:reservationId')
  @HttpCode(200)
  @RequirePermission('place_edit')
  @ResponseContract(placeActivitiesResponseSchema)
  async unlinkBooking(
    @CurrentUser() user: User,
    @Trip() trip: TripAccess,
    @Param('placeId', rowId('Place not found')) placeId: number,
    @Param('reservationId', rowId('This activity is not linked to the place')) reservationId: number,
    @Headers('x-socket-id') socketId?: string,
  ) {
    return this.activities.unlinkTrip(
      trip.id,
      placeId,
      { reservation_id: reservationId },
      this.activities.restWriter(trip.id, user, socketId),
    );
  }

  @Delete('tours/:tourId')
  @HttpCode(200)
  @RequirePermission('place_edit')
  @ResponseContract(placeActivitiesResponseSchema)
  async unlinkTour(
    @CurrentUser() user: User,
    @Trip() trip: TripAccess,
    @Param('placeId', rowId('Place not found')) placeId: number,
    @Param('tourId', rowId('This activity is not linked to the place')) tourId: number,
    @Headers('x-socket-id') socketId?: string,
  ) {
    return this.activities.unlinkTrip(
      trip.id,
      placeId,
      { tour_id: tourId },
      this.activities.restWriter(trip.id, user, socketId),
    );
  }
}
