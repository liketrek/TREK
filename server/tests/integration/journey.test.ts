/**
 * Journey API integration tests.
 * Covers JOURNEY-INT-001 through JOURNEY-INT-020.
 */
import { buildApp } from '../../src/bootstrap';
import { Addons } from '../../src/db/entities/Addons.entity';
import { JourneyContributors } from '../../src/db/entities/JourneyContributors.entity';
import { JourneyPhotos } from '../../src/db/entities/JourneyPhotos.entity';
import { TrekPhotos } from '../../src/db/entities/TrekPhotos.entity';
import { invalidatePermissionsCache } from '../../src/nest/permissions/permissions-cache';
import { StorageService } from '../../src/nest/storage/storage.service';
import { authCookie, withSameOrigin } from '../helpers/auth';
import { jpegWithExif } from '../helpers/exif-jpeg';
import { addJourneyContributor, makeJourney, makeJourneyEntry } from '../helpers/factories/journeys';
import { findRow, upsertRow } from '../helpers/factories/rows';
import { setAppSetting } from '../helpers/factories/settings';
import { makeTrip } from '../helpers/factories/trips';
import { makeUser } from '../helpers/factories/users';
import { spyOnRealtime } from '../helpers/fake-realtime';
import { resetDatabase } from '../helpers/reset-database';
import { trackStoredObjects, type StoredObjects } from '../helpers/stored-objects';
import { resetRateLimits } from '../helpers/test-db';
import { MikroORM } from '@mikro-orm/core';
import type { INestApplication } from '@nestjs/common';

import type { Application } from 'express';
import request from 'supertest';
import { describe, it, expect, vi, beforeAll, beforeEach, afterAll, afterEach } from 'vitest';

// ─────────────────────────────────────────────────────────────────────────────
// Step 1: Bare in-memory DB — schema applied in beforeAll after mocks register
// ─────────────────────────────────────────────────────────────────────────────

let nestApp: INestApplication;
let app: Application;
let orm: MikroORM;

beforeAll(async () => {
  nestApp = await buildApp();
  app = nestApp.getHttpAdapter().getInstance();
  orm = nestApp.get(MikroORM);
});
beforeEach(async () => {
  await resetDatabase(orm);
  await resetRateLimits(nestApp);
  await invalidatePermissionsCache();
  // Enable the journey addon
  await upsertRow(orm, Addons, {
    id: 'journey',
    name: 'Journey',
    description: 'Travel journal',
    type: 'global',
    icon: 'Compass',
    enabled: true,
    sort_order: 35,
  });
});
afterAll(async () => {
  await nestApp.close();
});

// ─────────────────────────────────────────────────────────────────────────────
// List journeys (JOURNEY-INT-001, 002)
// ─────────────────────────────────────────────────────────────────────────────

