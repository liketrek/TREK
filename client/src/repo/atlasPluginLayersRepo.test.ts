// FE-ATLAS2-DATA-120 to FE-ATLAS2-DATA-122: the plugin tints of the Atlas, fail-safe.
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';

import { server } from '../../tests/helpers/msw/server';
import { atlasPluginLayersRepo } from './atlasPluginLayersRepo';

describe('atlasPluginLayersRepo', () => {
  it('FE-ATLAS2-DATA-120: the layers the plugins answer are handed back', async () => {
    const layers = [{ pluginId: 'p', id: 'l', name: 'Layer', countries: [{ code: 'DE', tone: 'success' }] }];
    server.use(http.get('/api/atlas-layers', () => HttpResponse.json({ layers })));
    expect(await atlasPluginLayersRepo.layers()).toEqual(layers);
  });

  it('FE-ATLAS2-DATA-121: an answer without layers reads as none', async () => {
    server.use(http.get('/api/atlas-layers', () => HttpResponse.json({})));
    expect(await atlasPluginLayersRepo.layers()).toEqual([]);
  });

  it('FE-ATLAS2-DATA-122: a failing read shows no layers instead of throwing', async () => {
    server.use(http.get('/api/atlas-layers', () => HttpResponse.json({ error: 'boom' }, { status: 500 })));
    expect(await atlasPluginLayersRepo.layers()).toEqual([]);
  });
});
