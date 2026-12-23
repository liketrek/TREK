import { pgRestoreMark } from '../../db/engine/postgres/pg-tools';

import { randomInt } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

/**
 * What a first-start restore still has to put in place.
 *
 * The database goes in before TREK opens it, then the key and the plugin trees,
 * the uploads only once storage is up. A start that ends in between (a migration that refuses the database, a
 * kill, storage that cannot be reached) leaves a database in place, so the next
 * one restores nothing. `data/.trek-restore-uploads`, written before the
 * database is put in place and removed once the uploads are copied, tells that
 * next start where the unpacked archive is.
 *
 * The restored database carries the same id as the file, so the uploads never
 * land in another one: on SQLite in the file header's application id, which
 * TREK does not use otherwise, on Postgres in the comment on the migration
 * history (`pgRestore`). Migrations keep both.
 */
const MARKER_FILE = '.trek-restore-uploads';
const STAGING_NAME = /^restore-boot-\d+$/;

/** Where the SQLite header keeps the application id: four bytes, big-endian. */
const APPLICATION_ID_OFFSET = 68;

export interface UnfinishedUploads {
  /** The unpacked archive's directory. */
  staging: string;
  /** The id the restored database carries. */
  id: number;
}

/** Where the restored database is, as in `BootRestorePlan`. */
export interface RestoredDatabase {
  dbFile: string;
  postgres?: { url: string; binDir: string | undefined };
}

export function markRestoreUnfinished(dataDir: string, staging: string): UnfinishedUploads {
  const unfinished = { staging, id: randomInt(1, 2 ** 31) };
  const content = JSON.stringify({ staging: path.basename(staging), id: unfinished.id });
  fs.writeFileSync(path.join(dataDir, MARKER_FILE), `${content}\n`, { mode: 0o600 });
  return unfinished;
}

export function clearUploadsUnfinished(dataDir: string): void {
  fs.rmSync(path.join(dataDir, MARKER_FILE), { force: true });
}

/**
 * The uploads an earlier start left unfinished, or null. A file that cannot be
 * parsed was cut short while it was written, before any database was in place.
 */
export function readUploadsUnfinished(dataDir: string): UnfinishedUploads | null {
  const file = path.join(dataDir, MARKER_FILE);
  if (!fs.existsSync(file)) return null;
  const content = fs.readFileSync(file, 'utf8');
  try {
    const { staging, id } = JSON.parse(content) as { staging?: unknown; id?: unknown };
    if (typeof staging !== 'string' || !STAGING_NAME.test(staging) || typeof id !== 'number') return null;
    return { staging: path.join(dataDir, staging), id };
  } catch {
    return null;
  }
}

/** Writes `id` into the SQLite file at `file`, which nothing has open. */
export function markSqliteFile(file: string, id: number): void {
  const bytes = Buffer.alloc(4);
  bytes.writeUInt32BE(id);
  const fd = fs.openSync(file, 'r+');
  try {
    fs.writeSync(fd, bytes, 0, bytes.length, APPLICATION_ID_OFFSET);
  } finally {
    fs.closeSync(fd);
  }
}

function sqliteFileMark(file: string): number | null {
  if (!fs.existsSync(file)) return null;
  const bytes = Buffer.alloc(4);
  const fd = fs.openSync(file, 'r');
  try {
    return fs.readSync(fd, bytes, 0, bytes.length, APPLICATION_ID_OFFSET) === bytes.length
      ? bytes.readUInt32BE()
      : null;
  } finally {
    fs.closeSync(fd);
  }
}

/** Whether the database TREK is about to open is the one restored together with `unfinished`. */
export async function isRestoredDatabase(db: RestoredDatabase, unfinished: UnfinishedUploads): Promise<boolean> {
  const mark = db.postgres ? await pgRestoreMark(db.postgres.url, db.postgres.binDir) : sqliteFileMark(db.dbFile);
  return mark === unfinished.id;
}
