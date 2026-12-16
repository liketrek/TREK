import { mailIngestConfig } from '../app-config/tokens';
import { DomainError } from '../common/domain-error';
import { UnitOfWork } from '../database/unit-of-work';
import { CronRegistrarService } from '../scheduling/cron-registrar.service';
import { SettingsService } from '../settings/settings.service';
import { GmailClient, GMAIL_SCOPE } from './gmail.client';
import { isPassingRefusal, MailIngestIntakeService } from './mail-ingest-intake.service';
import { MailIngestProcessJob } from './mail-ingest-process.job';
import { MailIngestSettingsService } from './mail-ingest-settings.service';
import { Inject, Injectable, type OnApplicationBootstrap } from '@nestjs/common';
import type { ConfigType } from '@nestjs/config';
import type { GmailDiscoveryEvent } from '@trek/shared';

import { createHash, randomBytes } from 'node:crypto';
import { z } from 'zod';

const connectionSchema = z.object({
  generation: z.string().default(''),
  scanUntil: z.number().default(0),
  email: z.string().optional(),
  refreshToken: z.string().optional(),
  stateHash: z.string().optional(),
  stateUntil: z.number().optional(),
  verifier: z.string().optional(),
  pageToken: z.string().optional(),
  seen: z.array(z.string()).default([]),
  lastScan: z.string().nullable().default(null),
  error: z.string().nullable().default(null),
});
type Connection = z.infer<typeof connectionSchema>;

type Period = NonNullable<Extract<GmailDiscoveryEvent, { type: 'phase' }>['period']>;
const historyLimit = 100;
const searchConcurrency = 4;
const downloadConcurrency = 3;

function historyPeriods(current: string, focus?: string) {
  const [year, month] = (focus ?? current).split('-').map(Number);
  const start = (offset: number) => new Date(Date.UTC(year, month - 1 + offset, 1)).toISOString().slice(0, 7);
  const boundary = (offset: number) => `${start(offset).replace('-', '/')}/01`;
  const offsets = focus ? (focus < current ? [0, 1] : [0]) : Array.from({ length: 24 }, (_, index) => -index);
  const periods = offsets.map((offset) => ({
    month: start(offset), earlier: false, range: `after:${boundary(offset)} before:${boundary(offset + 1)}`,
  }));
  const oldest = Math.min(...offsets);
  periods.push({ month: start(oldest), earlier: true, range: `before:${boundary(oldest)}` });
  return periods;
}

@Injectable()
export class GmailService implements OnApplicationBootstrap {
  constructor(
    @Inject(mailIngestConfig.KEY) private readonly config: ConfigType<typeof mailIngestConfig>,
    private readonly settings: SettingsService,
    private readonly prefs: MailIngestSettingsService,
    private readonly gmail: GmailClient,
    private readonly intake: MailIngestIntakeService,
    private readonly process: MailIngestProcessJob,
    private readonly registrar: CronRegistrarService,
    private readonly uow: UnitOfWork,
  ) {}

  /** @txIndependent each user's scan commits independently of other accounts. */
  onApplicationBootstrap(): void {
    this.registrar.register('gmail-reservations', '*/5 * * * *', async () => {
      if (!(await this.prefs.isAvailable()) || !this.configured()) return;
      for (const userId of await this.settings.gmailConnectionUsers()) {
        await this.scan(userId);
      }
    });
  }

  private configured(): boolean {
    return !!(this.config.gmailClientId && this.config.gmailClientSecret && this.config.gmailRedirectUri);
  }

  private async read(userId: number): Promise<Connection> {
    const value = await this.settings.readGmailConnection(userId);
    return connectionSchema.parse(value ? JSON.parse(value) : {});
  }

  private write(userId: number, value: Connection): Promise<void> {
    return this.settings.writeGmailConnection(userId, JSON.stringify(value));
  }

  async status(userId: number) {
    const connection = await this.read(userId);
    return {
      configured: this.configured(),
      connected: !!connection.refreshToken,
      email: connection.email ?? null,
      last_scan: connection.lastScan,
      error: connection.error,
    };
  }

  private async requireEnabled(userId: number): Promise<void> {
    if (!this.configured()) throw new DomainError(503, 'Gmail connection is not configured on this server');
    if (!(await this.prefs.isAvailable()) || !(await this.prefs.prefsOf(userId)).enabled) {
      throw new DomainError(403, 'Enable booking email import before connecting Gmail');
    }
  }

