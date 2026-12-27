/**
 * MfaPolicyGuard — the require_mfa policy, moved off the Express layer.
 *
 * The cases that matter here are the exemptions, because that is where the
 * middleware had drifted: it decided on two literal path lists, and every public
 * /api endpoint added after those lists were written answered a logged-in user
 * without MFA with a 403 while answering a stranger fine. MFA-011 pins the
 * correction.
 *
 * Plan 3b Task 1 (Task 0 review flag — the one guard test needing real
 * rework): `MfaPolicyGuard` now takes `AppSettingsRepository`/`UsersRepository`
 * instead of `DatabaseService`, so this file stubs the REPOSITORY METHODS
 * directly (`getValue`/`getMfaEnabled`) rather than hand-rolling a
 * `DatabaseService.get` stub that branched on SQL text substrings. Whether a
 * passkey counts is SecondFactorService's answer, stubbed here and covered in
 * second-factor.service.test.ts.
 */
import { AppSettings } from '../../../../src/db/entities/AppSettings.entity';
import { Users } from '../../../../src/db/entities/Users.entity';
import type { AppSettingsRepository } from '../../../../src/db/repositories/AppSettings.repository';
import type { UsersRepository } from '../../../../src/db/repositories/Users.repository';
import { RuntimeEnvService } from '../../../../src/nest/app-config/runtime-env.service';
import { MfaExempt, MFA_EXEMPT, MfaPolicyGuard } from '../../../../src/nest/auth-core/mfa-policy.guard';
import { MfaPolicyService } from '../../../../src/nest/auth-core/mfa-policy.service';
import { Public, IS_PUBLIC } from '../../../../src/nest/auth-core/public.decorator';
import { SecondFactorService } from '../../../../src/nest/auth-core/second-factor.service';
import { DEMO_EMAIL_PRIMARY } from '../../../../src/nest/common/demo';
import type { User } from '../../../../src/types';
import { getRepositoryToken } from '@mikro-orm/nestjs';
import { HttpException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Test } from '@nestjs/testing';

import { describe, it, expect, vi } from 'vitest';

const user = { id: 7, email: 'u@example.test', role: 'user' } as User;

interface Rows {
  requireMfa?: string;
  mfaEnabled?: number | undefined;
  /** The account owns a passkey it can sign in with (SecondFactorService's answer). */
  hasPasskey?: boolean;
  userMissing?: boolean;
  /** The stored address, which the demo exemption goes by. */
  email?: string;
}

async function makeGuard(rows: Rows = {}, meta: { public?: boolean; exempt?: boolean } = {}, demo = false) {
  const getValue = vi.fn(async (key: string) => (key === 'require_mfa' ? (rows.requireMfa ?? null) : null));
  const appSettings = { getValue } as unknown as AppSettingsRepository;

  const getMfaEnabled = vi.fn(async () => (rows.userMissing ? null : { mfa_enabled: rows.mfaEnabled ?? 0 }));
  const getEmail = vi.fn(async () => rows.email ?? user.email);
  const users = { getMfaEnabled, getEmail } as unknown as UsersRepository;

  const passkeyCountsAsSecondFactor = vi.fn(async () => !!rows.hasPasskey);
  const secondFactor = { passkeyCountsAsSecondFactor } as unknown as SecondFactorService;

  const reflector = {
    getAllAndOverride: vi.fn((key: string) =>
      (key === IS_PUBLIC && meta.public) || (key === MFA_EXEMPT && meta.exempt) ? { reason: 'x' } : undefined,
    ),
  } as unknown as Reflector;
  const env = { isDemoMode: () => demo } as unknown as RuntimeEnvService;
  const moduleRef = await Test.createTestingModule({
    providers: [
      MfaPolicyGuard,
      MfaPolicyService,
      { provide: getRepositoryToken(AppSettings), useValue: appSettings },
      { provide: getRepositoryToken(Users), useValue: users },
      { provide: SecondFactorService, useValue: secondFactor },
      { provide: RuntimeEnvService, useValue: env },
      { provide: Reflector, useValue: reflector },
    ],
  }).compile();
  const guard = moduleRef.get(MfaPolicyGuard);
  return { guard, getValue, getMfaEnabled, passkeyCountsAsSecondFactor };
}

function ctx(request: Record<string, unknown>) {
  return {
    switchToHttp: () => ({ getRequest: () => request }),
    getHandler: () => function handler() {},
    getClass: () => class Controller {},
  } as never;
}

const thrown = async (run: () => unknown) => {
  try {
    await run();
  } catch (err) {
    expect(err).toBeInstanceOf(HttpException);
    const e = err as HttpException;
    return { status: e.getStatus(), body: e.getResponse() };
  }
  throw new Error('expected throw');
};

const ENFORCED: Rows = { requireMfa: 'true', mfaEnabled: 0 };

