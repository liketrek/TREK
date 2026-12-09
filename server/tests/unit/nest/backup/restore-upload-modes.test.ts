import { rehydrateUploads } from '../../../../src/nest/backup/backup.impl';
import { makeStorageFixture } from '../../../helpers/storage-fixture';

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';

/*
 * A restore unpacks the archive owner-only. The uploads it puts back must not
 * keep those modes: they are ordinary files, readable as they were before.
 */
describe.skipIf(process.platform === 'win32')('restored upload modes', () => {
  const fx = makeStorageFixture('');
  const staging = fs.mkdtempSync(path.join(os.tmpdir(), 'trek-restore-uploads-'));

  afterEach(() => {
    fx.cleanup();
    fs.rmSync(staging, { recursive: true, force: true });
  });

  it('puts a staged upload back with the usual file mode', async () => {
    const uploads = path.join(staging, 'uploads');
    fs.mkdirSync(path.join(uploads, 'files'), { recursive: true, mode: 0o700 });
    fs.writeFileSync(path.join(uploads, 'files', 'a.pdf'), 'upload', { mode: 0o600 });

    await rehydrateUploads(fx.storage, uploads);

    const restored = path.join(fx.root, 'a.pdf');
    expect(fs.readFileSync(restored, 'utf8')).toBe('upload');
    expect(fs.statSync(restored).mode & 0o777).toBe(0o644);
  });
});
