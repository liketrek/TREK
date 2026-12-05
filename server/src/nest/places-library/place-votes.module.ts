import { AddonsModule } from '../addons/addons.module';
import { CollectionsModule } from '../collections/collections.module';
import { McpSharedModule } from '../mcp-shared/mcp-shared.module';
import { PermissionsModule } from '../permissions/permissions.module';
import { PlacesModule } from '../places/places.module';
import { SchedulingModule } from '../scheduling/scheduling.module';
import { SettingsModule } from '../settings/settings.module';
import { TripMembershipModule } from '../trip-membership/trip-membership.module';
import { PlaceCopiesService } from './place-copies.service';
import { PlaceVotesCarryJob } from './place-votes-carry.job';
import { PlaceVotesListController, PlaceVotesTripController } from './place-votes.controller';
import { PlaceVotesLibraryMcp, PlaceVotesMcp } from './place-votes.mcp';
import { PlaceVotesService } from './place-votes.service';
import { PlacesLibraryModule } from './places-library.module';
import { Module } from '@nestjs/common';

/**
 * A person's one vote on a place, the same in all their lists and trips: the
 * vote routes and tools of a saved place, of a trip place and of an entry of
 * All places, and the one pass that carried the votes cast before onto the
 * other copies, and the follower that keeps the copies' general facts in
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
    SchedulingModule,
    SettingsModule,
    TripMembershipModule,
  ],
  controllers: [PlaceVotesListController, PlaceVotesTripController],
  providers: [PlaceCopiesService, PlaceVotesService, PlaceVotesMcp, PlaceVotesLibraryMcp, PlaceVotesCarryJob],
})
export class PlaceVotesModule {}
