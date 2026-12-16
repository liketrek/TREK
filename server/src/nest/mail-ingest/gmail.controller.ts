import type { User } from '../../types';
import { RuntimeEnvService } from '../app-config/runtime-env.service';
import { CookieAuthGuard } from '../auth-core/cookie-auth.guard';
import { CurrentUser } from '../auth-core/current-user.decorator';
import { Public } from '../auth-core/public.decorator';
import { refuseForDemoAccount } from '../common/demo-write';
import { DomainError } from '../common/domain-error';
import { RateLimitService } from '../common/rate-limit.service';
import { ResponseContract } from '../common/response-contract';
import { GmailHistoryService } from './gmail-history.service';
import { GmailService } from './gmail.service';
import { MailIngestNotifyService } from './mail-ingest-notify.service';
import { Body, Controller, Get, HttpCode, Logger, Post, Query, Res, UseGuards } from '@nestjs/common';
import {
  gmailCallbackSchema,
  gmailConnectSchema,
  gmailConnectRequestSchema,
  gmailStatusSchema,
  gmailDiscoveryRequestSchema,
  gmailHistoryRequestSchema,
  gmailHistoryPreviewSchema,
  gmailHistoryDiscoverySchema,
  gmailHistoryConfirmSchema,
  gmailHistoryCreatedSchema,
} from '@trek/shared';

import type { Response } from 'express';
import { createZodDto } from 'nestjs-zod';

export class GmailCallbackDto extends createZodDto(gmailCallbackSchema) {}
export class GmailConnectRequestDto extends createZodDto(gmailConnectRequestSchema) {}
export class GmailHistoryRequestDto extends createZodDto(gmailHistoryRequestSchema) {}
export class GmailDiscoveryRequestDto extends createZodDto(gmailDiscoveryRequestSchema) {}
export class GmailHistoryConfirmDto extends createZodDto(gmailHistoryConfirmSchema) {}

@Controller('api/mail-ingest/gmail')
export class GmailController {
  private readonly jobs = new Map<number, {
    id: string;
    generation: string;
    progress: Extract<import('@trek/shared').GmailDiscoveryEvent, { type: 'phase' }>;
    result: ReturnType<GmailHistoryService['discover']>;
    listeners: Set<(event: import('@trek/shared').GmailDiscoveryEvent) => void>;
  }>();

  private async background(userId: number, listener: (event: import('@trek/shared').GmailDiscoveryEvent) => void, response: Response, resumeId?: string) {
    const generation = await this.gmail.discoveryGeneration(userId);
    let active = this.jobs.get(userId);
    if (resumeId && (active?.id !== resumeId || active.generation !== generation)) throw new DomainError(410, 'Discovery expired');
    if (!active || active.generation !== generation) {
      const progress: Extract<import('@trek/shared').GmailDiscoveryEvent, { type: 'phase' }> = { type: 'phase', phase: 'flights' };
      const job = { id: crypto.randomUUID(), generation, progress, listeners: new Set<typeof listener>(), result: Promise.resolve().then(() => this.history.discover(userId, event => {
        if (this.jobs.get(userId) !== job) throw new DomainError(409, 'Discovery stopped');
        if (event.type === 'phase') {
          progress.phase = event.phase;
          progress.checked = event.checked ?? progress.checked;
          progress.destinations = event.destinations ?? progress.destinations;
        }
        for (const notify of job.listeners) notify(event);
      })) };
      this.jobs.set(userId, job);
      const remove = () => { if (this.jobs.get(userId) === job) this.jobs.delete(userId); };
      void job.result.then(async () => {
        setTimeout(remove, 600000).unref();
        await this.gmail.requireGeneration(userId, generation);
        if (this.jobs.get(userId) === job) await this.notifications.discoveryComplete(userId);
      }, remove).catch(() => undefined);
      active = job;
    }
    const job = active;
    const detach = () => job.listeners.delete(listener);
    if (!response.destroyed) job.listeners.add(listener);
    response.once?.('close', detach);
    try {
      listener({ ...job.progress, discovery_id: job.id });
      const result = await job.result;
      await this.gmail.requireGeneration(userId, generation);
      if (this.jobs.get(userId) !== job) throw new DomainError(409, 'Discovery stopped');
      return result;
    } finally {
      detach();
      response.off?.('close', detach);
      if (!response.destroyed && !job.listeners.size && this.jobs.get(userId) === job) this.jobs.delete(userId);
    }
  }

