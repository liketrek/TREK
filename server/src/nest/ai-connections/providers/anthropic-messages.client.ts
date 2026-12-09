import type {
  AiChatClient,
  AiChatEvent,
  AiChatMessage,
  AiChatRequest,
  AiFinishReason,
  AiImage,
  AiProviderState,
  AiSource,
  AiToolCall,
} from '../ai-chat-client.interface';
import { AI_BASE_URLS } from '../ai-connections.constants';
import { AiProviderError, errorCodeOf, providerFailure } from './provider-errors';
import {
  asCount,
  asRecord,
  asText,
  openProviderStream,
  parseEventData,
  parseToolArgs,
  toProviderSchema,
  type AiFetch,
} from './provider-http';
import { readSseEvents } from './sse-lines';

import { createHash, type Hash } from 'node:crypto';

export const ANTHROPIC_VERSION = '2023-06-01';
/**
 * The answer cap of one step, which Anthropic requires to be set: the most
 * every current Claude model allows, so it is no limit in practice. A step
 * that plans a week writes dozens of tool calls with notes and times; at the
 * old 4096 the last call was cut off mid-argument and the step came back empty.
 */
const MAX_TOKENS = 32_000;

type ContentBlock = Record<string, unknown>;
type AnthropicMessage = { role: 'user' | 'assistant'; content: ContentBlock[] };

/** An image as a Messages API block: base64 in the request, never a URL. */
function imageBlock(image: AiImage): ContentBlock {
  return { type: 'image', source: { type: 'base64', media_type: image.mimeType, data: image.data } };
}

/**
 * What a thinking block is bound to: Anthropic checks its signature against
 * everything the request sends before it (the system blocks, the tools, the
 * earlier turns) and refuses the whole request when any of it changed since
 * the block was written. The history does change: a tool group loaded later
 * in the turn, an earlier answer cut short once a new question follows, a
 * held change applied since, a trip card that moved on. The fingerprint of
 * what was sent before a step is kept with its record (AnthropicTurn), and
 * its thinking goes back only while the request still sends the same before
 * it (#3094).
 */
export class SentBefore {
  private readonly hash: Hash;

  constructor(head: unknown) {
    this.hash = createHash('sha256').update(JSON.stringify(head));
  }

  add(role: AnthropicMessage['role'], blocks: readonly ContentBlock[]): void {
    for (const block of blocks) this.hash.update(`${role}\n${JSON.stringify(block)}\n`);
  }

  fingerprint(): string {
    return this.hash.copy().digest('base64url');
  }
}

/**
 * The provider-neutral history as Messages API turns: a tool result is a
 * `tool_result` block of a user turn, and turns of the same role that follow
 * each other merge into one, since the API wants them alternating. An image
 * of a tool result goes inside that `tool_result`, after its text, where the
 * model reads it as what the tool produced; a user's images go before their
 * words. A recorded answer keeps its thinking only where `sent` still holds
 * what was sent before it; without a record of that it goes back without.
 */
export function toAnthropicMessages(
  messages: AiChatMessage[],
  sent: SentBefore = new SentBefore(null),
): AnthropicMessage[] {
  const out: AnthropicMessage[] = [];
  const push = (role: AnthropicMessage['role'], blocks: ContentBlock[]) => {
    if (blocks.length === 0) return;
    sent.add(role, blocks);
    const last = out.at(-1);
    if (last?.role === role) last.content.push(...blocks);
    else out.push({ role, content: blocks });
  };
  for (const message of messages) {
    if (message.role === 'user') {
      push('user', [...(message.images ?? []).map(imageBlock), { type: 'text', text: message.text }]);
    } else if (message.role === 'assistant' && message.providerState?.adapter === 'anthropic-messages') {
      const bound = message.providerState.sentBefore === sent.fingerprint();
      const blocks = message.providerState.blocks.filter(
        (block) => !isBlankText(block) && (bound || !isThinking(block)),
      );
      push('assistant', blocks.map(replayed));
    } else if (message.role === 'assistant') {
      push('assistant', [
        ...(message.text.trim() ? [{ type: 'text', text: message.text }] : []),
        ...message.toolCalls.map((call) => ({ type: 'tool_use', id: call.id, name: call.name, input: call.args })),
      ]);
    } else {
      const images = (message.images ?? []).map(imageBlock);
      const output = images.length > 0 ? [{ type: 'text', text: message.output }, ...images] : message.output;
      push('user', [
        {
          type: 'tool_result',
          tool_use_id: message.toolCallId,
          content: output,
          ...(message.isError ? { is_error: true } : {}),
        },
      ]);
    }
  }
  return out;
}

/**
 * A text block of nothing but whitespace, which the Messages API refuses in a
 * request. A model that came back blank streams one now and then; it is left
 * out of the replay, which changes nothing the model said.
 */
function isBlankText(block: ContentBlock): boolean {
  return block.type === 'text' && !asText(block.text).trim();
}

