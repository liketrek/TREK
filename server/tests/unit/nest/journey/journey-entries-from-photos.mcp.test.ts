/**
 * JourneyEntriesFromPhotosMcp (#1920): draft entries from gallery photos over
 * MCP, on the same service, refusals and journey access as REST. The suite
 * takes its subject from a module over a snapshot test db; only the geocoder
 * is replaced.
 */
import { JourneyEntries } from '../../../../src/db/entities/JourneyEntries.entity';
import { JourneyEntryPhotos } from '../../../../src/db/entities/JourneyEntryPhotos.entity';
import { JourneyPhotos } from '../../../../src/db/entities/JourneyPhotos.entity';
import { TrekPhotos } from '../../../../src/db/entities/TrekPhotos.entity';
import type { McpContext } from '../../../../src/nest-mcp';
import { getEntry, type ClassRef } from '../../../../src/nest-mcp/metadata';
import { AddonsModule } from '../../../../src/nest/addons/addons.module';
import { AddonsService } from '../../../../src/nest/addons/addons.service';
import { JourneyDomainModule } from '../../../../src/nest/journey/journey-domain.module';
import { JourneyEntriesFromPhotosMcp } from '../../../../src/nest/journey/journey-entries-from-photos.mcp';
import {
  forgetFromPhotosPlaceNames,
  JourneyEntriesFromPhotosService,
} from '../../../../src/nest/journey/journey-entries-from-photos.service';
import { MapsService } from '../../../../src/nest/maps/maps.service';
import { createSnapshotTestDb } from '../../../helpers/db-mock';
import { addJourneyContributor, makeJourney } from '../../../helpers/factories/journeys';
import { countRows, findRows, insertRow } from '../../../helpers/factories/rows';
import { makeUser } from '../../../helpers/factories/users';
import { resetTestDb } from '../../../helpers/test-db';
import { createTestModule, type TestModule } from '../../../helpers/test-module';
import { createTestOrm, type TestOrm } from '../../../helpers/test-orm';
import { MikroOrmModule } from '@mikro-orm/nestjs';
import {
  journeyEntriesFromPhotosCreateRequestSchema,
  journeyEntriesFromPhotosCreateResponseSchema,
  journeyEntriesFromPhotosPreviewRequestSchema,
  journeyEntriesFromPhotosPreviewResponseSchema,
} from '@trek/shared';

import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const db = createSnapshotTestDb();
const reverseGeocode = vi.fn();
let t: TestModule;
let orm: TestOrm;
let mcp: JourneyEntriesFromPhotosMcp;
let service: JourneyEntriesFromPhotosService;

beforeAll(async () => {
  t = await createTestModule({
    db,
    imports: [JourneyDomainModule, AddonsModule, MikroOrmModule.forFeature([JourneyPhotos, JourneyEntryPhotos])],
    providers: [
      JourneyEntriesFromPhotosService,
      JourneyEntriesFromPhotosMcp,
      { provide: MapsService, useValue: { reverseGeocode } },
    ],
  });
  mcp = t.get(JourneyEntriesFromPhotosMcp);
  service = t.get(JourneyEntriesFromPhotosService);
  orm = await createTestOrm(db);
});
beforeEach(() => {
  resetTestDb(db);
  orm.clear();
  t.realtime.reset();
  vi.restoreAllMocks();
  forgetFromPhotosPlaceNames();
  reverseGeocode.mockReset().mockResolvedValue({ name: 'Venezia', address: null });
});
afterAll(async () => {
  await orm.close();
  await t.close();
  db.close();
});

const ctx = (userId: number) => ({ userId }) as McpContext;

function read(result: { content: Array<{ type: string; text: string }>; isError?: boolean }) {
  const text = result.content[0]?.text ?? '';
  return result.isError ? { error: text } : JSON.parse(text);
}

async function fixture() {
  const { user: owner } = await makeUser(orm);
  const { user: viewer } = await makeUser(orm);
  const journey = await makeJourney(orm, owner.id, { title: 'Venice' });
  await addJourneyContributor(orm, journey.id, viewer.id, 'viewer');
  const photo = async (takenAt: string) => {
    const photoId = await insertRow(orm, TrekPhotos, {
      provider: 'local',
      owner: owner.id,
      file_path: 'journey/p.jpg',
      taken_at: takenAt,
      lat: 45.4341,
      lng: 12.3388,
    });
    return insertRow(orm, JourneyPhotos, { journey: journey.id, photo: photoId, sort_order: 0, created_at: 0 });
  };
  const morning = await photo('2026-05-14T07:00:00Z');
  const evening = await photo('2026-05-14T17:00:00Z');
  return { owner, viewer, journey, morning, evening };
}

