/**
 * TagWritesService and TagsService.ensure (PLC-21): a name stands once per
 * person, so a create of a name the user has already answers that tag as it
 * is and tells no tab, while a new tag is announced as before. From the
 * container over a snapshot db; broadcasts go to the FakeRealtimeService.
 */
import { Tags } from '../../../src/db/entities/Tags.entity';
import { TagWritesService } from '../../../src/nest/tags/tag-writes.service';
import { TagsModule } from '../../../src/nest/tags/tags.module';
import { TagsService } from '../../../src/nest/tags/tags.service';
import { createSnapshotTestDb } from '../../helpers/db-mock';
import { countRows } from '../../helpers/factories/rows';
import { makeUser } from '../../helpers/factories/users';
import { resetTestDb } from '../../helpers/test-db';
import { createTestModule, type TestModule } from '../../helpers/test-module';
import { createTestOrm, type TestOrm } from '../../helpers/test-orm';

import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

const db = createSnapshotTestDb();
let t: TestModule;
let orm: TestOrm;
let writes: TagWritesService;
let tags: TagsService;

beforeAll(async () => {
  t = await createTestModule({ db, imports: [TagsModule] });
  writes = t.get(TagWritesService);
  tags = t.get(TagsService);
  orm = await createTestOrm(db);
});
beforeEach(() => {
  resetTestDb(db);
  orm.clear();
  t.realtime.reset();
});
afterAll(async () => {
  await orm.close();
  await t.close();
  db.close();
});

describe('TagWritesService.create', () => {
  it('TAGW-001: a new name makes a tag and tells the other tabs', async () => {
    const { user } = await makeUser(orm);
    const tag = await writes.create(user.id, 'Wine', '#aa0000', 'sock-1');
    expect(tag).toMatchObject({ user_id: user.id, name: 'Wine', color: '#aa0000' });
    expect(t.realtime.broadcastToUserMock).toHaveBeenCalledWith(user.id, { type: 'tags:changed' }, 'sock-1');
  });

  it('TAGW-002: a name the user has already answers that tag unchanged and sends nothing', async () => {
    const { user } = await makeUser(orm);
    const first = await writes.create(user.id, 'Wine', '#aa0000', undefined);
    t.realtime.reset();
    const again = await writes.create(user.id, ' wINE ', '#00aa00', 'sock-1');
    expect(again).toMatchObject({ id: first.id, name: 'Wine', color: '#aa0000' });
    expect(t.realtime.broadcastToUserMock).not.toHaveBeenCalled();
    expect(await countRows(orm, Tags, { user: user.id })).toBe(1);
  });
});

describe('TagsService.ensure', () => {
  it('TAGW-003: says whether the tag is new, per person', async () => {
    const { user } = await makeUser(orm);
    const { user: other } = await makeUser(orm);
    const made = await tags.ensure(user.id, 'View');
    expect(made.created).toBe(true);
    expect(await tags.ensure(user.id, 'view')).toEqual({ tag: made.tag, created: false });
    expect((await tags.ensure(other.id, 'View')).created).toBe(true);
  });
});
