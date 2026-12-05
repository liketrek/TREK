import { ADDON_IDS } from '../../addons';
import { McpController, Tool, type McpContext, TOOL_ANNOTATIONS_READONLY, ok } from '../../nest-mcp';
import { addonGate } from '../addons/addon-gate';
import { AddonsService } from '../addons/addons.service';
import { AtlasFlightsService } from './atlas-flights.service';
import { AtlasPeopleService } from './atlas-people.service';
import { atlasTravellersRequestSchema } from '@trek/shared';

/** The whole Atlas MCP surface rides the atlas addon, like AtlasMcp. */
const atlasAddonOn = addonGate(ADDON_IDS.ATLAS);

const ATLAS_READ = { group: 'atlas', mode: 'read' } as const;

/**
 * The globe Atlas on MCP: the flight map, the badges and the comparison with
 * other travellers. Each tool is an adapter over the service its REST route
 * calls (GET /flights, GET /people), with the fields taken from the same
 * @trek/shared request schemas, so validation and refusals are the same.
 */
@McpController()
export class AtlasGlobeMcp {
  constructor(
    private readonly flights: AtlasFlightsService,
    private readonly people: AtlasPeopleService,
    readonly addons: AddonsService,
  ) {}

  // ── Flights, badges, travellers ─────────────────────────────────────────

  @Tool({
    name: 'list_atlas_flight_routes',
    description:
      'Your flight map: every route you flew (both directions folded into one) with how often, its distance and first and last date, the airports with their visit counts, and the totals (flights, km, airports, longest flight).',
    inputSchema: {},
    annotations: TOOL_ANNOTATIONS_READONLY,
    when: atlasAddonOn,
    access: ATLAS_READ,
  })
  async listAtlasFlightRoutes(_args: Record<string, never>, ctx: McpContext) {
    return ok(await this.flights.flights(ctx.userId));
  }

  @Tool({
    name: 'list_atlas_badges',
    description:
      'Your Atlas badges, earned or not, with progress (current of target), tier and, where known, the year one was reached. titleKey and params name the badge.',
    inputSchema: {},
    annotations: TOOL_ANNOTATIONS_READONLY,
    when: atlasAddonOn,
    access: ATLAS_READ,
  })
  async listAtlasBadges(_args: Record<string, never>, ctx: McpContext) {
    return ok({ badges: await this.people.badges(ctx.userId) });
  }

  @Tool({
    name: 'list_atlas_travellers',
    description:
      'Compare with other travellers of this instance, by user id: their visited-country, continent and region counts, flown km, visited country codes and earned badges. Whoever hid themselves from the comparison is left out, and nobody is answered while the admin has switched the comparison off.',
    inputSchema: atlasTravellersRequestSchema.shape,
    annotations: TOOL_ANNOTATIONS_READONLY,
    when: atlasAddonOn,
    access: ATLAS_READ,
  })
  async listAtlasTravellers({ ids }: { ids: number[] }) {
    return ok({ people: await this.people.people(ids) });
  }
}
