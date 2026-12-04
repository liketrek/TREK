/**
 * The forwarding addresses inside MailIngestModule over a snapshot test db: a
 * person's own address and a trip's, renewing that retires the old token at
 * once, a mail to several addresses that reaches each live one, the delivery
 * header a mail is filed by without an envelope, and a trip address that
 * stops working when its owner can no longer add bookings to the trip.
 */
import { MailIngestAddresses } from '../../../../src/db/entities/MailIngestAddresses.entity';
import { MailIngestMessages } from '../../../../src/db/entities/MailIngestMessages.entity';
import { TripMembers } from '../../../../src/db/entities/TripMembers.entity';
import { DomainError } from '../../../../src/nest/common/domain-error';
import { MailIngestAddressService } from '../../../../src/nest/mail-ingest/mail-ingest-address.service';
import { MailIngestIntakeService } from '../../../../src/nest/mail-ingest/mail-ingest-intake.service';
import { MailIngestSettingsService } from '../../../../src/nest/mail-ingest/mail-ingest-settings.service';
import { MailIngestModule } from '../../../../src/nest/mail-ingest/mail-ingest.module';
import { PermissionsService } from '../../../../src/nest/permissions/permissions.service';
import { createSnapshotTestDb } from '../../../helpers/db-mock';
import { countRows, deleteRows, findRow } from '../../../helpers/factories/rows';
import { setAppSetting } from '../../../helpers/factories/settings';
import { addTripMember, makeTrip } from '../../../helpers/factories/trips';
import { makeUser } from '../../../helpers/factories/users';
import { resetTestDb } from '../../../helpers/test-db';
import { createTestModule, type TestModule } from '../../../helpers/test-module';
import { MikroORM } from '@mikro-orm/core';

import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const db = createSnapshotTestDb();
let t: TestModule;
const orm = () => t.get(MikroORM);
const addresses = () => t.get(MailIngestAddressService);
const TEMPLATE = 'trek+{token}@mail.example.com';
const permissions = { checkPermission: vi.fn(async () => true) };

beforeAll(async () => {
  t = await createTestModule({
    db,
    imports: [MailIngestModule],
    overrides: [{ provide: PermissionsService, useValue: permissions }],
  });
});
beforeEach(async () => {
  resetTestDb(db);
  vi.clearAllMocks();
  permissions.checkPermission.mockResolvedValue(true);
  await setAppSetting(orm(), 'mail_ingest_enabled', 'true');
  await setAppSetting(orm(), 'mail_ingest_address_template', TEMPLATE);
});
afterAll(async () => {
  await t.close();
  db.close();
});

const tokenIn = (address: string) => /^trek\+([a-z2-7]+)@/.exec(address)?.[1] ?? '';
function mailTo(address: string, id: string, headers: readonly string[] = []): Buffer {
  const lines = ['From: mia@example.com', `To: ${address}`, 'Subject: Booking', `Message-ID: <${id}@x>`, ...headers];
  return Buffer.from(`${lines.join('\r\n')}\r\n\r\nBooking ABC123`);
}

describe('a person’s own address', () => {
  it('exists once asked for, and a renewal retires the old token', async () => {
    const { user } = await makeUser(orm());
    expect(await addresses().ownAddress(user.id)).toBeNull();

    const first = await addresses().renewOwn(user.id);
    expect(first?.address).toMatch(/^trek\+[a-z2-7]{24}@mail\.example\.com$/);
    expect(first?.trip_id).toBeNull();
    expect((await addresses().ownAddress(user.id))?.address).toBe(first?.address);

    const second = await addresses().renewOwn(user.id);
    expect(second?.address).not.toBe(first?.address);
    const intake = t.get(MailIngestIntakeService);
    expect(await intake.receive(mailTo(first?.address ?? '', 'old'), 'webhook')).toEqual({
      status: 'refused',
      reason: 'unknown_address',
    });
    expect(await intake.receive(mailTo(second?.address ?? '', 'new'), 'webhook')).toMatchObject({ status: 'accepted' });
    const row = await findRow(orm(), MailIngestAddresses, { id: second?.id });
    expect(row?.last_used_at).not.toBeNull();
  });

  it('cannot be made without an address template, and is not shown without one', async () => {
    const { user } = await makeUser(orm());
    await addresses().ensureOwn(user.id);
    await setAppSetting(orm(), 'mail_ingest_address_template', '');
    await expect(addresses().renewOwn(user.id)).rejects.toThrow(DomainError);
    expect(await addresses().ownAddress(user.id)).toBeNull();
  });

  it('is made once when two views look at it first at the same time, and both show the one that works', async () => {
    const { user } = await makeUser(orm());
    const [a, b] = await Promise.all([
      addresses().ownAddressForCard(user.id, true),
      addresses().ownAddressForCard(user.id, true),
    ]);
    expect(a?.address).toBeTruthy();
    expect(b?.address).toBe(a?.address);
    expect(await countRows(orm(), MailIngestAddresses, { user_id: user.id })).toBe(1);
    expect((await addresses().resolveAll([a?.address ?? '']))[0]?.user_id).toBe(user.id);
  });

  it('takes no mail while its person has the import off', async () => {
    const { user } = await makeUser(orm());
    const own = await addresses().renewOwn(user.id);
    await t.get(MailIngestSettingsService).updatePrefs(user.id, { enabled: false });
    expect(await addresses().resolveAll([own?.address ?? ''])).toEqual([]);
    await t.get(MailIngestSettingsService).updatePrefs(user.id, { enabled: true });
    expect((await addresses().resolveAll([`Mia <${own?.address}>`]))[0]?.user_id).toBe(user.id);
    expect(tokenIn(own?.address ?? '')).toHaveLength(24);
  });
});

