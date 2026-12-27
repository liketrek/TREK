import { AppSettings } from '../../db/entities/AppSettings.entity';
import { Users } from '../../db/entities/Users.entity';
import { WebauthnCredentials } from '../../db/entities/WebauthnCredentials.entity';
import { AppConfigModule } from '../app-config/app-config.module';
import { MfaPolicyService } from './mfa-policy.service';
import { SecondFactorService } from './second-factor.service';
import { WebauthnConfigService } from './webauthn-config.service';
import { MikroOrmModule } from '@mikro-orm/nestjs';
import { Module } from '@nestjs/common';

/** A leaf module handing the second factor rule and the require_mfa policy to everyone who checks them; it imports no domain. */
@Module({
  imports: [AppConfigModule, MikroOrmModule.forFeature([AppSettings, Users, WebauthnCredentials])],
  providers: [WebauthnConfigService, SecondFactorService, MfaPolicyService],
  exports: [SecondFactorService, MfaPolicyService],
})
export class SecondFactorModule {}
