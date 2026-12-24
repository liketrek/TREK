/**
 * BOOT-RESTORE-001..016 — restoring a backup on a first start (#1089).
 *
 * Real files, a real archive and a real SQLite file: what is being protected is
 * the order of things on disk, and a mocked filesystem would only confirm the
 * calls this file makes. The plugin staging is the one seam stubbed, because
 * it moves trees under the plugin roots of the machine running the tests.
 */
import { knownMigrationNames } from '../../../src/db/known-migrations';
import { BootRestoreError, finishBootRestore, restoreOnFirstBoot } from '../../../src/nest/backup/boot-restore';
import {
  answersSchema,
  answersHistoryRows,
  answersRestoreMark,
  answersTables,
  failsWith,
  installFakeTool,
  listsMigrations,
  listsSchemas,
  touches,
  writesRestrictedScript,
} from '../../helpers/fake-pg-tools';

import archiver from 'archiver';
import Database from 'better-sqlite3';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const { stageMock } = vi.hoisted(() => ({ stageMock: vi.fn() }));
vi.mock('../../../src/nest/plugins/plugin-backup', () => ({ stageExtractedPluginTrees: stageMock }));

let root: string;
let dataDir: string;
let dbFile: string;
let reclaimResetFile: string;
let unfinishedFile: string;

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'trek-boot-restore-'));
  dataDir = path.join(root, 'data');
  fs.mkdirSync(dataDir);
  dbFile = path.join(dataDir, 'travel.db');
  reclaimResetFile = path.join(dataDir, '.trek-reclaim-reset');
  unfinishedFile = path.join(dataDir, '.trek-restore-uploads');
  stageMock.mockClear();
  vi.spyOn(console, 'log').mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
  fs.rmSync(root, { recursive: true, force: true });
});

/** A database with the tables every TREK has, and one user to recognise it by. */
function trekDb(file: string, tables = ['users', 'trips', 'trip_members', 'places', 'days']) {
  const db = new Database(file);
  for (const t of tables) db.exec(`CREATE TABLE ${t} (id INTEGER PRIMARY KEY, name TEXT)`);
  // test-sql-allow: a hand-made backup database, before any boot; no ORM is bound to it.
  if (tables.includes('users')) db.prepare('INSERT INTO users (name) VALUES (?)').run('from-backup');
  db.close();
}

async function archive(entries: Record<string, string | { file: string }>): Promise<string> {
  const zipPath = path.join(root, 'backup.zip');
  await new Promise<void>((resolve, reject) => {
    const out = fs.createWriteStream(zipPath);
    const zip = archiver('zip');
    out.on('close', () => resolve());
    zip.on('error', reject);
    zip.pipe(out);
    for (const [name, content] of Object.entries(entries)) {
      if (typeof content === 'string') zip.append(content, { name });
      else zip.file(content.file, { name });
    }
    void zip.finalize();
  });
  return zipPath;
}

async function goodArchive(extra: Record<string, string> = {}) {
  const src = path.join(root, 'src.db');
  trekDb(src);
  return archive({
    'travel.db': { file: src },
    '.encryption_key': 'a'.repeat(64),
    'uploads/covers/c.jpg': 'jpeg',
    ...extra,
  });
}

