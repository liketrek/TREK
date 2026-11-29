import { TripCollectionLinks } from '../../db/entities/TripCollectionLinks.entity';
import { AddonsModule } from '../addons/addons.module';
import { CollectionsModule } from '../collections/collections.module';
import { McpSharedModule } from '../mcp-shared/mcp-shared.module';
import { PermissionsModule } from '../permissions/permissions.module';
import { RealtimeModule } from '../realtime/realtime.module';
import { TripMembershipModule } from '../trip-membership/trip-membership.module';
import { TripCollectionsController } from './trip-collections.controller';
import { TripCollectionsMcp } from './trip-collections.mcp';
import { TripCollectionsService } from './trip-collections.service';
import { MikroOrmModule } from '@mikro-orm/nestjs';
import { Module } from '@nestjs/common';

/** PLC-15/PLC-16: the lists of saved places a trip draws on, their routes and MCP tools. */
@Module({
  imports: [
    AddonsModule,
    CollectionsModule,
    TripMembershipModule,
    PermissionsModule,
    RealtimeModule,
    McpSharedModule,
    MikroOrmModule.forFeature([TripCollectionLinks]),
  ],
  controllers: [TripCollectionsController],
  providers: [TripCollectionsService, TripCollectionsMcp],
})
export class TripCollectionsModule {}
