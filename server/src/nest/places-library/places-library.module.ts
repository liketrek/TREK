import { PlacesLibraryRepository } from '../../db/repositories/PlacesLibrary.repository';
import { AddonsModule } from '../addons/addons.module';
import { CollectionsModule } from '../collections/collections.module';
import { McpSharedModule } from '../mcp-shared/mcp-shared.module';
import { PermissionsModule } from '../permissions/permissions.module';
import { TripMembershipModule } from '../trip-membership/trip-membership.module';
import { PlacesLibraryController } from './places-library.controller';
import { PlacesLibraryMcp } from './places-library.mcp';
import { PlacesLibraryService } from './places-library.service';
import { EntityManager } from '@mikro-orm/core';
import { Module } from '@nestjs/common';

/**
 * PLC-07/PLC-08 "All places" under the Collections addon: the saved places of
 * every list and the places of every trip the user can open, read only. The
 * repository reads across both, so it backs no entity and is built here over
 * the context-resolving EntityManager, the way MaintenanceModule builds its own.
 */
@Module({
  imports: [AddonsModule, CollectionsModule, TripMembershipModule, PermissionsModule, McpSharedModule],
  controllers: [PlacesLibraryController],
  providers: [
    {
      provide: PlacesLibraryRepository,
      useFactory: (em: EntityManager) => new PlacesLibraryRepository(em),
      inject: [EntityManager],
    },
    PlacesLibraryService,
    PlacesLibraryMcp,
  ],
})
export class PlacesLibraryModule {}