describe('restoreOnFirstBoot', () => {
  it('BOOT-RESTORE-001: without the variable nothing happens', async () => {
    expect(await restoreOnFirstBoot({ archive: null, dbFile, dataDir, reclaimResetFile })).toEqual({
      restored: false,
      reason: 'unset',
    });
    expect(fs.existsSync(dbFile)).toBe(false);
  });

  it("BOOT-RESTORE-002: on a first start the backup's database, key and uploads are put in place", async () => {
    const zipPath = await goodArchive();

    const out = await restoreOnFirstBoot({ archive: zipPath, dbFile, dataDir, reclaimResetFile });

    expect(out.restored).toBe(true);
    const db = new Database(dbFile, { readonly: true });
    // test-sql-allow: the restored file is read before any boot; no ORM is bound to it.
    expect(db.prepare('SELECT name FROM users').get()).toEqual({ name: 'from-backup' });
    db.close();
    expect(fs.readFileSync(path.join(dataDir, '.encryption_key'), 'utf8')).toBe('a'.repeat(64));
    if (!out.restored) throw new Error('unreachable');
    expect(fs.readFileSync(path.join(out.uploads!, 'covers', 'c.jpg'), 'utf8')).toBe('jpeg');
    expect(stageMock).toHaveBeenCalledWith(out.staging);
    expect(fs.existsSync(`${dbFile}.restore-tmp`)).toBe(false);
    // Storage reclaim drops the restored database's reclaim state on this start, whichever install it is from.
    expect(fs.existsSync(reclaimResetFile)).toBe(true);
  });

  it('BOOT-RESTORE-003: with a database already there the backup is left alone, so a restart never rolls back', async () => {
    const zipPath = await goodArchive();
    trekDb(dbFile, ['users', 'trips', 'trip_members', 'places', 'days']);
    const before = fs.readFileSync(dbFile);
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});

    expect(await restoreOnFirstBoot({ archive: zipPath, dbFile, dataDir, reclaimResetFile })).toEqual({
      restored: false,
      reason: 'database-exists',
    });
    expect(fs.readFileSync(dbFile).equals(before)).toBe(true);
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('only restored on a first start'));
    expect(fs.existsSync(reclaimResetFile)).toBe(false);
  });

  it('BOOT-RESTORE-004: a missing archive stops the start instead of coming up empty', async () => {
    await expect(
      restoreOnFirstBoot({ archive: path.join(root, 'nope.zip'), dbFile, dataDir, reclaimResetFile }),
    ).rejects.toBeInstanceOf(BootRestoreError);
    expect(fs.existsSync(dbFile)).toBe(false);
  });

  describe('on Postgres', () => {
    /**
     * Stand-in client tools (tests/helpers/fake-pg-tools.ts): psql lists
     * `tables` and marks `loaded` when it runs a restore; pg_restore lists a
     * known migration as the dump's history, or writes a restricted script.
     * Their arguments are pinned in pg-tools.test.ts.
     */
    const postgresPlan = (
      archivePath: string,
      tables: string[] = [],
      historyRows = 0,
      server: Parameters<typeof answersSchema>[2] = {},
      load = touches(path.join(root, 'loaded')),
    ) => {
      const bin = path.join(root, 'bin');
      fs.mkdirSync(bin, { recursive: true });
      installFakeTool(bin, 'psql', {
        snippets: [
          answersSchema('public', 'public', server),
          answersTables(tables),
          answersHistoryRows(historyRows),
          load,
        ],
      });
      const migration = [...knownMigrationNames()][0];
      installFakeTool(bin, 'pg_restore', { snippets: [listsMigrations([migration]), writesRestrictedScript()] });
      return {
        archive: archivePath,
        dbFile,
        dataDir,
        reclaimResetFile,
        postgres: { url: 'postgres://trek:pw@db/trek', binDir: bin },
      };
    };
    const loaded = () => fs.existsSync(path.join(root, 'loaded'));

    it('BOOT-RESTORE-004b: a database holding tables is left alone, so a restart never rolls back', async () => {
      const plan = postgresPlan(await archive({ 'travel.pgdump': 'dump' }), ['users', 'trips']);
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      expect(await restoreOnFirstBoot(plan)).toEqual({ restored: false, reason: 'database-exists' });
      expect(warn).toHaveBeenCalledWith(expect.stringContaining('the Postgres database (2 table(s))'));
      expect(loaded()).toBe(false);
    });

    it("BOOT-RESTORE-004c: an empty database is loaded from the archive's dump, with its key and uploads", async () => {
      const plan = postgresPlan(
        await archive({ 'travel.pgdump': 'dump', '.encryption_key': 'b'.repeat(64), 'uploads/a.jpg': 'jpeg' }),
      );
      const out = await restoreOnFirstBoot(plan);
      expect(out.restored).toBe(true);
      expect(loaded()).toBe(true);
      expect(fs.readFileSync(path.join(dataDir, '.encryption_key'), 'utf8')).toBe('b'.repeat(64));
      expect(fs.existsSync(reclaimResetFile)).toBe(true);
      expect(fs.existsSync(dbFile)).toBe(false);
    });

    it('BOOT-RESTORE-004e: a lone migration history that records nothing (a first boot cut short) is loaded over', async () => {
      const plan = postgresPlan(await archive({ 'travel.pgdump': 'dump' }), ['mikro_orm_migrations']);
      const out = await restoreOnFirstBoot(plan);
      expect(out.restored).toBe(true);
      expect(loaded()).toBe(true);
    });

    it('BOOT-RESTORE-004f: a migration history with rows is a database in use and left alone', async () => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      const recorded = postgresPlan(await archive({ 'travel.pgdump': 'dump' }), ['mikro_orm_migrations'], 3);
      expect(await restoreOnFirstBoot(recorded)).toEqual({ restored: false, reason: 'database-exists' });
      expect(warn).toHaveBeenCalledWith(expect.stringContaining('the Postgres database (1 table(s))'));
      expect(loaded()).toBe(false);
    });

    const scratch = () => fs.readdirSync(dataDir).filter((f) => f.startsWith('restore-boot-'));

    it('BOOT-RESTORE-004g: a restore the database refuses leaves neither the unpacked archive nor the reclaim marker', async () => {
      const plan = postgresPlan(
        await archive({ 'travel.pgdump': 'dump', 'uploads/a.jpg': 'jpeg' }),
        [],
        0,
        {},
        failsWith('psql: error: permission denied for schema public'),
      );
      await expect(restoreOnFirstBoot(plan)).rejects.toThrow('psql failed: psql: error: permission denied');
      expect(scratch()).toEqual([]);
      expect(fs.existsSync(reclaimResetFile)).toBe(false);
    });

    it('BOOT-RESTORE-004h: a role that could reach the database host is refused before the archive is unpacked', async () => {
      const plan = postgresPlan(await archive({ 'travel.pgdump': 'dump' }), [], 0, { privileged: true });
      await expect(restoreOnFirstBoot(plan)).rejects.toThrow(
        /^RESTORE_FROM_BACKUP: TREK_DB_URL connects as a superuser/,
      );
      await expect(restoreOnFirstBoot(plan)).rejects.toBeInstanceOf(BootRestoreError);
      expect(loaded()).toBe(false);
      expect(scratch()).toEqual([]);
      expect(fs.existsSync(reclaimResetFile)).toBe(false);
    });

    it('BOOT-RESTORE-004i: a dump from a newer server major is refused before anything is loaded, naming both', async () => {
      const plan = postgresPlan(await archive({ 'travel.pgdump': 'dump' }));
      const migration = [...knownMigrationNames()][0];
      installFakeTool(plan.postgres.binDir, 'pg_restore', {
        snippets: [listsSchemas([], '18.1'), listsMigrations([migration]), writesRestrictedScript()],
      });
      await expect(restoreOnFirstBoot(plan)).rejects.toThrow(
        'The backup was dumped from PostgreSQL 18, newer than the PostgreSQL 17 server',
      );
      expect(loaded()).toBe(false);
      expect(scratch()).toEqual([]);
      expect(fs.existsSync(reclaimResetFile)).toBe(false);
    });

    it('BOOT-RESTORE-004j: the uploads of a cut restore are finished only into the database it loaded', async () => {
      const entries = { 'travel.pgdump': 'dump', 'uploads/covers/c.jpg': 'jpeg' };
      const first = await restoreOnFirstBoot(postgresPlan(await archive(entries)));
      if (!first.restored) throw new Error('unreachable');
      const { id } = JSON.parse(fs.readFileSync(unfinishedFile, 'utf8')) as { id: number };

      const next = { ...postgresPlan('', ['users', 'trips']), archive: null };
      const answer = (mark: string) =>
        installFakeTool(next.postgres.binDir, 'psql', { snippets: [answersRestoreMark(mark)] });
      answer(`trek-restore:${id}`);
      expect(await restoreOnFirstBoot(next)).toEqual(first);

      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      answer('');
      expect(await restoreOnFirstBoot(next)).toEqual({ restored: false, reason: 'unset' });
      expect(warn).toHaveBeenCalledWith(expect.stringContaining('no longer the one in use'));
      expect(fs.existsSync(unfinishedFile)).toBe(false);
    });

    it('BOOT-RESTORE-004d: a SQLite backup is refused before anything is loaded, leaving no scratch', async () => {
      const plan = postgresPlan(await goodArchive());
      await expect(restoreOnFirstBoot(plan)).rejects.toThrow(
        'RESTORE_FROM_BACKUP: This backup holds a SQLite database, which cannot be restored into a Postgres database.',
      );
      expect(loaded()).toBe(false);
      expect(fs.existsSync(reclaimResetFile)).toBe(false);
      expect(fs.readdirSync(dataDir).filter((f) => f.startsWith('restore-boot-'))).toEqual([]);
    });
  });

  it('BOOT-RESTORE-005: an archive without a database is refused and leaves no scratch behind', async () => {
    const zipPath = await archive({ 'notes.txt': 'hello' });
    await expect(restoreOnFirstBoot({ archive: zipPath, dbFile, dataDir, reclaimResetFile })).rejects.toThrow(
      'RESTORE_FROM_BACKUP: Invalid backup: travel.db not found',
    );
    expect(fs.existsSync(dbFile)).toBe(false);
    expect(fs.readdirSync(dataDir).filter((n) => n.startsWith('restore-boot-'))).toEqual([]);
    expect(fs.existsSync(reclaimResetFile)).toBe(false);
  });

  it('BOOT-RESTORE-006: a database that is not a TREK one is refused', async () => {
    const src = path.join(root, 'other.db');
    trekDb(src, ['users']);
    const zipPath = await archive({ 'travel.db': { file: src } });
    await expect(restoreOnFirstBoot({ archive: zipPath, dbFile, dataDir, reclaimResetFile })).rejects.toThrow(
      'missing required table: trips',
    );
    expect(fs.existsSync(dbFile)).toBe(false);
  });

  it('BOOT-RESTORE-007: an entry escaping the archive is refused', async () => {
    const zipPath = await archive({ '../escape.txt': 'x', 'travel.db': 'not a db' });
    await expect(restoreOnFirstBoot({ archive: zipPath, dbFile, dataDir, reclaimResetFile })).rejects.toThrow(
      /escapes the archive root|not a valid SQLite database/,
    );
    expect(fs.existsSync(dbFile)).toBe(false);
  });

  it('BOOT-RESTORE-008: an archive with only a database restores it, without inventing a key or an uploads tree', async () => {
    const src = path.join(root, 'src.db');
    trekDb(src);
    const zipPath = await archive({ 'travel.db': { file: src } });

    const out = await restoreOnFirstBoot({ archive: zipPath, dbFile, dataDir, reclaimResetFile });

    expect(out).toEqual({ restored: true, uploads: null, staging: expect.stringContaining('restore-boot-') });
    expect(fs.existsSync(dbFile)).toBe(true);
    expect(fs.existsSync(path.join(dataDir, '.encryption_key'))).toBe(false);
  });

  it('BOOT-RESTORE-009: a reclaim reset file that cannot be written stops the start before the database is put in place', async () => {
    const zipPath = await goodArchive();
    // A directory where the file goes: writing it fails, as on a read-only data folder.
    fs.mkdirSync(reclaimResetFile);
    await expect(restoreOnFirstBoot({ archive: zipPath, dbFile, dataDir, reclaimResetFile })).rejects.toThrow();
    expect(fs.existsSync(dbFile)).toBe(false);
  });

  describe('a start that ends before the uploads are copied', () => {
    /** The first start: the database is in place, then the process is gone. */
    async function cutRestore() {
      const plan = { archive: await goodArchive(), dbFile, dataDir, reclaimResetFile };
      const out = await restoreOnFirstBoot(plan);
      if (!out.restored || !out.uploads) throw new Error('unreachable');
      return { plan, out };
    }

    it('BOOT-RESTORE-010: the next start finishes them, with or without the variable, and the one after is an ordinary one', async () => {
      const { plan, out } = await cutRestore();
      // What the first open does to the file, and what a later migration does.
      const db = new Database(dbFile);
      db.pragma('journal_mode = WAL');
      db.exec('CREATE TABLE later (id INTEGER)');
      db.close();
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});

      expect(await restoreOnFirstBoot({ ...plan, archive: null })).toEqual(out);
      expect(await restoreOnFirstBoot(plan)).toEqual(out);
      expect(warn).not.toHaveBeenCalled();
      expect(stageMock).toHaveBeenCalledTimes(1);

      const copied = vi.fn(async (uploads: string) => {
        expect(fs.readFileSync(path.join(uploads, 'covers', 'c.jpg'), 'utf8')).toBe('jpeg');
        expect(fs.existsSync(unfinishedFile)).toBe(true);
      });
      await finishBootRestore(dataDir, out, copied);
      expect(copied).toHaveBeenCalledTimes(1);
      expect(fs.existsSync(unfinishedFile)).toBe(false);
      expect(fs.existsSync(out.staging)).toBe(false);
      expect(await restoreOnFirstBoot({ ...plan, archive: null })).toEqual({ restored: false, reason: 'unset' });
    });

    it('BOOT-RESTORE-011: a copy that fails keeps the files and is tried again on the next start', async () => {
      const { plan, out } = await cutRestore();
      const error = vi.spyOn(console, 'error').mockImplementation(() => {});

      await finishBootRestore(dataDir, out, () => Promise.reject(new Error('bucket unreachable')));

      expect(error).toHaveBeenCalledWith(expect.stringMatching(/bucket unreachable.*the next start tries again/));
      expect(await restoreOnFirstBoot(plan)).toEqual(out);
    });

    it('BOOT-RESTORE-012: they never go into another database put in its place', async () => {
      const { plan, out } = await cutRestore();
      fs.rmSync(dbFile);
      trekDb(dbFile);
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});

      expect(await restoreOnFirstBoot({ ...plan, archive: null })).toEqual({ restored: false, reason: 'unset' });
      expect(warn).toHaveBeenCalledWith(expect.stringContaining(out.staging));
      expect(fs.existsSync(unfinishedFile)).toBe(false);
      expect(fs.existsSync(path.join(out.staging, 'uploads', 'covers', 'c.jpg'))).toBe(true);
    });

    it('BOOT-RESTORE-013: with the database deleted the archive is restored whole again', async () => {
      const { plan } = await cutRestore();
      fs.rmSync(dbFile);
      vi.spyOn(console, 'warn').mockImplementation(() => {});

      const again = await restoreOnFirstBoot(plan);

      expect(again.restored).toBe(true);
      expect(stageMock).toHaveBeenCalledTimes(2);
      expect(await restoreOnFirstBoot(plan)).toEqual(again);
    });

    it('BOOT-RESTORE-016: a start cut short before the key and the plugins were placed catches up on them, once', async () => {
      const plan = { archive: await goodArchive(), dbFile, dataDir, reclaimResetFile };
      stageMock.mockImplementationOnce(() => {
        throw new Error('disk full');
      });
      await expect(restoreOnFirstBoot(plan)).rejects.toThrow('disk full');
      const key = path.join(dataDir, '.encryption_key');
      const keyOfTheArchive = fs.readFileSync(key, 'utf8');
      fs.rmSync(key);

      expect(await restoreOnFirstBoot(plan)).toMatchObject({ restored: true });
      expect(fs.readFileSync(key, 'utf8')).toBe(keyOfTheArchive);
      expect(stageMock).toHaveBeenCalledTimes(2);

      expect(await restoreOnFirstBoot(plan)).toMatchObject({ restored: true });
      expect(stageMock).toHaveBeenCalledTimes(2);
    });

    it('BOOT-RESTORE-014: a marker whose files are gone leaves the start an ordinary one', async () => {
      const { plan, out } = await cutRestore();
      fs.rmSync(out.staging, { recursive: true });
      expect(await restoreOnFirstBoot({ ...plan, archive: null })).toEqual({ restored: false, reason: 'unset' });
      expect(fs.existsSync(unfinishedFile)).toBe(false);
    });

    it.each(['{"staging":"resto', 'null', '{"staging":"../elsewhere","id":1}'])(
      'BOOT-RESTORE-015: a marker reading %s leaves the start an ordinary one',
      async (content) => {
        const { plan } = await cutRestore();
        fs.writeFileSync(unfinishedFile, content);
        expect(await restoreOnFirstBoot({ ...plan, archive: null })).toEqual({ restored: false, reason: 'unset' });
      },
    );
  });
});
