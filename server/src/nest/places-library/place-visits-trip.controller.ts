import type { TripAccess } from '../../db/repositories/Trips.repository';
import type { User } from '../../types';
import { CurrentUser } from '../auth-core/current-user.decorator';
import { JwtAuthGuard } from '../auth-core/jwt-auth.guard';
import { ResponseContract } from '../common/response-contract';
import { TripAccessGuard } from '../permissions/trip-access.guard';
import { Trip } from '../permissions/trip.decorator';
import { PlaceVisitsService } from './place-visits.service';
import { Controller, Get, UseGuards } from '@nestjs/common';
import { placeVisitTripVisitedResponseSchema } from '@trek/shared';

/**
 * PLC-23 at /api/trips/:tripId/place-visits: which of the trip's places the
 * user visited, for the "visited" filter of the trip's list and map. Every
 * member reads it, each for themselves; nothing here writes.
 */
@Controller('api/trips/:tripId/place-visits')
@UseGuards(JwtAuthGuard, TripAccessGuard)
export class PlaceVisitsTripController {
  constructor(private readonly visits: PlaceVisitsService) {}

  @Get('mine')
  @ResponseContract(placeVisitTripVisitedResponseSchema)
  async mine(@CurrentUser() user: User, @Trip() trip: TripAccess) {
    return this.visits.tripVisited(trip.id, { id: user.id, role: user.role });
  }
}
