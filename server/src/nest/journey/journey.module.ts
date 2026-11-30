import { Users } from '../../db/entities/Users.entity';
import { AddonsModule } from '../addons/addons.module';
import { AppConfigModule } from '../app-config/app-config.module';
import { UserLookupModule } from '../auth-core/user-lookup.module';
import { RateLimitModule } from '../common/rate-limit.module';
import { UserConnectionRepositoriesModule } from '../database/user-connection-repositories.module';
import { AllowedFileTypesModule } from '../files/allowed-file-types.module';
import { AllowedFileTypesService } from '../files/allowed-file-types.service';
import { MemoriesModule } from '../memories/memories.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { buildStorageUploadOptions } from '../storage/storage-upload.factory';
import { StorageModule } from '../storage/storage.module';
import { StorageService } from '../storage/storage.service';
import { JourneyBookDesignModule } from './journey-book-design.module';
import { JourneyBookModule } from './journey-book.module';
import { JourneyDomainModule } from './journey-domain.module';
import { JourneyMapController } from './journey-map.controller';
import { JourneyMapMcp } from './journey-map.mcp';
import { JourneyPhotoCaptureModule } from './journey-photo-capture.module';
import { JourneyPhotoLinksMcp } from './journey-photos.mcp';
import { JourneyPublicController } from './journey-public.controller';
import { JourneyStorageRefsService } from './journey-storage-refs.service';
import { JourneyTracksMcp } from './journey-tracks.mcp';
import { JourneyController } from './journey.controller';
import { journeyImageFileFilter, journeyUploadFilename } from './journey.controller';
import { JourneyMcp } from './journey.mcp';
import { JourneyService } from './journey.service';
import { MikroOrmModule } from '@mikro-orm/nestjs';
import { Module } from '@nestjs/common';
import { MulterModule } from '@nestjs/platform-express';

@Module({
  // MemoriesModule: the journey gallery streams provider assets and uploads to Immich.
  imports: [
    MulterModule.registerAsync({
      imports: [StorageModule, AllowedFileTypesModule],
      inject: [StorageService, AllowedFileTypesService],
      // NO defParamCharset here — deliberate, documented asymmetry with the
      // trip-file options (see journey.controller.ts).
      useFactory: (storage: StorageService, allowedTypes: AllowedFileTypesService) =>
        buildStorageUploadOptions(storage, {
          category: 'journey',
          maxSize: 20 * 1024 * 1024,
          fileFilter: journeyImageFileFilter(allowedTypes),
          filename: journeyUploadFilename,
        }),
    }),
    StorageModule,
    AddonsModule,
    // The public unlock route counts wrong passwords per address and link (#2553).
    RateLimitModule,
    // journey_invite: the new contributor hears who added them (UserLookupService)
    // through the notification service.
    UserLookupModule,
    NotificationsModule,
    // RuntimeEnvService: the controller refuses the demo account's uploads in demo mode.
    AppConfigModule,
    MemoriesModule,
    JourneyDomainModule,
    JourneyPhotoCaptureModule,
    // The Studio book: its service (the book routes below) and its MCP tools.
    JourneyBookModule,
    // The assistant's whole-book design: its tools, its draft routes and the apply.
    JourneyBookDesignModule,
    // JourneyService's JV1 read (`UserImmichRepository.getImmichAutoUpload`).
    UserConnectionRepositoriesModule,
    // Plan 3g Task 3: `JourneyService` (JV1, now through the module above)
    // constructed HERE — `@InjectRepository` resolves from this module's own
    // `forFeature` graph, not from `AuthModule`'s (which registers `Users`
    // for its own providers only, per that module's own docstring). The
    // book's repository moved with `JourneyBookService` to JourneyBookModule.
    MikroOrmModule.forFeature([Users]),
  ],
  controllers: [JourneyController, JourneyMapController, JourneyPublicController],
  providers: [
    JourneyService,
    JourneyMcp,
    JourneyMapMcp,
    JourneyTracksMcp,
    JourneyPhotoLinksMcp,
    JourneyStorageRefsService,
  ],
})
export class JourneyModule {}
