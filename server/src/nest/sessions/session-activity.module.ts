import { SESSION_ACTIVITY } from '../realtime/session-activity.types';
import { SessionsModule } from './sessions.module';
import { SessionsService } from './sessions.service';
import { Global, Module } from '@nestjs/common';

/** Binds the gateway's activity port to the existing session service. */
@Global()
@Module({
  imports: [SessionsModule],
  providers: [{ provide: SESSION_ACTIVITY, useExisting: SessionsService }],
  exports: [SESSION_ACTIVITY],
})
export class SessionActivityModule {}
