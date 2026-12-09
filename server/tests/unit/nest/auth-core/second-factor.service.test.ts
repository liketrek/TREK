/**
 * SecondFactorService decides when an enrolled passkey counts as the second
 * factor under require_mfa: only while the account can sign in with it. A
 * passkey left over after passkey sign-in was switched off, or on a deployment
 * no browser can run a ceremony against, proves nothing at sign-in, where the
 * password form is then the only way in.
 */
import { WebauthnCredentials } from '../../../../src/db/entities/WebauthnCredentials.entity';
import { SecondFactorModule } from '../../../../src/nest/auth-core/second-factor.module';
import { SecondFactorService } from '../../../../src/nest/auth-core/second-factor.service';
import { createSnapshotTestDb } from '../../../helpers/db-mock';
import { insertRow } from '../../../helpers/factories/rows';
import { setAppSetting } from '../../../helpers/factories/settings';
import { makeUser } from '../../../helpers/factories/users';
import { createTestModule, type TestModule } from '../../../helpers/test-module';
import { MikroORM } from '@mikro-orm/core';

import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

const db = createSnapshotTestDb();
let t: TestModule;

beforeAll(async () => {
  t = await createTestModule({ db, imports: [SecondFactorModule] });
});

afterEach(async () => {
  vi.unstubAllEnvs();
  await setAppSetting(t.get(MikroORM), 'passkey_login', 'false');
});

afterAll(async () => {
  await t.close();
  db.close();
});

/** A user with one enrolled passkey. */
async function userWithPasskey(credentialId: string): Promise<number> {
  const orm = t.get(MikroORM);
  const { user } = await makeUser(orm);
  await insertRow(orm, WebauthnCredentials, {
    user: user.id,
    credential_id: credentialId,
    public_key: Buffer.from([0]),
  });
  return user.id;
}

describe('SecondFactorService.passkeyCountsAsSecondFactor', () => {
  it('SECONDFACTOR-001: counts a passkey while passkey sign-in is on and a ceremony can complete', async () => {
    vi.stubEnv('APP_URL', 'https://trek.example.org');
    await setAppSetting(t.get(MikroORM), 'passkey_login', 'true');
    const userId = await userWithPasskey('second-factor-1');

    expect(await t.get(SecondFactorService).passkeyCountsAsSecondFactor(userId)).toBe(true);
  });

  it('SECONDFACTOR-002: does not count a passkey while passkey sign-in is switched off', async () => {
    vi.stubEnv('APP_URL', 'https://trek.example.org');
    const userId = await userWithPasskey('second-factor-2');

    expect(await t.get(SecondFactorService).passkeyCountsAsSecondFactor(userId)).toBe(false);
  });

  it('SECONDFACTOR-003: does not count a passkey when no relying party resolves for this deployment', async () => {
    // A bare IP address cannot be a WebAuthn RP ID, so no ceremony can complete.
    vi.stubEnv('APP_URL', 'http://10.0.0.5:3000');
    vi.stubEnv('WEBAUTHN_RP_ID', '');
    vi.stubEnv('WEBAUTHN_ORIGINS', '');
    await setAppSetting(t.get(MikroORM), 'passkey_login', 'true');
    const userId = await userWithPasskey('second-factor-3');

    expect(await t.get(SecondFactorService).passkeyCountsAsSecondFactor(userId)).toBe(false);
  });

  it('SECONDFACTOR-004: does not count an account without a passkey', async () => {
    vi.stubEnv('APP_URL', 'https://trek.example.org');
    await setAppSetting(t.get(MikroORM), 'passkey_login', 'true');
    const { user } = await makeUser(t.get(MikroORM));

    expect(await t.get(SecondFactorService).passkeyCountsAsSecondFactor(user.id)).toBe(false);
  });
});
