/**
 * The /ws heartbeat writes a visible tab's session activity from a timer, which
 * no HTTP request or socket frame wraps. Production keeps
 * `allowGlobalContext: false`, so the port the gateway writes through has to
 * bring its own request context.
 */
import { buildApp } from '../../src/bootstrap';
import { UserSessions } from '../../src/db/entities/UserSessions.entity';
import { SESSION_ACTIVITY, type SessionActivity } from '../../src/nest/realtime/session-activity.types';
import { findRow, insertRow } from '../helpers/factories/rows';
import { makeUser } from '../helpers/factories/users';
import { resetDatabase } from '../helpers/reset-database';
import { MikroORM } from '@mikro-orm/core';
import type { INestApplication } from '@nestjs/common';

import { describe, it, expect, beforeAll, afterAll } from 'vitest';

describe('ws session activity outside a request', () => {
  let app: INestApplication;
  let orm: MikroORM;

  beforeAll(async () => {
    app = await buildApp();
    orm = app.get(MikroORM);
    await resetDatabase(orm);
  });

  afterAll(async () => {
    await app.close();
  });

  it('WS-ACTIVITY-001: a heartbeat touch with no context around it writes the session', async () => {
    const { user } = await makeUser(orm);
    await insertRow(orm, UserSessions, {
      id: 'heartbeat-session',
      user: user.id,
      last_seen_at: '2026-01-01 00:00:00',
      expires_at: '2999-01-01 00:00:00',
    });

    const activity = app.get<SessionActivity>(SESSION_ACTIVITY);
    await activity.touchLastSeen('heartbeat-session', '2026-06-01 12:00:00');

    expect((await findRow(orm, UserSessions, { id: 'heartbeat-session' }))?.last_seen_at).toBe('2026-06-01 12:00:00');
  });
});