/**
 * A block of an answer as it goes back to the provider: as it came, but a text
 * block without the citations it carried, which the provider checks against
 * the search results and which the history needs no more than their words.
 * Always a copy: the request marks its blocks for the cache in place, and a
 * mark left on the stored answer would go out again on every later step.
 */
function replayed(block: ContentBlock): ContentBlock {
  return block.type === 'text' ? { type: 'text', text: asText(block.text) } : { ...block };
}

/** Anthropic's own web search, a server tool; a few searches a step keep the turn short. */
const WEB_SEARCH_TOOL = { type: 'web_search_20250305', name: 'web_search', max_uses: 5 } as const;

/** The most cache breakpoints Anthropic takes in one request; the system blocks use the first ones. */
const MAX_CACHE_BREAKPOINTS = 4;
const CACHED = { type: 'ephemeral' } as const;

/**
 * Marks the history for the prompt cache, with what the system blocks left of
 * the breakpoints: the end of the whole history, which the next step of the
 * turn starts from, and the end of what came before the user's question of
 * this turn, which every step of the turn sends unchanged. The second one
 * still hits when a step added more blocks (many tool calls and their
 * results) than the cache looks back over from the first. The turns are the
 * request's own copies, so they are marked in place.
 */
export function markHistoryForCache(messages: AnthropicMessage[], breakpoints: number): void {
  const blocks = messages.flatMap((message) => message.content.map((block) => ({ role: message.role, block })));
  const last = blocks.at(-1);
  if (!last || breakpoints < 1) return;
  last.block.cache_control = CACHED;
  let question = blocks.length - 1;
  while (question >= 0 && !(blocks[question]?.role === 'user' && blocks[question]?.block.type === 'text')) question--;
  // A replayed thinking block goes back exactly as it came, so the mark sits on the block before it.
  let mark = question - 1;
  while (mark >= 0 && isThinking(blocks[mark]?.block)) mark--;
  const before = mark >= 0 ? blocks[mark] : undefined;
  if (breakpoints >= 2 && before && before !== last) before.block.cache_control = CACHED;
}

function isThinking(block: ContentBlock | undefined): boolean {
  return block?.type === 'thinking' || block?.type === 'redacted_thinking';
}

const STOP_REASONS: Record<string, AiFinishReason> = { tool_use: 'tool-calls', max_tokens: 'length' };

/**
 * Anthropic's Messages API, streamed. The instructions and the trip card are
 * two system blocks, each marked for the prompt cache, so the tools and the
 * instructions are read from cache on every later step of a conversation; the
 * history is marked too (markHistoryForCache), so a step reads the turns
 * before it from the cache instead of paying for them again.
 */
export class AnthropicMessagesClient implements AiChatClient {
  readonly kind = 'anthropic' as const;
  readonly webSearch = true;

  constructor(
    readonly model: string,
    private readonly apiKey: string,
    private readonly fetcher: AiFetch,
  ) {}

  async *stream(request: AiChatRequest, signal: AbortSignal): AsyncGenerator<AiChatEvent> {
    const system = [request.system, request.context]
      .filter((text): text is string => !!text)
      .map((text) => ({ type: 'text', text, cache_control: CACHED }));
    const tools =
      request.tools.length > 0 || request.webSearch
        ? {
            tools: [
              ...request.tools.map((tool) => ({
                name: tool.name,
                description: tool.description,
                input_schema: toProviderSchema(tool.parameters, this.kind),
              })),
              ...(request.webSearch ? [WEB_SEARCH_TOOL] : []),
            ],
          }
        : {};
    // `none` is allowed with extended thinking, unlike forcing a tool.
    const choice = 'tools' in tools && request.toolChoice === 'none' ? { tool_choice: { type: 'none' } } : {};
    // A thinking block is bound to the system blocks, the tools and the turns before it, not to
    // tool_choice: the text-only step after the ask for the answer keeps the model's own reasoning.
    const sent = new SentBefore({ model: this.model, system, ...tools });
    const messages = toAnthropicMessages(request.messages, sent);
    const sentBefore = sent.fingerprint();
    markHistoryForCache(messages, MAX_CACHE_BREAKPOINTS - system.length);
    const body = { model: this.model, max_tokens: MAX_TOKENS, stream: true, system, messages, ...tools, ...choice };
    const events = await openProviderStream(
      this.fetcher,
      this.kind,
      `${AI_BASE_URLS.anthropic}/v1/messages`,
      {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          accept: 'text/event-stream',
          'x-api-key': this.apiKey,
          'anthropic-version': ANTHROPIC_VERSION,
        },
        body: JSON.stringify(body),
      },
      signal,
    );

    const turn = new AnthropicTurn(sentBefore);
    for await (const sse of readSseEvents(events)) {
      const event = parseEventData(sse.data);
      if (!event) continue;
      if (event.type === 'error') throw providerFailure(this.kind, 0, errorCodeOf(event));
      yield* turn.apply(event);
    }
    if (!turn.finished) throw new AiProviderError('provider_unavailable', 0, true, undefined, 'stream_cut');
    yield {
      type: 'usage',
      inputTokens: turn.inputTokens,
      cachedInputTokens: turn.cachedInputTokens,
      outputTokens: turn.outputTokens,
    };
    const state = turn.state();
    if (state) yield { type: 'provider-state', state };
    yield { type: 'finish', reason: turn.reason };
  }
}

