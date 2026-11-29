import { ADDON_IDS } from '../../addons';
import type { User } from '../../types';
import { AddonGuard } from '../addons/addon.guard';
import { RequireAddon } from '../addons/require-addon.decorator';
import { CurrentUser } from '../auth-core/current-user.decorator';
import { JwtAuthGuard } from '../auth-core/jwt-auth.guard';
import { ResponseContract } from '../common/response-contract';
import { rowId } from '../common/row-id.pipe';
import { PlacesLibraryQueryDto } from './places-library.dto';
import { PlacesLibraryService } from './places-library.service';
import { Controller, Get, Param, Query, UseGuards } from '@nestjs/common';
import { placesLibraryDetailResponseSchema, placesLibraryPageResponseSchema } from '@trek/shared';

/**
 * PLC-07/PLC-08 /api/addons/collections/library/places: "All places", the
 * saved places of every list and the places of every trip the user can open,
 * and one of them in detail, opened from a trip place or a saved place. Two
 * segments deep, so the collections' own `GET /:id` never takes the list. The
 * addon guard runs first, as on every collections route, so a disabled addon
 * answers 404 before any sign-in check; the service bounds every answer by the
 * user's lists and trips.
 */
@Controller('api/addons/collections/library/places')
@UseGuards(AddonGuard, JwtAuthGuard)
@RequireAddon(ADDON_IDS.COLLECTIONS, 'Collections')
export class PlacesLibraryController {
  constructor(private readonly library: PlacesLibraryService) {}

  @Get()
  @ResponseContract(placesLibraryPageResponseSchema)
  async list(@CurrentUser() user: User, @Query() query: PlacesLibraryQueryDto) {
    return await this.library.list({ id: user.id, role: user.role }, query);
  }

  @Get('trip/:id')
  @ResponseContract(placesLibraryDetailResponseSchema)
  async tripPlace(@CurrentUser() user: User, @Param('id', rowId('Place not found')) id: number) {
    return await this.library.detail({ id: user.id, role: user.role }, 'trip', id);
  }

  @Get('list/:id')
  @ResponseContract(placesLibraryDetailResponseSchema)
  async savedPlace(@CurrentUser() user: User, @Param('id', rowId('Place not found')) id: number) {
    return await this.library.detail({ id: user.id, role: user.role }, 'list', id);
  }
}
