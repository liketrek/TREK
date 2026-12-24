import { authenticator } from '../../../src/nest/auth/totp';

import { describe, it, expect } from 'vitest';

// Secret as minted by otplib 12 (authenticator.generateSecret(), 10 bytes).
const LEGACY_SECRET = 'JBSWY3DPEHPK3PXP';

describe('totp', () => {
  it('TOTP-001: accepts codes for a legacy 80-bit secret stored before otplib 13', () => {
    const code = authenticator.generate(LEGACY_SECRET);
    expect(code).toMatch(/^\d{6}$/);
    expect(authenticator.verify({ token: code, secret: LEGACY_SECRET })).toBe(true);
  });

  it('TOTP-002: rejects wrong and malformed codes instead of throwing', () => {
    const code = authenticator.generate(LEGACY_SECRET);
    const wrong = code === '000000' ? '000001' : '000000';
    expect(authenticator.verify({ token: wrong, secret: LEGACY_SECRET })).toBe(false);
    expect(authenticator.verify({ token: '12', secret: LEGACY_SECRET })).toBe(false);
    expect(authenticator.verify({ token: 'abcdef', secret: LEGACY_SECRET })).toBe(false);
    expect(authenticator.verify({ token: code, secret: 'not base32 !!' })).toBe(false);
  });

  it('TOTP-003: tolerates one 30 s step of clock drift, no more', () => {
    const at = (t: number) => {
      const real = Date.now;
      Date.now = () => t;
      try {
        return authenticator.generate(LEGACY_SECRET);
      } finally {
        Date.now = real;
      }
    };
    const now = Date.now();
    const verifyAt = (t: number, token: string) => {
      const real = Date.now;
      Date.now = () => t;
      try {
        return authenticator.verify({ token, secret: LEGACY_SECRET });
      } finally {
        Date.now = real;
      }
    };
    expect(verifyAt(now, at(now - 30_000))).toBe(true);
    expect(verifyAt(now, at(now + 30_000))).toBe(true);
    expect(verifyAt(now, at(now - 90_000))).toBe(false);
  });

  it('TOTP-004: new secrets are 160-bit base32 and verify; keyuri carries issuer and account', () => {
    const secret = authenticator.generateSecret();
    expect(secret).toMatch(/^[A-Z2-7]{32}$/);
    expect(authenticator.verify({ token: authenticator.generate(secret), secret })).toBe(true);
    const uri = authenticator.keyuri('a@b.de', 'TREK', secret);
    expect(uri).toContain('otpauth://totp/TREK:a%40b.de');
    expect(uri).toContain(`secret=${secret}`);
    expect(uri).toContain('issuer=TREK');
  });
});
