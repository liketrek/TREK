// FE-ADMMODEL-001 to -005: the invite status both admin user views show; -010 to -012 the users list.
import { describe, expect, it } from 'vitest';
import { buildUser } from '../../../tests/helpers/factories';

import {
  adminHelpId,
  formatLastActive,
  inviteMeta,
  inviteStatus,
  mergeSavedUser,
  ownAccount,
  type AdminUser,
} from './adminModel';

const NOW = new Date('2026-10-09T12:00:00Z');

describe('inviteStatus', () => {
  it('FE-ADMMODEL-001: an unexpired invite with uses left is active', () => {
    expect(inviteStatus({ expires_at: '2026-10-10T00:00:00Z', max_uses: 3, used_count: 2 }, NOW)).toEqual({
      isExpired: false,
      isUsedUp: false,
      isActive: true,
      labelKey: 'admin.invite.active',
    });
  });

  it('FE-ADMMODEL-002: no expiry and unlimited uses (max_uses 0) stays active', () => {
    expect(inviteStatus({ expires_at: null, max_uses: 0, used_count: 99 }, NOW).isActive).toBe(true);
    expect(inviteStatus({ max_uses: 0, used_count: 0 }, NOW).labelKey).toBe('admin.invite.active');
    expect(inviteStatus({ expires_at: '', max_uses: 1, used_count: 0 }, NOW).isExpired).toBe(false);
  });

  it('FE-ADMMODEL-003: a past expiry is expired', () => {
    expect(inviteStatus({ expires_at: '2026-10-09T11:59:59Z', max_uses: 5, used_count: 0 }, NOW)).toEqual({
      isExpired: true,
      isUsedUp: false,
      isActive: false,
      labelKey: 'admin.invite.expired',
    });
  });

  it('FE-ADMMODEL-004: reaching max_uses is used up, and used up wins over expired in the label', () => {
    expect(inviteStatus({ expires_at: null, max_uses: 2, used_count: 2 }, NOW)).toEqual({
      isExpired: false,
      isUsedUp: true,
      isActive: false,
      labelKey: 'admin.invite.usedUp',
    });
    const both = inviteStatus({ expires_at: '2026-01-01T00:00:00Z', max_uses: 1, used_count: 1 }, NOW);
    expect(both.isExpired).toBe(true);
    expect(both.labelKey).toBe('admin.invite.usedUp');
  });

  it('FE-ADMMODEL-005: defaults to the current time', () => {
    expect(inviteStatus({ expires_at: '2000-01-01T00:00:00Z', max_uses: 0, used_count: 0 }).isExpired).toBe(true);
    expect(inviteStatus({ expires_at: '2999-01-01T00:00:00Z', max_uses: 0, used_count: 0 }).isActive).toBe(true);
  });
});

describe('formatLastActive', () => {
  it('FE-ADMMODEL-010: a dash for never, the year only once it is not this one', () => {
    expect(formatLastActive(null, 'en-GB', false, NOW)).toBe('—');
    const thisYear = formatLastActive('2026-03-04T10:30:00Z', 'en-GB', false, NOW);
    const lastYear = formatLastActive('2025-03-04T10:30:00Z', 'en-GB', false, NOW);
    expect(thisYear).not.toContain('2026');
    expect(lastYear).toContain('2025');
  });

  it('FE-ADMMODEL-011: follows the 12 and 24 hour setting', () => {
    expect(formatLastActive('2026-03-04T15:30:00Z', 'en-US', true, NOW)).toMatch(/PM/i);
    expect(formatLastActive('2026-03-04T15:30:00Z', 'en-US', false, NOW)).not.toMatch(/PM/i);
  });
});

describe('mergeSavedUser', () => {
  it('FE-ADMMODEL-012: takes the account fields from the reply and keeps the rest of the row', () => {
    const row: AdminUser = {
      id: 2,
      username: 'old',
      email: 'old@e.com',
      role: 'user',
      created_at: '2026-01-01T00:00:00Z',
      last_login: '2026-10-01T08:00:00Z',
      last_active: '2026-10-08T17:30:00Z',
      online: true,
      avatar_url: '/a.jpg',
    };
    expect(mergeSavedUser(row, { username: 'new', email: 'new@e.com', role: 'admin' })).toEqual({
      ...row,
      username: 'new',
      email: 'new@e.com',
      role: 'admin',
    });
  });
});

describe('inviteMeta', () => {
  const t = (key: string, params?: Record<string, string | number>) => (params ? `${key} ${params.trip}` : key);

  it('FE-ADMMODEL-020: joins uses, expiry, trip and creator with commas, never a middle dot', () => {
    const meta = inviteMeta(
      { used_count: 1, max_uses: 5, expires_at: '2026-10-10T00:00:00Z', trip_title: 'Rome', created_by_name: 'alice' },
      t,
      'en-US'
    );
    expect(meta).toBe(
      '1/5 admin.invite.uses, admin.invite.expiresAt 10/10/2026, admin.invite.boundTo Rome, admin.invite.createdBy alice'
    );
    expect(meta).not.toContain('·');
  });

  it('FE-ADMMODEL-021: leaves out the expiry and the trip when the invite has none, and shows unlimited uses as infinity', () => {
    expect(inviteMeta({ used_count: 2, max_uses: 0, created_by_name: 'bob' }, t, 'en-US')).toBe(
      '2/∞ admin.invite.uses, admin.invite.createdBy bob'
    );
  });
});

describe('adminHelpId', () => {
  it('gives the Security and Services tabs the help of the settings they split, and an unknown tab the overview', () => {
    expect(adminHelpId('security')).toBe('admin-settings');
    expect(adminHelpId('services')).toBe('admin-settings');
    expect(adminHelpId('users')).toBe('admin-users');
    expect(adminHelpId('no-such-tab')).toBe('admin');
  });
});

describe('ownAccount', () => {
  it('tells the own account from others, and leaves an account on SSO its fields', () => {
    const me = buildUser({ id: 7 });
    expect(ownAccount({ id: 7 }, me)).toEqual({ isSelf: true, ownInSettings: true });
    expect(ownAccount({ id: 7 }, { ...me, oidc_issuer: 'https://idp' } as never)).toEqual({
      isSelf: true,
      ownInSettings: false,
    });
    expect(ownAccount({ id: 8 }, me)).toEqual({ isSelf: false, ownInSettings: false });
    expect(ownAccount(null, null)).toEqual({ isSelf: false, ownInSettings: false });
  });
});
