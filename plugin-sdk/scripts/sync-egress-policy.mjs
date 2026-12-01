import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';

const source = new URL('../../server/src/nest/plugins/runtime/egress-policy.ts', import.meta.url);
const directory = new URL('../src/generated/', import.meta.url);
const target = new URL('egress-policy.ts', directory);

const policy = readFileSync(source, 'utf8');
if (!existsSync(target) || readFileSync(target, 'utf8') !== policy) {
  mkdirSync(directory, { recursive: true });
  writeFileSync(target, policy);
}
