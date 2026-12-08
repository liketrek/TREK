import { AppSettings } from '../../db/entities/AppSettings.entity';
import { BucketList } from '../../db/entities/BucketList.entity';
import { HiddenCountries } from '../../db/entities/HiddenCountries.entity';
import { HiddenRegions } from '../../db/entities/HiddenRegions.entity';
import { PlaceRegions } from '../../db/entities/PlaceRegions.entity';
import { Places } from '../../db/entities/Places.entity';
import { ReservationEndpoints } from '../../db/entities/ReservationEndpoints.entity';
import { Trips } from '../../db/entities/Trips.entity';
import { Users } from '../../db/entities/Users.entity';
import { VisitedCountries } from '../../db/entities/VisitedCountries.entity';
import { VisitedRegions } from '../../db/entities/VisitedRegions.entity';
import { PluginGuardsModule } from '../../nest-rpc/plugin-guards.module';
import { AddonsModule } from '../addons/addons.module';
import { RateLimitModule } from '../common/rate-limit.module';
import { ApiTokenGuard } from '../public-api/api-token.guard';
import { RealtimeModule } from '../realtime/realtime.module';
import { SchedulingModule } from '../scheduling/scheduling.module';
import { SettingsModule } from '../settings/settings.module';
import { TokensModule } from '../tokens/tokens.module';
import { AtlasFlightsService } from './atlas-flights.service';
import { AtlasGlobeMcp } from './atlas-globe.mcp';
import { AtlasMeshController } from './atlas-mesh.controller';
import { AtlasPeopleService } from './atlas-people.service';
import { AtlasWritesService } from './atlas-writes.service';
import { AtlasController } from './atlas.controller';
import { AtlasMcp } from './atlas.mcp';
import { AtlasRpc } from './atlas.rpc';
import { AtlasService } from './atlas.service';
import { PlaceRegionsRepairJob } from './place-regions-repair.job';
import { PublicStatsController } from './public-stats.controller';
import { TravelStatsController } from './travel-stats.controller';
import { MikroOrmModule } from '@mikro-orm/nestjs';
import { Module } from '@nestjs/common';

/**
 * Atlas addon domain (L7 leaf module). Registered in AppModule. Exports
 * AtlasService for the plugin RPC surface (AtlasRpc injects it).
 * AtlasMcp is a provider (not a controller) — the nest-mcp registry discovers
 * it after app.init().
 *
 * TravelStatsController serves GET /api/auth/travel-stats. The path stays where
 * the client expects it; the code sits here because getTravelStats reads Atlas
 * data. See the comment in that file.
 *
 * PublicStatsController serves GET /api/v1/stats on the same reasoning, one prefix
 * over: the public API's own module is deliberately a leaf and importing
 * AtlasModule there would drag AuthModule and the storage registry into it, so the
 * route comes to the data instead. ApiTokenGuard is listed as a provider rather
 * than pulled in with PublicApiModule: @UseGuards instantiates a guard in the
 * declaring controller's module, so exporting it from over there would still leave
 * its TokenService unresolvable here. TokensModule is a leaf, so the edge is free.
 *
 * `MikroOrmModule.forFeature` registers every entity `AtlasService`'s
 * `@InjectRepository` constructor needs (Plan 3f Task 1) — the six
 * atlas-owned tables (`BucketList`/`HiddenCountries`/`HiddenRegions`/
 * `VisitedCountries`/`VisitedRegions`/`PlaceRegions`) plus the three it
 * reads additive methods on (`Trips`/`Places`/`ReservationEndpoints`).
 *
 * `Users` is there for AtlasPeopleService, which leaves guest members out of the comparison.
 *
 * PlaceRegionsRepairJob puts right, once, the place_regions rows cached before #2527;
 * `AppSettings` is in the feature list for the marker row it reads and writes.
 *
 * AtlasWritesService holds the writes the routes and the tools make, each
 * followed by `atlas:changed` to the user; it is exported for the Dawarich
 * confirmations, which announce through it after their own commit. RealtimeModule
 * is imported for it, so the module boots on its own (atlas.e2e) as in the app.
 *
 * AtlasGlobeMcp is the MCP twin of the flights, badges and travellers.
 */
@Module({
  imports: [
    PluginGuardsModule,
    SettingsModule,
    AddonsModule,
    TokensModule,
    RateLimitModule,
    SchedulingModule,
    RealtimeModule,
    MikroOrmModule.forFeature([
      BucketList,
      HiddenCountries,
      HiddenRegions,
      VisitedCountries,
      VisitedRegions,
      PlaceRegions,
      Trips,
      Places,
      ReservationEndpoints,
      AppSettings,
      Users,
    ]),
  ],
  controllers: [AtlasController, AtlasMeshController, TravelStatsController, PublicStatsController],
  providers: [
    AtlasFlightsService,
    AtlasGlobeMcp,
    AtlasPeopleService,
    AtlasService,
    AtlasWritesService,
    AtlasMcp,
    AtlasRpc,
    ApiTokenGuard,
    PlaceRegionsRepairJob,
  ],
  exports: [AtlasService, AtlasWritesService],
})
export class AtlasModule {}
