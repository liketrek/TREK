import { ADDON_IDS } from '../../addons';
import type { User } from '../../types';
import { AddonGuard } from '../addons/addon.guard';
import { RequireAddon } from '../addons/require-addon.decorator';
import { CurrentUser } from '../auth-core/current-user.decorator';
import { JwtAuthGuard } from '../auth-core/jwt-auth.guard';
import { ResponseContract } from '../common/response-contract';
import { rowId } from '../common/row-id.pipe';
import { PlaceDuplicatesService } from './place-duplicates.service';
import { PlaceIdentitiesService } from './place-identities.service';
import {
  PlacesLibraryDuplicatesQueryDto,
  PlacesLibraryLinkDto,
  PlacesLibraryMergeDto,
  PlacesLibraryPairDto,
  PlacesLibraryUnlinkDto,
} from './places-library.dto';
import { Body, Controller, Get, HttpCode, Param, Post, Query, UseGuards } from '@nestjs/common';
import {
  placesLibraryDuplicatesResponseSchema,
  placesLibraryEntryResponseSchema,
  placesLibraryMergeResponseSchema,
  successResponseSchema,
} from '@trek/shared';

/**
 * D5/PLC-13 under /api/addons/collections/library: the user's own places in
 * "All places". Assigning uses to one, taking one out, the duplicate
 * suggestions, merging two entries and undoing it. Everything here is the
 * user's own and changes no trip place and no saved place, so nothing is
 * broadcast. Behind the Collections addon like the rest of the library.
 */
@Controller('api/addons/collections/library')
@UseGuards(AddonGuard, JwtAuthGuard)
@RequireAddon(ADDON_IDS.COLLECTIONS, 'Collections')
export class PlaceIdentitiesController {
  constructor(
    private readonly identities: PlaceIdentitiesService,
    private readonly duplicates: PlaceDuplicatesService,
  ) {}

  @Post('places/link')
  @HttpCode(200)
  @ResponseContract(placesLibraryEntryResponseSchema)
  async link(@CurrentUser() user: User, @Body() body: PlacesLibraryLinkDto) {
    return this.identities.link({ id: user.id, role: user.role }, body);
  }

  @Post('places/unlink')
  @HttpCode(200)
  @ResponseContract(placesLibraryEntryResponseSchema)
  async unlink(@CurrentUser() user: User, @Body() body: PlacesLibraryUnlinkDto) {
    return this.identities.unlink({ id: user.id, role: user.role }, body);
  }

  @Get('duplicates')
  @ResponseContract(placesLibraryDuplicatesResponseSchema)
  async listDuplicates(@CurrentUser() user: User, @Query() query: PlacesLibraryDuplicatesQueryDto) {
    return this.duplicates.list({ id: user.id, role: user.role }, query);
  }

  @Post('duplicates/dismiss')
  @HttpCode(200)
  @ResponseContract(successResponseSchema)
  async dismiss(@CurrentUser() user: User, @Body() body: PlacesLibraryPairDto) {
    return this.identities.dismiss(user.id, body.a, body.b);
  }

  @Post('merges')
  @HttpCode(200)
  @ResponseContract(placesLibraryMergeResponseSchema)
  async merge(@CurrentUser() user: User, @Body() body: PlacesLibraryMergeDto) {
    return this.identities.merge({ id: user.id, role: user.role }, body.leading, body.other);
  }

  @Post('merges/:id/undo')
  @HttpCode(200)
  @ResponseContract(successResponseSchema)
  async undoMerge(@CurrentUser() user: User, @Param('id', rowId('Merge not found')) id: number) {
    return this.identities.undoMerge({ id: user.id, role: user.role }, id);
  }
}
