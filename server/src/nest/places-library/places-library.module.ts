import { UserPlaceLinks } from '../../db/entities/UserPlaceLinks.entity';
import { UserPlaceMergeDismissals } from '../../db/entities/UserPlaceMergeDismissals.entity';
import { UserPlaceMerges } from '../../db/entities/UserPlaceMerges.entity';
import { UserPlaces } from '../../db/entities/UserPlaces.entity';
import { PlaceVisitContextRepository } from '../../db/repositories/PlaceVisitContext.repository';
import { PlacesLibraryRepository } from '../../db/repositories/PlacesLibrary.repository';
import { PlacesLibraryDetailsRepository } from '../../db/repositories/PlacesLibraryDetails.repository';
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
import { PlaceVisitsReaderService } from './place-visits-reader.service';
import { PlaceVisitsClock } from './place-visits.clock';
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
 * suggestions and merges, and (D7) the visits every entry carries, read from
 * the trips' day plans, and (PLC-21) the tags of the lists and trips an
 * entry is in. The library repository and the visit context read across
 * trips and lists, so they back no entity and are built here over the
 * context-resolving EntityManager, the way MaintenanceModule builds its own.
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
    {
      provide: PlacesLibraryDetailsRepository,
      useFactory: (em: EntityManager) => new PlacesLibraryDetailsRepository(em),
      inject: [EntityManager],
    },
    {
      provide: PlaceVisitContextRepository,
      useFactory: (em: EntityManager) => new PlaceVisitContextRepository(em),
      inject: [EntityManager],
    },
    PlaceVisitsClock,
    PlaceVisitsReaderService,
    PlacesLibraryService,
    PlacesLibraryMcp,
    PlaceIdentitiesService,
    PlaceDuplicatesService,
    PlaceIdentitiesMcp,
    PlaceIdentitiesPruneJob,
  ],
  // The visits and media (PlaceVisitsModule) and the votes (PlaceVotesModule) of All places, same domain, read through these.
  exports: [
    PlacesLibraryService,
    PlaceVisitsReaderService,
    PlaceVisitContextRepository,
    PlacesLibraryRepository,
    PlacesLibraryDetailsRepository,
  ],
})
export class PlacesLibraryModule {}
