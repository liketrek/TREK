import { logWarn } from '../../../../src/nest/audit/audit-log.logger';
import { ensureOwnerOnlyDir, extractBackupArchive } from '../../../../src/nest/backup/backup-archive';

import archiver from 'archiver';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../../../src/nest/audit/audit-log.logger', () => ({ logWarn: vi.fn() }));

/*
 * A restore unpacks the whole database and the encryption key next to the live
 * data before it swaps them in. Other users on the host must not be able to
 * read that staging copy while it sits there.
 */
const modeOf = (p: string): number => fs.statSync(p).mode & 0o777;

async function writeZip(file: string, entries: Record<string, string>): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    const output = fs.createWriteStream(file);
    const archive = archiver('zip');
    output.on('close', resolve);
    output.on('error', reject);
    archive.on('error', reject);
    archive.pipe(output);
    for (const [name, body] of Object.entries(entries)) archive.append(body, { name });
    void archive.finalize();
  });
}

describe.skipIf(process.platform === 'win32')('restore staging permissions', () => {
  let dir: string;

  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'trek-restore-staging-'));
  });
  afterEach(() => {
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it('unpacks an archive into owner-only folders and files', async () => {
    const zip = path.join(dir, 'backup.zip');
    await writeZip(zip, {
      'travel.db': 'database bytes',
      '.encryption_key': 'secret key',
      'uploads/files/a.txt': 'upload bytes',
    });
    const extractDir = path.join(dir, 'restore-1');

    expect(await extractBackupArchive(zip, extractDir)).toBeNull();

    expect(modeOf(extractDir)).toBe(0o700);
    expect(modeOf(path.join(extractDir, 'uploads'))).toBe(0o700);
    expect(modeOf(path.join(extractDir, 'uploads/files'))).toBe(0o700);
    expect(modeOf(path.join(extractDir, 'travel.db'))).toBe(0o600);
    expect(modeOf(path.join(extractDir, '.encryption_key'))).toBe(0o600);
    expect(modeOf(path.join(extractDir, 'uploads/files/a.txt'))).toBe(0o600);
    expect(fs.readFileSync(path.join(extractDir, 'uploads/files/a.txt'), 'utf8')).toBe('upload bytes');
  });

  it('tightens a folder that already exists with an open mode', () => {
    const open = path.join(dir, 'open');
    fs.mkdirSync(open);
    fs.chmodSync(open, 0o777);

    expect(ensureOwnerOnlyDir(open)).toBe(open);
    expect(modeOf(open)).toBe(0o700);
  });
});

describe('ensureOwnerOnlyDir on a filesystem without modes', () => {
  let dir: string;

  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'trek-restore-nomodes-'));
  });
  afterEach(() => {
    vi.restoreAllMocks();
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it.each(['EPERM', 'ENOTSUP'])('only warns when the chmod fails with %s', (code) => {
    vi.spyOn(fs, 'chmodSync').mockImplementation(() => {
      throw Object.assign(new Error(code), { code });
    });
    const target = path.join(dir, 'staging');

    expect(ensureOwnerOnlyDir(target)).toBe(target);
    expect(fs.statSync(target).isDirectory()).toBe(true);
    expect(logWarn).toHaveBeenCalledWith(expect.stringContaining(code));
  });
});
