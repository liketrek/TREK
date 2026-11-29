import { ADDON_IDS } from '../../addons';
import type { User } from '../../types';
import { AddonGuard } from '../addons/addon.guard';
import { RequireAddon } from '../addons/require-addon.decorator';
import { CurrentUser } from '../auth-core/current-user.decorator';
import { JwtAuthGuard } from '../auth-core/jwt-auth.guard';
import { ResponseContract } from '../common/response-contract';
import { rowId } from '../common/row-id.pipe';
import { PlaceMediaService } from './place-media.service';
import { Controller, Get, Param, UseGuards } from '@nestjs/common';
import { placeMediaResponseSchema } from '@trek/shared';

/**
 * PLC-19/PLC-20 beside the place detail of All places: its pictures, the
 * journey photos and the trip files that hang on it, each with where it comes
 * from. Behind the Collections addon like the rest of the library.
 */
@Controller('api/addons/collections/library/places')
@UseGuards(AddonGuard, JwtAuthGuard)
@RequireAddon(ADDON_IDS.COLLECTIONS, 'Collections')
export class PlaceMediaController {
  constructor(private readonly media: PlaceMediaService) {}

  @Get('trip/:id/media')
  @ResponseContract(placeMediaResponseSchema)
  async tripPlace(@CurrentUser() user: User, @Param('id', rowId('Place not found')) id: number) {
    return this.media.media({ id: user.id, role: user.role }, 'trip', id);
  }

  @Get('list/:id/media')
  @ResponseContract(placeMediaResponseSchema)
  async savedPlace(@CurrentUser() user: User, @Param('id', rowId('Place not found')) id: number) {
    return this.media.media({ id: user.id, role: user.role }, 'list', id);
  }
}
