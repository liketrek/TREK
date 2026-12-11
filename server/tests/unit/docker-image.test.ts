import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import path from 'node:path';
import { describe, it, expect } from 'vitest';

// The image runs TREK as uid 1000 on a distroless base: no shell, nothing
// started as root, no capability needed, a read-only root filesystem. These
// tests pin that shape, since nothing but the CI image build reads the
// Dockerfile otherwise.
const repoRoot = path.resolve(__dirname, '../../..');
const scriptsDir = path.join(repoRoot, 'server', 'scripts');

const dockerfile = fs.readFileSync(path.join(repoRoot, 'Dockerfile'), 'utf8');
const instructions = dockerfile
  .split('\n')
  .filter((line) => !line.trimStart().startsWith('#'))
  .join('\n');
const finalStage = instructions.slice(instructions.lastIndexOf('\nFROM ') + 1);

// Anchored at column 0 and requiring the JSON exec form, so the HEALTHCHECK's
// indented `CMD [...]` is not picked up.
const readExecForms = (): string[][] =>
  [...dockerfile.matchAll(/^(?:ENTRYPOINT|CMD)[ \t]+(\[[^\n]*\])$/gm)].map((m) => JSON.parse(m[1]) as string[]);

function runNode(script: string, env: NodeJS.ProcessEnv = {}): Promise<{ code: number | null; stderr: string }> {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [script], {
      env: { ...process.env, ...env },
      stdio: ['ignore', 'ignore', 'pipe'],
    });
    let stderr = '';
    child.stderr.on('data', (chunk: Buffer) => (stderr += chunk.toString()));
    child.on('error', reject);
    child.on('close', (code) => resolve({ code, stderr }));
  });
}

