import { JourneyEntries } from '../../db/entities/JourneyEntries.entity';
import { JourneyEntryComments } from '../../db/entities/JourneyEntryComments.entity';
import { JourneyShareSubscribers } from '../../db/entities/JourneyShareSubscribers.entity';
import { JourneyShareTokens } from '../../db/entities/JourneyShareTokens.entity';
import { Journeys } from '../../db/entities/Journeys.entity';
import { Users } from '../../db/entities/Users.entity';
import { AddonsModule } from '../addons/addons.module';
import { AppConfigModule } from '../app-config/app-config.module';
import { UserLookupModule } from '../auth-core/user-lookup.module';
import { RateLimitModule } from '../common/rate-limit.module';
import { UserConnectionRepositoriesModule } from '../database/user-connection-repositories.module';
import { AllowedFileTypesModule } from '../files/allowed-file-types.module';
import { AllowedFileTypesService } from '../files/allowed-file-types.service';
import { MemoriesModule } from '../memories/memories.module';
import { MailerModule } from '../notifications/mailer/mailer.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { SchedulingModule } from '../scheduling/scheduling.module';
import { buildStorageUploadOptions } from '../storage/storage-upload.factory';
import { StorageModule } from '../storage/storage.module';
import { StorageService } from '../storage/storage.service';
import { JourneyBookDesignModule } from './journey-book-design.module';
import { JourneyBookModule } from './journey-book.module';
import { JourneyCommentsService } from './journey-comments.service';
import { JourneyDigestJob } from './journey-digest.job';
import { JourneyDigestService } from './journey-digest.service';
import { JourneyDomainModule } from './journey-domain.module';
import { JourneyMapController } from './journey-map.controller';
import { JourneyMapMcp } from './journey-map.mcp';
import { JourneyPhotoCaptureModule } from './journey-photo-capture.module';
import { JourneyPhotoLinksMcp } from './journey-photos.mcp';
import { JourneyPublicSocialController, JourneySubscriptionLinksController } from './journey-public-social.controller';
import { JourneyPublicController } from './journey-public.controller';
import { JourneySocialController } from './journey-social.controller';
import { JourneySocialMcp } from './journey-social.mcp';
import { JourneyStorageRefsService } from './journey-storage-refs.service';
import { JourneySubscriptionsService } from './journey-subscriptions.service';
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
    // Mails to readers without an account who follow a share link (#1669).
    MailerModule,
    // The daily digest of new entries (JourneyDigestJob).
    SchedulingModule,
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
    // The comments under entries and the followers of a share link (#1702,
    // #1669), with the journey rows their services and the digest read.
    MikroOrmModule.forFeature([
      JourneyEntryComments,
      JourneyShareSubscribers,
      JourneyEntries,
      JourneyShareTokens,
      Journeys,
    ]),
  ],
  controllers: [
    JourneyController,
    JourneyMapController,
    JourneyPublicController,
    JourneySocialController,
    JourneyPublicSocialController,
    JourneySubscriptionLinksController,
  ],
  providers: [
    JourneyService,
    JourneyMcp,
    JourneyMapMcp,
    JourneyTracksMcp,
    JourneyPhotoLinksMcp,
    JourneyStorageRefsService,
    JourneyCommentsService,
    JourneySubscriptionsService,
    JourneyDigestService,
    JourneyDigestJob,
    JourneySocialMcp,
  ],
})
export class JourneyModule {}
