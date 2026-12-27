import { AppSettings } from '../../db/entities/AppSettings.entity';
import { Users } from '../../db/entities/Users.entity';
import type { AppSettingsRepository } from '../../db/repositories/AppSettings.repository';
import type { UsersRepository } from '../../db/repositories/Users.repository';
import { RuntimeEnvService } from '../app-config/runtime-env.service';
import { readAppSetting } from '../common/app-settings.registry';
import { DEMO_EMAILS } from '../common/demo';
import { SecondFactorService } from './second-factor.service';
import { InjectRepository } from '@mikro-orm/nestjs';
import { Injectable } from '@nestjs/common';

/** What an account without a second factor is told while the policy is on. */
export const MFA_REQUIRED_BODY = {
  error: 'Two-factor authentication is required. Complete setup in Settings.',
  code: 'MFA_REQUIRED',
};

/**
 * Whether app_settings.require_mfa holds an account back until it has a second
 * factor.
 *
 * MfaPolicyGuard asks for every guarded route. A route that authenticates its
 * caller itself is @Public() to that guard, so it has to ask here on its own.
 */
@Injectable()
export class MfaPolicyService {
  constructor(
    @InjectRepository(AppSettings) private readonly appSettings: AppSettingsRepository,
    @InjectRepository(Users) private readonly users: UsersRepository,
    private readonly secondFactor: SecondFactorService,
    private readonly env: RuntimeEnvService,
  ) {}

  async setupPending(userId: number): Promise<boolean> {
    const requireMfa = await readAppSetting(this.appSettings, 'require_mfa');
    if (requireMfa !== 'true') return false;

    if (this.env.isDemoMode()) {
      const email = await this.users.getEmail(userId);
      if (email && DEMO_EMAILS.has(email)) return false;
    }

    const row = await this.users.getMfaEnabled(userId);
    if (!row || row.mfa_enabled === 1) return false;

    // A user-verified passkey is phishing-resistant and inherently two-factor, so
    // owning at least one satisfies require_mfa exactly like TOTP does, as long
    // as the account can sign in with it (SecondFactorService says when).
    // (All stored passkeys were registered with userVerification required.)
    return !(await this.secondFactor.passkeyCountsAsSecondFactor(userId));
  }
}
