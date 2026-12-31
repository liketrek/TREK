/**
 * Writes the app sends again after the server went down between a change and its
 * answer (ONCE-001 to ONCE-010): the routes marked `@ChangesOnce()`.
 *
 * Something that throws on the way to the answer, the broadcast as a rule, stands
 * in for that moment. The change has committed and no answer is stored, which is
 * all a server killed there leaves behind. The note then gets the name of another
 * boot, because this one goes on.
 */
import { buildApp } from '../../src/bootstrap';
import { BudgetItems } from '../../src/db/entities/BudgetItems.entity';
import { BudgetSettlements } from '../../src/db/entities/BudgetSettlements.entity';
import { DayAccommodations } from '../../src/db/entities/DayAccommodations.entity';
import { DayAssignments } from '../../src/db/entities/DayAssignments.entity';
import { DayNotes } from '../../src/db/entities/DayNotes.entity';
import { IdempotencyKeys } from '../../src/db/entities/IdempotencyKeys.entity';
import { PackingItems } from '../../src/db/entities/PackingItems.entity';
import { PlaceFieldOrigin } from '../../src/db/entities/PlaceFieldOrigin.entity';
import { Places } from '../../src/db/entities/Places.entity';
import { Reservations } from '../../src/db/entities/Reservations.entity';
import { TodoItems } from '../../src/db/entities/TodoItems.entity';
import { Tours } from '../../src/db/entities/Tours.entity';
import { TripFiles } from '../../src/db/entities/TripFiles.entity';
import { CHANGE_NOTED } from '../../src/db/repositories/IdempotencyKeys.repository';
import { BudgetService } from '../../src/nest/budget/budget.service';
import { changesOnce } from '../../src/nest/common/changes-once';
import { invalidatePermissionsCache } from '../../src/nest/permissions/permissions-cache';
import { broadcast, joinRoom, type TrekWebSocket } from '../../src/nest/realtime/ws-state';
import { TourPaddleCheckService } from '../../src/nest/tours/tour-paddle-check.service';
import { authCookie } from '../helpers/auth';
import type { FactoryOrm } from '../helpers/factories/context';
import { makeTripFile } from '../helpers/factories/files';
import { makePlace } from '../helpers/factories/places';
import { makeReservation } from '../helpers/factories/reservations';
import { createRow, findRows, updateRows } from '../helpers/factories/rows';
import { addTripMember, makeTrip, readTripDays } from '../helpers/factories/trips';
import { makeUser } from '../helpers/factories/users';
import { spyOnRealtime, type RealtimeSpies } from '../helpers/fake-realtime';
import { resetDatabase } from '../helpers/reset-database';
import { resetRateLimits } from '../helpers/test-db';
import { MikroORM } from '@mikro-orm/core';
import { RequestMethod, type INestApplication } from '@nestjs/common';
import { METHOD_METADATA, PATH_METADATA } from '@nestjs/common/constants';
import { ModulesContainer } from '@nestjs/core';

import type { Application } from 'express';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

let nestApp: INestApplication;
let app: Application;
let orm: FactoryOrm;
let realtime: RealtimeSpies;

beforeAll(async () => {
  nestApp = await buildApp();
  app = nestApp.getHttpAdapter().getInstance();
  orm = nestApp.get(MikroORM);
  realtime = spyOnRealtime(nestApp);
});

beforeEach(async () => {
  await resetDatabase(orm);
  await resetRateLimits(nestApp);
  await invalidatePermissionsCache();
  realtime.broadcast.mockReset().mockImplementation((...args) => broadcast(...args));
});

afterAll(async () => {
  await nestApp.close();
});

/** The version an edit is based on, old enough that saving the edit moves it. */
const BASE = '2026-01-01 00:00:00';

interface Scene {
  userId: number;
  friendId: number;
  tripId: number;
  days: number[];
  placeId: number;
}

async function makeScene(): Promise<Scene> {
  const [{ user }, { user: friend }] = [await makeUser(orm), await makeUser(orm)];
  const trip = await makeTrip(orm, user.id, { start_date: '2026-10-01', end_date: '2026-10-03' });
  await addTripMember(orm, trip.id, friend.id);
  const place = await makePlace(orm, trip.id, { name: 'Ryokan Sawanoya', updated_at: BASE });
  const days = (await readTripDays(orm, trip.id)).map((day) => day.id);
  return { userId: user.id, friendId: friend.id, tripId: trip.id, days, placeId: place.id };
}