  async connect(userId: number, native = false) {
    await this.requireEnabled(userId);
    const state = `${native ? 'native.' : ''}${randomBytes(32).toString('base64url')}`;
    const verifier = randomBytes(32).toString('base64url');
    await this.uow.transactional(async () => {
      const connection = await this.read(userId);
      await this.write(userId, {
        ...connection,
        generation: this.hash(state),
        stateHash: this.hash(state),
        stateUntil: Date.now() + 600_000,
        verifier,
      });
    });
    const query = new URLSearchParams({
      client_id: this.config.gmailClientId!,
      redirect_uri: this.config.gmailRedirectUri!,
      response_type: 'code',
      scope: GMAIL_SCOPE,
      access_type: 'offline',
      prompt: 'consent',
      state,
      code_challenge: this.hash(verifier),
      code_challenge_method: 'S256',
    });
    return { url: `https://accounts.google.com/o/oauth2/v2/auth?${query}` };
  }

  /** @txIndependent consume authorization before network I/O; store credentials only after validating the generation. */
  async callback(userId: number, state: string, code?: string): Promise<void> {
    await this.requireEnabled(userId);
    const pending = await this.uow.transactional(async () => {
      const connection = await this.read(userId);
      if (
        !state ||
        connection.stateHash !== this.hash(state) ||
        (connection.stateUntil ?? 0) < Date.now() ||
        !connection.verifier
      ) {
        throw new DomainError(400, 'Gmail authorization expired. Connect again.');
      }
      const verifier = connection.verifier;
      const { stateHash: _state, stateUntil: _until, verifier: _verifier, ...rest } = connection;
      await this.write(userId, rest);
      return verifier;
    });
    if (!code) return;
    const token = await this.gmail.token(
      new URLSearchParams({
        client_id: this.config.gmailClientId!,
        client_secret: this.config.gmailClientSecret!,
        redirect_uri: this.config.gmailRedirectUri!,
        grant_type: 'authorization_code',
        code,
        code_verifier: pending,
      }),
    );
    if (!token.refresh_token || !token.scope?.split(' ').includes(GMAIL_SCOPE)) {
      throw new DomainError(400, 'Gmail read access was not granted. Connect again and allow read access.');
    }
    const email = await this.gmail.profile(token.access_token);
    await this.uow.transactional(async () => {
      const current = await this.read(userId);
      if (current.generation !== this.hash(state))
        throw new DomainError(400, 'Gmail connection changed. Connect again.');
      await this.write(
        userId,
        connectionSchema.parse({ email, refreshToken: token.refresh_token, generation: current.generation }),
      );
    });
  }

  async discoveryGeneration(userId: number) {
    const connection = await this.read(userId);
    await this.requireGeneration(userId, connection.generation);
    return connection.generation;
  }

  async discoveryProfile(userId: number) {
    return this.hash(JSON.stringify(await this.prefs.prefsOf(userId)));
  }

  async loadDiscovery(userId: number, kind: 'reads' | 'choices') {
    await this.requireEnabled(userId);
    const connection = await this.read(userId);
    if (!connection.refreshToken) return;
    const text = await this.settings.readDiscoveryData(userId, kind);
    if (!text) return;
    const record = JSON.parse(text);
    if (record.generation === connection.generation && record.version === 1) return record.value as string;
  }

  async saveDiscovery(userId: number, generation: string, kind: 'reads' | 'choices', value: string) {
    await this.requireGeneration(userId, generation);
    await this.settings.writeDiscoveryData(userId, kind, JSON.stringify({ generation, version: 1, value }));
  }

  async disconnect(userId: number): Promise<void> {
    await this.settings.writeDiscoveryData?.(userId, 'reads', '');
    await this.settings.writeDiscoveryData?.(userId, 'choices', '');
    await this.uow.transactional(() =>
      this.write(userId, connectionSchema.parse({ generation: randomBytes(32).toString('base64url') })),
    );
  }

  private async historyAccess(userId: number, generation?: string) {
    await this.requireEnabled(userId);
    const connection = await this.read(userId);
    if (!connection.refreshToken) throw new DomainError(400, 'Connect Gmail before searching past trips');
    if (generation !== undefined && connection.generation !== generation)
      throw new DomainError(409, 'Gmail connection changed. Search again.');
    const token = await this.gmail.token(
      new URLSearchParams({
        client_id: this.config.gmailClientId!,
        client_secret: this.config.gmailClientSecret!,
        grant_type: 'refresh_token',
        refresh_token: connection.refreshToken,
      }),
    );
    return { token, connection };
  }

