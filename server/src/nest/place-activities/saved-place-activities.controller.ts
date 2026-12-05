import { ADDON_IDS } from '../../addons';
import type { User } from '../../types';
import { AddonGuard } from '../addons/addon.guard';
import { RequireAddon } from '../addons/require-addon.decorator';
import { CurrentUser } from '../auth-core/current-user.decorator';
import { JwtAuthGuard } from '../auth-core/jwt-auth.guard';
import { ResponseContract } from '../common/response-contract';
import { rowId } from '../common/row-id.pipe';
import { SavedPlaceActivityLinkDto } from './place-activities.dto';
import { PlaceActivitiesService } from './place-activities.service';
import { Body, Controller, Delete, Get, Headers, HttpCode, Param, Post, UseGuards } from '@nestjs/common';
import { placeActivitiesResponseSchema, placeActivityCandidatesResponseSchema } from '@trek/shared';

/**
 * PLC-18 at /api/addons/collections/places/:placeId/activities: the tours
 * kept in a list that one of its saved places is about. Any role on the list
 * reads them; linking and unlinking take any role but viewer, and the Tours
 * addon (without it a list keeps no tours). Behind the Collections addon.
 */
@Controller('api/addons/collections/places/:placeId/activities')
@UseGuards(AddonGuard, JwtAuthGuard)
@RequireAddon(ADDON_IDS.COLLECTIONS, 'Collections')
export class SavedPlaceActivitiesController {
  constructor(private readonly activities: PlaceActivitiesService) {}

  @Get()
  @ResponseContract(placeActivitiesResponseSchema)
  async list(@CurrentUser() user: User, @Param('placeId', rowId('Place not found')) placeId: number) {
    return this.activities.savedPlace(user.id, placeId);
  }

  @Get('candidates')
  @ResponseContract(placeActivityCandidatesResponseSchema)
  async candidates(@CurrentUser() user: User, @Param('placeId', rowId('Place not found')) placeId: number) {
    return this.activities.savedCandidates(user.id, placeId);
  }

  @Post()
  @HttpCode(200)
  @ResponseContract(placeActivitiesResponseSchema)
  async link(
    @CurrentUser() user: User,
    @Param('placeId', rowId('Place not found')) placeId: number,
    @Body() body: SavedPlaceActivityLinkDto,
    @Headers('x-socket-id') socketId?: string,
  ) {
    return this.activities.linkSaved(user.id, placeId, body, socketId);
  }

  @Delete('tours/:tourId')
  @HttpCode(200)
  @ResponseContract(placeActivitiesResponseSchema)
  async unlink(
    @CurrentUser() user: User,
    @Param('placeId', rowId('Place not found')) placeId: number,
    @Param('tourId', rowId('This activity is not linked to the place')) tourId: number,
    @Headers('x-socket-id') socketId?: string,
  ) {
    return this.activities.unlinkSaved(user.id, placeId, tourId, socketId);
  }
}
