import { pgRestore, pgRestoreTarget, pgTablesInUse } from '../../db/engine/postgres/pg-tools';
import { describeError } from '../common/describe-error';
import { stageExtractedPluginTrees } from '../plugins/plugin-backup';
import {
  checkBackupDatabase,
  extractBackupArchive,
  markReclaimResetPending,
  MAX_BACKUP_DECOMPRESSED_SIZE,
} from './backup-archive';
import { checkPostgresDump, PG_ARCHIVE_ENTRY } from './postgres-database-backup';
import {
  clearUploadsUnfinished,
  isRestoredDatabase,
  markSqliteFile,
  markRestoreUnfinished,
  readUploadsUnfinished,
} from './unfinished-uploads';

import fs from 'fs';
import path from 'path';

/**
 * Restoring a backup on the very first start (#1089).
 *
 * Moving an instance used to mean setting up a new one first: fetch the admin
 * password from the logs, sign in, click through the welcome, then restore in
 * the admin panel and throw the fresh admin away again. With
 * RESTORE_FROM_BACKUP pointing at an archive, the first start restores it
 * instead, and the instance comes up as the one the backup was taken from.
 *
 * ── When it runs ─────────────────────────────────────────────────────────
 *
 * Only while there is no database yet. The variable is typically left in the
 * compose file after the move, and a restart must not roll the instance back to
 * the day it moved; with a database present it is ignored with a warning. The
 * one thing a later start still does is finish the uploads of a restore that
 * was cut short after its database was in place (unfinished-uploads.ts).
 *
 * It runs before the database is opened, not after: the archive's database is
 * migrated on the normal open, the admin seed finds its users and adds none, and
 * the at-rest key the archive carries is in place before anything reads it. A
 * restore after startup would need a restart for that key, which is the setup
 * step this exists to remove.
 *
 * ── Why not an upload on the setup screen ────────────────────────────────
 *
 * A restore that anyone may run on an empty instance is a takeover: whoever
 * reaches it first installs their own admins. The environment belongs to
 * whoever runs the container, so that is where the switch lives.
 *
 * ── When it fails ────────────────────────────────────────────────────────
 *
 * Loudly, and without starting. An empty instance coming up instead would be
 * worse than no instance: its new database would then stop the restore from
 * ever running on the next start.
 */

export interface BootRestorePlan {
  /** The archive to restore, or null when the variable is not set. */
  archive: string | null;
  /** Where the database lives: TREK_DB_FILE, or data/travel.db. */
  dbFile: string;
  /** The data directory, for the scratch space and the at-rest key. */
  dataDir: string;
  /** `data/.trek-reclaim-reset` (data-paths.ts), left before the database is put in place. */
  reclaimResetFile: string;
  /**
   * Set when TREK runs on Postgres (TREK_DB_URL): the archive's dump is loaded
   * into the database, which must hold no table yet, instead of `dbFile`.
   */
  postgres?: { url: string; binDir: string | undefined };
}

export type BootRestoreOutcome =
  | { restored: false; reason: 'unset' | 'database-exists' }
  /** `uploads` is the unpacked uploads tree, to hand to storage once it is up. Null when the archive had none. */
  | { restored: true; uploads: string | null; staging: string };

export class BootRestoreError extends Error {}

function report(level: 'log' | 'warn' | 'error', message: string): void {
  console[level](message);
}

/**
 * A database is there already: on a file, the file; on Postgres, any table in
 * its schema but a lone migration history that records nothing, which a first
 * boot cut short leaves (pgTablesInUse).
 */
async function existingDatabase(plan: BootRestorePlan): Promise<string | null> {
  if (!plan.postgres) return fs.existsSync(plan.dbFile) ? plan.dbFile : null;
  const tables = await pgTablesInUse(plan.postgres.url, plan.postgres.binDir);
  return tables.length > 0 ? `the Postgres database (${tables.length} table(s))` : null;
}

/** Why the unpacked archive's database cannot be restored here, or null. */
async function checkArchiveDatabase(plan: BootRestorePlan, staging: string): Promise<string | null> {
  if (plan.postgres) return checkPostgresDump(staging, plan.postgres.binDir);
  return checkBackupDatabase(staging)?.error ?? null;
}

/**
 * Refuses a Postgres restore the tools, the server or the role would refuse
 * anyway (`pgRestoreTarget`), before the archive is unpacked.
 */
async function refuseRestoreTarget(target: { url: string; binDir: string | undefined }): Promise<void> {
  try {
    await pgRestoreTarget(target.url, target.binDir);
  } catch (err) {
    throw new BootRestoreError(`RESTORE_FROM_BACKUP: ${describeError(err)}`, { cause: err });
  }
}

/**
 * Puts the archive's database in place: renamed in beside the file, or loaded
 * into Postgres in one transaction. With `mark` it carries that id from the
 * moment it is there.
 */
async function putDatabaseInPlace(plan: BootRestorePlan, staging: string, mark: number | undefined): Promise<void> {
  if (plan.postgres) {
    const dump = path.join(staging, PG_ARCHIVE_ENTRY);
    await pgRestore(plan.postgres.url, dump, plan.postgres.binDir, MAX_BACKUP_DECOMPRESSED_SIZE, mark);
    return;
  }
  fs.mkdirSync(path.dirname(plan.dbFile), { recursive: true });
  // Copied in beside the target and renamed, so a crash leaves either nothing or a whole file.
  const tmp = `${plan.dbFile}.restore-tmp`;
  fs.copyFileSync(path.join(staging, 'travel.db'), tmp);
  if (mark !== undefined) markSqliteFile(tmp, mark);
  fs.renameSync(tmp, plan.dbFile);
}