  async historyReader(userId: number, generation: string) {
    const { token } = await this.historyAccess(userId, generation);
    return async (id: string) => {
      await this.requireGeneration(userId, generation);
      const raw = await this.gmail.message(token.access_token, id);
      await this.requireGeneration(userId, generation);
      return raw;
    };
  }

  async historicalMessages(
    userId: number,
    query: string,
    stream?: {
      priority?: string;
      targeted?: string[];
      replay?: (id: string, generation: string) => (() => Promise<void>) | undefined;
      limit?: number;
      generation?: string;
      calendar?: { current: string; focus?: string; progress: (period: Period) => void };
      seen: Pick<ReadonlySet<string>, 'has'>;
      consume: (message: { id: string; raw: Buffer }, generation: string) => Promise<void>;
    },
  ) {
    const { token, connection } = await this.historyAccess(userId, stream?.generation);
    const messages: { id: string; raw: Buffer }[] = [];
    const seen = new Set<string>();
    const consumeMessage = async (id: string, raw: Buffer) => {
      await this.requireGeneration(userId, connection.generation);
      if (stream) await stream.consume({ id, raw }, connection.generation);
      else messages.push({ id, raw });
    };
    if (stream?.calendar) {
      const { current, focus, progress } = stream.calendar;
      const periods = stream.targeted?.map(() => ({ month: current, earlier: false, range: '' })) ?? historyPeriods(current, focus);
      const batches = periods.map(({ month, earlier, range }, index) => {
        const period = { month, earlier, index: index + 1, total: periods.length, checked: 0, limited: false };
        const ids: string[] = [];
        return { period, ids, range, next: undefined as string | undefined, take: 0 };
      });
      let remaining = Math.min(historyLimit, stream.limit ?? historyLimit);
      for (let round = 0; round < (stream.targeted ? 1 : 5) && remaining; round++) {
        const pending = batches.filter((batch) => !round || batch.next);
        for (let offset = 0; offset < pending.length; offset += searchConcurrency) {
          const group = pending.slice(offset, offset + searchConcurrency);
          await this.requireGeneration(userId, connection.generation);
          for (const { period } of group) progress({ ...period, stage: 'searching' });
          const pages = await Promise.all(group.map(async (batch) => {
            const page = await this.gmail.list(token.access_token, batch.next, stream.targeted?.[batch.period.index - 1] ?? `${query} ${batch.range}`);
            const priority = !round && stream.priority && (page.nextPageToken || page.messages?.length)
              ? await this.gmail.list(token.access_token, undefined, `${stream.priority} ${batch.range}`)
              : undefined;
            return { batch, page, priority };
          }));
          for (const { batch, page, priority } of pages) {
            batch.next = page.nextPageToken;
            for (const { id } of [...(priority?.messages ?? []), ...(page.messages ?? [])]) {
              if (seen.has(id) || stream.seen.has(id)) continue;
              seen.add(id);
              batch.ids.push(id);
            }
          }
        }
        while (remaining && batches.some((batch) => batch.take < batch.ids.length)) {
          for (const batch of batches) {
            if (!remaining) break;
            if (batch.take < batch.ids.length) {
              batch.take++;
              remaining--;
            }
          }
        }
        if (!batches.some((batch) => batch.next)) break;
      }
      let limited = false;
      const selected = batches.flatMap(({ ids, take }) => ids.slice(0, take));
      let offset = 0;
      let downloads: (Buffer | (() => Promise<void>))[] = [];
      for (const { period, ids, take, next } of batches) {
        period.limited = Boolean(next) || ids.length > take;
        limited ||= period.limited;
        while (period.checked < take) {
          progress({ ...period, stage: 'reading' });
          const slot = offset % downloadConcurrency;
          if (!slot) {
            await this.requireGeneration(userId, connection.generation);
            downloads = await Promise.all(selected.slice(offset, offset + downloadConcurrency)
              .map((id) => stream.replay?.(id, connection.generation) ?? this.gmail.message(token.access_token, id)));
          }
          const download = downloads[slot];
          if (typeof download === 'function') {
            await this.requireGeneration(userId, connection.generation);
            await download();
          } else await consumeMessage(selected[offset], download);
          offset++;
          period.checked++;
        }
        progress({ ...period, stage: 'done' });
      }
      await this.requireGeneration(userId, connection.generation);
      return { generation: connection.generation, messages, truncated: limited };
    }
    let pageToken: string | undefined;
    let truncated = false;
    const searches = stream?.priority ? [stream.priority, query] : [query];
    for (const search of searches) {
      pageToken = undefined;
      const pageLimit = search === query ? 5 : 2;
      for (let pageIndex = 0; pageIndex < pageLimit; pageIndex++) {
        const page = await this.gmail.list(token.access_token, pageToken, search);
        for (const { id } of page.messages ?? []) {
          if (seen.has(id) || stream?.seen.has(id)) continue;
          if (seen.size >= historyLimit) {
            truncated = true;
            break;
          }
          seen.add(id);
          await consumeMessage(id, await this.gmail.message(token.access_token, id));
        }
        pageToken = page.nextPageToken;
        if (!pageToken || truncated) break;
      }
      truncated ||= !!pageToken && search === query;
    }
    await this.requireGeneration(userId, connection.generation);
    return { generation: connection.generation, messages, truncated };
  }

