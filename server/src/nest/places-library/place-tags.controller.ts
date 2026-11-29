import { ADDON_IDS } from '../../addons';
import type { User } from '../../types';
import { AddonGuard } from '../addons/addon.guard';
import { RequireAddon } from '../addons/require-addon.decorator';
import { CurrentUser } from '../auth-core/current-user.decorator';
import { JwtAuthGuard } from '../auth-core/jwt-auth.guard';
import { ResponseContract } from '../common/response-contract';
import { PlaceTagsService } from './place-tags.service';
import { PlacesLibraryBulkTagsDto, PlacesLibraryEntryTagsDto } from './places-library.dto';
import { Body, Controller, HttpCode, Post, Put, UseGuards } from '@nestjs/common';
import { placesLibraryBulkTagsResponseSchema, placesLibraryEntryTagsResponseSchema } from '@trek/shared';

/**
 * PLC-21 under /api/addons/collections/library/places/tags: the user's
 * personal tags on the entries of "All places", for one entry or for several.
 * The tags themselves are created, renamed and deleted under /api/tags. Only
 * the user's own rows change, so nothing is broadcast. Behind the Collections
 * addon like the rest of the library.
 */
@Controller('api/addons/collections/library/places/tags')
@UseGuards(AddonGuard, JwtAuthGuard)
@RequireAddon(ADDON_IDS.COLLECTIONS, 'Collections')
export class PlaceTagsController {
  constructor(private readonly tags: PlaceTagsService) {}

  @Put()
  @ResponseContract(placesLibraryEntryTagsResponseSchema)
  async setForEntry(@CurrentUser() user: User, @Body() body: PlacesLibraryEntryTagsDto) {
    return this.tags.setForEntry({ id: user.id, role: user.role }, body);
  }

  @Post('bulk')
  @HttpCode(200)
  @ResponseContract(placesLibraryBulkTagsResponseSchema)
  async bulk(@CurrentUser() user: User, @Body() body: PlacesLibraryBulkTagsDto) {
    return this.tags.bulk({ id: user.id, role: user.role }, body);
  }
}