/** A write as the offline queue sends it, and the rows it is about, the one the answer names first. */
interface Write {
  path: string;
  body?: object;
  base?: string;
  rows: () => Promise<{ id?: number; place_id?: number }[]>;
  /** Where the server goes down, when it is not the first broadcast. */
  goesDown?: () => void;
}

const DOWN = new Error('the server goes down');

const WRITES: Record<string, (scene: Scene) => Write | Promise<Write>> = {
  'POST /api/trips/:tripId/places': ({ tripId }) => ({
    path: `/api/trips/${tripId}/places`,
    body: { name: 'Nezu Shrine', lat: 35.72, lng: 139.76 },
    rows: () => findRows(orm, Places, { trip: tripId, name: 'Nezu Shrine' }),
  }),
  'PUT /api/trips/:tripId/places/:id': ({ tripId, placeId }) => ({
    path: `/api/trips/${tripId}/places/${placeId}`,
    body: { name: 'Sawanoya' },
    base: BASE,
    rows: () => findRows(orm, Places, { trip: tripId, name: 'Sawanoya' }),
  }),
  'POST /api/trips/:tripId/days/:dayId/assignments': ({ tripId, days, placeId }) => ({
    path: `/api/trips/${tripId}/days/${days[0]}/assignments`,
    body: { place_id: placeId },
    rows: () => findRows(orm, DayAssignments, { day: days[0] }),
  }),
  'POST /api/trips/:tripId/days/:dayId/notes': ({ tripId, days }) => ({
    path: `/api/trips/${tripId}/days/${days[0]}/notes`,
    body: { text: 'Pick up the rail pass', time: '09:00' },
    rows: () => findRows(orm, DayNotes, { trip: tripId }),
  }),
  'POST /api/trips/:tripId/packing': ({ tripId }) => ({
    path: `/api/trips/${tripId}/packing`,
    body: { name: 'Socks', quantity: 4 },
    rows: () => findRows(orm, PackingItems, { trip: tripId }),
  }),
  'PUT /api/trips/:tripId/packing/:id': async ({ tripId, userId }) => {
    const item = await createRow(orm, PackingItems, { trip: tripId, name: 'Socks', quantity: 4, owner: userId });
    await updateRows(orm, PackingItems, { id: item.id }, { updated_at: BASE });
    return {
      path: `/api/trips/${tripId}/packing/${item.id}`,
      body: { packed_quantity: 3 },
      base: BASE,
      rows: () => findRows(orm, PackingItems, { trip: tripId, packed_quantity: 3 }),
    };
  },
  'POST /api/trips/:tripId/todo': ({ tripId }) => ({
    path: `/api/trips/${tripId}/todo`,
    body: { name: 'Reserve seats', priority: 2 },
    rows: () => findRows(orm, TodoItems, { trip: tripId }),
  }),
  // A hotel with a price brings the most along: the stay, its stop on the day and the expense.
  'POST /api/trips/:tripId/reservations': ({ tripId, days, placeId }) => ({
    path: `/api/trips/${tripId}/reservations`,
    body: {
      title: 'Ryokan Sawanoya',
      type: 'hotel',
      create_accommodation: { place_id: placeId, start_day_id: days[0], end_day_id: days[1] },
      create_budget_entry: { total_price: 120, category: 'Accommodation' },
    },
    rows: async () => [
      ...(await findRows(orm, Reservations, { trip: tripId })),
      ...(await findRows(orm, DayAccommodations, { trip: tripId })),
      ...(await findRows(orm, DayAssignments, { day: { $in: days } })),
      ...(await findRows(orm, BudgetItems, { trip: tripId })),
    ],
  }),
  'POST /api/trips/:tripId/accommodations': ({ tripId, days, placeId }) => ({
    path: `/api/trips/${tripId}/accommodations`,
    body: { place_id: placeId, start_day_id: days[0], end_day_id: days[1], check_in: '15:00' },
    rows: async () => [
      ...(await findRows(orm, DayAccommodations, { trip: tripId })),
      ...(await findRows(orm, DayAssignments, { day: { $in: days } })),
      ...(await findRows(orm, Reservations, { trip: tripId })),
    ],
  }),
  'POST /api/trips/:tripId/budget': ({ tripId, userId, friendId }) => ({
    path: `/api/trips/${tripId}/budget`,
    body: { name: 'Dinner', payers: [{ user_id: userId, amount: 50 }], member_ids: [userId, friendId] },
    rows: () => findRows(orm, BudgetItems, { trip: tripId }),
  }),
  'POST /api/trips/:tripId/budget/settlements': ({ tripId, userId, friendId }) => ({
    path: `/api/trips/${tripId}/budget/settlements`,
    body: { from_user_id: friendId, to_user_id: userId, amount: 25 },
    rows: () => findRows(orm, BudgetSettlements, { trip: tripId }),
  }),
  'POST /api/trips/:tripId/tours': ({ tripId }) => ({
    path: `/api/trips/${tripId}/tours`,
    body: {
      name: 'Ridge walk',
      route_geometry: [
        [47, 11, 600],
        [47.02, 11.02, 650],
      ],
      waypoints: [
        { lat: 47, lng: 11, role: 'start', sequence: 0 },
        { lat: 47.02, lng: 11.02, role: 'end', sequence: 1 },
      ],
      max_hiking_difficulty: 3,
      duration_seconds: 3600,
    },
    rows: () => findRows(orm, Tours, { place: { trip: tripId } }),
    // A tour is answered even when the trip cannot be told about it.
    goesDown: () => vi.spyOn(nestApp.get(TourPaddleCheckService), 'forTour').mockRejectedValueOnce(DOWN),
  }),
  'PATCH /api/trips/:tripId/files/:id/star': async ({ tripId }) => {
    const file = await makeTripFile(orm, tripId);
    return {
      path: `/api/trips/${tripId}/files/${file.id}/star`,
      rows: () => findRows(orm, TripFiles, { id: file.id, starred: 1 }),
    };
  },
};