  async requireGeneration(userId: number, generation: string): Promise<void> {
    await this.requireEnabled(userId);
    const current = await this.read(userId);
    if (!current.refreshToken || current.generation !== generation) {
      throw new DomainError(409, 'Gmail connection changed. Search again.');
    }
  }

  /** @txIndependent acquire a lease, then checkpoint each imported message without holding a transaction over network I/O. */
  async scan(userId: number): Promise<void> {
    if (!(await this.prefs.isAvailable()) || !this.configured() || !(await this.prefs.prefsOf(userId)).enabled) return;
    const connection = await this.uow.transactional(async () => {
      const current = await this.read(userId);
      if (!current.refreshToken || current.scanUntil > Date.now()) return null;
      current.scanUntil = Date.now() + 10 * 60_000;
      await this.write(userId, current);
      return current;
    });
    if (!connection?.refreshToken) return;
    try {
      const token = await this.gmail.token(
        new URLSearchParams({
          client_id: this.config.gmailClientId!,
          client_secret: this.config.gmailClientSecret!,
          grant_type: 'refresh_token',
          refresh_token: connection.refreshToken,
        }),
      );
      const page = await this.gmail.list(token.access_token, connection.pageToken);
      const seen = new Set(connection.seen);
      for (const message of page.messages ?? []) {
        if (seen.has(message.id)) continue;
        const raw = await this.gmail.message(token.access_token, message.id);
        const current = await this.read(userId);
        if (
          current.generation !== connection.generation ||
          current.scanUntil !== connection.scanUntil ||
          current.scanUntil <= Date.now() ||
          !(await this.prefs.prefsOf(userId)).enabled
        )
          return;
        const outcome = await this.intake.upload(raw, userId);
        if (outcome.status === 'refused' && isPassingRefusal(outcome.reason)) break;
        seen.add(message.id);
        connection.seen = [...seen].slice(-10_000);
        await this.saveScan(userId, connection);
        this.process.runSoon();
      }
      const complete = (page.messages ?? []).every((message) => seen.has(message.id));
      if (complete) connection.pageToken = page.nextPageToken;
      connection.lastScan = new Date().toISOString();
      connection.error = null;
      await this.saveScan(userId, connection);
    } catch {
      connection.error = 'Gmail scan failed. Try again or reconnect your account.';
      await this.saveScan(userId, connection);
    } finally {
      await this.uow.transactional(async () => {
        const current = await this.read(userId);
        if (current.generation === connection.generation && current.scanUntil === connection.scanUntil) {
          await this.write(userId, { ...current, scanUntil: 0 });
        }
      });
    }
  }

  private async saveScan(userId: number, connection: Connection): Promise<void> {
    await this.uow.transactional(async () => {
      const current = await this.read(userId);
      if (current.generation !== connection.generation || current.scanUntil !== connection.scanUntil) return;
      await this.write(userId, {
        ...current,
        seen: connection.seen,
        pageToken: connection.pageToken,
        lastScan: connection.lastScan,
        error: connection.error,
      });
    });
  }

  private hash(value: string): string {
    return createHash('sha256').update(value).digest('base64url');
  }
}