describe('MfaPolicyGuard', () => {
  it('MFA-001: refuses a user without MFA while the policy is on, with the legacy body', async () => {
    const { guard } = await makeGuard(ENFORCED);
    expect(await thrown(() => guard.canActivate(ctx({ user })))).toEqual({
      status: 403,
      body: {
        error: 'Two-factor authentication is required. Complete setup in Settings.',
        code: 'MFA_REQUIRED',
      },
    });
  });

  it('MFA-002: lets a user with TOTP through', async () => {
    const { guard } = await makeGuard({ requireMfa: 'true', mfaEnabled: 1 });
    expect(await guard.canActivate(ctx({ user }))).toBe(true);
  });

  it('MFA-003: a user-verified passkey satisfies the policy like TOTP does', async () => {
    const { guard, passkeyCountsAsSecondFactor } = await makeGuard({
      requireMfa: 'true',
      mfaEnabled: 0,
      hasPasskey: true,
    });
    expect(await guard.canActivate(ctx({ user }))).toBe(true);
    expect(passkeyCountsAsSecondFactor).toHaveBeenCalledWith(user.id);
  });

  it('MFA-003b: a passkey the account cannot sign in with does not satisfy the policy', async () => {
    // SecondFactorService says no while passkey sign-in is off or cannot
    // complete, so the account is sent to MFA setup like one without a factor.
    const { guard } = await makeGuard({ requireMfa: 'true', mfaEnabled: 0, hasPasskey: false });
    expect(await thrown(() => guard.canActivate(ctx({ user })))).toEqual({
      status: 403,
      body: expect.objectContaining({ code: 'MFA_REQUIRED' }),
    });
  });

  it('MFA-004: does nothing when the policy is off, and never reads the users row', async () => {
    const { guard, getMfaEnabled } = await makeGuard({ requireMfa: 'false', mfaEnabled: 0 });
    expect(await guard.canActivate(ctx({ user }))).toBe(true);
    expect(getMfaEnabled).not.toHaveBeenCalled();
  });

  it('MFA-005: does nothing when the setting row is absent at all', async () => {
    const { guard } = await makeGuard({ mfaEnabled: 0 });
    expect(await guard.canActivate(ctx({ user }))).toBe(true);
  });

  it('MFA-006: an anonymous request is not the policy business', async () => {
    const { guard, getValue } = await makeGuard(ENFORCED);
    expect(await guard.canActivate(ctx({}))).toBe(true);
    expect(getValue).not.toHaveBeenCalled();
  });

  it('MFA-007: the demo account is exempt while demo mode is on', async () => {
    const demoUser = { id: 1, email: DEMO_EMAIL_PRIMARY, role: 'user' } as User;
    const rows = { ...ENFORCED, email: DEMO_EMAIL_PRIMARY };
    const { guard: inDemo } = await makeGuard(rows, {}, true);
    expect(await inDemo.canActivate(ctx({ user: demoUser }))).toBe(true);
    // …and not otherwise.
    const { guard: outside } = await makeGuard(rows, {}, false);
    expect(await thrown(() => outside.canActivate(ctx({ user: demoUser })))).toEqual({
      status: 403,
      body: expect.objectContaining({ code: 'MFA_REQUIRED' }),
    });
  });

  it('MFA-008: a user row that vanished mid-request is let through, not 403d', async () => {
    const { guard } = await makeGuard({ requireMfa: 'true', userMissing: true });
    expect(await guard.canActivate(ctx({ user }))).toBe(true);
  });

  it('MFA-009: @MfaExempt is the way out — setup would be unreachable otherwise', async () => {
    const { guard } = await makeGuard(ENFORCED, { exempt: true });
    expect(await guard.canActivate(ctx({ user }))).toBe(true);
  });

  it('MFA-010: it reads req.user rather than verifying the token again', async () => {
    // The middleware this replaces called jwt.verify and SELECTed the users row a
    // second time on every /api request, then discarded the result. Now it reads
    // exactly the two repository methods the policy needs — never a third,
    // token-shaped read.
    const { guard, getValue, getMfaEnabled } = await makeGuard({ requireMfa: 'true', mfaEnabled: 1 });
    await guard.canActivate(ctx({ user, headers: { authorization: 'Bearer nonsense' } }));
    expect(getValue).toHaveBeenCalledWith('require_mfa');
    expect(getMfaEnabled).toHaveBeenCalledWith(user.id);
  });

  it('MFA-011: a @Public route no longer 403s a logged-in user without MFA', async () => {
    // The correction. /api/config, /api/help/*, the public journey and share
    // routes and /api/health/features all answered a stranger fine and answered
    // this user with a 403, because they were added after the middleware path
    // lists were written and nobody noticed.
    const { guard, getValue } = await makeGuard(ENFORCED, { public: true });
    expect(await guard.canActivate(ctx({ user }))).toBe(true);
    expect(getValue).not.toHaveBeenCalled();
  });

  it('MFA-012: the decorators write what the guard reads', () => {
    class Probe {
      @MfaExempt('setup would be unreachable')
      exempt() {}
      @Public('anonymous')
      open() {}
    }
    expect(Reflect.getMetadata(MFA_EXEMPT, Probe.prototype.exempt)).toEqual({ reason: 'setup would be unreachable' });
    expect(Reflect.getMetadata(IS_PUBLIC, Probe.prototype.open)).toEqual({ reason: 'anonymous' });
  });
});