/** Sends the write under its key; the same call is the retry. */
function send(route: string, { userId }: Scene, { path, body, base }: Write) {
  const verb = route.split(' ')[0].toLowerCase() as 'post' | 'put' | 'patch';
  const call = request(app)[verb](path).set('Cookie', authCookie(userId)).set('X-Idempotency-Key', 'queued-1');
  return (base ? call.set('X-Base-Updated-At', base) : call).send(body);
}

/** A request that fails after its change was saved, with the server still up. */
async function sendAndFail(route: string, scene: Scene, write: Write): Promise<void> {
  const fails = () =>
    realtime.broadcast.mockImplementationOnce(() => {
      throw DOWN;
    });
  (write.goesDown ?? fails)();
  expect((await send(route, scene, write)).status).toBe(500);
}

/** The request the server goes down in, with its change saved. */
async function sendAndGoDown(route: string, scene: Scene, write: Write): Promise<void> {
  await sendAndFail(route, scene, write);
  const [{ response_body }] = await findRows(orm, IdempotencyKeys, { status_code: CHANGE_NOTED });
  const note = { ...(JSON.parse(response_body) as object), boot: 'the one before' };
  await updateRows(orm, IdempotencyKeys, { status_code: CHANGE_NOTED }, { response_body: JSON.stringify(note) });
}

/** Somebody who has the trip open from here on: what their app is sent, and whether it is made to read the trip again. */
function onlooker(tripId: number): { sent: object[]; readsAgain: boolean } {
  const seen = { sent: [] as object[], readsAgain: false };
  const socket = {
    readyState: 1,
    send: (frame: string) => seen.sent.push(JSON.parse(frame) as object),
    close: (code: number) => {
      socket.readyState = 2;
      seen.readsAgain = code === 1012;
    },
  };
  joinRoom(socket as unknown as TrekWebSocket, tripId);
  return seen;
}

/** An answer with every value replaced by its type. */
function shapeOf(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(shapeOf);
  if (value === null || typeof value !== 'object') return value === null ? 'null' : typeof value;
  return Object.fromEntries(Object.entries(value).map(([key, inner]) => [key, shapeOf(inner)]));
}

/** The id of the row an answer is about: `{ place: { id } }`, or a tour's place. */
function idIn(body: Record<string, { id?: number; place_id?: number }>): number | undefined {
  const [row] = Object.values(body);
  return row.id ?? row.place_id;
}

