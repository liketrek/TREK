import { createGuardrails, generateSecret, generateSync, generateURI, verifySync } from 'otplib';

// otplib 12 minted 80-bit secrets (16 base32 chars) and every one of them sits
// in users.mfa_secret. otplib 13 refuses anything under 128 bits by default,
// so lower the floor to the old size or those users could never log in again.
const guardrails = createGuardrails({ MIN_SECRET_BYTES: 10 });

// One step either side of now, as `authenticator.options = { window: 1 }` did.
const EPOCH_TOLERANCE_SECONDS = 30;

/**
 * The small slice of the otplib 12 `authenticator` API TREK uses, on top of
 * otplib 13: SHA-1, 6 digits, 30 s period, base32 secrets.
 */
export const authenticator = {
  generateSecret(): string {
    return generateSecret();
  },

  keyuri(account: string, issuer: string, secret: string): string {
    return generateURI({ issuer, label: account, secret });
  },

  generate(secret: string): string {
    return generateSync({ secret, guardrails });
  },

  /** True only for a valid code; malformed tokens or secrets are a plain no. */
  verify({ token, secret }: { token: string; secret: string }): boolean {
    try {
      return verifySync({ token, secret, epochTolerance: EPOCH_TOLERANCE_SECONDS, guardrails }).valid;
    } catch {
      return false;
    }
  },
};
