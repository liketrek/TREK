import { withRequestContext } from '../database/request-context';
import { SESSION_ACTIVITY, type SessionActivity } from '../realtime/session-activity.types';
import { SessionsModule } from './sessions.module';
import { SessionsService } from './sessions.service';
import { MikroORM } from '@mikro-orm/core';
import { Global, Module } from '@nestjs/common';

/**
 * Binds the gateway's activity port to the existing session service. The
 * heartbeat touches sessions from a timer that no request wraps, so every
 * touch runs in a request context of its own.
 */
@Global()
@Module({
  imports: [SessionsModule],
  providers: [
    {
      provide: SESSION_ACTIVITY,
      inject: [SessionsService, MikroORM],
      useFactory: (sessions: SessionsService, orm: MikroORM): SessionActivity => ({
        touchLastSeen: (sessionId, now) => withRequestContext(orm, () => sessions.touchLastSeen(sessionId, now)),
      }),
    },
  ],
  exports: [SESSION_ACTIVITY],
})
export class SessionActivityModule {}
