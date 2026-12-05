import { ADDON_IDS } from '../../addons';
import type { TripAccess } from '../../db/repositories/Trips.repository';
import type { User } from '../../types';
import { AddonGuard } from '../addons/addon.guard';
import { RequireAddon } from '../addons/require-addon.decorator';
import { CurrentUser } from '../auth-core/current-user.decorator';
import { JwtAuthGuard } from '../auth-core/jwt-auth.guard';
import { ResponseContract } from '../common/response-contract';
import { rowId } from '../common/row-id.pipe';
import { RequirePermission, TripAccessGuard } from '../permissions/trip-access.guard';
import { Trip } from '../permissions/trip.decorator';
import { TripCollectionLinkDto } from './trip-collections.dto';
import { TripCollectionsService } from './trip-collections.service';
import { Body, Controller, Delete, Get, Headers, HttpCode, Param, Post, UseGuards } from '@nestjs/common';
import { tripCollectionLayerResponseSchema, tripCollectionLinksResponseSchema } from '@trek/shared';

/**
 * PLC-15/PLC-16 at /api/trips/:tripId/collections: the lists of saved places
 * a trip draws on, and their saved places for the trip map. Every member reads
 * the lists open to them; linking and unlinking take 'place_edit'. Behind the
 * Collections addon: with it off the routes answer 404.
 */
@Controller('api/trips/:tripId/collections')
@UseGuards(AddonGuard, JwtAuthGuard, TripAccessGuard)
@RequireAddon(ADDON_IDS.COLLECTIONS, 'Collections')
export class TripCollectionsController {
  constructor(private readonly tripCollections: TripCollectionsService) {}

  @Get()
  @ResponseContract(tripCollectionLinksResponseSchema)
  async list(@CurrentUser() user: User, @Trip() trip: TripAccess) {
    return this.tripCollections.list(trip.id, user);
  }

  @Get('places')
  @ResponseContract(tripCollectionLayerResponseSchema)
  async layer(@CurrentUser() user: User, @Trip() trip: TripAccess) {
    return this.tripCollections.layer(trip.id, user);
  }

  @Post()
  @HttpCode(200)
  @RequirePermission('place_edit')
  @ResponseContract(tripCollectionLinksResponseSchema)
  async link(
    @CurrentUser() user: User,
    @Trip() trip: TripAccess,
    @Body() body: TripCollectionLinkDto,
    @Headers('x-socket-id') socketId?: string,
  ) {
    return this.tripCollections.link(
      trip.id,
      body.collection_id,
      this.tripCollections.restWriter(trip.id, user, socketId),
    );
  }

  @Delete(':collectionId')
  @HttpCode(200)
  @RequirePermission('place_edit')
  @ResponseContract(tripCollectionLinksResponseSchema)
  async unlink(
    @CurrentUser() user: User,
    @Trip() trip: TripAccess,
    @Param('collectionId', rowId('Collection not found')) collectionId: number,
    @Headers('x-socket-id') socketId?: string,
  ) {
    return this.tripCollections.unlink(trip.id, collectionId, this.tripCollections.restWriter(trip.id, user, socketId));
  }
}
