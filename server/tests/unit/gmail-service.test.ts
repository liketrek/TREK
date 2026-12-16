import { mailIngestConfig } from '../../src/nest/app-config/tokens';
import { UnitOfWork } from '../../src/nest/database/unit-of-work';
import { GmailClient, GMAIL_SCOPE } from '../../src/nest/mail-ingest/gmail.client';
import { GmailService } from '../../src/nest/mail-ingest/gmail.service';
import { MailIngestIntakeService } from '../../src/nest/mail-ingest/mail-ingest-intake.service';
import { MailIngestProcessJob } from '../../src/nest/mail-ingest/mail-ingest-process.job';
import { MailIngestSettingsService } from '../../src/nest/mail-ingest/mail-ingest-settings.service';
import { CronRegistrarService } from '../../src/nest/scheduling/cron-registrar.service';
import { SettingsService } from '../../src/nest/settings/settings.service';
import { Test } from '@nestjs/testing';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

describe('Gmail connection lifecycle', () => {
  const records = new Map<number, string>();
  const gmail = {
    token: vi.fn(),
    profile: vi.fn(),
    list: vi.fn(),
    message: vi.fn(),
  };
  const intake = { upload: vi.fn() };
  let service: GmailService;
  let close: () => Promise<void>;

  beforeEach(async () => {
    records.clear();
    vi.resetAllMocks();
    gmail.token.mockResolvedValue({ access_token: 'access', refresh_token: 'refresh', scope: GMAIL_SCOPE });
    gmail.profile.mockResolvedValue('traveler@example.com');
    gmail.list.mockResolvedValue({ messages: [{ id: 'abc123' }] });
    gmail.message.mockResolvedValue(Buffer.from('booking'));
    intake.upload.mockResolvedValue({ status: 'duplicate', messageId: 1 });
    const moduleRef = await Test.createTestingModule({
      providers: [
        GmailService,
        {
          provide: mailIngestConfig.KEY,
          useValue: {
            gmailClientId: 'client',
            gmailClientSecret: 'secret',
            gmailRedirectUri: 'https://trek.example/api/mail-ingest/gmail/callback',
          },
        },
        {
          provide: SettingsService,
          useValue: {
            readGmailConnection: async (userId: number) => records.get(userId) ?? null,
            writeGmailConnection: async (userId: number, value: string) => {
              records.set(userId, value);
            },
          },
        },
        {
          provide: MailIngestSettingsService,
          useValue: { isAvailable: async () => true, prefsOf: async () => ({ enabled: true }) },
        },
        { provide: GmailClient, useValue: gmail },
        { provide: MailIngestIntakeService, useValue: intake },
        { provide: MailIngestProcessJob, useValue: { runSoon: vi.fn() } },
        { provide: CronRegistrarService, useValue: { register: vi.fn() } },
        { provide: UnitOfWork, useValue: { transactional: async (work: () => Promise<unknown>) => work() } },
      ],
    }).compile();
    service = moduleRef.get(GmailService);
    close = () => moduleRef.close();
  });

  afterEach(async () => {
    await close();
    vi.restoreAllMocks();
  });

  async function connect() {
    const result = await service.connect(1);
    const state = new URL(result.url).searchParams.get('state')!;
    await service.callback(1, state, 'code');
    return state;
  }

  it('uses read-only consent and consumes user-bound authorization once', async () => {
    const result = await service.connect(1);
    const url = new URL(result.url);
    expect(url.searchParams.get('scope')).toBe(GMAIL_SCOPE);
    expect(url.searchParams.get('code_challenge_method')).toBe('S256');
    const state = url.searchParams.get('state')!;
    await expect(service.callback(2, state, 'code')).rejects.toThrow('expired');
    await service.callback(1, state, 'code');
    await expect(service.callback(1, state, 'code')).rejects.toThrow('expired');
    expect(await service.status(1)).toMatchObject({ connected: true, email: 'traveler@example.com' });
    expect(JSON.stringify(await service.status(1))).not.toContain('refresh');
  });

  it('binds native authorization to its initiating user and consumes it once', async () => {
    const result = await service.connect(1, true);
    const state = new URL(result.url).searchParams.get('state') ?? '';
    expect(state).toMatch(/^native\.[A-Za-z0-9_-]{43}$/);
    await expect(service.callback(2, state, 'code')).rejects.toThrow('expired');
    expect(gmail.token).not.toHaveBeenCalled();
    await service.callback(1, state, 'code');
    await expect(service.callback(1, state, 'code')).rejects.toThrow('expired');
    expect(await service.status(1)).toMatchObject({ connected: true });
  });

  it('searches historical mail without advancing the background cursor and bounds pagination', async () => {
    await connect();
    const before = records.get(1);
    gmail.list.mockResolvedValue({ messages: [{ id: 'abc123' }], nextPageToken: 'next' });
    const result = await service.historicalMessages(1, 'before:2026/02/01 flight');
    expect(result.messages).toHaveLength(1);
    expect(result.truncated).toBe(true);
    expect(gmail.list).toHaveBeenCalledTimes(5);
    expect(gmail.list).toHaveBeenCalledWith('access', undefined, 'before:2026/02/01 flight');
    expect(records.get(1)).toBe(before);
  });

  it('streams priority matches before the next search and skips mail already read in either search', async () => {
    await connect();
    gmail.list.mockResolvedValueOnce({ messages: [{ id: 'first' }] }).mockResolvedValueOnce({
      messages: [{ id: 'first' }, { id: 'second' }, { id: 'cached' }],
    });
    const order: string[] = [];
    const result = await service.historicalMessages(1, 'flight', {
      priority: 'subject:itinerary',
      seen: new Set(['cached']),
      consume: async ({ id }) => { order.push(`${id}-${gmail.list.mock.calls.length}`); },
    });
    expect(order).toEqual(['first-1', 'second-2']);
    expect(result.messages).toHaveLength(0);
    expect(result.truncated).toBe(false);
  });

  it('overlaps calendar requests within bounds and consumes messages in order', async () => {
    await connect();
    const ids = Array.from({ length: 12 }, (_, index) => `mail-${index}`);
    const consumed: string[] = [];
    const active = { list: 0, message: 0 };
    const peak = { ...active };
    async function latency(kind: keyof typeof active, delay: number) {
      active[kind]++;
      peak[kind] = Math.max(peak[kind], active[kind]);
      await new Promise((resolve) => setTimeout(resolve, delay));
      active[kind]--;
    }
    gmail.list.mockImplementation(async (_access, _page, query: string) => {
      await latency('list', 100);
      return query.includes('after:2026/12/01') ? { messages: ids.map((id) => ({ id })) } : {};
    });
    gmail.message.mockImplementation(async (_access, id: string) => {
      await latency('message', id === ids[0] ? 200 : 100);
      return Buffer.from(id);
    });
    vi.useFakeTimers();
    try {
      const start = Date.now();
      const scan = service.historicalMessages(1, 'flight', {
        calendar: { current: '2026-12', progress: vi.fn() }, seen: new Set(),
        consume: async ({ raw }) => { consumed.push(raw.toString()); },
      });
      await vi.runAllTimersAsync();
      await scan;
      expect(consumed).toEqual(ids);
      expect(Date.now() - start).toBeLessThanOrEqual(1200);
      expect(peak).toEqual({ list: 4, message: 3 });
    } finally {
      vi.useRealTimers();
    }
  });

  it('replays a checkpoint without downloading the same mail again', async () => {
    await connect();
    gmail.list.mockResolvedValue({ messages: [{ id: 'old' }, { id: 'new' }] });
    gmail.message.mockResolvedValue(Buffer.from('test'));
    const order: string[] = [];
    await service.historicalMessages(1, 'hotel', {
      calendar: { current: '2026-12', progress: vi.fn() }, seen: new Set(),
      replay: (id) => id === 'old' ? async () => { order.push(id); } : undefined,
      consume: async ({ id }) => { order.push(id); },
    });
    expect(order).toEqual(['old', 'new']);
    expect(gmail.message).toHaveBeenCalledTimes(1);
  });

  it('reserves reads for older months despite more than 100 recent results', async () => {
    await connect();
    const before = records.get(1);
    const progress = vi.fn();
    const consumed: string[] = [];
    gmail.list.mockImplementation(async (_access, _page, query: string) => {
      if (/after:2026\/(0[7-9]|1[012])\//.test(query)) {
        return { messages: Array.from({ length: 20 }, (_, index) => ({ id: `${query}-${index}` })) };
      }
      if (query.includes('after:2025/11/01 before:2025/12/01')) return { messages: [{ id: 'ticket' }, { id: 'cached' }] };
      if (query.includes('after:2025/12/01 before:2026/01/01')) return { messages: [{ id: 'return' }] };
      return { messages: [] };
    });
    const result = await service.historicalMessages(1, 'flight', {
      calendar: { current: '2026-12', progress }, seen: new Set(['cached']),
      consume: async ({ id }) => { consumed.push(id); },
    });
    expect(consumed).toHaveLength(100);
    expect(consumed).toEqual(expect.arrayContaining(['ticket', 'return']));
    expect(consumed).not.toContain('cached');
    expect(result.truncated).toBe(true);
    expect(progress).toHaveBeenCalledWith(expect.objectContaining({ month: '2025-11', checked: 1, limited: false, stage: 'done' }));
    expect(progress).toHaveBeenCalledWith(expect.objectContaining({ month: '2026-12', limited: true, stage: 'done' }));
    expect(gmail.list).toHaveBeenCalledWith('access', undefined, 'flight before:2025/01/01');
    expect(records.get(1)).toBe(before);
  });

  it('targets two consecutive months and older purchases, honoring priority and pagination', async () => {
    await connect();
    const consumed: string[] = [];
    gmail.list.mockImplementation(async (_access, page, query: string) => {
      if (page) return { messages: [{ id: 'last' }] };
      if (query.startsWith('priority')) return { messages: [{ id: 'ticket' }] };
      if (query.includes('after:2025/12/01')) return { messages: [{ id: 'other' }, { id: 'ticket' }], nextPageToken: 'page' };
      if (query === 'flight before:2025/12/01') return { messages: [{ id: 'advance' }] };
      return {};
    });
    const result = await service.historicalMessages(1, 'flight', {
      priority: 'priority', calendar: { current: '2026-12', focus: '2025-12', progress: vi.fn() }, seen: new Set(),
      consume: async ({ id }) => { consumed.push(id); },
    });
    expect(gmail.list).toHaveBeenCalledWith('access', undefined, 'flight after:2026/01/01 before:2026/02/01');
    expect(consumed).toEqual(['ticket', 'other', 'last', 'advance']);
    expect(result.truncated).toBe(false);
  });

  it('stops downloading when the stream consumer disconnects', async () => {
    await connect();
    gmail.list.mockResolvedValue({ messages: [{ id: 'first' }, { id: 'second' }] });
    await expect(service.historicalMessages(1, 'flight', {
      seen: new Set(),
      consume: async () => { throw new Error('disconnected'); },
    })).rejects.toThrow('disconnected');
    expect(gmail.message).toHaveBeenCalledTimes(1);
  });

  it('rejects historical downloads completed after disconnect', async () => {
    await connect();
    gmail.message.mockImplementationOnce(async () => {
      await service.disconnect(1);
      return Buffer.from('booking');
    });
    await expect(service.historicalMessages(1, 'flight')).rejects.toThrow('connection changed');
  });

  it('rejects expired authorization before exchanging any code', async () => {
    const result = await service.connect(1);
    const state = new URL(result.url).searchParams.get('state')!;
    const pending = JSON.parse(records.get(1)!);
    records.set(1, JSON.stringify({ ...pending, stateUntil: Date.now() - 1 }));
    await expect(service.callback(1, state, 'code')).rejects.toThrow('expired');
    expect(gmail.token).not.toHaveBeenCalled();
  });

  it('does not restore a connection disconnected during token exchange', async () => {
    const result = await service.connect(1);
    const state = new URL(result.url).searchParams.get('state')!;
    gmail.profile.mockImplementationOnce(async () => {
      await service.disconnect(1);
      return 'traveler@example.com';
    });
    await expect(service.callback(1, state, 'code')).rejects.toThrow('changed');
    expect(await service.status(1)).toMatchObject({ connected: false, email: null });
  });

  it('does not import a download completed after disconnect', async () => {
    await connect();
    gmail.message.mockImplementationOnce(async () => {
      await service.disconnect(1);
      return Buffer.from('booking');
    });
    await service.scan(1);
    expect(intake.upload).not.toHaveBeenCalled();
    expect(await service.status(1)).toMatchObject({ connected: false });
  });

  it('excludes a second scan while a download holds the lease', async () => {
    await connect();
    gmail.message.mockImplementationOnce(async () => {
      await service.scan(1);
      return Buffer.from('booking');
    });
    await service.scan(1);
    expect(gmail.list).toHaveBeenCalledTimes(1);
    expect(intake.upload).toHaveBeenCalledTimes(1);
    await service.scan(1);
    expect(intake.upload).toHaveBeenCalledTimes(1);
  });

  it('retries temporary intake refusals without advancing past the message', async () => {
    await connect();
    intake.upload.mockResolvedValueOnce({ status: 'refused', reason: 'inbox_full' });
    await service.scan(1);
    expect(JSON.parse(records.get(1)!).seen).toEqual([]);
    await service.scan(1);
    expect(intake.upload).toHaveBeenCalledTimes(2);
    expect(JSON.parse(records.get(1)!).seen).toEqual(['abc123']);
  });
});
