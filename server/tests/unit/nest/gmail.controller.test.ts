import { RuntimeEnvService } from '../../../src/nest/app-config/runtime-env.service';
import { CookieAuthGuard } from '../../../src/nest/auth-core/cookie-auth.guard';
import { IS_PUBLIC } from '../../../src/nest/auth-core/public.decorator';
import { RateLimitService } from '../../../src/nest/common/rate-limit.service';
import { GmailHistoryService } from '../../../src/nest/mail-ingest/gmail-history.service';
import { GmailController } from '../../../src/nest/mail-ingest/gmail.controller';
import { GmailService } from '../../../src/nest/mail-ingest/gmail.service';
import { MailIngestNotifyService } from '../../../src/nest/mail-ingest/mail-ingest-notify.service';
import type { User } from '../../../src/types';
import { GUARDS_METADATA } from '@nestjs/common/constants';
import { Test } from '@nestjs/testing';

import type { Response } from 'express';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

describe('Gmail OAuth callback boundary', () => {
  const gmail = { callback: vi.fn(), status: vi.fn(), discoveryGeneration: vi.fn(), requireGeneration: vi.fn() };
  const history = { discover: vi.fn() };
  const notifications = { discoveryComplete: vi.fn() };
  const user: User = { id: 1, username: 'traveler', email: 'traveler@example.com', role: 'user' };
  let controller: GmailController;
  let close: () => Promise<void>;

  beforeEach(async () => {
    vi.resetAllMocks();
    const moduleRef = await Test.createTestingModule({
      providers: [
        GmailController,
        { provide: GmailService, useValue: gmail },
        { provide: RateLimitService, useValue: { check: vi.fn().mockResolvedValue(true) } },
        { provide: GmailHistoryService, useValue: history },
        { provide: MailIngestNotifyService, useValue: notifications },
        { provide: RuntimeEnvService, useValue: { appUrl: () => 'https://trek.example/' } },
      ],
    })
      .overrideGuard(CookieAuthGuard)
      .useValue({ canActivate: () => true })
      .compile();
    controller = moduleRef.get(GmailController);
    close = () => moduleRef.close();
  });

  afterEach(async () => close());

  it.each([
    ['native.state', 'com.liketrek.trek://gmail?'],
    ['web-state', 'https://trek.example/travel-discovery#gmail?'],
  ])('relays %s without exchanging credentials', (state, destination) => {
    const response = { setHeader: vi.fn(), redirect: vi.fn() };
    controller.callback({ state, code: 'code&value' }, response as unknown as Response);
    expect(response.redirect).toHaveBeenCalledWith(
      `${destination}${new URLSearchParams({ state, code: 'code&value' })}`,
    );
    expect(response.setHeader).toHaveBeenCalledWith('Referrer-Policy', 'no-referrer');
    expect(response.setHeader).toHaveBeenCalledWith('Cache-Control', 'no-store');
    expect(gmail.callback).not.toHaveBeenCalled();
  });

  it('completes with the authenticated account and ignores a code on denial', async () => {
    await controller.complete(user, { state: 'state', code: 'code' });
    expect(gmail.callback).toHaveBeenCalledWith(user.id, 'state', 'code');
    await controller.complete(user, { state: 'state', code: 'code', error: 'access_denied' });
    expect(gmail.callback).toHaveBeenLastCalledWith(user.id, 'state', undefined);
  });

  it('keeps every handler except the redirect cookie authenticated', () => {
    expect(Reflect.getMetadata(IS_PUBLIC, controller.callback)).toBeTruthy();
    for (const handler of [
      'status',
      'connect',
      'complete',
      'scan',
      'disconnect',
      'preview',
      'discover',
      'discoverStream',
      'confirm',
    ] as const) {
      expect(Reflect.getMetadata(GUARDS_METADATA, controller[handler])).toContain(CookieAuthGuard);
      expect(Reflect.getMetadata(IS_PUBLIC, controller[handler])).toBeUndefined();
    }
  });

  it('keeps background work after a second disconnect during normal Sync', async () => {
    gmail.discoveryGeneration.mockResolvedValue('generation');
    const makeResponse = () => ({ destroyed: false, setHeader: vi.fn(), flushHeaders: vi.fn(), write: vi.fn(), end: vi.fn() });
    const first = makeResponse();
    const second = makeResponse();
    const ready = Promise.withResolvers<void>();
    const resume = Promise.withResolvers<void>();
    history.discover.mockImplementation(async (_user, emit) => {
      ready.resolve();
      await resume.promise;
      emit({ type: 'phase', phase: 'flights' });
      return { previews: [], truncated: false };
    });
    const started = controller.discoverStream(user, first as unknown as Response, { background: true });
    await ready.promise;
    first.destroyed = true;
    const attached = controller.discoverStream(user, second as unknown as Response, {});
    second.destroyed = true;
    resume.resolve();
    await Promise.all([started, attached]);
    const last = makeResponse();
    await controller.discoverStream(user, last as unknown as Response, {});
    expect(last.write).toHaveBeenCalledWith(expect.stringContaining('"type":"complete"'));
    expect(history.discover).toHaveBeenCalledTimes(1);
  });

  it('only stops the announced scan and rejects non-stream resume', async () => {
    gmail.discoveryGeneration.mockResolvedValue('generation');
    const response = { destroyed: false, setHeader: vi.fn(), flushHeaders: vi.fn(), write: vi.fn(), end: vi.fn() };
    history.discover.mockImplementation(async () => {
      response.destroyed = true;
      return { previews: [], truncated: false };
    });
    await controller.discoverStream(user, response as unknown as Response, { background: true });
    const { discovery_id } = JSON.parse(response.write.mock.calls[0][0]);
    expect(discovery_id).toEqual(expect.any(String));
    await expect(controller.discover(user, { discovery_id })).rejects.toThrow();
    const send = async (body: { stop?: boolean; discovery_id?: string }) => {
      const next = { ...response, destroyed: false, write: vi.fn() };
      await controller.discoverStream(user, next as unknown as Response, body);
      return JSON.parse(next.write.mock.calls.at(-1)![0]).type;
    };
    expect(await send({ stop: true })).toBe('error');
    expect(await send({ stop: true, discovery_id: crypto.randomUUID() })).toBe('complete');
    gmail.status.mockResolvedValue({ connected: true });
    expect(await controller.status(user)).toMatchObject({ discovery_id });
    expect(await send({ stop: true, discovery_id })).toBe('complete');
    expect(await send({ discovery_id })).toBe('error');
    expect(history.discover).toHaveBeenCalledOnce();
  });

  it('never starts background work for an expired scan ID', async () => {
    gmail.discoveryGeneration.mockResolvedValue('generation');
    const response = { destroyed: false, setHeader: vi.fn(), flushHeaders: vi.fn(), write: vi.fn(), end: vi.fn() };
    await controller.discoverStream(user, response as unknown as Response, { discovery_id: crypto.randomUUID() });
    expect(history.discover).not.toHaveBeenCalled();
    expect(response.write).toHaveBeenCalledWith(expect.stringContaining('"type":"error"'));
  });

  it('restores the review phase and counts when a detached scan is reopened', async () => {
    gmail.discoveryGeneration.mockResolvedValue('generation');
    const first = { destroyed: false, setHeader: vi.fn(), flushHeaders: vi.fn(), write: vi.fn(), end: vi.fn() };
    history.discover.mockImplementation(async (_user, emit) => {
      first.destroyed = true;
      emit({ type: 'phase', phase: 'review', checked: 43, destinations: 2 });
      return { previews: [], truncated: false };
    });
    await controller.discoverStream(user, first as unknown as Response, { background: true });
    const next = { ...first, destroyed: false, write: vi.fn() };
    const { discovery_id } = JSON.parse(first.write.mock.calls[0][0]);
    await controller.discoverStream(user, next as unknown as Response, { discovery_id });
    expect(JSON.parse(next.write.mock.calls[0][0])).toEqual({ type: 'phase', phase: 'review', checked: 43, destinations: 2, discovery_id });
    expect(notifications.discoveryComplete).toHaveBeenCalledExactlyOnceWith(user.id);
    expect(history.discover).toHaveBeenCalledTimes(1);
  });

  it('resumes background results after a disconnected stream', async () => {
    gmail.discoveryGeneration.mockResolvedValue('generation');
    const response = { destroyed: false, setHeader: vi.fn(), flushHeaders: vi.fn(), write: vi.fn(), end: vi.fn() };
    history.discover.mockImplementation(async (_userId, emit) => {
      response.destroyed = true;
      emit({ type: 'phase', phase: 'flights' });
      return { previews: [], truncated: false };
    });
    await controller.discoverStream(user, response as unknown as Response, { background: true });
    const next = { ...response, destroyed: false, write: vi.fn() };
    await controller.discoverStream(user, next as unknown as Response, { background: true });
    expect(next.write).toHaveBeenCalledWith(expect.stringContaining('"type":"complete"'));
    expect(history.discover).toHaveBeenCalledTimes(1);
  });

  it('writes progress before completion and closes the stream', async () => {
    const response = { destroyed: false, setHeader: vi.fn(), flushHeaders: vi.fn(), write: vi.fn(), end: vi.fn() };
    history.discover.mockImplementation(async (_userId, emit) => {
      emit({ type: 'phase', phase: 'flights' });
      expect(response.write).toHaveBeenCalledWith('{"type":"phase","phase":"flights"}\n');
      return { previews: [], truncated: false };
    });
    await controller.discoverStream(user, response as unknown as Response, { month: '2025-11' });
    expect(history.discover).toHaveBeenCalledWith(user.id, expect.any(Function), '2025-11');
    expect(response.write).toHaveBeenLastCalledWith('{"type":"complete","result":{"previews":[],"truncated":false}}\n');
    expect(response.end).toHaveBeenCalledOnce();
  });

  it('reports scan failure without a false completion event', async () => {
    const response = { destroyed: false, setHeader: vi.fn(), flushHeaders: vi.fn(), write: vi.fn(), end: vi.fn() };
    history.discover.mockRejectedValue(new Error('Provider unavailable'));
    await controller.discoverStream(user, response as unknown as Response);
    expect(response.write).toHaveBeenCalledExactlyOnceWith('{"type":"error"}\n');
    expect(response.end).toHaveBeenCalledOnce();
  });
});
