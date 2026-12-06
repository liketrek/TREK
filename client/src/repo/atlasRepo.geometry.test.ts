import 'fake-indexeddb/auto';
import { http, HttpResponse } from 'msw';
import { afterEach, expect, it, vi } from 'vitest';

import { server } from '../../tests/helpers/msw/server';
import { ATLAS_NOT_CACHED, atlasRepo } from './atlasRepo';

const root = '/api/addons/atlas/mesh';
const topology = { type: 'Topology', arcs: [], objects: { countries: { type: 'GeometryCollection', geometries: [] } } };

function mesh(version: number) {
  const file = `world-l0.${String(version).padStart(12, '0')}.json`;
  return {
    manifest: {
      version,
      lods: ['l0'],
      regionLods: [],
      world: { l0: file },
      countries: [],
      regions: {},
      attribution: [],
    },
    topology: { ...topology, bbox: [version, 0, version, 0] },
  };
}

function setOnline(value: boolean): void {
  Object.defineProperty(navigator, 'onLine', { value, writable: true, configurable: true });
}

function serve(base: ReturnType<typeof mesh>, status = 200): void {
  server.use(
    http.get(`${root}/manifest`, () => HttpResponse.json(base.manifest)),
    http.get(`${root}/world/${base.manifest.world.l0}`, () => HttpResponse.json(base.topology, { status }))
  );
}

afterEach(() => setOnline(true));

it('rejects invalid manifest and topology payloads', async () => {
  const first = mesh(1);
  server.use(http.get(`${root}/manifest`, () => HttpResponse.json({ world: { l0: 'unknown' } })));
  await expect(atlasRepo.meshBase()).rejects.toThrow('Invalid Atlas mesh manifest');

  serve(first);
  server.use(http.get(`${root}/world/${first.manifest.world.l0}`, () => HttpResponse.json({ type: 'Feature' })));
  await expect(atlasRepo.meshBase()).rejects.toThrow('Invalid Atlas world mesh');
});

it('draws the last complete atlas revision offline after a fresh load', async () => {
  const first = mesh(1);
  const second = mesh(2);
  const incomplete = mesh(3);

  setOnline(false);
  await expect(atlasRepo.meshBase()).rejects.toThrow(ATLAS_NOT_CACHED);
  setOnline(true);
  serve(first);
  expect(await atlasRepo.meshBase()).toEqual(first);
  serve(second);
  expect(await atlasRepo.meshBase()).toEqual(second);
  serve(incomplete, 404);
  await expect(atlasRepo.meshBase()).rejects.toMatchObject({ response: { status: 404 } });

  const unexpectedRequest = vi.fn(() => HttpResponse.error());
  server.use(http.get(`${root}/*`, unexpectedRequest));
  setOnline(false);
  vi.resetModules();
  const { atlasRepo: afterRestart } = await import('./atlasRepo');
  expect(await afterRestart.meshBase()).toEqual(second);
  expect(unexpectedRequest).not.toHaveBeenCalled();
});
