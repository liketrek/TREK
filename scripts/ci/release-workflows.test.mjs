import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

const read = (name) =>
  readFileSync(fileURLToPath(new URL(`../../.github/workflows/${name}`, import.meta.url)), 'utf8').replace(/\r/g, '');

/** What the workflow's own STABLE_TAG pipeline answers when the repository holds `tags`. */
function stableTag(workflow, tags) {
  const pipeline = /^\s*STABLE_TAG=\$\((.+)\)$/m.exec(read(workflow))?.[1];
  assert.ok(pipeline, `${workflow} derives STABLE_TAG on one line`);
  const script = `git() { printf '%s\\n' ${tags.join(' ')}; }\n${pipeline}`;
  const run = spawnSync('bash', ['-c', script], { encoding: 'utf8' });
  assert.equal(run.status, 0, run.stderr);
  return run.stdout.trim();
}

describe('the version a release is derived from', () => {
  for (const workflow of ['docker.yml', 'docker-dev.yml']) {
    it(`${workflow} takes the newest plain vX.Y.Z, never a TestFlight or prerelease tag`, () => {
      const tags = ['v5.2.10', 'v5.2.9', 'v5.3.0', 'v5.3.0-tf.3', 'v5.4.0-tf.1', 'v5.4.0-pre.2'];
      assert.equal(stableTag(workflow, tags), 'v5.3.0');
    });
  }
});

describe('the published image', () => {
  for (const workflow of ['docker.yml', 'docker-dev.yml']) {
    it(`${workflow} attaches the package list and the full provenance`, () => {
      const step = /^ {6}- name: Build and push by digest\n((?: {8}.*\n)+)/m.exec(read(workflow))?.[1] ?? '';
      assert.match(step, /^ {10}sbom: true$/m);
      assert.match(step, /^ {10}provenance: mode=max$/m);
    });
  }
});

describe('the Helm chart of a release', () => {
  const job = /^ {2}release-helm:\n((?: {4}.*\n|\n)+)/m.exec(read('docker.yml'))?.[1] ?? '';

  it('is published only once the image it points at is there', () => {
    assert.match(job, /^ {4}needs: \[version-bump, merge\]$/m);
    assert.match(job, /^ {4}if: .*needs\.merge\.result == 'success'/m);
  });

  it('is not skipped by a dialect job that failed further up', () => {
    assert.match(job, /^ {4}if: \$\{\{ !cancelled\(\) && /m);
  });
});
