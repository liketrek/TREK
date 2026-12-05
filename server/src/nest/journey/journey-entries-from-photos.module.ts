import { JourneyEntryPhotos } from '../../db/entities/JourneyEntryPhotos.entity';
import { JourneyPhotos } from '../../db/entities/JourneyPhotos.entity';
import { AddonsModule } from '../addons/addons.module';
import { MapsModule } from '../maps/maps.module';
import { JourneyDomainModule } from './journey-domain.module';
import { JourneyEntriesFromPhotosController } from './journey-entries-from-photos.controller';
import { JourneyEntriesFromPhotosMcp } from './journey-entries-from-photos.mcp';
import { JourneyEntriesFromPhotosService } from './journey-entries-from-photos.service';
import { MikroOrmModule } from '@mikro-orm/nestjs';
import { Module } from '@nestjs/common';

/**
 * Draft entries made from the photos of a journey's gallery (#1920): its
 * routes, its MCP tools and the service behind both.
 *
 * A module of its own because it names its groups through the geocoder
 * (MapsModule, a leaf), which JourneyDomainModule stays free of on purpose.
 * The entries go through JourneyDomainService; the gallery and the entry
 * links are read and written through their repositories here, inside the
 * one transaction the service opens.
 */
@Module({
  imports: [
    JourneyDomainModule,
    MapsModule,
    AddonsModule,
    MikroOrmModule.forFeature([JourneyPhotos, JourneyEntryPhotos]),
  ],
  controllers: [JourneyEntriesFromPhotosController],
  providers: [JourneyEntriesFromPhotosService, JourneyEntriesFromPhotosMcp],
})
export class JourneyEntriesFromPhotosModule {}
