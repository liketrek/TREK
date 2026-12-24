import { newestLiveCode, universalDownloadId } from './android-apk-release.mjs';

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

describe('android-apk-release', () => {
  it('takes the newest build the production track rolls out, and none from drafts or halted releases', () => {
    assert.equal(
      newestLiveCode({
        releases: [
          { status: 'completed', versionCodes: ['1290'] },
          { status: 'inProgress', versionCodes: ['1301'] },
          { status: 'draft', versionCodes: ['1310'] },
          { status: 'halted', versionCodes: ['1305'] },
        ],
      }),
      1301,
    );
    assert.equal(newestLiveCode({ releases: [{ status: 'draft', versionCodes: ['1310'] }] }), null);
    assert.equal(newestLiveCode({}), null);
    assert.equal(newestLiveCode(null), null);
  });

  it('finds the universal APK in a generatedApks answer, and nothing in one without it', () => {
    assert.equal(
      universalDownloadId({ generatedApks: [{ generatedSplitApks: [{}] }, { generatedUniversalApk: { downloadId: 'abc' } }] }),
      'abc',
    );
    assert.equal(universalDownloadId({ generatedApks: [{ generatedSplitApks: [{}] }] }), null);
    assert.equal(universalDownloadId({}), null);
    assert.equal(universalDownloadId(null), null);
  });
});