  constructor(
    private readonly gmail: GmailService,
    private readonly rateLimit: RateLimitService,
    private readonly history: GmailHistoryService,
    private readonly env: RuntimeEnvService,
    private readonly notifications: MailIngestNotifyService,
  ) {}

  private async allow(user: User): Promise<void> {
    refuseForDemoAccount(user, 'Gmail accounts cannot be connected in demo mode.');
    if (!(await this.rateLimit.check('gmail-connect-scan', String(user.id), 10, 60_000, Date.now()))) {
      throw new DomainError(429, 'Too many Gmail requests. Try again in a minute.');
    }
  }

  @Get('status')
  @UseGuards(CookieAuthGuard)
  @ResponseContract(gmailStatusSchema)
  async status(@CurrentUser() user: User) {
    const status = await this.gmail.status(user.id);
    const job = this.jobs.get(user.id);
    if (status.connected && job && job.generation === await this.gmail.discoveryGeneration(user.id)) {
      return { ...status, discovery_id: job.id };
    }
    return status;
  }

  @Post('connect')
  @UseGuards(CookieAuthGuard)
  @HttpCode(200)
  @ResponseContract(gmailConnectSchema)
  async connect(@CurrentUser() user: User, @Body() body: GmailConnectRequestDto) {
    await this.allow(user);
    return this.gmail.connect(user.id, body.native);
  }

  @Get('callback')
  @Public('Relays OAuth parameters only; authenticated completion validates user-bound state and PKCE.')
  // response-contract-exempt: Redirect only; authorization is consumed by the authenticated completion endpoint.
  callback(@Query() query: GmailCallbackDto, @Res() response: Response) {
    const params = new URLSearchParams({ state: query.state });
    if (query.code) params.set('code', query.code);
    if (query.error) params.set('error', query.error);
    response.setHeader('Referrer-Policy', 'no-referrer');
    response.setHeader('Cache-Control', 'no-store');
    response.redirect(
      query.state.startsWith('native.')
        ? `com.liketrek.trek://gmail?${params}`
        : `${this.env.appUrl()?.replace(/\/$/, '') ?? ''}/travel-discovery#gmail?${params}`,
    );
  }

  @Post('complete')
  @UseGuards(CookieAuthGuard)
  @HttpCode(200)
  @ResponseContract(gmailStatusSchema)
  async complete(@CurrentUser() user: User, @Body() body: GmailCallbackDto) {
    await this.allow(user);
    await this.gmail.callback(user.id, body.state, body.error ? undefined : body.code);
    return this.gmail.status(user.id);
  }

  @Post('scan')
  @UseGuards(CookieAuthGuard)
  @HttpCode(200)
  @ResponseContract(gmailStatusSchema)
  async scan(@CurrentUser() user: User) {
    await this.allow(user);
    await this.gmail.scan(user.id);
    return this.gmail.status(user.id);
  }

  @Post('disconnect')
  @UseGuards(CookieAuthGuard)
  @HttpCode(200)
  @ResponseContract(gmailStatusSchema)
  async disconnect(@CurrentUser() user: User) {
    await this.allow(user);
    await this.gmail.disconnect(user.id);
    this.jobs.delete(user.id);
    return this.gmail.status(user.id);
  }

  @Post('history/preview')
  @UseGuards(CookieAuthGuard)
  @HttpCode(200)
  @ResponseContract(gmailHistoryPreviewSchema)
  async preview(@CurrentUser() user: User, @Body() body: GmailHistoryRequestDto) {
    await this.allow(user);
    return this.history.preview(user.id, body.country, body.month);
  }

