import { ADDON_IDS } from '../../addons';
import type { User } from '../../types';
import { AddonGuard } from '../addons/addon.guard';
import { RequireAddon } from '../addons/require-addon.decorator';
import { CurrentUser } from '../auth-core/current-user.decorator';
import { JwtAuthGuard } from '../auth-core/jwt-auth.guard';
import { ResponseContract } from '../common/response-contract';
import { rowId } from '../common/row-id.pipe';
import { JourneyEntriesFromPhotosService } from './journey-entries-from-photos.service';
import { JourneyEntriesFromPhotosCreateDto, JourneyEntriesFromPhotosPreviewDto } from './journey.dto';
import { Body, Controller, Headers, HttpCode, Param, Post, UseGuards } from '@nestjs/common';
import {
  journeyEntriesFromPhotosCreateResponseSchema,
  journeyEntriesFromPhotosPreviewResponseSchema,
} from '@trek/shared';

/**
 * Draft entries made from the photos of a journey's gallery (#1920), at
 * `/api/journeys/:id/entries/from-photos`. Both need the right to edit the
 * journey (404 for one the caller cannot see, 403 for a viewer). The preview
 * is a POST because it takes options and asks the geocoder; it writes
 * nothing. The create answers 200 with what it wrote and what it left out.
 */
@Controller('api/journeys/:id/entries/from-photos')
@UseGuards(AddonGuard, JwtAuthGuard)
@RequireAddon(ADDON_IDS.JOURNEY, 'Journey')
export class JourneyEntriesFromPhotosController {
  constructor(private readonly fromPhotos: JourneyEntriesFromPhotosService) {}

  @Post('preview')
  @HttpCode(200)
  @ResponseContract(journeyEntriesFromPhotosPreviewResponseSchema)
  async preview(
    @CurrentUser() user: User,
    @Param('id', rowId('Journey not found')) id: number,
    @Body() body: JourneyEntriesFromPhotosPreviewDto,
  ) {
    return await this.fromPhotos.preview(user.id, id, body);
  }

  @Post()
  @HttpCode(200)
  @ResponseContract(journeyEntriesFromPhotosCreateResponseSchema)
  async create(
    @CurrentUser() user: User,
    @Param('id', rowId('Journey not found')) id: number,
    @Body() body: JourneyEntriesFromPhotosCreateDto,
    @Headers('x-socket-id') socketId?: string,
  ) {
    return await this.fromPhotos.create(user.id, id, body, socketId);
  }
}
