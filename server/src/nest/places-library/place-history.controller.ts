import { ADDON_IDS } from '../../addons';
import type { User } from '../../types';
import { AddonGuard } from '../addons/addon.guard';
import { RequireAddon } from '../addons/require-addon.decorator';
import { CurrentUser } from '../auth-core/current-user.decorator';
import { JwtAuthGuard } from '../auth-core/jwt-auth.guard';
import { ResponseContract } from '../common/response-contract';
import { rowId } from '../common/row-id.pipe';
import { PlaceHistoryQueryDto } from './place-history.dto';
import { PlaceHistoryService } from './place-history.service';
import { Controller, Get, Param, Query, UseGuards } from '@nestjs/common';
import { placeHistoryPageResponseSchema } from '@trek/shared';

/**
 * PLC-14 beside the place detail of All places: what changed in the details
 * of the entry, when and by whom, over the trips and lists the user reaches.
 * Read only; the history is kept by the writes themselves. Behind the
 * Collections addon like the rest of the library.
 */
@Controller('api/addons/collections/library/places')
@UseGuards(AddonGuard, JwtAuthGuard)
@RequireAddon(ADDON_IDS.COLLECTIONS, 'Collections')
export class PlaceHistoryController {
  constructor(private readonly history: PlaceHistoryService) {}

  @Get('trip/:id/history')
  @ResponseContract(placeHistoryPageResponseSchema)
  async tripPlace(
    @CurrentUser() user: User,
    @Param('id', rowId('Place not found')) id: number,
    @Query() query: PlaceHistoryQueryDto,
  ) {
    return this.history.history({ id: user.id, role: user.role }, 'trip', id, query);
  }

  @Get('list/:id/history')
  @ResponseContract(placeHistoryPageResponseSchema)
  async savedPlace(
    @CurrentUser() user: User,
    @Param('id', rowId('Place not found')) id: number,
    @Query() query: PlaceHistoryQueryDto,
  ) {
    return this.history.history({ id: user.id, role: user.role }, 'list', id, query);
  }
}
