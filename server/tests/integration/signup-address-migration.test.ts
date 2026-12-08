/**
 * `Migration20200101046680_a_signup_address_is_one_the_account_typed_in` on the
 * booted app's own database, so the Postgres lane runs it too: an account that
 * signed up before 5.0.0 and still holds its signup address is marked as having
 * typed that address in itself, while the setup account, an SSO signup, an
 * account an admin created or confirmed, and one first seen on 5.x keep 0.
 *
 * The boot already ran the migration on the empty database; the suite seeds the
 * rows an upgraded install holds and runs it again, the way the migrator would.
 */
import { buildApp } from '../../src/bootstrap';
import { AuditLog } from '../../src/db/entities/AuditLog.entity';
import { Users } from '../../src/db/entities/Users.entity';
import { Migration20200101046680_a_signup_address_is_one_the_account_typed_in } from '../../src/db/migrations/Migration20200101046680_a_signup_address_is_one_the_account_typed_in';
import type { FactoryOrm } from '../helpers/factories/context';
import { insertRow, updateRows } from '../helpers/factories/rows';
import { makeUser, readUser } from '../helpers/factories/users';
import { resetDatabase } from '../helpers/reset-database';
import { MikroORM } from '@mikro-orm/core';
import { AbstractSqlDriver } from '@mikro-orm/sql';
import type { INestApplication } from '@nestjs/common';

import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

let nestApp: INestApplication;
const orm = (): FactoryOrm => nestApp.get(MikroORM);

beforeAll(async () => {
  nestApp = await buildApp();
}, 60_000);

beforeEach(async () => {
  await resetDatabase(orm());
});

afterAll(async () => {
  await nestApp.close();
});

async function runMigration(): Promise<void> {
  const driver = nestApp.get(MikroORM).em.getDriver();
  if (!(driver instanceof AbstractSqlDriver)) throw new Error('Expected a SQL driver');
  const migration = new Migration20200101046680_a_signup_address_is_one_the_account_typed_in(
    driver,
    nestApp.get(MikroORM).config,
  );
  // up() reads now and queues its writes; the migrator runs them, so this does too.
  await migration.up();
  await migration
    .getQueries()
    .reduce<Promise<unknown>>((done, query) => done.then(() => migration.execute(query)), Promise.resolve());
}

interface Account {
  email: string;
  firstSeen?: string;
  guest?: boolean;
}

async function account({ email, firstSeen = '4.3.4', guest = false }: Account): Promise<number> {
  const { user } = await makeUser(orm(), { email, is_guest: guest ? 1 : 0 });
  await updateRows(orm(), Users, { id: user.id }, { first_seen_version: firstSeen, email_self_asserted: 0 });
  return user.id;
}

const registered = (id: number, details: string) =>
  insertRow(orm(), AuditLog, { user: id, action: 'user.register', details });
const adminCreated = (id: number, email: string) =>
  insertRow(orm(), AuditLog, {
    action: 'admin.user_create',
    resource: String(id),
    details: JSON.stringify({ email, role: 'user' }),
  });
const adminSaved = (id: number, found: string, fields: string[]) =>
  insertRow(orm(), AuditLog, {
    action: 'admin.user_update',
    resource: String(id),
    details: JSON.stringify({ targetUser: found, fields }),
  });

const flag = async (id: number) => (await readUser(orm(), id)).email_self_asserted;

describe('legacy signup address provenance', () => {
  it('SIGNUP-MIG-001: an address kept since a public signup is marked, every other origin is left alone', async () => {
    const setup = await account({ email: 'setup@corp.test' });
    await registered(setup, JSON.stringify({ username: 'setup', email: 'setup@corp.test', role: 'admin' }));
    const kept = await account({ email: 'signup@corp.test' });
    await registered(kept, JSON.stringify({ username: 'signup', email: 'Signup@Corp.test', role: 'user' }));
    const unreadable = await account({ email: 'unreadable@corp.test' });
    await registered(unreadable, 'not json');
    const recreated = await account({ email: 'recreated@corp.test' });
    await registered(recreated, JSON.stringify({ email: 'recreated@corp.test', role: 'user' }));
    await adminCreated(recreated, 'recreated@corp.test');
    const moved = await account({ email: 'moved-now@corp.test' });
    await registered(moved, JSON.stringify({ email: 'moved-then@corp.test', role: 'user' }));
    const guest = await account({ email: 'guest@corp.test', guest: true });
    await registered(guest, JSON.stringify({ email: 'guest@corp.test', role: 'user' }));
    const sso = await account({ email: 'sso@corp.test' });
    await registered(sso, JSON.stringify({ email: 'sso@corp.test', role: 'user', method: 'oidc' }));
    const modern = await account({ email: 'modern@corp.test', firstSeen: '5.2.2' });
    await registered(modern, JSON.stringify({ email: 'modern@corp.test', role: 'user' }));
    const unaudited = await account({ email: 'unaudited@corp.test' });

    await runMigration();
    await runMigration();

    expect(await flag(kept)).toBe(1);
    const untouched = [setup, unreadable, recreated, moved, guest, sso, modern, unaudited];
    expect(await Promise.all(untouched.map(flag))).toEqual(untouched.map(() => 0));
  });

  it('SIGNUP-MIG-002: a legacy account an admin confirmed by changing its address away and back keeps 0', async () => {
    const confirmed = await account({ email: 'confirmed@corp.test' });
    await registered(confirmed, JSON.stringify({ email: 'confirmed@corp.test', role: 'user' }));
    await adminSaved(confirmed, 'confirmed@corp.test', ['email']);
    await adminSaved(confirmed, 'placeholder@corp.test', ['email']);

    await runMigration();

    expect(await flag(confirmed)).toBe(0);
  });

  it('SIGNUP-MIG-003: admin saves that never entered the current address do not keep a signup address at 0', async () => {
    const roleOnly = await account({ email: 'role-only@corp.test' });
    await registered(roleOnly, JSON.stringify({ email: 'role-only@corp.test', role: 'user' }));
    await adminSaved(roleOnly, 'role-only@corp.test', ['username', 'email', 'role']);
    const movedBack = await account({ email: 'back@corp.test' });
    await registered(movedBack, JSON.stringify({ email: 'back@corp.test', role: 'user' }));
    await adminSaved(movedBack, 'elsewhere@corp.test', ['role']);

    await runMigration();

    expect(await flag(roleOnly)).toBe(1);
    expect(await flag(movedBack)).toBe(1);
  });
});
