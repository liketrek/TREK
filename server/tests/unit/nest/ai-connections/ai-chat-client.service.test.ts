/**
 * AICL-001 to AICL-002: which chat client a resolved connection gets. An
 * OpenAI reasoning model behind an API key takes its function tools only on the
 * Responses API, so it goes there like a ChatGPT plan does (#2792).
 */
import type { AiChatEvent } from '../../../../src/nest/ai-connections/ai-chat-client.interface';
import { AiChatClientService, openAiWantsResponses } from '../../../../src/nest/ai-connections/ai-chat-client.service';
import { AiConnectionsModule } from '../../../../src/nest/ai-connections/ai-connections.module';
import type { ResolvedAiConnection } from '../../../../src/nest/ai-connections/ai-connections.types';
import { AnthropicMessagesClient } from '../../../../src/nest/ai-connections/providers/anthropic-messages.client';
import { OpenAiChatClient } from '../../../../src/nest/ai-connections/providers/openai-chat.client';
import { OpenAiResponsesClient } from '../../../../src/nest/ai-connections/providers/openai-responses.client';
import { AppConfigModule } from '../../../../src/nest/app-config/app-config.module';
import { DemoModule } from '../../../../src/nest/common/demo.module';
import { LlmLocalService } from '../../../../src/nest/llm-parse/llm-local.service';
import { OidcService } from '../../../../src/nest/oidc/oidc.service';
import { createSnapshotTestDb } from '../../../helpers/db-mock';
import { createTestModule, type TestModule } from '../../../helpers/test-module';

import type { LookupAddress, LookupAllOptions } from 'node:dns';
import dns from 'node:dns/promises';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

const db = createSnapshotTestDb();
let t: TestModule;

beforeAll(async () => {
  t = await createTestModule({
    db,
    imports: [AppConfigModule, DemoModule, AiConnectionsModule],
    overrides: [
      { provide: LlmLocalService, useValue: {} },
      { provide: OidcService, useValue: {} },
    ],
  });
});

afterAll(async () => {
  await t.close();
  db.close();
});

function connection(kind: ResolvedAiConnection['kind'], model: string): ResolvedAiConnection {
  return {
    id: 1,
    scope: 'instance',
    kind,
    model,
    baseUrl: kind === 'custom' ? 'http://ollama:11434/v1' : null,
    host: 'host',
    paidBy: 'instance',
    status: 'ok',
    credential: { type: 'api_key', apiKey: 'sk-test' },
  };
}

describe('AiChatClientService', () => {
  it('AICL-001: an OpenAI reasoning model on a key goes to the Responses API, an older one stays on Chat Completions', () => {
    const clients = t.get(AiChatClientService);
    const sol = clients.create(connection('openai', 'gpt-6.1-sol'));
    expect(sol).toBeInstanceOf(OpenAiResponsesClient);
    expect(sol.kind).toBe('openai');
    expect(clients.create(connection('openai', 'gpt-4.1'))).toBeInstanceOf(OpenAiChatClient);
    expect(clients.create(connection('anthropic', 'claude-sonnet-5-5'))).toBeInstanceOf(AnthropicMessagesClient);
    expect(clients.create(connection('custom', 'gpt-6.1-sol'))).toBeInstanceOf(OpenAiChatClient);
    const plan = clients.create({
      ...connection('chatgpt', 'gpt-6.1-sol'),
      credential: { type: 'chatgpt', accessToken: 'at' },
    });
    expect(plan).toBeInstanceOf(OpenAiResponsesClient);
    expect(plan.kind).toBe('chatgpt');
  });

  it('AICL-002: the reasoning lines are o-series, GPT-5 and later; their -chat variants and GPT-4 are not', () => {
    for (const model of ['o3', 'o4-mini', 'gpt-5', 'gpt-5.6-sol', 'gpt-6.1-sol', 'gpt-6-sol']) {
      expect(openAiWantsResponses(model), model).toBe(true);
    }
    for (const model of ['gpt-4.1', 'gpt-4o', 'gpt-4o-mini', 'gpt-5-chat-latest', 'omni-moderation-latest']) {
      expect(openAiWantsResponses(model), model).toBe(false);
    }
  });

  it('uses the operator gateway through its private proxy and refuses a redirect', async () => {
    const resolver: { lookup(hostname: string, options: LookupAllOptions): Promise<LookupAddress[]> } = dns;
    const lookup = vi.spyOn(resolver, 'lookup').mockResolvedValue([{ address: '10.210.0.2', family: 4 }]);
    const fetch = vi.spyOn(globalThis, 'fetch');
    try {
      const base = 'https://gate.example/v1';
      const client = t.get(AiChatClientService).create({
        ...connection('openrouter', 'qwen/qwen3.7-flash'),
        managed: true,
        baseUrl: base,
      });
      const ask = async () => {
        let lastEvent: AiChatEvent | undefined;
        const stream = client.stream(
          { system: 'Test instructions', messages: [{ role: 'user', text: 'Hello' }], tools: [] },
          new AbortController().signal,
        );
        for await (const event of stream) {
          lastEvent = event;
        }
        return lastEvent;
      };
      fetch.mockResolvedValueOnce(
        new Response('data: [DONE]\n\n', { headers: { 'content-type': 'text/event-stream' } }),
      );
      await expect(ask()).resolves.toMatchObject({ type: 'finish' });
      expect(fetch).toHaveBeenLastCalledWith(
        `${base}/chat/completions`,
        expect.objectContaining({ redirect: 'manual' }),
      );

      fetch.mockResolvedValueOnce(
        new Response(null, { status: 307, headers: { location: 'https://other.example/v1' } }),
      );
      await expect(ask()).rejects.toMatchObject({ code: 'provider_unavailable' });
      expect(fetch).toHaveBeenCalledTimes(2);
    } finally {
      fetch.mockRestore();
      lookup.mockRestore();
    }
  });
});
