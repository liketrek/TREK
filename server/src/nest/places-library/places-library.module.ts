import { UserPlaceLinks } from '../../db/entities/UserPlaceLinks.entity';
import { UserPlaceMergeDismissals } from '../../db/entities/UserPlaceMergeDismissals.entity';
import { UserPlaceMerges } from '../../db/entities/UserPlaceMerges.entity';
import { UserPlaces } from '../../db/entities/UserPlaces.entity';
import { PlacesLibraryRepository } from '../../db/repositories/PlacesLibrary.repository';
import { AddonsModule } from '../addons/addons.module';
import { CollectionsModule } from '../collections/collections.module';
import { McpSharedModule } from '../mcp-shared/mcp-shared.module';
import { PermissionsModule } from '../permissions/permissions.module';
import { SchedulingModule } from '../scheduling/scheduling.module';
import { TripMembershipModule } from '../trip-membership/trip-membership.module';
import { PlaceDuplicatesService } from './place-duplicates.service';
import { PlaceIdentitiesPruneJob } from './place-identities-prune.job';
import { PlaceIdentitiesController } from './place-identities.controller';
import { PlaceIdentitiesMcp } from './place-identities.mcp';
import { PlaceIdentitiesService } from './place-identities.service';
import { PlacesLibraryController } from './places-library.controller';
import { PlacesLibraryMcp } from './places-library.mcp';
import { PlacesLibraryService } from './places-library.service';
import { EntityManager } from '@mikro-orm/core';
import { MikroOrmModule } from '@mikro-orm/nestjs';
import { Module } from '@nestjs/common';

/**
 * PLC-07/PLC-08 "All places" under the Collections addon: the saved places of
 * every list and the places of every trip the user can open, read only, plus
 * (D5/PLC-13) the user's own places that group them, the duplicate
 * suggestions and merges. The library repository reads across trips and
 * lists, so it backs no entity and is built here over the context-resolving
 * EntityManager, the way MaintenanceModule builds its own.
 */
@Module({
  imports: [
    AddonsModule,
    CollectionsModule,
    TripMembershipModule,
    PermissionsModule,
    McpSharedModule,
    SchedulingModule,
    MikroOrmModule.forFeature([UserPlaces, UserPlaceLinks, UserPlaceMerges, UserPlaceMergeDismissals]),
  ],
  controllers: [PlacesLibraryController, PlaceIdentitiesController],
  providers: [
    {
      provide: PlacesLibraryRepository,
      useFactory: (em: EntityManager) => new PlacesLibraryRepository(em),
      inject: [EntityManager],
    },
    PlacesLibraryService,
    PlacesLibraryMcp,
    PlaceIdentitiesService,
    PlaceDuplicatesService,
    PlaceIdentitiesMcp,
    PlaceIdentitiesPruneJob,
  ],
})
export class PlacesLibraryModule {}
