import { ADDON_IDS } from '../../addons';
import {
  McpController,
  TOOL_ANNOTATIONS_READONLY,
  TOOL_ANNOTATIONS_WRITE,
  Tool,
  ok,
  type McpContext,
} from '../../nest-mcp';
import { addonGate } from '../addons/addon-gate';
import { AddonsService } from '../addons/addons.service';
import { JourneyEntriesFromPhotosService } from './journey-entries-from-photos.service';
import {
  idSchema,
  journeyEntriesFromPhotosCreateRequestSchema,
  journeyEntriesFromPhotosPreviewRequestSchema,
  type JourneyEntriesFromPhotosCreateRequest,
  type JourneyEntriesFromPhotosPreviewRequest,
} from '@trek/shared';

const journeyAddonOn = addonGate(ADDON_IDS.JOURNEY);

/**
 * Draft entries made from the photos of a journey's gallery (#1920) over MCP:
 * the same service, the same edit right on the journey and the same events as
 * POST `/api/journeys/:id/entries/from-photos/preview` and
 * POST `/api/journeys/:id/entries/from-photos`.
 */
@McpController()
export class JourneyEntriesFromPhotosMcp {
  constructor(
    private readonly fromPhotos: JourneyEntriesFromPhotosService,
    readonly addons: AddonsService,
  ) {}

  @Tool({
    name: 'preview_journey_entries_from_photos',
    description:
      "Group the photos of a journey's gallery that are on no entry yet and know when they were taken into proposed journal entries, without writing anything. Photos are grouped by local day (read in the offset the capture time carries, else the zone of the place it was taken, else the zone of the journey's geotagged photo nearest in time, else timezone, else UTC), then split inside a day where two photos are more than maxGapMinutes (default 180) or two geotagged ones more than maxDistanceKm (default 20) apart; a photo without a position joins the group of its day nearest in time. Each group has its date, start and end time, the middle of its geotagged photos with the country, a suggested title (a place name in lang, else the country, else the day), the journey photo ids and a cover photo. withoutCaptureTime counts the photos that belong to no group. Needs edit access to the journey.",
    inputSchema: { journeyId: idSchema, ...journeyEntriesFromPhotosPreviewRequestSchema.shape },
    // Asks the geocoder for place names; nothing of the journey changes.
    annotations: { ...TOOL_ANNOTATIONS_READONLY, openWorldHint: true },
    when: journeyAddonOn,
    access: { group: 'journey', mode: 'read' },
  })
  async previewEntriesFromPhotos(
    { journeyId, ...request }: { journeyId: number } & JourneyEntriesFromPhotosPreviewRequest,
    ctx: McpContext,
  ) {
    return ok(await this.fromPhotos.preview(ctx.userId, journeyId, request));
  }

  @Tool({
    name: 'create_journey_entries_from_photos',
    description:
      "Write draft journal entries from groups of gallery photos, after the traveller chose them in preview_journey_entries_from_photos: one draft per group, dated and timed by its first photo, placed at the middle of its geotagged photos, with its photos on it. Pass each group as photoIds (journey photo ids), with title (the suggested title or the traveller's own; the country or day when left out) and locationName (the place name the preview found). Send the same timezone as the preview. All entries are written in one change; a photo that was put on an entry meanwhile, or is named twice, is left out and listed in skippedPhotoIds, and a group left without photos writes no entry. Existing entries are never changed, and drafts never appear on shared pages.",
    inputSchema: { journeyId: idSchema, ...journeyEntriesFromPhotosCreateRequestSchema.shape },
    annotations: TOOL_ANNOTATIONS_WRITE,
    when: journeyAddonOn,
    access: { group: 'journey', mode: 'write' },
  })
  async createEntriesFromPhotos(
    { journeyId, ...request }: { journeyId: number } & JourneyEntriesFromPhotosCreateRequest,
    ctx: McpContext,
  ) {
    return ok(await this.fromPhotos.create(ctx.userId, journeyId, request));
  }
}