function markedRoutes(): string[] {
  const routes: string[] = [];
  for (const module of nestApp.get(ModulesContainer).values()) {
    for (const { metatype } of module.controllers.values()) {
      const methods = (metatype as { prototype?: Record<string, unknown> } | null)?.prototype ?? {};
      for (const name of Object.getOwnPropertyNames(methods)) {
        const handler = methods[name];
        if (typeof handler !== 'function' || !changesOnce(handler)) continue;
        const [controller, own] = [metatype, handler].map((at) => Reflect.getMetadata(PATH_METADATA, at) as string);
        const verb = RequestMethod[Reflect.getMetadata(METHOD_METADATA, handler) as RequestMethod];
        routes.push(`${verb} ${`/${controller}/${own}`.replace(/\/+/g, '/').replace(/\/$/, '')}`);
      }
    }
  }
  return routes;
}

describe('A write sent again after the server went down before its answer', () => {
  it.each(Object.keys(WRITES))('ONCE-001: %s changes once and answers the retry', async (route) => {
    const other = await makeScene();
    const usual = await send(route, other, await WRITES[route](other));
    expect(usual.status).toBe(route.startsWith('POST') ? 201 : 200);

    const scene = await makeScene();
    const write = await WRITES[route](scene);
    await sendAndGoDown(route, scene, write);
    const saved = await write.rows();
    expect(saved).not.toHaveLength(0);

    const watching = onlooker(scene.tripId);
    const retry = await send(route, scene, write);
    expect(retry.status).toBe(usual.status);
    expect(shapeOf(retry.body)).toEqual(shapeOf(usual.body));
    expect(await write.rows()).toEqual(saved);
    expect(idIn(retry.body)).toBe(saved[0].id ?? saved[0].place_id);
    // They have read the trip since, and all the retry could send is how things were before that.
    expect(watching).toEqual({ sent: [], readsAgain: false });

    // Answered now, so from here on it is replayed like any other.
    const replayed = await send(route, scene, write);
    expect(replayed.body).toEqual(retry.body);
    expect(await write.rows()).toEqual(saved);
  });

  it('ONCE-002: every marked route is covered above', () => {
    expect(markedRoutes().sort()).toEqual(Object.keys(WRITES).sort());
  });

  it.each(['PUT /api/trips/:tripId/places/:id', 'PUT /api/trips/:tripId/packing/:id'])(
    'ONCE-003: %s refused for its version goes through under the same key once it names none',
    async (route) => {
      const scene = await makeScene();
      const write = await WRITES[route](scene);
      const refused = await send(route, scene, { ...write, base: '2025-01-01 00:00:00' });
      expect(refused.status).toBe(409);
      expect(await findRows(orm, IdempotencyKeys)).toEqual([]);

      const kept = await send(route, scene, { ...write, base: undefined });
      expect(kept.status).toBe(200);
      expect(await write.rows()).toHaveLength(1);
    },
  );

  it.each(Object.keys(WRITES).filter((route) => route.startsWith('POST')))(
    'ONCE-005: %s does not bring back what somebody deleted before the retry',
    async (route) => {
      const other = await makeScene();
      const usual = await send(route, other, await WRITES[route](other));
      const scene = await makeScene();
      const write = await WRITES[route](scene);
      await sendAndGoDown(route, scene, write);
      const [{ id, place_id }] = await write.rows();
      // A tour is deleted as the place it is.
      const path = route.endsWith('/tours')
        ? `${write.path.replace('tours', 'places')}/${place_id}`
        : `${write.path}/${id}`;
      expect((await request(app).delete(path).set('Cookie', authCookie(scene.userId))).status).toBe(200);
      const left = await write.rows();

      const retry = async () => {
        const { status, body } = await send(route, scene, write);
        // The queue takes the first thing in the answer for the row it made, so that has to be there.
        if (status === usual.status) expect(shapeOf(body)).toEqual(shapeOf(usual.body));
        else expect(status).toBe(404);
        expect(await write.rows()).toEqual(left);
      };
      await retry();
      // Refused, it is parked, and "Try again" sends it under the same key.
      await retry();
    },
  );

  it('ONCE-006: the retry of an edit leaves alone what somebody else has made of the place since', async () => {
    const scene = await makeScene();
    const route = 'PUT /api/trips/:tripId/places/:id';
    const write = await WRITES[route](scene);
    await sendAndGoDown(route, scene, write);

    const other = onlooker(scene.tripId);
    const since = await request(app).put(write.path).set('Cookie', authCookie(scene.friendId)).send({ name: 'Ryokan' });
    expect(since.status).toBe(200);

    const retry = await send(route, scene, write);
    // Answered with its own version: that is what the next edit in the queue is based on, so that one conflicts.
    expect(retry.body.place).toMatchObject({ name: 'Sawanoya' });
    expect(other).toMatchObject({ sent: [{ type: 'place:updated', place: { name: 'Ryokan' } }], readsAgain: false });
    expect(await findRows(orm, Places, { id: scene.placeId })).toMatchObject([{ name: 'Ryokan' }]);
  });

  it.each([
    ['ONCE-007: after a restart', sendAndGoDown, false],
    ['ONCE-010: with the server still up', sendAndFail, true],
  ])('%s the others hear what a retry makes up for', async (_when, sendAndMiss, readsAgain) => {
    const scene = await makeScene();
    const booking = await makeReservation(orm, scene.tripId, { title: 'Ryokan Sawanoya' });
    const route = 'POST /api/trips/:tripId/budget';
    const write: Write = {
      path: `/api/trips/${scene.tripId}/budget`,
      body: { name: 'Ryokan', reservation_id: booking.id, total_price: 120 },
      rows: () => findRows(orm, BudgetItems, { trip: scene.tripId }),
      goesDown: () => vi.spyOn(nestApp.get(BudgetService), 'resyncReservationPrice').mockRejectedValueOnce(DOWN),
    };
    await sendAndMiss(route, scene, write);

    const other = onlooker(scene.tripId);
    expect((await send(route, scene, write)).status).toBe(201);
    expect(await write.rows()).toHaveLength(1);
    // The price of the booking. The expense itself they have read after a restart, and nobody told them of it without.
    expect(other).toMatchObject({
      sent: [{ type: 'reservation:updated', reservation: { id: booking.id } }],
      readsAgain,
    });
    const [{ metadata }] = await findRows(orm, Reservations, { id: booking.id });
    expect(JSON.parse(metadata ?? '{}')).toMatchObject({ price: '120' });
  });

  it('ONCE-008: the retry of a create does not claim the details somebody else has added since', async () => {
    const scene = await makeScene();
    const route = 'POST /api/trips/:tripId/places';
    const write = await WRITES[route](scene);
    await sendAndGoDown(route, scene, write);
    const [{ id }] = await write.rows();
    const added = { website: 'https://nezu.example', fieldOrigins: { website: 'user' } };
    await request(app).put(`${write.path}/${id}`).set('Cookie', authCookie(scene.friendId)).send(added).expect(200);

    expect((await send(route, scene, write)).status).toBe(201);
    expect(await findRows(orm, PlaceFieldOrigin, { place: id })).toMatchObject([{ field: 'website', origin: 'user' }]);
  });

  it('ONCE-009: a row too large to keep an answer with is changed once, too', async () => {
    const scene = await makeScene();
    const line = Array.from({ length: 20_000 }, (_, i) => [47 + i / 100_000, 11 + i / 100_000, 600]);
    await updateRows(orm, Places, { id: scene.placeId }, { route_geometry: JSON.stringify(line), updated_at: BASE });
    const route = 'PUT /api/trips/:tripId/places/:id';
    const write = await WRITES[route](scene);
    await sendAndGoDown(route, scene, write);
    const saved = await write.rows();

    const retry = await send(route, scene, write);
    expect(retry.status).toBe(200);
    expect(retry.body.place).toMatchObject({ id: scene.placeId, name: 'Sawanoya' });
    expect(await write.rows()).toEqual(saved);
  });

  it('ONCE-004: a request that is answered leaves only its answer under the key', async () => {
    const scene = await makeScene();
    const route = 'POST /api/trips/:tripId/todo';
    const { status, body } = await send(route, scene, await WRITES[route](scene));
    // On Postgres the answer goes out before it is stored.
    await vi.waitFor(async () => {
      const rows = await findRows(orm, IdempotencyKeys);
      expect(rows).toMatchObject([{ key: 'queued-1', status_code: status }]);
      expect(JSON.parse(rows[0].response_body)).toEqual(body);
    });
  });
});
