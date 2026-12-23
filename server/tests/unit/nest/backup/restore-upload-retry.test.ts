import { rehydrateUploads } from '../../../../src/nest/backup/backup.impl';
import type { StorageService } from '../../../../src/nest/storage/storage.service';

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';

describe('restored uploads whose copy fails', () => {
  const staging = fs.mkdtempSync(path.join(os.tmpdir(), 'trek-restore-retry-'));

  afterEach(() => {
    vi.restoreAllMocks();
    fs.rmSync(staging, { recursive: true, force: true });
  });

  /** Like the S3 and mirror drivers: the temp file is gone after a put, a failed one included. */
  function consumingStorage() {
    const stored: Record<string, string> = {};
    const put = vi.fn(async (_category: string, key: string, source: { tmpPath: string }) => {
      const bytes = fs.readFileSync(source.tmpPath, 'utf8');
      fs.rmSync(source.tmpPath);
      if (put.mock.calls.length === 1) throw new Error('bucket unreachable');
      stored[key] = bytes;
    });
    return { storage: { put } as unknown as StorageService, stored };
  }

  it.each(['hard links', 'copies'])('keeps the file for the next try, with %s', async (kind) => {
    const uploads = path.join(staging, 'uploads');
    fs.mkdirSync(path.join(uploads, 'files'), { recursive: true });
    fs.writeFileSync(path.join(uploads, 'files', 'a.pdf'), 'upload');
    if (kind === 'copies') vi.spyOn(fs.promises, 'link').mockRejectedValue(new Error('EPERM'));
    const { storage, stored } = consumingStorage();

    await expect(rehydrateUploads(storage, uploads)).rejects.toThrow('bucket unreachable');
    expect(fs.readFileSync(path.join(uploads, 'files', 'a.pdf'), 'utf8')).toBe('upload');

    await rehydrateUploads(storage, uploads);
    expect(stored).toEqual({ 'a.pdf': 'upload' });
    expect(fs.readdirSync(staging)).toEqual(['uploads']);
    expect(fs.readdirSync(path.join(uploads, 'files'))).toEqual([]);
  });
});
