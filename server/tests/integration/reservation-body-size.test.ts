import { buildApp } from '../../src/bootstrap';
import type { INestApplication } from '@nestjs/common';

import request from 'supertest';
import { describe, it, expect, beforeAll, afterAll } from 'vitest';

/**
 * A transit booking carries every leg's route line in its metadata. An
 * overnight rail journey (Luleå to Malmö: three trains, some 1,500 km of
 * track) is well past the API-wide hundred kilobytes, and the save failed with
 * a 413 before it reached the router.
 */
describe('the size of a reservation', () => {
  let app: INestApplication;

  beforeAll(async () => {
    app = await buildApp();
    await app.init();
  });

  afterAll(async () => {
    await app?.close();
  });

  /** A transit booking whose leg geometry is far past the ordinary ceiling. */
  const bigBody = () => ({
    title: 'Luleå Centralstation → Malmö C',
    type: 'transit',
    metadata: { transit: { legs: [{ mode: 'LONG_DISTANCE', geometry: 'x'.repeat(400_000), geometry_precision: 6 }] } },
  });

  /*
   * Unauthenticated, so 401 is the expected answer: the point is that it is
   * NOT a 413, which would mean the body never reached the router.
   */
  it('takes a create larger than the API-wide limit', async () => {
    const res = await request(app.getHttpServer()).post('/api/trips/1/reservations').send(bigBody());
    expect(res.status).not.toBe(413);
  });

  it('takes an edit larger than the API-wide limit', async () => {
    const res = await request(app.getHttpServer()).put('/api/trips/1/reservations/7').send(bigBody());
    expect(res.status).not.toBe(413);
  });

  it('keeps the tighter limit on the other reservation routes', async () => {
    const res = await request(app.getHttpServer())
      .put('/api/trips/1/reservations/positions')
      .send({ positions: [], filler: 'x'.repeat(400_000) });
    expect(res.status).toBe(413);
  });
});