/** Left in the unpacked archive once its key and plugin trees are out of it. */
const PLACED_FILE = '.placed';

/**
 * The archive's key and plugin trees, which have to be there before anything
 * opens the database. Once only: a later start must not put the archive's
 * plugins over what ran since.
 */
function placeKeyAndPlugins(plan: BootRestorePlan, staging: string): void {
  const placed = path.join(staging, PLACED_FILE);
  if (fs.existsSync(placed)) return;
  // The key the archive's secrets were encrypted with. An ENCRYPTION_KEY in the
  // environment still wins over the file, exactly as on any other start.
  const key = path.join(staging, '.encryption_key');
  if (fs.existsSync(key)) fs.copyFileSync(key, path.join(plan.dataDir, '.encryption_key'));
  // Plugin trees are swapped in by the runtime's own boot reconcile.
  stageExtractedPluginTrees(staging);
  fs.writeFileSync(placed, '');
}

/**
 * The restore an earlier start did not finish, when the database there is the
 * one it put in place. For any other database the archive stays where it is.
 */
async function unfinishedRestore(plan: BootRestorePlan): Promise<BootRestoreOutcome | null> {
  const unfinished = readUploadsUnfinished(plan.dataDir);
  if (!unfinished) return null;
  const { staging } = unfinished;
  if (fs.existsSync(staging)) {
    if (await isRestoredDatabase(plan, unfinished)) {
      report('log', `[restore] Finishing the restore an earlier start did not complete, from ${staging}`);
      placeKeyAndPlugins(plan, staging);
      return { restored: true, uploads: uploadsIn(staging), staging };
    }
    report(
      'warn',
      `[restore] An earlier restore did not finish, but its database is no longer the one in use. The rest of the backup is left in ${staging}.`,
    );
  }
  clearUploadsUnfinished(plan.dataDir);
  return null;
}

/**
 * Copies the restored uploads with `copyUploads` and clears up. A failure
 * leaves the restored database running and says where the files are, rather
 * than stopping a start whose data is already in place; the next start tries
 * again.
 */
export async function finishBootRestore(
  dataDir: string,
  restore: { uploads: string | null; staging: string },
  copyUploads: (uploads: string) => Promise<void>,
): Promise<void> {
  try {
    if (restore.uploads) await copyUploads(restore.uploads);
    clearUploadsUnfinished(dataDir);
  } catch (err) {
    report(
      'error',
      `[restore] The database was restored, but the uploads could not be copied (${describeError(err)}). They are still in ${restore.staging}, and the next start tries again.`,
    );
    return;
  }
  try {
    fs.rmSync(restore.staging, { recursive: true, force: true });
  } catch (err) {
    report('warn', `[restore] Could not remove ${restore.staging}, which is no longer needed (${describeError(err)}).`);
  }
  report('log', '[restore] Backup restored. Sign in with an account from the backup.');
}

function uploadsIn(staging: string): string | null {
  const uploads = path.join(staging, 'uploads');
  return fs.existsSync(uploads) ? uploads : null;
}

export async function restoreOnFirstBoot(plan: BootRestorePlan): Promise<BootRestoreOutcome> {
  const unfinished = await unfinishedRestore(plan);
  if (unfinished) return unfinished;
  if (!plan.archive) return { restored: false, reason: 'unset' };
  const existing = await existingDatabase(plan);
  if (existing) {
    report(
      'warn',
      `[restore] RESTORE_FROM_BACKUP is set, but ${existing} already exists. The backup is only restored on a first start; remove the variable to silence this.`,
    );
    return { restored: false, reason: 'database-exists' };
  }
  if (!fs.existsSync(plan.archive) || !fs.statSync(plan.archive).isFile()) {
    throw new BootRestoreError(`RESTORE_FROM_BACKUP: no backup archive at ${plan.archive}`);
  }

  if (plan.postgres) await refuseRestoreTarget(plan.postgres);

  report('log', `[restore] Restoring ${plan.archive} before the first start`);
  const staging = path.join(plan.dataDir, `restore-boot-${Date.now()}`);
  const refused = await extractBackupArchive(plan.archive, staging);
  if (refused) throw new BootRestoreError(`RESTORE_FROM_BACKUP: ${refused.error}`);

  const unreadable = await checkArchiveDatabase(plan, staging);
  if (unreadable) {
    fs.rmSync(staging, { recursive: true, force: true });
    throw new BootRestoreError(`RESTORE_FROM_BACKUP: ${unreadable}`);
  }

  // Storage reclaim drops what the restored database knew about its storage on
  // the start that follows, even when the backup is this installation's own.
  let marked = false;
  try {
    markReclaimResetPending(plan.reclaimResetFile);
    marked = true;
    await putDatabaseInPlace(plan, staging, markRestoreUnfinished(plan.dataDir, staging).id);
  } catch (err) {
    // The next start extracts the archive again, so this one's copy must not stay behind.
    fs.rmSync(staging, { recursive: true, force: true });
    if (marked) fs.rmSync(plan.reclaimResetFile, { force: true });
    clearUploadsUnfinished(plan.dataDir);
    throw err;
  }

  placeKeyAndPlugins(plan, staging);

  return { restored: true, uploads: uploadsIn(staging), staging };
}