describe('a mail to several addresses', () => {
  it('reaches every live one once, and leaves out the rest', async () => {
    const { user: mia } = await makeUser(orm());
    const { user: noah } = await makeUser(orm());
    const { user: off } = await makeUser(orm());
    const miaOwn = (await addresses().renewOwn(mia.id))?.address ?? '';
    const noahOwn = (await addresses().renewOwn(noah.id))?.address ?? '';
    const offOwn = (await addresses().renewOwn(off.id))?.address ?? '';
    await t.get(MailIngestSettingsService).updatePrefs(off.id, { enabled: false });

    const found = await addresses().resolveAll([miaOwn, noahOwn, offOwn, miaOwn.toUpperCase(), 'nobody@example.com']);
    expect(found.map((row) => row.user_id).sort()).toEqual([mia.id, noah.id].sort());
  });

  it('is stored for each of them, and a second delivery is a duplicate for both', async () => {
    const { user: mia } = await makeUser(orm());
    const { user: noah } = await makeUser(orm());
    const miaOwn = (await addresses().renewOwn(mia.id))?.address ?? '';
    const noahOwn = (await addresses().renewOwn(noah.id))?.address ?? '';
    const intake = t.get(MailIngestIntakeService);
    const raw = mailTo('someone@example.com', 'both');

    expect(await intake.receive(raw, 'cloud', [miaOwn, noahOwn])).toEqual({ status: 'accepted' });
    expect(await findRow(orm(), MailIngestMessages, { user: mia.id })).not.toBeNull();
    expect(await findRow(orm(), MailIngestMessages, { user: noah.id })).not.toBeNull();
    expect(await intake.receive(raw, 'cloud', [miaOwn, noahOwn])).toEqual({ status: 'duplicate' });
  });

  it('without an envelope, goes by the delivery header the receiving server put on top', async () => {
    const { user: mia } = await makeUser(orm());
    const { user: noah } = await makeUser(orm());
    const miaOwn = (await addresses().renewOwn(mia.id))?.address ?? '';
    const noahOwn = (await addresses().renewOwn(noah.id))?.address ?? '';
    const headers = [`Delivered-To: ${miaOwn}`, `Delivered-To: ${noahOwn}`, `To: ${noahOwn}`, 'From: x@example.com'];
    const raw = Buffer.from(`${headers.join('\r\n')}\r\nSubject: Booking\r\nMessage-ID: <top@x>\r\n\r\nBooking ABC123`);

    expect(await t.get(MailIngestIntakeService).receive(raw, 'imap')).toEqual({ status: 'accepted' });
    expect(await findRow(orm(), MailIngestMessages, { user: mia.id })).not.toBeNull();
    expect(await findRow(orm(), MailIngestMessages, { user: noah.id })).toBeNull();
  });

  it('reads on to To without a delivery token and gives To priority over X-Forwarded-To', async () => {
    const { user: mia } = await makeUser(orm());
    const { user: noah } = await makeUser(orm());
    const miaOwn = (await addresses().renewOwn(mia.id))?.address ?? '';
    const noahOwn = (await addresses().renewOwn(noah.id))?.address ?? '';
    const box = miaOwn.replace(/\+[^@]+@/, '@');
    const raw = mailTo(`<${miaOwn}>`, 'fwd', [`Delivered-To: ${box}`, `X-Forwarded-To: ${noahOwn}`]);

    expect(await t.get(MailIngestIntakeService).receive(raw, 'imap')).toEqual({ status: 'accepted' });
    expect(await findRow(orm(), MailIngestMessages, { user: mia.id })).not.toBeNull();
    expect(await findRow(orm(), MailIngestMessages, { user: noah.id })).toBeNull();

    const nobody = Buffer.from(`Delivered-To: ${box}\r\nTo: ${box}\r\nSubject: Hi\r\nMessage-ID: <none@x>\r\n\r\nHi`);
    expect(await t.get(MailIngestIntakeService).receive(nobody, 'imap')).toEqual({
      status: 'refused',
      reason: 'unknown_address',
    });
  });

  it('routes IMAP mail to the trip in the topmost X-Forwarded-To when earlier headers do not match', async () => {
    const { user: owner } = await makeUser(orm());
    const { user: other } = await makeUser(orm());
    const trip = await makeTrip(orm(), owner.id);
    const tripAddress = await addresses().renewTripAddress(owner.id, trip.id);
    const otherAddress = await addresses().renewOwn(other.id);
    const box = 'trek@mail.example.com';
    const raw = mailTo(box, 'forwarded-trip', [
      `Delivered-To: ${box}`,
      `X-Original-To: ${box}`,
      `X-Forwarded-To: Trip <${tripAddress?.address}>`,
      `X-Forwarded-To: ${otherAddress?.address}`,
    ]);

    expect(await t.get(MailIngestIntakeService).receive(raw, 'imap')).toEqual({ status: 'accepted' });
    expect(await findRow(orm(), MailIngestMessages, { user: owner.id, trip: trip.id })).not.toBeNull();
    expect(await findRow(orm(), MailIngestMessages, { user: other.id })).toBeNull();
  });

  it('refuses empty, malformed and retired X-Forwarded-To values', async () => {
    const { user } = await makeUser(orm());
    const retired = await addresses().renewOwn(user.id);
    const active = await addresses().renewOwn(user.id);
    const box = 'trek@mail.example.com';
    const intake = t.get(MailIngestIntakeService);
    const samples = [
      mailTo(box, 'empty', ['X-Forwarded-To:', `X-Forwarded-To: ${active?.address}`]),
      mailTo(box, 'malformed', [`X-Forwarded-To: <${active?.address.split('@')[0]}>`]),
      mailTo(box, 'retired', [`X-Forwarded-To: ${retired?.address}`]),
    ];

    const results = await Promise.all(samples.map((raw) => intake.receive(raw, 'imap')));
    const refused = { status: 'refused', reason: 'unknown_address' };
    expect(results).toEqual([refused, refused, refused]);
    expect(await countRows(orm(), MailIngestMessages, {})).toBe(0);
  });

  it('uses X-Forwarded-To only for IMAP without an envelope recipient', async () => {
    const { user } = await makeUser(orm());
    const own = await addresses().renewOwn(user.id);
    const box = 'trek@mail.example.com';
    const raw = mailTo(box, 'forwarded-imap-only', [`X-Forwarded-To: ${own?.address}`]);
    const intake = t.get(MailIngestIntakeService);
    const refused = { status: 'refused', reason: 'unknown_address' };

    expect(await intake.receive(raw, 'webhook')).toEqual(refused);
    expect(await intake.receive(raw, 'cloud')).toEqual(refused);
    expect(await intake.receive(raw, 'imap', [box])).toEqual(refused);
    expect(await countRows(orm(), MailIngestMessages, {})).toBe(0);
  });
});

