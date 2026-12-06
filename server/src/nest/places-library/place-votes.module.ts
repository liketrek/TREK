import { AddonsModule } from '../addons/addons.module';
import { CollectionsModule } from '../collections/collections.module';
import { McpSharedModule } from '../mcp-shared/mcp-shared.module';
import { PermissionsModule } from '../permissions/permissions.module';
import { PlacesModule } from '../places/places.module';
import { TripMembershipModule } from '../trip-membership/trip-membership.module';
import { PlaceCopiesService } from './place-copies.service';
import { PlaceVotesListController, PlaceVotesTripController } from './place-votes.controller';
import { PlaceVotesLibraryMcp, PlaceVotesMcp } from './place-votes.mcp';
import { PlaceVotesService } from './place-votes.service';
import { PlacesLibraryModule } from './places-library.module';
import { Module } from '@nestjs/common';

/**
 * The vote routes and tools of a saved place, a trip place and an entry of
 * All places, and the follower that keeps the copies' general facts in
 * step when one of them is edited (PlaceCopiesService). Part of the
 * places-library domain, above the lists and the trips it writes into through their own services (CollectionsService,
 * PlacesService), with the grouping of PlacesLibraryModule.
 */
@Module({
  imports: [
    PlacesLibraryModule,
    CollectionsModule,
    PlacesModule,
    AddonsModule,
    McpSharedModule,
    PermissionsModule,
    TripMembershipModule,
  ],
  controllers: [PlaceVotesListController, PlaceVotesTripController],
  providers: [PlaceCopiesService, PlaceVotesService, PlaceVotesMcp, PlaceVotesLibraryMcp],
})
export class PlaceVotesModule {}
