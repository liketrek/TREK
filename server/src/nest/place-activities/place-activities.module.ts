import { PlaceActivityLinks } from '../../db/entities/PlaceActivityLinks.entity';
import { AddonsModule } from '../addons/addons.module';
import { CollectionsModule } from '../collections/collections.module';
import { McpSharedModule } from '../mcp-shared/mcp-shared.module';
import { PermissionsModule } from '../permissions/permissions.module';
import { PlacesLibraryModule } from '../places-library/places-library.module';
import { RealtimeModule } from '../realtime/realtime.module';
import { TripMembershipModule } from '../trip-membership/trip-membership.module';
import { PlaceActivitiesLibraryController } from './place-activities-library.controller';
import { PlaceActivitiesLibraryService } from './place-activities-library.service';
import { PlaceActivitiesController } from './place-activities.controller';
import { PlaceActivitiesMcp } from './place-activities.mcp';
import { PlaceActivitiesService } from './place-activities.service';
import { PlaceActivityCopyService } from './place-activity-copy.service';
import { SavedPlaceActivitiesController } from './saved-place-activities.controller';
import { SavedPlaceActivitiesMcp } from './saved-place-activities.mcp';
import { MikroOrmModule } from '@mikro-orm/nestjs';
import { Module } from '@nestjs/common';

/**
 * PLC-18: the bookings and tours a place is about, linked to a trip place or
 * a saved place, and read for an entry of All places over the library's
 * reach (PlacesLibraryModule). Their routes and MCP tools.
 */
@Module({
  imports: [
    AddonsModule,
    CollectionsModule,
    TripMembershipModule,
    PermissionsModule,
    RealtimeModule,
    McpSharedModule,
    PlacesLibraryModule,
    MikroOrmModule.forFeature([PlaceActivityLinks]),
  ],
  controllers: [PlaceActivitiesController, SavedPlaceActivitiesController, PlaceActivitiesLibraryController],
  providers: [
    PlaceActivitiesService,
    PlaceActivitiesLibraryService,
    PlaceActivityCopyService,
    PlaceActivitiesMcp,
    SavedPlaceActivitiesMcp,
  ],
  // For TripsService: a trip copy carries the links of its places.
  exports: [PlaceActivityCopyService],
})
export class PlaceActivitiesModule {}