// Container management UIs let you edit a running container's command, and they
// do it by rendering Config.Cmd back into a text field and re-splitting it with a
// quote-aware tokenizer on submit. Embedded quotes never survive that round-trip
// (#2374), so every ENTRYPOINT and CMD element is a single bare token.
describe('container start-up shape', () => {
  const execForms = readExecForms();

  it('finds both exec-form lines (guards against matching nothing or the healthcheck)', () => {
    expect(execForms).toHaveLength(2);
  });

  it('keeps every ENTRYPOINT and CMD element a single token free of quotes and spaces', () => {
    for (const argv of execForms) {
      expect(argv.length).toBeGreaterThan(0);
      for (const element of argv) expect(element).toMatch(/^[^\s'"]+$/);
    }
  });

  it('starts Node under dumb-init with the preflight ahead of the server', () => {
    const [entrypoint, cmd] = execForms;
    expect(entrypoint).toEqual(['/usr/bin/dumb-init', '--']);
    expect(cmd).toEqual([
      'node',
      '--disable-sigusr1',
      '--require',
      '/usr/local/lib/trek/container-preflight.cjs',
      '--require',
      'tsconfig-paths/register',
      'dist/index.js',
    ]);
    expect(finalStage).toMatch(/^WORKDIR \/app\/server$/m);
  });
});

describe('hardened runtime stage', () => {
  it('builds on the pinned distroless Node base', () => {
    expect(instructions).toMatch(
      /^FROM gcr\.io\/distroless\/nodejs24-debian13:\S+@sha256:[0-9a-f]{64} AS distroless$/m,
    );
    expect(finalStage).toMatch(/^FROM distroless\n/);
  });

  it('runs as the numeric uid 1000, which runAsNonRoot can verify', () => {
    const users = [...finalStage.matchAll(/^USER (\S+)$/gm)].map((m) => m[1]);
    expect(users).toEqual(['1000:1000']);
  });

  it('carries no tool that switches users', () => {
    expect(instructions).not.toMatch(/\b(gosu|setpriv|su-exec|sudo)\b/);
  });

  it('gives uid 1000 only the data, uploads and home directories', () => {
    const chowned = [...finalStage.matchAll(/^COPY --chown=(\S+) .* (\S+)$/gm)].map((m) => [m[1], m[2]]);
    expect(chowned).toEqual([
      ['1000:1000', './data'],
      ['1000:1000', './uploads'],
      ['1000:1000', '/home/node'],
    ]);
  });

  it('checks that every copied binary loads on the base at build time', () => {
    for (const binary of [
      '/usr/bin/dumb-init',
      '/usr/local/bin/kitinerary-extractor',
      '/usr/lib/postgresql/19/bin/pg_dump',
      '/usr/lib/postgresql/19/bin/pg_restore',
      '/usr/lib/postgresql/19/bin/psql',
    ]) {
      expect(finalStage).toContain(`RUN ["${binary}", "--version"]`);
    }
    expect(finalStage).toContain(`RUN ["node", "-e", "require('better-sqlite3')`);
  });

  it('health-checks through Node, without a shell or wget', () => {
    expect(dockerfile).toContain('CMD ["node", "/usr/local/lib/trek/container-healthcheck.cjs"]');
    expect(instructions).not.toMatch(/\bwget\b/);
  });

  it('keeps the collector script on LF line endings (a CRLF shebang fails the build)', () => {
    expect(fs.readFileSync(path.join(scriptsDir, 'collect-runtime-files.sh'), 'utf8')).not.toContain('\r');
  });
});

// Earlier images carried the version 18 client tools, and the old .env.example
// suggested TREK_DB_PG_BIN_DIR=/usr/lib/postgresql/18/bin. resolvePgTool looks
// only in a configured directory, so without the link such an install loses its
// backups and the mandatory pre-migrate snapshot after updating the image.
describe('postgres client tools in the image', () => {
  it('installs the version 19 client and keeps the version 18 directory as a link to it', () => {
    expect(dockerfile).toMatch(/\bpostgresql-client-19\b/);
    expect(dockerfile).toContain('ln -s /usr/lib/postgresql/19/bin /rootfs/usr/lib/postgresql/18/bin');
  });
});

describe('container preflight', () => {
  // Outside the image /app/server/dist does not exist, which is exactly what a
  // volume mounted over /app looks like.
  it('stops with the wording the wiki quotes when the app files are missing', async () => {
    const { code, stderr } = await runNode(path.join(scriptsDir, 'container-preflight.cjs'));
    expect(code).toBe(1);
    expect(stderr).toContain('FATAL: TREK application files are missing from the image.');
    expect(stderr).toContain('Do NOT mount a volume at /app.');
  });

  it('names the chown to run when a volume is not writable', () => {
    const source = fs.readFileSync(path.join(scriptsDir, 'container-preflight.cjs'), 'utf8');
    expect(source).toContain("for (const dir of ['/app/data', '/app/uploads'])");
    expect(source).toContain('sudo chown -R 1000:1000 ./data ./uploads');
  });
});

describe('container healthcheck', () => {
  const script = path.join(scriptsDir, 'container-healthcheck.cjs');

  async function withServer(status: number, run: (port: number) => Promise<void>) {
    const server = http.createServer((req, res) => {
      res.statusCode = req.url === '/api/health' ? status : 404;
      res.end('{}');
    });
    await new Promise<void>((resolve) => server.listen(0, 'localhost', resolve));
    try {
      await run((server.address() as AddressInfo).port);
    } finally {
      await new Promise((resolve) => server.close(resolve));
    }
  }

  it('passes on a 2xx from /api/health on PORT', async () => {
    await withServer(200, async (port) => {
      expect((await runNode(script, { PORT: String(port) })).code).toBe(0);
    });
  });

  it('fails on an error status', async () => {
    await withServer(503, async (port) => {
      expect((await runNode(script, { PORT: String(port) })).code).toBe(1);
    });
  });

  it('fails when nothing listens', async () => {
    let freePort = 0;
    await withServer(200, async (port) => {
      freePort = port;
    });
    expect((await runNode(script, { PORT: String(freePort) })).code).toBe(1);
  });
});