describe('JourneyEntriesFromPhotosMcp', () => {
  it('JRNPHOTOS-MCP-001: the preview answers exactly what the service answers REST, and writes nothing', async () => {
    const f = await fixture();
    const viaTool = read(await mcp.previewEntriesFromPhotos({ journeyId: f.journey.id, lang: 'it' }, ctx(f.owner.id)));
    const viaService = await service.preview(f.owner.id, f.journey.id, { lang: 'it' });
    expect(viaTool).toEqual(viaService);
    expect(journeyEntriesFromPhotosPreviewResponseSchema.parse(viaTool).clusters.map((c) => c.photoIds)).toEqual([
      [f.morning],
      [f.evening],
    ]);
    expect(await countRows(orm, JourneyEntries)).toBe(0);
  });

  it('JRNPHOTOS-MCP-002: the create writes the drafts with their photos and tells everyone on the journey', async () => {
    const f = await fixture();
    const result = read(
      await mcp.createEntriesFromPhotos(
        {
          journeyId: f.journey.id,
          groups: [{ photoIds: [f.morning, f.evening], title: 'All day', locationName: 'Venezia' }],
        },
        ctx(f.owner.id),
      ),
    );
    expect(journeyEntriesFromPhotosCreateResponseSchema.parse(result)).toEqual({
      entries: [
        { id: expect.any(Number), title: 'All day', entry_date: '2026-05-14', entry_time: '09:00', photoCount: 2 },
      ],
      skippedPhotoIds: [],
    });
    expect(await findRows(orm, JourneyEntries, { journey: f.journey.id })).toEqual([
      expect.objectContaining({ title: 'All day', is_draft: 1, location_name: 'Venezia' }),
    ]);
    // MCP leaves no tab out: the assistant's own tab shows the change too.
    expect(t.realtime.broadcastToUserMock).toHaveBeenCalledWith(
      f.viewer.id,
      expect.objectContaining({ type: 'journey:entry:created', journeyId: f.journey.id }),
      undefined,
    );
  });

  it('JRNPHOTOS-MCP-003: refuses what REST refuses: a viewer previews and writes nothing', async () => {
    const f = await fixture();
    await expect(mcp.previewEntriesFromPhotos({ journeyId: f.journey.id }, ctx(f.viewer.id))).rejects.toThrow();
    await expect(
      mcp.createEntriesFromPhotos({ journeyId: f.journey.id, groups: [{ photoIds: [f.morning] }] }, ctx(f.viewer.id)),
    ).rejects.toThrow();
    expect(await countRows(orm, JourneyEntries)).toBe(0);
  });

  it('JRNPHOTOS-MCP-004: both tools need the Journey addon; the preview reads and reaches out, the create writes', async () => {
    const options = (name: string) => {
      const entry = getEntry(JourneyEntriesFromPhotosMcp as unknown as ClassRef, name);
      if (entry?.kind !== 'tool') throw new Error(`${name} is no tool`);
      return entry.options;
    };
    const enabled = vi.spyOn(t.get(AddonsService), 'isAddonEnabled').mockResolvedValue(true);
    const ALL = ['previewEntriesFromPhotos', 'createEntriesFromPhotos'];
    const gates = () => Promise.all(ALL.map((name) => options(name).when?.(ctx(1), mcp)));
    expect(await gates()).toEqual([true, true]);
    enabled.mockResolvedValue(false);
    expect(await gates()).toEqual([false, false]);

    expect(options('previewEntriesFromPhotos')).toMatchObject({
      name: 'preview_journey_entries_from_photos',
      access: { group: 'journey', mode: 'read' },
      annotations: { readOnlyHint: true, openWorldHint: true },
    });
    expect(options('createEntriesFromPhotos')).toMatchObject({
      name: 'create_journey_entries_from_photos',
      access: { group: 'journey', mode: 'write' },
    });
    expect(options('createEntriesFromPhotos').annotations?.readOnlyHint).not.toBe(true);
  });

  it('JRNPHOTOS-MCP-005: the tool arguments are the REST bodies plus the journey id', () => {
    const fieldsOf = (name: string) => {
      const entry = getEntry(JourneyEntriesFromPhotosMcp as unknown as ClassRef, name);
      if (entry?.kind !== 'tool') throw new Error(`${name} is no tool`);
      return Object.keys(entry.options.inputSchema ?? {}).sort();
    };
    expect(fieldsOf('previewEntriesFromPhotos')).toEqual(
      ['journeyId', ...Object.keys(journeyEntriesFromPhotosPreviewRequestSchema.shape)].sort(),
    );
    expect(fieldsOf('createEntriesFromPhotos')).toEqual(
      ['journeyId', ...Object.keys(journeyEntriesFromPhotosCreateRequestSchema.shape)].sort(),
    );
  });
});
