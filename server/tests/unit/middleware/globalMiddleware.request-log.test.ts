/**
 * The debug request log line: its query= and body= text is a redacted copy of
 * the whole request, so the middleware hands logDebug a function that builds
 * it, which runs only when debug lines are written (AUDIT-LOG-010).
 * REQLOG-001..002.
 */
import { applyGlobalMiddleware } from '../../../src/middleware/globalMiddleware';
import { httpConfig } from '../../../src/nest/app-config/tokens';

import express, { type Request, type Response } from 'express';
import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const log = vi.hoisted(() => ({
  LOG_LEVEL: 'error',
  logInfo: vi.fn(),
  logDebug: vi.fn(),
  logWarn: vi.fn(),
  logError: vi.fn(),
}));
vi.mock('../../../src/nest/audit/audit-log.logger', () => log);

function app() {
  const a = express();
  applyGlobalMiddleware(a, { http: httpConfig() });
  a.use(express.json());
  a.post('/api/save', (_req: Request, res: Response) => {
    res.json({ ok: true });
  });
  return a;
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe('request log', () => {
  it('REQLOG-001: the request line is handed over unbuilt, so below debug level nothing copies the body', async () => {
    await request(app()).post('/api/save?draft=1').send({ title: 'Book' }).expect(200);
    expect(log.logDebug).toHaveBeenCalledTimes(1);
    expect(log.logDebug.mock.calls[0][0]).toBeTypeOf('function');
  });

  it('REQLOG-002: built, the line still carries the redacted query and body', async () => {
    await request(app()).post('/api/save?draft=1').send({ title: 'Book', password: 'hunter2' }).expect(200);
    const line = (log.logDebug.mock.calls[0][0] as () => string)();
    expect(line).toMatch(/^POST \/api\/save 200 \d+ms ip=/);
    expect(line).toContain(' query={"draft":"1"}');
    expect(line).toContain(' body={"title":"Book","password":"[REDACTED]"}');
  });
});