describe('a trip address', () => {
  it('belongs to the member who made it and stops working when they leave the trip', async () => {
    const { user: owner } = await makeUser(orm());
    const { user: member } = await makeUser(orm());
    const trip = await makeTrip(orm(), owner.id);
    await addTripMember(orm(), trip.id, member.id);

    const made = await addresses().renewTripAddress(member.id, trip.id);
    expect(made?.trip_id).toBe(trip.id);
    expect((await addresses().tripAddress(member.id, trip.id))?.address).toBe(made?.address);
    expect(await addresses().tripAddress(owner.id, trip.id)).toBeNull();
    expect((await addresses().resolveAll([made?.address ?? '']))[0]?.trip_id).toBe(trip.id);

    await deleteRows(orm(), TripMembers, { trip: trip.id, user: member.id });
    expect(await addresses().resolveAll([made?.address ?? ''])).toEqual([]);
    await expect(addresses().tripAddress(member.id, trip.id)).rejects.toThrow('Trip not found');
  });

  it('is refused to a member who may not add bookings, and revoked on request', async () => {
    const { user: owner } = await makeUser(orm());
    const trip = await makeTrip(orm(), owner.id);
    const made = await addresses().renewTripAddress(owner.id, trip.id);
    await addresses().revokeTripAddress(owner.id, trip.id);
    expect(await addresses().tripAddress(owner.id, trip.id)).toBeNull();
    expect(await addresses().resolveAll([made?.address ?? ''])).toEqual([]);

    permissions.checkPermission.mockResolvedValue(false);
    await expect(addresses().renewTripAddress(owner.id, trip.id)).rejects.toThrow('Trip not found');
  });
});
