import { ADDON_IDS } from '../../addons';
import type { User } from '../../types';
import { AddonGuard } from '../addons/addon.guard';
import { RequireAddon } from '../addons/require-addon.decorator';
import { CurrentUser } from '../auth-core/current-user.decorator';
import { JwtAuthGuard } from '../auth-core/jwt-auth.guard';
import { ResponseContract } from '../common/response-contract';
import { rowId } from '../common/row-id.pipe';
import { JourneyGpxImportService } from './journey-gpx-import.service';
import {
  JourneyGpxImportDto,
  JourneyRecordingDeleteQueryDto,
  JourneyRecordingPreviewDto,
  JourneyRecordingSaveDto,
} from './journey-recordings.dto';
import { JourneyRecordingsService } from './journey-recordings.service';
import {
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  HttpCode,
  HttpException,
  Param,
  Post,
  Put,
  Query,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  JOURNEY_GPX_MAX_BYTES,
  journeyGpxImportResultSchema,
  journeyRecordedDaysResponseSchema,
  journeyRecordingDateSchema,
  journeyRecordingPrepSchema,
  journeyRecordingPreviewSchema,
  journeyRecordingSaveResultSchema,
  successResponseSchema,
} from '@trek/shared';

import { memoryStorage } from 'multer';

// A GPX file is read and dropped, never stored: held in memory under its cap.
const GPX_UPLOAD = { storage: memoryStorage(), limits: { fileSize: JOURNEY_GPX_MAX_BYTES } };

/**
 * The days of recorded route a journey keeps (JRN-01), at
 * `/api/journeys/:id/recordings`. Reading them needs only access to the
 * journey; previewing and keeping a day needs the right to edit it and the
 * Dawarich addon, and reads the caller's own connection. Reading days from a
 * GPX file (#3085) needs the right to edit and nothing else.
 */
@Controller('api/journeys/:id/recordings')
@UseGuards(AddonGuard, JwtAuthGuard)
@RequireAddon(ADDON_IDS.JOURNEY, 'Journey')
export class JourneyRecordingsController {
  constructor(
    private readonly recordings: JourneyRecordingsService,
    private readonly gpxImport: JourneyGpxImportService,
  ) {}

  @Get()
  @ResponseContract(journeyRecordedDaysResponseSchema)
  async list(
    @CurrentUser() user: User,
    @Param('id', rowId('Journey not found')) id: number,
    @Query('includeGpx') includeGpx?: string,
  ) {
    const days = await this.recordings.list(user.id, id);
    // Older clients validate the entire response against a Dawarich-only source enum.
    return { days: includeGpx === 'true' ? days : days.filter((day) => day.source === 'dawarich') };
  }

  /** JRN-03: whether the journey prepares its recorded days, and how the caller's last runs went. */
  @Get('prep')
  @ResponseContract(journeyRecordingPrepSchema)
  async prep(@CurrentUser() user: User, @Param('id', rowId('Journey not found')) id: number) {
    return await this.recordings.prepStatus(user.id, id);
  }

  @Post('preview')
  @HttpCode(200)
  @ResponseContract(journeyRecordingPreviewSchema)
  async preview(
    @CurrentUser() user: User,
    @Param('id', rowId('Journey not found')) id: number,
    @Body() body: JourneyRecordingPreviewDto,
  ) {
    return await this.recordings.preview(user.id, id, body);
  }

  /** The local days a GPX file covers, kept as the journey's GPX days; checked in the handler, never by a guard. */
  @Post('import-gpx')
  @HttpCode(200)
  @UseInterceptors(FileInterceptor('file', GPX_UPLOAD))
  @ResponseContract(journeyGpxImportResultSchema)
  async importGpx(
    @CurrentUser() user: User,
    @Param('id', rowId('Journey not found')) id: number,
    @UploadedFile() file: Express.Multer.File | undefined,
    @Body() body: JourneyGpxImportDto,
    @Headers('x-socket-id') socketId?: string,
  ) {
    if (!file) throw new HttpException({ error: 'No file uploaded', code: 'no-file' }, 400);
    return await this.gpxImport.importGpx(user.id, id, file.buffer, body, socketId);
  }

  @Put(':date')
  @ResponseContract(journeyRecordingSaveResultSchema)
  async save(
    @CurrentUser() user: User,
    @Param('id', rowId('Journey not found')) id: number,
    @Param('date') date: string,
    @Body() body: JourneyRecordingSaveDto,
    @Headers('x-socket-id') socketId?: string,
  ) {
    return await this.recordings.save(user.id, id, dateParam(date), body, socketId);
  }

  @Delete(':date')
  @HttpCode(200)
  @ResponseContract(successResponseSchema)
  async remove(
    @CurrentUser() user: User,
    @Param('id', rowId('Journey not found')) id: number,
    @Param('date') date: string,
    @Query() query: JourneyRecordingDeleteQueryDto,
    @Headers('x-socket-id') socketId?: string,
  ) {
    await this.recordings.remove(user.id, id, dateParam(date), socketId, query.source);
    return { success: true as const };
  }
}

/** A `:date` path segment as a calendar day, 400 otherwise. */
export function dateParam(raw: string): string {
  if (!journeyRecordingDateSchema.safeParse(raw).success) throw new HttpException({ error: 'Invalid date' }, 400);
  return raw;
}