describe('List journeys', () => {
  it('JOURNEY-INT-001 — GET /api/journeys returns 200 with empty list initially', async () => {
    const { user } = await makeUser(orm);

    const res = await request(app).get('/api/journeys').set('Cookie', authCookie(user.id));

    expect(res.status).toBe(200);
    expect(res.body.journeys).toEqual([]);
  });

  it('JOURNEY-INT-002 — GET /api/journeys returns 401 without auth', async () => {
    const res = await request(app).get('/api/journeys');
    expect(res.status).toBe(401);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// Create journey (JOURNEY-INT-003)
// ─────────────────────────────────────────────────────────────────────────────

describe('Create journey', () => {
  it('JOURNEY-INT-003 — POST /api/journeys creates a journey', async () => {
    const { user } = await makeUser(orm);

    const res = await request(app)
      .post('/api/journeys')
      .set('Cookie', authCookie(user.id))
      .send({ title: 'Japan 2026', subtitle: 'Cherry blossom season' });

    expect(res.status).toBe(201);
    expect(res.body.title).toBe('Japan 2026');
    expect(res.body.subtitle).toBe('Cherry blossom season');
    expect(res.body.id).toBeDefined();

    // Should appear in listing now
    const list = await request(app).get('/api/journeys').set('Cookie', authCookie(user.id));
    expect(list.body.journeys).toHaveLength(1);
    expect(list.body.journeys[0].title).toBe('Japan 2026');
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// Get journey detail (JOURNEY-INT-004, 005)
// ─────────────────────────────────────────────────────────────────────────────

describe('Get journey detail', () => {
  it('JOURNEY-INT-004 — GET /api/journeys/:id returns full detail', async () => {
    const { user } = await makeUser(orm);
    const journey = await makeJourney(orm, user.id, { title: 'Iceland' });

    const res = await request(app).get(`/api/journeys/${journey.id}`).set('Cookie', authCookie(user.id));

    expect(res.status).toBe(200);
    expect(res.body.title).toBe('Iceland');
    expect(res.body.entries).toBeDefined();
    expect(res.body.contributors).toBeDefined();
    expect(res.body.stats).toBeDefined();
  });

  it('JOURNEY-INT-005 — GET /api/journeys/:id returns 404 for non-existent', async () => {
    const { user } = await makeUser(orm);

    const res = await request(app).get('/api/journeys/99999').set('Cookie', authCookie(user.id));

    expect(res.status).toBe(404);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// Update journey (JOURNEY-INT-006)
// ─────────────────────────────────────────────────────────────────────────────

describe('Update journey', () => {
  it('JOURNEY-INT-006 — PATCH /api/journeys/:id updates journey', async () => {
    const { user } = await makeUser(orm);
    const journey = await makeJourney(orm, user.id, { title: 'Draft' });

    const res = await request(app)
      .patch(`/api/journeys/${journey.id}`)
      .set('Cookie', authCookie(user.id))
      .send({ title: 'Updated Title', subtitle: 'New subtitle' });

    expect(res.status).toBe(200);
    expect(res.body.title).toBe('Updated Title');
    expect(res.body.subtitle).toBe('New subtitle');
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// Delete journey (JOURNEY-INT-007)
// ─────────────────────────────────────────────────────────────────────────────

describe('Delete journey', () => {
  it('JOURNEY-INT-007 — DELETE /api/journeys/:id deletes journey', async () => {
    const { user } = await makeUser(orm);
    const journey = await makeJourney(orm, user.id);

    const res = await request(app).delete(`/api/journeys/${journey.id}`).set('Cookie', authCookie(user.id));

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);

    // Verify it's gone
    const get = await request(app).get(`/api/journeys/${journey.id}`).set('Cookie', authCookie(user.id));
    expect(get.status).toBe(404);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// Journey trips (JOURNEY-INT-008, 009)
// ─────────────────────────────────────────────────────────────────────────────

describe('Journey trips', () => {
  it('JOURNEY-INT-008 — POST /api/journeys/:id/trips links a trip', async () => {
    const { user } = await makeUser(orm);
    const journey = await makeJourney(orm, user.id);
    const trip = await makeTrip(orm, user.id, { title: 'Paris', start_date: '2026-06-01', end_date: '2026-06-05' });

    const res = await request(app)
      .post(`/api/journeys/${journey.id}/trips`)
      .set('Cookie', authCookie(user.id))
      .send({ trip_id: trip.id });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);

    // Verify trip appears in journey detail
    const detail = await request(app).get(`/api/journeys/${journey.id}`).set('Cookie', authCookie(user.id));
    expect(detail.body.trips).toHaveLength(1);
    expect(detail.body.trips[0].trip_id).toBe(trip.id);
  });

  it('JOURNEY-INT-009 — DELETE /api/journeys/:id/trips/:tripId unlinks trip', async () => {
    const { user } = await makeUser(orm);
    const journey = await makeJourney(orm, user.id);
    const trip = await makeTrip(orm, user.id, { title: 'Rome', start_date: '2026-07-01', end_date: '2026-07-03' });

    // Link via API first (avoids factory column mismatch)
    await request(app)
      .post(`/api/journeys/${journey.id}/trips`)
      .set('Cookie', authCookie(user.id))
      .send({ trip_id: trip.id });

    const res = await request(app)
      .delete(`/api/journeys/${journey.id}/trips/${trip.id}`)
      .set('Cookie', authCookie(user.id));

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// Journey entries (JOURNEY-INT-010, 011, 012)
// ─────────────────────────────────────────────────────────────────────────────

describe('Journey entries', () => {
  it('JOURNEY-INT-010 — POST /api/journeys/:id/entries creates an entry', async () => {
    const { user } = await makeUser(orm);
    const journey = await makeJourney(orm, user.id);

    const res = await request(app).post(`/api/journeys/${journey.id}/entries`).set('Cookie', authCookie(user.id)).send({
      title: 'First day in Tokyo',
      story: 'Arrived at Narita airport.',
      entry_date: '2026-04-01',
      entry_time: '14:00',
      location_name: 'Narita Airport',
    });

    expect(res.status).toBe(201);
    expect(res.body.title).toBe('First day in Tokyo');
    expect(res.body.entry_date).toBe('2026-04-01');
    expect(res.body.id).toBeDefined();
  });

  it('JOURNEY-INT-011 — PATCH /api/journeys/entries/:id updates entry', async () => {
    const { user } = await makeUser(orm);
    const journey = await makeJourney(orm, user.id);
    const entry = await makeJourneyEntry(orm, journey.id, user.id, {
      title: 'Original',
      entry_date: '2026-04-01',
    });

    const res = await request(app)
      .patch(`/api/journeys/entries/${entry.id}`)
      .set('Cookie', authCookie(user.id))
      .send({ title: 'Updated entry title', story: 'Now with a story' });

    expect(res.status).toBe(200);
    expect(res.body.title).toBe('Updated entry title');
    expect(res.body.story).toBe('Now with a story');
  });

  it('JOURNEY-INT-010b — a timed entry goes where its time puts it in the day, an untimed one last (#2679)', async () => {
    const { user } = await makeUser(orm);
    const journey = await makeJourney(orm, user.id);
    const post = (title: string, entry_time?: string) =>
      request(app)
        .post(`/api/journeys/${journey.id}/entries`)
        .set('Cookie', authCookie(user.id))
        .send({ title, entry_date: '2026-04-01', ...(entry_time ? { entry_time } : {}) });

    await post('two', '02:00');
    await post('untimed');
    await post('one', '01:00');
    await post('three', '03:00');

    const res = await request(app).get(`/api/journeys/${journey.id}`).set('Cookie', authCookie(user.id));
    const titles = res.body.entries.map((e: { title: string }) => e.title);
    expect(titles).toEqual(['one', 'two', 'untimed', 'three']);
  });

  it('JOURNEY-INT-011b — a new time moves the entry, an unchanged one keeps a hand-made order (#2679)', async () => {
    const { user } = await makeUser(orm);
    const journey = await makeJourney(orm, user.id);
    const post = async (title: string, entry_time: string) =>
      (
        await request(app)
          .post(`/api/journeys/${journey.id}/entries`)
          .set('Cookie', authCookie(user.id))
          .send({ title, entry_date: '2026-04-01', entry_time })
      ).body.id as number;
    const ids = [await post('morning', '08:00'), await post('noon', '12:00'), await post('evening', '19:00')];
    const titles = async () =>
      (await request(app).get(`/api/journeys/${journey.id}`).set('Cookie', authCookie(user.id))).body.entries.map(
        (e: { title: string }) => e.title,
      );

    await request(app)
      .patch(`/api/journeys/entries/${ids[2]}`)
      .set('Cookie', authCookie(user.id))
      .send({ entry_time: '07:00' });
    expect(await titles()).toEqual(['evening', 'morning', 'noon']);

    // Dragged out of time order, then saved again with the same time: it stays put.
    await request(app)
      .put(`/api/journeys/${journey.id}/entries/reorder`)
      .set('Cookie', authCookie(user.id))
      .send({ orderedIds: [ids[0], ids[1], ids[2]] });
    await request(app)
      .patch(`/api/journeys/entries/${ids[2]}`)
      .set('Cookie', authCookie(user.id))
      .send({ title: 'early', entry_time: '07:00' });
    expect(await titles()).toEqual(['morning', 'noon', 'early']);
  });

  it('JOURNEY-INT-012 — DELETE /api/journeys/entries/:id deletes entry', async () => {
    const { user } = await makeUser(orm);
    const journey = await makeJourney(orm, user.id);
    const entry = await makeJourneyEntry(orm, journey.id, user.id, {
      title: 'To delete',
      entry_date: '2026-04-02',
    });

    const res = await request(app).delete(`/api/journeys/entries/${entry.id}`).set('Cookie', authCookie(user.id));

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// Contributors (JOURNEY-INT-013, 014)
// ─────────────────────────────────────────────────────────────────────────────

describe('Journey contributors', () => {
  it('JOURNEY-INT-013 — POST /api/journeys/:id/contributors adds a contributor', async () => {
    const { user: owner } = await makeUser(orm);
    const { user: contributor } = await makeUser(orm);
    const journey = await makeJourney(orm, owner.id);

    const res = await request(app)
      .post(`/api/journeys/${journey.id}/contributors`)
      .set('Cookie', authCookie(owner.id))
      .send({ user_id: contributor.id, role: 'editor' });

    expect(res.status).toBe(201);
    expect(res.body.success).toBe(true);

    // Contributor should now be able to access the journey
    const detail = await request(app).get(`/api/journeys/${journey.id}`).set('Cookie', authCookie(contributor.id));
    expect(detail.status).toBe(200);
    expect(detail.body.title).toBeDefined();
  });

  it('JOURNEY-INT-014 — DELETE /api/journeys/:id/contributors/:userId removes contributor', async () => {
    const { user: owner } = await makeUser(orm);
    const { user: contributor } = await makeUser(orm);
    const journey = await makeJourney(orm, owner.id);
    await addJourneyContributor(orm, journey.id, contributor.id, 'editor');

    const res = await request(app)
      .delete(`/api/journeys/${journey.id}/contributors/${contributor.id}`)
      .set('Cookie', authCookie(owner.id));

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);

    // Contributor should no longer access the journey
    const detail = await request(app).get(`/api/journeys/${journey.id}`).set('Cookie', authCookie(contributor.id));
    expect(detail.status).toBe(404);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// Share link (JOURNEY-INT-015, 016, 017)
// ─────────────────────────────────────────────────────────────────────────────

describe('Journey share link', () => {
  it('JOURNEY-INT-015 — GET /api/journeys/:id/share-link returns null initially', async () => {
    const { user } = await makeUser(orm);
    const journey = await makeJourney(orm, user.id);

    const res = await request(app).get(`/api/journeys/${journey.id}/share-link`).set('Cookie', authCookie(user.id));

    expect(res.status).toBe(200);
    expect(res.body.link).toBeNull();
  });

  it('JOURNEY-INT-016 — POST /api/journeys/:id/share-link creates a share link', async () => {
    const { user } = await makeUser(orm);
    const journey = await makeJourney(orm, user.id);

    const res = await request(app)
      .post(`/api/journeys/${journey.id}/share-link`)
      .set('Cookie', authCookie(user.id))
      .send({ share_timeline: true, share_gallery: true, share_map: false });

    expect(res.status).toBe(200);
    expect(res.body.token).toBeDefined();
    expect(typeof res.body.token).toBe('string');
    expect(res.body.created).toBe(true);

    // GET should now return the link
    const get = await request(app).get(`/api/journeys/${journey.id}/share-link`).set('Cookie', authCookie(user.id));
    expect(get.body.link).not.toBeNull();
    expect(get.body.link.token).toBe(res.body.token);
    expect(get.body.link.share_timeline).toBe(true);
    expect(get.body.link.share_gallery).toBe(true);
    expect(get.body.link.share_map).toBe(false);
  });

  it('JOURNEY-INT-044 — a contributor cannot read the token, only the owner can', async () => {
    const { user: owner } = await makeUser(orm);
    const { user: helper } = await makeUser(orm);
    const journey = await makeJourney(orm, owner.id);
    await addJourneyContributor(orm, journey.id, helper.id, 'editor');
    await request(app)
      .post(`/api/journeys/${journey.id}/share-link`)
      .set('Cookie', authCookie(owner.id))
      .send({ share_timeline: true, share_gallery: true, share_map: true });

    // The token is the whole credential and it outlives the contributor's
    // access, so reading it takes the same owner check create and delete take —
    // and it refuses the same way, because a 200 with a null link would tell the
    // editor this published journey is unpublished.
    const res = await request(app).get(`/api/journeys/${journey.id}/share-link`).set('Cookie', authCookie(helper.id));

    expect(res.status).toBe(403);
    expect(res.body).toEqual({ error: 'Not allowed' });

    // The owner still reads the link out of the same route.
    const owned = await request(app).get(`/api/journeys/${journey.id}/share-link`).set('Cookie', authCookie(owner.id));
    expect(owned.status).toBe(200);
    expect(owned.body.link.token).toBeTruthy();
  });

  it('JOURNEY-INT-044b — an owner with nothing published still gets 200 and a null link', async () => {
    const { user } = await makeUser(orm);
    const journey = await makeJourney(orm, user.id);

    const res = await request(app).get(`/api/journeys/${journey.id}/share-link`).set('Cookie', authCookie(user.id));

    expect(res.status).toBe(200);
    expect(res.body.link).toBeNull();
  });

  it('JOURNEY-INT-045 — a flag-only update leaves the other flags alone', async () => {
    const { user } = await makeUser(orm);
    const journey = await makeJourney(orm, user.id);
    await request(app)
      .post(`/api/journeys/${journey.id}/share-link`)
      .set('Cookie', authCookie(user.id))
      .send({ share_timeline: true, share_gallery: false, share_map: false, newest_first: true });

    await request(app)
      .post(`/api/journeys/${journey.id}/share-link`)
      .set('Cookie', authCookie(user.id))
      .send({ share_timeline: false });

    const get = await request(app).get(`/api/journeys/${journey.id}/share-link`).set('Cookie', authCookie(user.id));
    expect(get.body.link.share_timeline).toBe(false);
    expect(get.body.link.share_gallery).toBe(false);
    expect(get.body.link.share_map).toBe(false);
    expect(get.body.link.newest_first).toBe(true);
  });

  it('JOURNEY-INT-017 — DELETE /api/journeys/:id/share-link deletes the share link', async () => {
    const { user } = await makeUser(orm);
    const journey = await makeJourney(orm, user.id);

    // Create first
    await request(app)
      .post(`/api/journeys/${journey.id}/share-link`)
      .set('Cookie', authCookie(user.id))
      .send({ share_timeline: true, share_gallery: true, share_map: true });

    // Delete
    const res = await request(app).delete(`/api/journeys/${journey.id}/share-link`).set('Cookie', authCookie(user.id));

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);

    // Verify it's gone
    const get = await request(app).get(`/api/journeys/${journey.id}/share-link`).set('Cookie', authCookie(user.id));
    expect(get.body.link).toBeNull();
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// Permission checks (JOURNEY-INT-018, 019)
// ─────────────────────────────────────────────────────────────────────────────

describe('Journey permissions', () => {
  it('JOURNEY-INT-018 — contributor (viewer) can read but non-member cannot', async () => {
    const { user: owner } = await makeUser(orm);
    const { user: viewer } = await makeUser(orm);
    const { user: outsider } = await makeUser(orm);
    const journey = await makeJourney(orm, owner.id, { title: 'Private Journey' });
    await addJourneyContributor(orm, journey.id, viewer.id, 'viewer');

    // Viewer can read
    const viewerRes = await request(app).get(`/api/journeys/${journey.id}`).set('Cookie', authCookie(viewer.id));
    expect(viewerRes.status).toBe(200);
    expect(viewerRes.body.title).toBe('Private Journey');

    // Outsider cannot
    const outsiderRes = await request(app).get(`/api/journeys/${journey.id}`).set('Cookie', authCookie(outsider.id));
    expect(outsiderRes.status).toBe(404);
  });

  it('JOURNEY-INT-019 — non-owner cannot delete a journey', async () => {
    const { user: owner } = await makeUser(orm);
    const { user: editor } = await makeUser(orm);
    const journey = await makeJourney(orm, owner.id);
    await addJourneyContributor(orm, journey.id, editor.id, 'editor');

    // Editor can read
    const readRes = await request(app).get(`/api/journeys/${journey.id}`).set('Cookie', authCookie(editor.id));
    expect(readRes.status).toBe(200);

    // Editor cannot delete — only owner can
    const delRes = await request(app).delete(`/api/journeys/${journey.id}`).set('Cookie', authCookie(editor.id));
    expect(delRes.status).toBe(404);

    // Journey still exists
    const verify = await request(app).get(`/api/journeys/${journey.id}`).set('Cookie', authCookie(owner.id));
    expect(verify.status).toBe(200);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// Suggestions (JOURNEY-INT-020)
// ─────────────────────────────────────────────────────────────────────────────

describe('Journey suggestions', () => {
  it('JOURNEY-INT-020 — GET /api/journeys/suggestions returns trip suggestions', async () => {
    const { user } = await makeUser(orm);

    // Create a recent trip so it shows up in suggestions
    await makeTrip(orm, user.id, {
      title: 'Recent Trip',
      start_date: '2026-03-01',
      end_date: '2026-03-05',
    });

    const res = await request(app).get('/api/journeys/suggestions').set('Cookie', authCookie(user.id));

    expect(res.status).toBe(200);
    expect(res.body.trips).toBeDefined();
    expect(Array.isArray(res.body.trips)).toBe(true);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// Available trips (JOURNEY-INT-021)
// ─────────────────────────────────────────────────────────────────────────────

describe('Available trips', () => {
  it('JOURNEY-INT-021 — GET /api/journeys/available-trips returns user trips', async () => {
    const { user } = await makeUser(orm);
    await makeTrip(orm, user.id, { title: 'My Trip', start_date: '2026-05-01', end_date: '2026-05-03' });

    const res = await request(app).get('/api/journeys/available-trips').set('Cookie', authCookie(user.id));

    expect(res.status).toBe(200);
    expect(res.body.trips).toBeDefined();
    expect(Array.isArray(res.body.trips)).toBe(true);
    expect(res.body.trips.length).toBeGreaterThanOrEqual(1);
    expect(res.body.trips[0].title).toBe('My Trip');
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// Create journey validation (JOURNEY-INT-022)
// ─────────────────────────────────────────────────────────────────────────────

describe('Create journey validation', () => {
  it('JOURNEY-INT-022 — POST /api/journeys returns 400 without title', async () => {
    const { user } = await makeUser(orm);

    const res = await request(app)
      .post('/api/journeys')
      .set('Cookie', authCookie(user.id))
      .send({ subtitle: 'No title provided' });

    expect(res.status).toBe(400);
    expect(res.body.error).toBe('Title is required');
  });

  it('JOURNEY-INT-023 — POST /api/journeys returns 400 for blank title', async () => {
    const { user } = await makeUser(orm);

    const res = await request(app).post('/api/journeys').set('Cookie', authCookie(user.id)).send({ title: '   ' });

    expect(res.status).toBe(400);
    expect(res.body.error).toBe('Title is required');
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// Provider photos (JOURNEY-INT-024, 025, 026)
// ─────────────────────────────────────────────────────────────────────────────

describe('Provider photos', () => {
  it('JOURNEY-INT-024 — POST /api/journeys/entries/:id/provider-photos creates provider photo', async () => {
    const { user } = await makeUser(orm);
    const journey = await makeJourney(orm, user.id);
    const entry = await makeJourneyEntry(orm, journey.id, user.id, { entry_date: '2026-04-01' });

    const res = await request(app)
      .post(`/api/journeys/entries/${entry.id}/provider-photos`)
      .set('Cookie', authCookie(user.id))
      .send({ provider: 'immich', asset_id: 'abc-123', caption: 'Nice view' });

    expect(res.status).toBe(201);
    expect(res.body.provider).toBe('immich');
    expect(res.body.asset_id).toBe('abc-123');
    expect(res.body.caption).toBe('Nice view');
  });

  it('JOURNEY-INT-025 — POST /api/journeys/entries/:id/provider-photos returns 400 without required fields', async () => {
    const { user } = await makeUser(orm);
    const journey = await makeJourney(orm, user.id);
    const entry = await makeJourneyEntry(orm, journey.id, user.id, { entry_date: '2026-04-01' });

    const res = await request(app)
      .post(`/api/journeys/entries/${entry.id}/provider-photos`)
      .set('Cookie', authCookie(user.id))
      .send({ caption: 'Missing provider and asset_id' });

    expect(res.status).toBe(400);
    expect(res.body.error).toBe('provider and asset_id required');
  });

  it('JOURNEY-INT-026 — POST /api/journeys/entries/:id/provider-photos returns 403 for viewer', async () => {
    const { user: owner } = await makeUser(orm);
    const { user: viewer } = await makeUser(orm);
    const journey = await makeJourney(orm, owner.id);
    await addJourneyContributor(orm, journey.id, viewer.id, 'viewer');
    const entry = await makeJourneyEntry(orm, journey.id, owner.id, { entry_date: '2026-04-01' });

    const res = await request(app)
      .post(`/api/journeys/entries/${entry.id}/provider-photos`)
      .set('Cookie', authCookie(viewer.id))
      .send({ provider: 'immich', asset_id: 'xyz-456' });

    expect(res.status).toBe(403);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// Link photo to entry (JOURNEY-INT-027, 028)
// ─────────────────────────────────────────────────────────────────────────────

describe('Link photo to entry', () => {
  it('JOURNEY-INT-027 — POST /api/journeys/entries/:id/link-photo moves photo', async () => {
    const { user } = await makeUser(orm);
    const journey = await makeJourney(orm, user.id);
    const entry1 = await makeJourneyEntry(orm, journey.id, user.id, { entry_date: '2026-04-01' });
    const entry2 = await makeJourneyEntry(orm, journey.id, user.id, { entry_date: '2026-04-02' });

    // Add a provider photo to entry1
    const photoRes = await request(app)
      .post(`/api/journeys/entries/${entry1.id}/provider-photos`)
      .set('Cookie', authCookie(user.id))
      .send({ provider: 'immich', asset_id: 'link-test-asset' });

    // Link it to entry2
    const res = await request(app)
      .post(`/api/journeys/entries/${entry2.id}/link-photo`)
      .set('Cookie', authCookie(user.id))
      .send({ photo_id: photoRes.body.id });

    expect(res.status).toBe(201);
    expect(res.body.entry_id).toBe(entry2.id);
  });

  it('JOURNEY-INT-028 — POST /api/journeys/entries/:id/link-photo returns 400 without photo_id', async () => {
    const { user } = await makeUser(orm);
    const journey = await makeJourney(orm, user.id);
    const entry = await makeJourneyEntry(orm, journey.id, user.id, { entry_date: '2026-04-01' });

    const res = await request(app)
      .post(`/api/journeys/entries/${entry.id}/link-photo`)
      .set('Cookie', authCookie(user.id))
      .send({});

    expect(res.status).toBe(400);
    expect(res.body.error).toBe('journey_photo_id required');
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// Update photo (JOURNEY-INT-029, 030)
// ─────────────────────────────────────────────────────────────────────────────

describe('Update photo', () => {
  it('JOURNEY-INT-029 — PATCH /api/journeys/photos/:id updates caption and sort_order', async () => {
    const { user } = await makeUser(orm);
    const journey = await makeJourney(orm, user.id);
    const entry = await makeJourneyEntry(orm, journey.id, user.id, { entry_date: '2026-04-01' });

    // Add a provider photo first
    const photoRes = await request(app)
      .post(`/api/journeys/entries/${entry.id}/provider-photos`)
      .set('Cookie', authCookie(user.id))
      .send({ provider: 'immich', asset_id: 'update-test-asset' });

    const res = await request(app)
      .patch(`/api/journeys/photos/${photoRes.body.id}`)
      .set('Cookie', authCookie(user.id))
      .send({ caption: 'Updated caption', sort_order: 5 });

    expect(res.status).toBe(200);
    expect(res.body.caption).toBe('Updated caption');
    expect(res.body.sort_order).toBe(5);
  });

  it('JOURNEY-INT-030 — PATCH /api/journeys/photos/:id returns 404 for non-existent photo', async () => {
    const { user } = await makeUser(orm);

    const res = await request(app)
      .patch('/api/journeys/photos/99999')
      .set('Cookie', authCookie(user.id))
      .send({ caption: 'No photo here' });

    expect(res.status).toBe(404);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// Delete photo via route (JOURNEY-INT-031, 032)
// ─────────────────────────────────────────────────────────────────────────────

describe('Delete photo (route)', () => {
  it('JOURNEY-INT-031 — DELETE /api/journeys/photos/:id deletes photo', async () => {
    const { user } = await makeUser(orm);
    const journey = await makeJourney(orm, user.id);
    const entry = await makeJourneyEntry(orm, journey.id, user.id, { entry_date: '2026-04-01' });

    const photoRes = await request(app)
      .post(`/api/journeys/entries/${entry.id}/provider-photos`)
      .set('Cookie', authCookie(user.id))
      .send({ provider: 'immich', asset_id: 'del-test-asset' });

    const res = await request(app)
      .delete(`/api/journeys/photos/${photoRes.body.id}`)
      .set('Cookie', authCookie(user.id));

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
  });

  it('JOURNEY-INT-032 — DELETE /api/journeys/photos/:id returns 404 for non-existent', async () => {
    const { user } = await makeUser(orm);

    const res = await request(app).delete('/api/journeys/photos/99999').set('Cookie', authCookie(user.id));

    expect(res.status).toBe(404);
  });

  it('JOURNEY-INT-031b — DELETE /api/journeys/:id/gallery/:photoId deletes the photo and tells the journey', async () => {
    const { user: owner } = await makeUser(orm);
    const { user: editor } = await makeUser(orm);
    const journey = await makeJourney(orm, owner.id);
    await addJourneyContributor(orm, journey.id, editor.id, 'editor');
    const added = await request(app)
      .post(`/api/journeys/${journey.id}/gallery/provider-photos`)
      .set('Cookie', authCookie(owner.id))
      .send({ provider: 'immich', asset_id: 'gallery-del' });
    const photoId = (added.body as { id: number }).id;
    const spies = spyOnRealtime(nestApp);
    try {
      const res = await request(app)
        .delete(`/api/journeys/${journey.id}/gallery/${photoId}`)
        .set('Cookie', authCookie(editor.id))
        .set('X-Socket-Id', 'sock-1');

      expect(res.status).toBe(204);
      expect(await findRow(orm, JourneyPhotos, { id: photoId })).toBeNull();
      const told = spies.broadcastToUser.mock.calls.map(([to, msg, sid]) => [to, (msg as { type: string }).type, sid]);
      expect(told.sort((a, b) => Number(a[0]) - Number(b[0]))).toEqual(
        [owner.id, editor.id].sort((a, b) => a - b).map((id) => [id, 'journey:updated', 'sock-1']),
      );
    } finally {
      vi.restoreAllMocks();
    }
  });

  it('JOURNEY-INT-031c — DELETE /api/journeys/:id/gallery/:photoId refuses a photo of another journey with 404', async () => {
    const { user } = await makeUser(orm);
    const journey = await makeJourney(orm, user.id);
    const other = await makeJourney(orm, user.id);
    const added = await request(app)
      .post(`/api/journeys/${other.id}/gallery/provider-photos`)
      .set('Cookie', authCookie(user.id))
      .send({ provider: 'immich', asset_id: 'elsewhere' });
    const photoId = (added.body as { id: number }).id;

    const res = await request(app)
      .delete(`/api/journeys/${journey.id}/gallery/${photoId}`)
      .set('Cookie', authCookie(user.id));

    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: 'Photo not found or not allowed' });
    expect(await findRow(orm, JourneyPhotos, { id: photoId })).not.toBeNull();
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// Journey entries sub-routes (JOURNEY-INT-033, 034)
// ─────────────────────────────────────────────────────────────────────────────

describe('Journey entries sub-routes', () => {
  it('JOURNEY-INT-033 — GET /api/journeys/:id/entries returns entries list', async () => {
    const { user } = await makeUser(orm);
    const journey = await makeJourney(orm, user.id);
    await makeJourneyEntry(orm, journey.id, user.id, { title: 'Day 1', entry_date: '2026-04-01' });
    await makeJourneyEntry(orm, journey.id, user.id, { title: 'Day 2', entry_date: '2026-04-02' });

    const res = await request(app).get(`/api/journeys/${journey.id}/entries`).set('Cookie', authCookie(user.id));

    expect(res.status).toBe(200);
    expect(res.body.entries).toHaveLength(2);
  });

  it('JOURNEY-INT-034 — GET /api/journeys/:id/entries returns 404 for inaccessible journey', async () => {
    const { user: owner } = await makeUser(orm);
    const { user: outsider } = await makeUser(orm);
    const journey = await makeJourney(orm, owner.id);

    const res = await request(app).get(`/api/journeys/${journey.id}/entries`).set('Cookie', authCookie(outsider.id));

    expect(res.status).toBe(404);
  });

  it('JOURNEY-INT-035 — POST /api/journeys/:id/entries returns 400 without entry_date', async () => {
    const { user } = await makeUser(orm);
    const journey = await makeJourney(orm, user.id);

    const res = await request(app)
      .post(`/api/journeys/${journey.id}/entries`)
      .set('Cookie', authCookie(user.id))
      .send({ title: 'Missing date' });

    expect(res.status).toBe(400);
    expect(res.body.error).toBe('entry_date is required');
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// Update entry edge cases (JOURNEY-INT-036, 037)
// ─────────────────────────────────────────────────────────────────────────────

describe('Update entry edge cases', () => {
  it('JOURNEY-INT-036 — PATCH /api/journeys/entries/:id returns 404 for non-existent entry', async () => {
    const { user } = await makeUser(orm);

    const res = await request(app)
      .patch('/api/journeys/entries/99999')
      .set('Cookie', authCookie(user.id))
      .send({ title: 'Does not exist' });

    expect(res.status).toBe(404);
  });

  it('JOURNEY-INT-037 — DELETE /api/journeys/entries/:id returns 404 for non-existent entry', async () => {
    const { user } = await makeUser(orm);

    const res = await request(app).delete('/api/journeys/entries/99999').set('Cookie', authCookie(user.id));

    expect(res.status).toBe(404);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// Trip link validation (JOURNEY-INT-038, 039)
// ─────────────────────────────────────────────────────────────────────────────

describe('Trip link validation', () => {
  it('JOURNEY-INT-038 — POST /api/journeys/:id/trips returns 400 without trip_id', async () => {
    const { user } = await makeUser(orm);
    const journey = await makeJourney(orm, user.id);

    const res = await request(app)
      .post(`/api/journeys/${journey.id}/trips`)
      .set('Cookie', authCookie(user.id))
      .send({});

    expect(res.status).toBe(400);
    expect(res.body.error).toBe('trip_id required');
  });

  it('JOURNEY-INT-039 — DELETE /api/journeys/:id/trips/:tripId returns 403 for non-owner', async () => {
    const { user: owner } = await makeUser(orm);
    const { user: editor } = await makeUser(orm);
    const journey = await makeJourney(orm, owner.id);
    await addJourneyContributor(orm, journey.id, editor.id, 'editor');
    const trip = await makeTrip(orm, owner.id, {
      title: 'Link Trip',
      start_date: '2026-06-01',
      end_date: '2026-06-03',
    });

    await request(app)
      .post(`/api/journeys/${journey.id}/trips`)
      .set('Cookie', authCookie(owner.id))
      .send({ trip_id: trip.id });

    const res = await request(app)
      .delete(`/api/journeys/${journey.id}/trips/${trip.id}`)
      .set('Cookie', authCookie(editor.id));

    expect(res.status).toBe(403);
  });

  it('POST /api/journeys/:id/trips returns 403 for a viewer and links nothing', async () => {
    const { user: owner } = await makeUser(orm);
    const { user: viewer } = await makeUser(orm);
    const journey = await makeJourney(orm, owner.id);
    await addJourneyContributor(orm, journey.id, viewer.id, 'viewer');
    const trip = await makeTrip(orm, viewer.id, {
      title: 'Viewer Trip',
      start_date: '2026-06-01',
      end_date: '2026-06-03',
    });

    const res = await request(app)
      .post(`/api/journeys/${journey.id}/trips`)
      .set('Cookie', authCookie(viewer.id))
      .send({ trip_id: trip.id });

    expect(res.status).toBe(403);
    const detail = await request(app).get(`/api/journeys/${journey.id}`).set('Cookie', authCookie(owner.id));
    expect(detail.body.trips).toHaveLength(0);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// Contributor routes (JOURNEY-INT-040, 041, 042)
// ─────────────────────────────────────────────────────────────────────────────

describe('Contributor roles', () => {
  it('JOURNEY-INT-040a — the owner role is refused on add and on update, and the owner keeps the journey', async () => {
    const { user: owner } = await makeUser(orm);
    const { user: guest } = await makeUser(orm);
    const journey = await makeJourney(orm, owner.id);
    await addJourneyContributor(orm, journey.id, guest.id, 'viewer');

    const add = await request(app)
      .post(`/api/journeys/${journey.id}/contributors`)
      .set('Cookie', authCookie(owner.id))
      .send({ user_id: guest.id, role: 'owner' });
    const update = await request(app)
      .patch(`/api/journeys/${journey.id}/contributors/${guest.id}`)
      .set('Cookie', authCookie(owner.id))
      .send({ role: 'owner' });
    const demote = await request(app)
      .patch(`/api/journeys/${journey.id}/contributors/${owner.id}`)
      .set('Cookie', authCookie(owner.id))
      .send({ role: 'viewer' });

    expect([add.status, update.status, demote.status]).toEqual([400, 400, 403]);
    const guestRow = await findRow(orm, JourneyContributors, { journey: journey.id, user: guest.id });
    expect(guestRow).toMatchObject({ role: 'viewer' });
    const ownerRow = await findRow(orm, JourneyContributors, { journey: journey.id, user: owner.id });
    expect(ownerRow).toMatchObject({ role: 'owner' });
  });
});

describe('Contributor route validation', () => {
  it('JOURNEY-INT-040 — POST /api/journeys/:id/contributors returns 400 without user_id', async () => {
    const { user } = await makeUser(orm);
    const journey = await makeJourney(orm, user.id);

    const res = await request(app)
      .post(`/api/journeys/${journey.id}/contributors`)
      .set('Cookie', authCookie(user.id))
      .send({ role: 'editor' });

    expect(res.status).toBe(400);
    expect(res.body.error).toBe('user_id required');
  });

  it('JOURNEY-INT-041 — PATCH /api/journeys/:id/contributors/:userId updates role', async () => {
    const { user: owner } = await makeUser(orm);
    const { user: contrib } = await makeUser(orm);
    const journey = await makeJourney(orm, owner.id);
    await addJourneyContributor(orm, journey.id, contrib.id, 'viewer');

    const res = await request(app)
      .patch(`/api/journeys/${journey.id}/contributors/${contrib.id}`)
      .set('Cookie', authCookie(owner.id))
      .send({ role: 'editor' });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
  });

  it('JOURNEY-INT-042 — PATCH /api/journeys/:id/contributors/:userId returns 403 for non-owner', async () => {
    const { user: owner } = await makeUser(orm);
    const { user: editor } = await makeUser(orm);
    const { user: target } = await makeUser(orm);
    const journey = await makeJourney(orm, owner.id);
    await addJourneyContributor(orm, journey.id, editor.id, 'editor');
    await addJourneyContributor(orm, journey.id, target.id, 'viewer');

    const res = await request(app)
      .patch(`/api/journeys/${journey.id}/contributors/${target.id}`)
      .set('Cookie', authCookie(editor.id))
      .send({ role: 'editor' });

    expect(res.status).toBe(403);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// Share link with update (JOURNEY-INT-043, 044)
// ─────────────────────────────────────────────────────────────────────────────

describe('Share link update', () => {
  it('JOURNEY-INT-043 — POST /api/journeys/:id/share-link updates existing share link permissions', async () => {
    const { user } = await makeUser(orm);
    const journey = await makeJourney(orm, user.id);

    // Create initial share link
    const create = await request(app)
      .post(`/api/journeys/${journey.id}/share-link`)
      .set('Cookie', authCookie(user.id))
      .send({ share_timeline: true, share_gallery: true, share_map: true });

    expect(create.body.created).toBe(true);

    // Update permissions (same endpoint creates or updates)
    const update = await request(app)
      .post(`/api/journeys/${journey.id}/share-link`)
      .set('Cookie', authCookie(user.id))
      .send({ share_timeline: true, share_gallery: false, share_map: false });

    expect(update.status).toBe(200);
    expect(update.body.token).toBe(create.body.token);
    expect(update.body.created).toBe(false);

    // Verify updated permissions
    const get = await request(app).get(`/api/journeys/${journey.id}/share-link`).set('Cookie', authCookie(user.id));
    expect(get.body.link.share_timeline).toBe(true);
    expect(get.body.link.share_gallery).toBe(false);
    expect(get.body.link.share_map).toBe(false);
  });

  it('JOURNEY-INT-044 — journey PATCH /:id can update status', async () => {
    const { user } = await makeUser(orm);
    const journey = await makeJourney(orm, user.id);

    const res = await request(app)
      .patch(`/api/journeys/${journey.id}`)
      .set('Cookie', authCookie(user.id))
      .send({ status: 'archived' });

    expect(res.status).toBe(200);
    expect(res.body.status).toBe('archived');
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// ─────────────────────────────────────────────────────────────────────────────
// Provider photos passphrase (JOURNEY-INT-046, 047)
// ─────────────────────────────────────────────────────────────────────────────

describe('Provider photos — passphrase persistence', () => {
  it('JOURNEY-INT-046 — single mode with passphrase persists encrypted passphrase on trek_photos', async () => {
    const { user } = await makeUser(orm);
    const journey = await makeJourney(orm, user.id);
    const entry = await makeJourneyEntry(orm, journey.id, user.id, { entry_date: '2026-04-01' });

    const res = await request(app)
      .post(`/api/journeys/entries/${entry.id}/provider-photos`)
      .set('Cookie', authCookie(user.id))
      .send({ provider: 'synologyphotos', asset_id: 'shared-asset-1', passphrase: 'pp-test' });

    expect(res.status).toBe(201);

    const row = await findRow(orm, TrekPhotos, {
      provider: 'synologyphotos',
      asset_id: 'shared-asset-1',
      owner: user.id,
    });
    expect(row?.passphrase).not.toBeNull();
    expect(typeof row?.passphrase).toBe('string');
  });

  it('JOURNEY-INT-047 — batch mode with passphrase persists encrypted passphrase on all trek_photos rows', async () => {
    const { user } = await makeUser(orm);
    const journey = await makeJourney(orm, user.id);
    const entry = await makeJourneyEntry(orm, journey.id, user.id, { entry_date: '2026-04-02' });

    const res = await request(app)
      .post(`/api/journeys/entries/${entry.id}/provider-photos`)
      .set('Cookie', authCookie(user.id))
      .send({ provider: 'synologyphotos', asset_ids: ['batch-asset-1', 'batch-asset-2'], passphrase: 'pp-batch' });

    expect(res.status).toBe(201);
    expect(res.body.added).toBe(2);

    for (const assetId of ['batch-asset-1', 'batch-asset-2']) {
      const row = await findRow(orm, TrekPhotos, { provider: 'synologyphotos', asset_id: assetId, owner: user.id });
      expect(row?.passphrase).not.toBeNull();
    }
  });
});

// Photo upload without files (JOURNEY-INT-045)
// ─────────────────────────────────────────────────────────────────────────────

describe('Photo upload validation', () => {
  it('JOURNEY-INT-045 — POST /api/journeys/entries/:id/photos returns 400 without files', async () => {
    const { user } = await makeUser(orm);
    const journey = await makeJourney(orm, user.id);
    const entry = await makeJourneyEntry(orm, journey.id, user.id, { entry_date: '2026-04-01' });

    const res = await request(app).post(`/api/journeys/entries/${entry.id}/photos`).set('Cookie', authCookie(user.id));

    expect(res.status).toBe(400);
    expect(res.body.error).toBe('No files uploaded');
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// Upload parity (JOURNEY-P01…P09) — entry photos, gallery photos, video+poster,
// journey cover. Written BEFORE the storage-upload swap to pin behavior.
// ─────────────────────────────────────────────────────────────────────────────

describe('Journey upload parity', () => {
  const fsMod = require('fs') as typeof import('fs');
  const pathMod = require('path') as typeof import('path');
  const FIXTURE_IMG = pathMod.join(__dirname, '../fixtures/small-image.jpg');
  const journeyDir = pathMod.join(__dirname, '../../uploads/journey');

  // Only what these tests store is removed: other suites share uploads/ and may run beside them.
  let stored: StoredObjects;
  beforeAll(() => {
    stored = trackStoredObjects(nestApp.get(StorageService));
  });
  afterAll(async () => {
    await stored.cleanup();
  });

  /**
   * The objects stored since `since` that still exist. Counting the files in
   * uploads/journey would also count what a suite beside this one writes there.
   */
  async function stillStored(since: number): Promise<string[]> {
    const storage = nestApp.get(StorageService);
    const objects = stored.stored.slice(since);
    const exists = await Promise.all(objects.map(({ category, name }) => storage.exists(category, name)));
    return objects.filter((_, i) => exists[i]).map(({ name }) => name);
  }

  it('JOURNEY-P01 — entry photo upload stores journey/<uuid> with a lowercased extension', async () => {
    const { user } = await makeUser(orm);
    const journey = await makeJourney(orm, user.id);
    const entry = await makeJourneyEntry(orm, journey.id, user.id, { entry_date: '2026-04-01' });

    const res = await request(app)
      .post(`/api/journeys/entries/${entry.id}/photos`)
      .set('Cookie', authCookie(user.id))
      .use(withSameOrigin)
      .attach('photos', FIXTURE_IMG, 'PHOTO.JPG');
    expect(res.status).toBe(201);
    expect(res.body.photos).toHaveLength(1);
    expect(res.body.photos[0].file_path).toMatch(/^journey\/[0-9a-f-]{36}\.jpg$/);
    const diskName = res.body.photos[0].file_path.replace(/^journey\//, '');
    expect(fsMod.existsSync(pathMod.join(journeyDir, diskName))).toBe(true);
  });

  it('JOURNEY-P02 — extensionless originalname falls back to .jpg (wildcard allowlist)', async () => {
    const { user } = await makeUser(orm);
    const journey = await makeJourney(orm, user.id);
    const entry = await makeJourneyEntry(orm, journey.id, user.id, { entry_date: '2026-04-01' });
    // The admin allowlist rejects the empty extension before the filename
    // fallback can run; the wildcard makes the fallback reachable so it is
    // actually pinned here.
    await setAppSetting(orm, 'allowed_file_types', '*');

    const res = await request(app)
      .post(`/api/journeys/entries/${entry.id}/photos`)
      .set('Cookie', authCookie(user.id))
      .use(withSameOrigin)
      .attach('photos', fsMod.readFileSync(FIXTURE_IMG), { filename: 'noext', contentType: 'image/jpeg' });
    expect(res.status).toBe(201);
    expect(res.body.photos[0].file_path).toMatch(/^journey\/[0-9a-f-]{36}\.jpg$/);
  });

  it('JOURNEY-P03 — non-image entry upload is rejected 400', async () => {
    const { user } = await makeUser(orm);
    const journey = await makeJourney(orm, user.id);
    const entry = await makeJourneyEntry(orm, journey.id, user.id, { entry_date: '2026-04-01' });

    const res = await request(app)
      .post(`/api/journeys/entries/${entry.id}/photos`)
      .set('Cookie', authCookie(user.id))
      .use(withSameOrigin)
      .attach('photos', Buffer.from('plain text'), { filename: 'doc.txt', contentType: 'text/plain' });
    expect(res.status).toBe(400);
    expect(res.body.error).toBe('Only image files are allowed');
  });

  it('JOURNEY-P04 — gallery photo upload stores journey/<uuid> paths', async () => {
    const { user } = await makeUser(orm);
    const journey = await makeJourney(orm, user.id);

    const res = await request(app)
      .post(`/api/journeys/${journey.id}/gallery/photos`)
      .set('Cookie', authCookie(user.id))
      .use(withSameOrigin)
      .attach('photos', FIXTURE_IMG);
    expect(res.status).toBe(201);
    expect(res.body.photos.length).toBeGreaterThan(0);
  });

  it('JOURNEY-P05 — non-contributor gallery upload is 403 and the bytes are taken back off disk', async () => {
    const { user: owner } = await makeUser(orm);
    const { user: other } = await makeUser(orm);
    const journey = await makeJourney(orm, owner.id);

    const since = stored.stored.length;
    const res = await request(app)
      .post(`/api/journeys/${journey.id}/gallery/photos`)
      .set('Cookie', authCookie(other.id))
      .use(withSameOrigin)
      .attach('photos', FIXTURE_IMG);
    expect(res.status).toBe(403);
    expect(res.body.error).toBe('Not allowed');
    // The commit runs before the permission answer is known, so the refusal has
    // to delete the object again. Nothing sweeps orphans.
    expect(stored.stored.length).toBeGreaterThan(since);
    expect(await stillStored(since)).toEqual([]);
  });

  it('JOURNEY-P06 — video+poster upload: poster is ALWAYS stored as .jpg (stored-XSS pin)', async () => {
    const { user } = await makeUser(orm);
    const journey = await makeJourney(orm, user.id);

    const res = await request(app)
      .post(`/api/journeys/${journey.id}/gallery/video`)
      .set('Cookie', authCookie(user.id))
      .use(withSameOrigin)
      .attach('video', Buffer.from('fake video bytes'), { filename: 'clip.MP4', contentType: 'video/mp4' })
      .attach('poster', fsMod.readFileSync(FIXTURE_IMG), { filename: 'poster.png', contentType: 'image/png' });
    expect(res.status).toBe(201);
    expect(res.body.photos).toHaveLength(1);
    expect(res.body.photos[0].file_path).toMatch(/^journey\/[0-9a-f-]{36}\.mp4$/);
    expect(res.body.photos[0].thumbnail_path).toMatch(/^journey\/[0-9a-f-]{36}\.jpg$/);
  });

  it('JOURNEY-P07 — poster-only video upload is 400 with no files left anywhere', async () => {
    const { user } = await makeUser(orm);
    const journey = await makeJourney(orm, user.id);

    const since = stored.stored.length;
    const res = await request(app)
      .post(`/api/journeys/${journey.id}/gallery/video`)
      .set('Cookie', authCookie(user.id))
      .use(withSameOrigin)
      .attach('poster', fsMod.readFileSync(FIXTURE_IMG), { filename: 'poster.png', contentType: 'image/png' });
    expect(res.status).toBe(400);
    expect(res.body.error).toBe('No video uploaded');
    expect(await stillStored(since)).toEqual([]);
  });

  it('JOURNEY-P08 — non-contributor video upload is 403 and BOTH files are removed', async () => {
    const { user: owner } = await makeUser(orm);
    const { user: other } = await makeUser(orm);
    const journey = await makeJourney(orm, owner.id);

    const since = stored.stored.length;
    const res = await request(app)
      .post(`/api/journeys/${journey.id}/gallery/video`)
      .set('Cookie', authCookie(other.id))
      .use(withSameOrigin)
      .attach('video', Buffer.from('fake video bytes'), { filename: 'clip.mp4', contentType: 'video/mp4' })
      .attach('poster', fsMod.readFileSync(FIXTURE_IMG), { filename: 'poster.png', contentType: 'image/png' });
    expect(res.status).toBe(403);
    expect(res.body.error).toBe('Not allowed');
    // The bytes were written before the refusal, and are gone again.
    expect(stored.stored.length).toBeGreaterThan(since);
    expect(await stillStored(since)).toEqual([]);
  });

  it('JOURNEY-P09 — cover upload stores journey/<uuid> into cover_image', async () => {
    const { user } = await makeUser(orm);
    const journey = await makeJourney(orm, user.id);

    const res = await request(app)
      .post(`/api/journeys/${journey.id}/cover`)
      .set('Cookie', authCookie(user.id))
      .use(withSameOrigin)
      .attach('cover', FIXTURE_IMG);
    expect(res.status).toBe(200);
    expect(res.body.cover_image).toMatch(/^journey\/[0-9a-f-]{36}\.jpg$/);
    const diskName = res.body.cover_image.replace(/^journey\//, '');
    expect(fsMod.existsSync(pathMod.join(journeyDir, diskName))).toBe(true);
  });

  describe('capture metadata read from the uploaded file (#2512)', () => {
    // A server whose zone is neither UTC nor the photographer's: the setup the
    // report came from, and the only one where a stamp read in the wrong zone shows.
    let prevTz: string | undefined;
    beforeEach(() => {
      prevTz = process.env.TZ;
      process.env.TZ = 'America/Chicago';
    });
    afterEach(() => {
      if (prevTz === undefined) delete process.env.TZ;
      else process.env.TZ = prevTz;
    });

    const phonePhoto = () =>
      jpegWithExif({
        DateTimeOriginal: '2026:05:30 15:52:19',
        CreateDate: '2026:05:30 15:52:19',
        OffsetTime: '+02:00',
        OffsetTimeOriginal: '+02:00',
        OffsetTimeDigitized: '+02:00',
        gps: { lat: 49.274523, lng: -0.703421 },
      });

    type CaptureRow = { taken_at: string | null; lat: number | null; lng: number | null };
    // The backfill runs detached after the response, so wait for it to land.
    async function captureOf(filePath: string): Promise<CaptureRow> {
      let row: CaptureRow | undefined;
      await vi.waitFor(async () => {
        const photo = await findRow(orm, TrekPhotos, { file_path: filePath });
        row = photo ? { taken_at: photo.taken_at ?? null, lat: photo.lat ?? null, lng: photo.lng ?? null } : undefined;
        expect(row?.taken_at).toBeTruthy();
      });
      return row!;
    }

    it('JOURNEY-P10: an entry photo stores the instant from DateTimeOriginal plus its offset, and its GPS', async () => {
      const { user } = await makeUser(orm);
      const journey = await makeJourney(orm, user.id);
      const entry = await makeJourneyEntry(orm, journey.id, user.id, { entry_date: '2026-05-30' });

      const res = await request(app)
        .post(`/api/journeys/entries/${entry.id}/photos`)
        .set('Cookie', authCookie(user.id))
        .use(withSameOrigin)
        .attach('photos', phonePhoto(), { filename: 'PXL_20260530_135219.jpg', contentType: 'image/jpeg' });
      expect(res.status).toBe(201);

      const row = await captureOf(res.body.photos[0].file_path);
      // Not 2026-05-30T20:52:19.000Z, which is the stamp read as Chicago time.
      expect(row.taken_at).toBe('2026-05-30T13:52:19.000Z');
      expect(row.lat).toBeCloseTo(49.274523, 5);
      expect(row.lng).toBeCloseTo(-0.703421, 5);
    });

    it('JOURNEY-P11: a gallery photo gets the same', async () => {
      const { user } = await makeUser(orm);
      const journey = await makeJourney(orm, user.id);

      const res = await request(app)
        .post(`/api/journeys/${journey.id}/gallery/photos`)
        .set('Cookie', authCookie(user.id))
        .use(withSameOrigin)
        .attach('photos', phonePhoto(), { filename: 'PXL_20260530_135219.jpg', contentType: 'image/jpeg' });
      expect(res.status).toBe(201);

      const row = await captureOf(res.body.photos[0].file_path);
      expect(row.taken_at).toBe('2026-05-30T13:52:19.000Z');
      expect(row.lat).toBeCloseTo(49.274523, 5);
      expect(row.lng).toBeCloseTo(-0.703421, 5);
    });

    it('JOURNEY-P12: zeros in the GPS block, as a receiver without a fix writes them, put no pin at 0,0', async () => {
      const { user } = await makeUser(orm);
      const journey = await makeJourney(orm, user.id);

      const res = await request(app)
        .post(`/api/journeys/${journey.id}/gallery/photos`)
        .set('Cookie', authCookie(user.id))
        .use(withSameOrigin)
        .attach(
          'photos',
          jpegWithExif({
            DateTimeOriginal: '2026:05:30 15:52:19',
            OffsetTimeOriginal: '+02:00',
            gps: { lat: 0, lng: 0 },
          }),
          { filename: 'nofix.jpg', contentType: 'image/jpeg' },
        );
      expect(res.status).toBe(201);

      const row = await captureOf(res.body.photos[0].file_path);
      expect(row).toEqual({ taken_at: '2026-05-30T13:52:19.000Z', lat: null, lng: null });
    });

    it('JOURNEY-P13: a converted HEIC without EXIF keeps the capture the client read from it (#3120)', async () => {
      const { user } = await makeUser(orm);
      const journey = await makeJourney(orm, user.id);

      const res = await request(app)
        .post(`/api/journeys/${journey.id}/gallery/photos`)
        .set('Cookie', authCookie(user.id))
        .use(withSameOrigin)
        .field('taken_at', '2026-05-30T13:52:19.000Z')
        .field('lat', '64.1466000')
        .field('lng', '-21.9426000')
        .attach('photos', jpegWithExif({}), { filename: 'IMG_0042.jpg', contentType: 'image/jpeg' });
      expect(res.status).toBe(201);

      const row = await captureOf(res.body.photos[0].file_path);
      expect(row.taken_at).toBe('2026-05-30T13:52:19.000Z');
      expect(row.lat).toBeCloseTo(64.1466, 5);
      expect(row.lng).toBeCloseTo(-21.9426, 5);
    });

    it("JOURNEY-P14: an entry photo's own EXIF time wins over the hint, which only adds the place it lacks", async () => {
      const { user } = await makeUser(orm);
      const journey = await makeJourney(orm, user.id);
      const entry = await makeJourneyEntry(orm, journey.id, user.id, { entry_date: '2026-05-30' });

      const res = await request(app)
        .post(`/api/journeys/entries/${entry.id}/photos`)
        .set('Cookie', authCookie(user.id))
        .use(withSameOrigin)
        .field('taken_at', '2020-01-01T00:00:00.000Z')
        .field('lat', '64.1466000')
        .field('lng', '-21.9426000')
        .attach('photos', jpegWithExif({ DateTimeOriginal: '2026:05:30 15:52:19', OffsetTimeOriginal: '+02:00' }), {
          filename: 'IMG_0043.jpg',
          contentType: 'image/jpeg',
        });
      expect(res.status).toBe(201);

      const row = await captureOf(res.body.photos[0].file_path);
      expect(row.taken_at).toBe('2026-05-30T13:52:19.000Z');
      expect(row.lat).toBeCloseTo(64.1466, 5);
      expect(row.lng).toBeCloseTo(-21.9426, 5);
    });

    it('JOURNEY-P15: a hint that is no real time or place is dropped, and the upload still goes through', async () => {
      const { user } = await makeUser(orm);
      const journey = await makeJourney(orm, user.id);

      const res = await request(app)
        .post(`/api/journeys/${journey.id}/gallery/photos`)
        .set('Cookie', authCookie(user.id))
        .use(withSameOrigin)
        .field('taken_at', 'yesterday')
        .field('lat', '0')
        .field('lng', '0')
        .attach('photos', jpegWithExif({}), { filename: 'IMG_0044.jpg', contentType: 'image/jpeg' });
      expect(res.status).toBe(201);

      // The backfill runs detached; give it the time it took the cases above.
      await new Promise((resolve) => setTimeout(resolve, 200));
      const photo = await findRow(orm, TrekPhotos, { file_path: res.body.photos[0].file_path });
      expect({ taken_at: photo?.taken_at ?? null, lat: photo?.lat ?? null, lng: photo?.lng ?? null }).toEqual({
        taken_at: null,
        lat: null,
        lng: null,
      });
    });
  });
});
