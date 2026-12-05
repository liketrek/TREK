import { AddonsModule } from '../addons/addons.module';
import { McpSharedModule } from '../mcp-shared/mcp-shared.module';
import { PlaceChangesModule } from '../place-changes/place-changes.module';
import { PlaceHistoryController } from './place-history.controller';
import { PlaceHistoryMcp } from './place-history.mcp';
import { PlaceHistoryService } from './place-history.service';
import { PlacesLibraryModule } from './places-library.module';
import { Module } from '@nestjs/common';

/**
 * PLC-14: the history of the details of an entry of All places, read over
 * the origins the user reaches. Part of the places-library domain, beside
 * PlacesLibraryModule, which resolves every entry; the history itself is
 * kept by PlaceChangesModule, which every write of a place's details goes
 * through. Read only.
 */
@Module({
  imports: [PlacesLibraryModule, PlaceChangesModule, AddonsModule, McpSharedModule],
  controllers: [PlaceHistoryController],
  providers: [PlaceHistoryService, PlaceHistoryMcp],
})
export class PlaceHistoryModule {}
