import { WebauthnCredentials } from '../../db/entities/WebauthnCredentials.entity';
import type { WebauthnCredentialsRepository } from '../../db/repositories/WebauthnCredentials.repository';
import { WebauthnConfigService } from './webauthn-config.service';
import { InjectRepository } from '@mikro-orm/nestjs';
import { Injectable } from '@nestjs/common';

/**
 * When an enrolled passkey counts as an account's second factor under the
 * require_mfa policy.
 *
 * A user-verified passkey is two factors in itself, but only while the account
 * can actually sign in with it. With passkey sign-in switched off, or with no
 * relying party a browser accepts, the password form is the only way in, so a
 * passkey left over from earlier proves nothing at sign-in. Such an account is
 * treated like one without a second factor: it may sign in and is sent to MFA
 * setup.
 *
 * The policy guard and the realtime handshake ask here, and AuthService
 * applies the same rule to password sign-in, email recovery and the admin
 * switch, so all of them agree on which accounts the policy covers.
 */
@Injectable()
export class SecondFactorService {
  constructor(
    @InjectRepository(WebauthnCredentials) private readonly webauthnCredentials: WebauthnCredentialsRepository,
    private readonly webauthn: WebauthnConfigService,
  ) {}

  /** The account owns a passkey it can sign in with right now. */
  async passkeyCountsAsSecondFactor(userId: number): Promise<boolean> {
    if (!(await this.webauthn.signInAvailable())) return false;
    return this.webauthnCredentials.hasAny(userId);
  }
}