  @Post('history/discover')
  @UseGuards(CookieAuthGuard)
  @HttpCode(200)
  @ResponseContract(gmailHistoryDiscoverySchema)
  async discover(@CurrentUser() user: User, @Body() body: GmailDiscoveryRequestDto = {}) {
    await this.allow(user);
    if (body.discovery_id || body.stop || body.background) throw new DomainError(400, 'Background discovery requires streaming');
    if (body.full || body.gaps) return this.history.discover(user.id, undefined, body.month, body.full, body.gaps);
    return this.history.discover(user.id, undefined, body.month);
  }

  @Post('history/discover/stream')
  @UseGuards(CookieAuthGuard)
  @HttpCode(200)
  // response-contract-exempt: Authenticated NDJSON events use the shared discovery contract.
  async discoverStream(@CurrentUser() user: User, @Res() response: Response, @Body() body: GmailDiscoveryRequestDto = {}) {
    await this.allow(user);
    if (body.month && body.month > new Date().toISOString().slice(0, 7)) {
      throw new DomainError(400, 'Choose a current or past month.');
    }
    response.setHeader('Content-Type', 'application/x-ndjson');
    response.setHeader('Cache-Control', 'no-store, no-transform');
    response.setHeader('X-Accel-Buffering', 'no');
    response.flushHeaders();
    let phase = 'start';
    let checked = 0;
    let periodIndex: number | undefined;
    const emit = (event: import('@trek/shared').GmailDiscoveryEvent) => {
      if (event.type === 'phase') {
        if (phase !== event.phase) periodIndex = undefined;
        phase = event.phase;
        checked = event.checked ?? checked;
        periodIndex = event.period?.index ?? periodIndex;
      }
      if (response.destroyed && backgroundStream) return;
      if (response.destroyed) throw new Error('Discovery client disconnected');
      response.write(`${JSON.stringify(event)}\n`);
    };
    const backgroundStream = body.discovery_id || body.background || (!body.full && !body.gaps && !body.month && this.jobs.has(user.id));
    const heartbeat = setInterval(() => { if (!response.destroyed) response.write('\n'); }, 15_000);
    try {
      if (body.stop) {
        if (!body.discovery_id) throw new DomainError(400, 'Missing discovery ID');
        if (this.jobs.get(user.id)?.id === body.discovery_id) this.jobs.delete(user.id);
        emit({ type: 'complete', result: { previews: [], truncated: false } });
        return;
      }
      const result = backgroundStream
        ? await this.background(user.id, emit, response, body.discovery_id)
        : body.full || body.gaps ? await this.history.discover(user.id, emit, body.month, body.full, body.gaps)
        : await this.history.discover(user.id, emit, body.month);
      emit({ type: 'complete', result });
    } catch (error) {
      const providerStatus = error instanceof Error ? /^Gmail request failed \((\d{3})\)$/.exec(error.message)?.[1] : undefined;
      const reason = response.destroyed ? 'disconnected' : providerStatus ? 'gmail'
        : error instanceof Error && error.name === 'TimeoutError' ? 'timeout'
        : error instanceof DomainError ? 'request' : 'internal';
      Logger.warn({ event: 'gmail.history.interrupted', phase, periodIndex, checked, reason, providerStatus }, GmailController.name);
      if (!response.destroyed) emit({ type: 'error' });
    } finally {
      clearInterval(heartbeat);
      response.end();
    }
  }

  @Post('history/confirm')
  @UseGuards(CookieAuthGuard)
  @HttpCode(200)
  @ResponseContract(gmailHistoryCreatedSchema)
  async confirm(@CurrentUser() user: User, @Body() body: GmailHistoryConfirmDto) {
    await this.allow(user);
    return this.history.confirm(user.id, user.role, body.preview_id, body.title, body.indexes, body.expense_indexes,
      body.existing_trip_id, body.document_indexes);
  }
}
