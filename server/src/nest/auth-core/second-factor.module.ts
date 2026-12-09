import { AppSettings } from '../../db/entities/AppSettings.entity';
import { WebauthnCredentials } from '../../db/entities/WebauthnCredentials.entity';
import { SecondFactorService } from './second-factor.service';
import { WebauthnConfigService } from './webauthn-config.service';
import { MikroOrmModule } from '@mikro-orm/nestjs';
import { Module } from '@nestjs/common';

/** A leaf module handing SecondFactorService to the policy guard and the realtime handshake; it imports no domain. */
@Module({
  imports: [MikroOrmModule.forFeature([AppSettings, WebauthnCredentials])],
  providers: [WebauthnConfigService, SecondFactorService],
  exports: [SecondFactorService],
})
export class SecondFactorModule {}
