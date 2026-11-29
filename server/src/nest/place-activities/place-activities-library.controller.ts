import { ADDON_IDS } from '../../addons';
import type { User } from '../../types';
import { AddonGuard } from '../addons/addon.guard';
import { RequireAddon } from '../addons/require-addon.decorator';
import { CurrentUser } from '../auth-core/current-user.decorator';
import { JwtAuthGuard } from '../auth-core/jwt-auth.guard';
import { ResponseContract } from '../common/response-contract';
import { rowId } from '../common/row-id.pipe';
import { PlaceActivitiesLibraryService } from './place-activities-library.service';
import { Controller, Get, Param, UseGuards } from '@nestjs/common';
import { placeLibraryActivitiesResponseSchema } from '@trek/shared';

/**
 * PLC-18 beside the place detail of All places: the bookings and tours of the
 * entry over the trips and lists the user reaches, with the origins to link
 * more through. Read only; behind the Collections addon like the library.
 */
@Controller('api/addons/collections/library/places')
@UseGuards(AddonGuard, JwtAuthGuard)
@RequireAddon(ADDON_IDS.COLLECTIONS, 'Collections')
export class PlaceActivitiesLibraryController {
  constructor(private readonly activities: PlaceActivitiesLibraryService) {}

  @Get('trip/:id/activities')
  @ResponseContract(placeLibraryActivitiesResponseSchema)
  async tripPlace(@CurrentUser() user: User, @Param('id', rowId('Place not found')) id: number) {
    return this.activities.entry({ id: user.id, role: user.role }, 'trip', id);
  }

  @Get('list/:id/activities')
  @ResponseContract(placeLibraryActivitiesResponseSchema)
  async savedPlace(@CurrentUser() user: User, @Param('id', rowId('Place not found')) id: number) {
    return this.activities.entry({ id: user.id, role: user.role }, 'list', id);
  }
}