/** A content block while it streams: as it started, with the JSON of its input so far. */
interface OpenBlock {
  block: ContentBlock;
  json: string;
}

/**
 * What one streamed Messages API turn has said so far, fed one event at a
 * time. It keeps every content block as it came, thinking blocks with their
 * signature included, so an answer that searched the web or thought can be
 * replayed as it was (state()); any other answer is rebuilt from its text and
 * calls as before.
 */
class AnthropicTurn {
  inputTokens = 0;
  cachedInputTokens = 0;
  outputTokens = 0;
  reason: AiFinishReason = 'stop';
  finished = false;
  private readonly blocks = new Map<number, OpenBlock>();
  private readonly cited = new Set<string>();
  private searched = false;

  /** `sentBefore`: the fingerprint of what the request sent before this answer, kept with its record. */
  constructor(private readonly sentBefore: string) {}

  *apply(event: Record<string, unknown>): Generator<AiChatEvent> {
    const index = asCount(event.index);
    switch (event.type) {
      case 'message_start': {
        const usage = asRecord(asRecord(event.message).usage);
        this.inputTokens =
          asCount(usage.input_tokens) +
          asCount(usage.cache_creation_input_tokens) +
          asCount(usage.cache_read_input_tokens);
        this.cachedInputTokens = asCount(usage.cache_read_input_tokens);
        this.outputTokens = asCount(usage.output_tokens);
        return;
      }
      case 'content_block_start': {
        const block = { ...asRecord(event.content_block) };
        if (block.type === 'text') block.text = asText(block.text);
        this.blocks.set(index, { block, json: '' });
        return;
      }
      case 'content_block_delta': {
        const delta = asRecord(event.delta);
        const open = this.blocks.get(index);
        if (delta.type === 'text_delta' && asText(delta.text)) {
          if (open) open.block.text = asText(open.block.text) + asText(delta.text);
          yield { type: 'text-delta', delta: asText(delta.text) };
        } else if (delta.type === 'thinking_delta' && open) {
          open.block.thinking = asText(open.block.thinking) + asText(delta.thinking);
        } else if (delta.type === 'signature_delta' && open) {
          open.block.signature = asText(open.block.signature) + asText(delta.signature);
        } else if (delta.type === 'input_json_delta' && open) {
          open.json += asText(delta.partial_json);
        } else if (delta.type === 'citations_delta') {
          const source = sourceOf(asRecord(delta.citation));
          if (source && !this.cited.has(source.url)) {
            this.cited.add(source.url);
            yield { type: 'source', source };
          }
        }
        return;
      }
      case 'content_block_stop': {
        const open = this.blocks.get(index);
        if (!open) return;
        const { block } = open;
        if (block.type === 'tool_use' || block.type === 'server_tool_use') block.input = parseToolArgs(open.json);
        if (block.type === 'tool_use') {
          const call: AiToolCall = { id: asText(block.id), name: asText(block.name), args: asRecord(block.input) };
          yield { type: 'tool-call', call };
        } else if (block.type === 'server_tool_use' && block.name === WEB_SEARCH_TOOL.name) {
          this.searched = true;
          yield { type: 'web-search', query: asText(asRecord(block.input).query) || null };
        }
        return;
      }
      case 'message_delta': {
        const stop = asText(asRecord(event.delta).stop_reason);
        if (stop) this.reason = STOP_REASONS[stop] ?? 'stop';
        this.outputTokens = asCount(asRecord(event.usage).output_tokens) || this.outputTokens;
        return;
      }
      case 'message_stop':
        this.finished = true;
        return;
      default:
        return;
    }
  }

  /**
   * The blocks to replay, for an answer that searched the web or thought; null
   * for one rebuilt from its text and calls. A model that thinks (Sonnet 5.5,
   * Opus 5.5) wants its thinking blocks back unchanged with the rest of the
   * turn, and writes what it says between tool calls into them: rebuilt from
   * text and calls alone, the next step after a tool came back empty (#2789).
   */
  state(): AiProviderState | null {
    const blocks = [...this.blocks.entries()].sort(([a], [b]) => a - b).map(([, open]) => open.block);
    const thought = blocks.some(isThinking);
    if (!this.searched && !thought) return null;
    return { adapter: 'anthropic-messages', blocks, sentBefore: this.sentBefore };
  }
}

/** The page a citation of a web search result names, null for any other citation. */
function sourceOf(citation: Record<string, unknown>): AiSource | null {
  const url = asText(citation.url);
  if (citation.type !== 'web_search_result_location' || !/^https?:\/\//.test(url)) return null;
  return { url, title: asText(citation.title) || url };
}
