import type { User } from '../../types';
import { CurrentUser } from '../auth-core/current-user.decorator';
import { JwtAuthGuard } from '../auth-core/jwt-auth.guard';
import { ResponseContract } from '../common/response-contract';
import { PlaceVisitsForPlaceQueryDto, PlaceVisitsListQueryDto } from './place-visits.dto';
import { PlaceVisitsService } from './place-visits.service';
import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { placeVisitsForPlaceResponseSchema, placeVisitsListResponseSchema } from '@trek/shared';

/**
 * D7/PLC-10 at /api/place-visits: the user's visits and the visits at one
 * place of All places, read from the trips they reach. Read only: a visit
 * comes from the trip's plan, never from here. Not behind an addon: a visit
 * belongs to its trip as much as to Places.
 */
@Controller('api/place-visits')
@UseGuards(JwtAuthGuard)
export class PlaceVisitsController {
  constructor(private readonly visits: PlaceVisitsService) {}

  @Get()
  @ResponseContract(placeVisitsListResponseSchema)
  async list(@CurrentUser() user: User, @Query() query: PlaceVisitsListQueryDto) {
    return this.visits.list({ id: user.id, role: user.role }, query);
  }

  @Get('place')
  @ResponseContract(placeVisitsForPlaceResponseSchema)
  async forPlace(@CurrentUser() user: User, @Query() query: PlaceVisitsForPlaceQueryDto) {
    return this.visits.forPlace({ id: user.id, role: user.role }, query.kind, query.id);
  }
}
