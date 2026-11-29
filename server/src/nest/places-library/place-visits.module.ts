import { AddonsModule } from '../addons/addons.module';
import { JourneyDomainModule } from '../journey/journey-domain.module';
import { McpSharedModule } from '../mcp-shared/mcp-shared.module';
import { PermissionsModule } from '../permissions/permissions.module';
import { TripMembershipModule } from '../trip-membership/trip-membership.module';
import { PlaceMediaController } from './place-media.controller';
import { PlaceMediaService } from './place-media.service';
import { PlaceVisitsTripController } from './place-visits-trip.controller';
import { PlaceVisitsController } from './place-visits.controller';
import { PlaceVisitsMcp } from './place-visits.mcp';
import { PlaceVisitsService } from './place-visits.service';
import { PlacesLibraryModule } from './places-library.module';
import { Module } from '@nestjs/common';

/**
 * D7/PLC-10, PLC-19, PLC-20, PLC-23: the visits read from the trips, their
 * history at a place of All places, the trip places visited, and the photos
 * and files of an entry of All places. Part of the places-library domain,
 * beside PlacesLibraryModule, which resolves every place and provides the
 * visit reader and its context repository. Read only.
 */
@Module({
  imports: [
    PlacesLibraryModule,
    AddonsModule,
    PermissionsModule,
    JourneyDomainModule,
    TripMembershipModule,
    McpSharedModule,
  ],
  controllers: [PlaceVisitsController, PlaceVisitsTripController, PlaceMediaController],
  providers: [PlaceVisitsService, PlaceMediaService, PlaceVisitsMcp],
})
export class PlaceVisitsModule {}
