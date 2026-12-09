import type { AiProviderState } from '../../db/json-columns';
import {
  AiProviderError,
  isImageRefusal,
  type AiChatClient,
  type AiChatMessage,
  type AiImage,
  type AiSource,
  type AiToolCall,
  type AiToolSpec,
} from '../ai-connections/ai-chat-client.interface';
import { createsBooking, withBookingConfirmation, type BookingConfirmation } from './assistant-booking-intent';
import { activityOf, foundPlacesOf, googleIdsOf, weatherDayOf, weatherOf } from './assistant-cards.helpers';
import type { TripCard } from './assistant-context';
import { FOLLOW_UPS_ANSWER, followUpsOf } from './assistant-follow-ups';
import { withChallengingHikeLimit } from './assistant-hike-intent';
import { outputText } from './assistant-history';
import { OPEN_TRIP_CHAT_TOOL } from './assistant-home';
import { OPEN_JOURNEY_CHAT_TOOL } from './assistant-home-journeys';
import { toolOutputForProvider } from './assistant-output';
import {
  DIAGNOSTIC_PLACE_REFUSAL,
  isDiagnosticPlaceWrite,
  MAX_CARDS_PER_STEP,
  MAX_READS_PER_STEP,
  MAX_STEPS,
  MAX_WRITES_PER_STEP,
} from './assistant-tools.constants';
import type { AssistantToolKind, ToolRun } from './assistant-tools.service';
import type { AnswerInput } from './cards/card-types';
import { answerCardOf } from './cards/registry';
import type { UiStreamWriter } from './ui-stream.writer';
import {
  ASSISTANT_FOLLOW_UPS_TOOL,
  ASSISTANT_PAGE_IMAGE,
  ASSISTANT_WEB_SEARCH_STEP,
  MAX_ASSISTANT_SOURCES,
  assistantSourceTitle,
  type AssistantChangePreview,
  type AssistantErrorCode,
  type AssistantFollowUps,
  type AssistantMessagePart,
  type AssistantPageView,
  type AssistantWeatherDay,
  type TrekCard,
} from '@trek/shared';

import { isDeepStrictEqual } from 'node:util';

type ToolArgs = Record<string, unknown>;

/**
 * What a tool call came back with; a look at a Studio page also brings the
 * page image for the model (in memory for this turn only) and what the
 * message keeps of the look.
 */
export interface AgentToolRun extends ToolRun {
  images?: AiImage[];
  view?: AssistantPageView;
  /**
   * What the model reads as the answer instead of `value`, for this turn
   * only: the text of an attached file the user let it read. The message
   * and the stream keep `value`, so the text is never stored or shown.
   */
  modelText?: string;
}

/** The tools of the turn, as the loop uses them (an AssistantToolSession, in the Studio with its page preview). */
export interface AgentToolPort {
  specs(): AiToolSpec[];
  /** A call's kind may depend on its arguments (an attached file the user already let the model read). */
  kindOf(name: string, args?: ToolArgs): AssistantToolKind | null;
  pinArgs(name: string, args: ToolArgs): { args: ToolArgs } | { error: string };
  call(name: string, args: ToolArgs): Promise<AgentToolRun>;
}

/** A Studio turn's page images, as the loop uses them (assistant-vision.ts). */
export interface AgentVision {
  /** The provider refused an image: the rest of the turn, and later turns on this model, go without. */
  refused(): void;
  /** The history a turn starts from, with views of the pages the changes just applied left. */
  afterApply(history: readonly AiChatMessage[]): Promise<AiChatMessage[]>;
}

/** What one step leaves in its message row. */
export interface StepRecord {
  parts: AssistantMessagePart[];
  providerState: AiProviderState | null;
}

/** A change the step proposes, held for the user under its own id. */
export interface HeldCall {
  id: string;
  providerCallId: string;
  toolName: string;
  args: ToolArgs;
  preview: AssistantChangePreview;
}

/** Where the loop keeps its steps: one message row each. */
export interface AgentStore {
  /** The row the next step writes into. */
  openStep(): Promise<number>;
  saveStep(rowId: number, step: StepRecord, status: 'complete' | 'aborted' | 'error'): Promise<void>;
  /** Saves a step that ends waiting for the user, together with the changes it holds. */
  holdStep(rowId: number, step: StepRecord, held: HeldCall[]): Promise<void>;
}

export interface AgentDeps {
  client: AiChatClient;
  tools: AgentToolPort;
  store: AgentStore;
  describe(toolName: string, toolCallId: string, args: ToolArgs): Promise<AssistantChangePreview>;
  newId(): string;
  /** The day's turns on the instance's connection, sent before the turn ends; null when the user pays. */
  quota: { used: number; limit: number } | null;
  /** The trip as the turn read it, for the cards an answer shows beside its text. */
  card: TripCard;
  /** Today in the user's time zone (`YYYY-MM-DD`). */
  today: string;
  /** The card a read's answer shows; the registry's (`answerCardOf`) unless a test hands in its own. */
  answerCard?: (tool: string, input: AnswerInput) => TrekCard | null;
  /**
   * Why a proposed change goes back to the model as its call's error instead
   * of to the user (a Studio turn's book check); null holds it as usual.
   */
  refusalOf?: (tool: string, args: ToolArgs) => Promise<string | null>;
  bookingConfirmation?: BookingConfirmation | null;
  challengingHike?: boolean;
  /** A Studio turn's page images; without it no image ever goes to the model. */
  vision?: AgentVision | null;
  /** Whether the model may search the web with its provider's own search (the admin's switch). */
  webSearch?: boolean;
}

export interface AgentInput {
  system: string;
  context: string;
  cacheKey: string;
  history: AiChatMessage[];
  /** The provider call ids the thread used already; a repeated one is replaced. */
  usedCallIds: Set<string>;
}

interface AgentOutcome {
  end: 'stop' | 'awaiting' | 'max_steps' | 'aborted' | 'failed';
  /** What failed (a provider refusal, the step limit), null for a turn that ended well or was stopped. */
  code: AssistantErrorCode | null;
  inputTokens: number;
  /** The part of inputTokens the provider read from its prompt cache. */
  cachedInputTokens: number;
  outputTokens: number;
}

const TOO_MANY_CHANGES = `Too many changes in one step: propose at most ${MAX_WRITES_PER_STEP} at once.`;
const CHANGE_ALREADY_PROPOSED = 'This exact change is already waiting for approval.';
const TOO_MANY_LOOKUPS = `Too many lookups in one step: make at most ${MAX_READS_PER_STEP} at once.`;

/** What a step collects while its calls run: its parts, and the weather its lookups found. */
interface StepParts {
  parts: AssistantMessagePart[];
  weather: AssistantWeatherDay[];
  /** The google place ids the turn has seen so far; a search adds what it found. */
  knownPlaceIds: Set<string>;
  /** The answer cards the step has shown; past MAX_CARDS_PER_STEP a read shows none. */
  cards: number;
  /** The page images of the step's reads, by call id, for the model's next request only. */
  images: Map<string, AiImage[]>;
  /** The answers only the model reads, by call id, for its next request only (AgentToolRun.modelText). */
  modelTexts: Map<string, string>;
}

/** The longest call id a card is kept under; a read under a longer one shows no card. */
const MAX_CARD_CALL_ID = 64;

const UNKNOWN_PLACE_ID =
  'Unknown place id. Use a google place id from the trip card or from a search result of this turn; ' +
  'if you have none, call search_place first.';

/**
 * Models make up Google place ids (the example from Google's own docs is a
 * favourite), and the lookup then fails in a way that reads like TREK's
 * fault. So a details lookup only runs for an id the turn has seen: one of
 * the trip's places, or one a search of this turn answered with.
 */
function placeIdRefusal(name: string, args: ToolArgs, known: ReadonlySet<string>): string | null {
  if (name !== 'get_place_details') return null;
  return typeof args.placeId === 'string' && known.has(args.placeId) ? null : UNKNOWN_PLACE_ID;
}

/**
 * A first answer that ends on a colon or an ellipsis announced lookups it did
 * not make ("Let me check the weather:"). It gets one push to make them.
 */
const ANNOUNCED = /(?::|…|\.\.\.)$/;
const MAKE_THE_CALLS = 'Go on: make those tool calls now, in this reply, instead of announcing them.';

/**
 * What follow-ups with no answer before them are told (#2789): Claude Sonnet
 * 5.5 ends a turn on them alone now and then, with the answer it had in mind
 * never written. Their chips wait for that answer.
 */
const WRITE_THE_ANSWER =
  'Not shown yet: the user has not seen an answer from you. Write your answer to their message now, as text; ' +
  'these suggestions appear under it, so do not offer them again.';

/**
 * The same, for the step held to text. Claude Sonnet 5.5 and Opus 5.5 write
 * what comes before a tool call into a hidden thinking block: a model that
 * still means to offer its follow-ups after the answer hides that answer
 * again, so it is told no call is open.
 */
const WRITE_THE_ANSWER_ONLY = `${WRITE_THE_ANSWER} No tool can be called in this reply: it is your answer, as text and nothing else.`;

/**
 * A step that came back with nothing, or was cut off before a call was whole.
 * Models do that after many tool results (an empty end of turn) or when a plan
 * outgrows one answer. It gets one push; a second empty answer is an error the
 * user sees, never a turn that silently stops.
 */
const GO_ON =
  'Your last reply came back empty or was cut off. Carry on from where you were: answer, or make the calls now. ' +
  'If the plan is large, propose part of it now; after the user decided you continue with the rest.';

/** The push for an empty step after the ask for the answer: no calls are open to it any more. */
const ANSWER_NOW =
  'Your last reply came back empty, and the user still sees no answer. Write your answer to them now, as text. ' +
  'No tool can be called in this reply, and your suggestions already appear under the answer.';

/**
 * Runs a read at once and records it: where it looks (streamed only), its
 * call and answer, and the cards its answer makes (its package's card first,
 * then the places strip). The cards are built from the tool's own answer, the
 * parts the provider sees from the redacted one.
 */
async function runRead(
  deps: AgentDeps,
  call: { id: string; name: string; args: ToolArgs },
  w: UiStreamWriter,
  step: StepParts,
): Promise<void> {
  const { id, name, args } = call;
  const activity = activityOf(name, id, args, deps.card);
  if (activity) w.activity(activity);
  w.toolInput(id, name, args);
  const run = await deps.tools.call(name, args);
  const output = toolOutputForProvider(name, run.value);
  if (run.ok) w.toolOutput(id, output);
  else w.toolError(id, outputText(output));
  step.parts.push({
    type: 'tool-call',
    toolCallId: id,
    toolName: name,
    args,
    result: output,
    ...(run.ok ? {} : { isError: true }),
  });
  if (!run.ok) return;
  // A look at a Studio page: the message keeps what was looked at, the model gets one image of it.
  if (run.view) {
    w.pageView(run.view);
    step.parts.push({ type: 'data-trek-page-view', data: run.view });
  }
  if (run.images?.length) step.images.set(id, run.images.slice(0, 1));
  if (run.modelText !== undefined) step.modelTexts.set(id, run.modelText);
  const input = { toolCallId: id, args, value: run.value, card: deps.card, today: deps.today };
  const card = id.length <= MAX_CARD_CALL_ID ? (deps.answerCard ?? answerCardOf)(name, input) : null;
  if (card && step.cards++ < MAX_CARDS_PER_STEP) {
    w.card({ toolCallId: id, card });
    step.parts.push({ type: 'data-trek-card', data: { toolCallId: id, card } });
  }
  for (const placeId of googleIdsOf(name, run.value)) step.knownPlaceIds.add(placeId);
  const places = foundPlacesOf(name, id, run.value, deps.card, deps.today);
  if (places) {
    w.places(places);
    step.parts.push({ type: 'data-trek-places', data: places });
  }
  const day = weatherDayOf(name, args, run.value, deps.card);
  if (day) step.weather.push(day);
}

function uniqueCallId(call: AiToolCall, used: Set<string>, newId: () => string): string {
  const id = call.id && !used.has(call.id) ? call.id : `call_${newId()}`;
  used.add(id);
  return id;
}

/**
 * The provider's own record of a step under the ids its calls go on with. A
 * call whose id the thread had used already is renamed (uniqueCallId), and
 * the record has to follow: Gemini finds a thought signature by the call's
 * id, Anthropic and the Responses API pair each answer with the call of the
 * same id, and a record left on the old id was refused on the next request
 * that replayed it, which for the last step of an answer is every later
 * message of the thread (#3094).
 */
function withRenamedCalls(state: AiProviderState | null, renamed: ReadonlyMap<string, string>): AiProviderState | null {
  if (!state || renamed.size === 0) return state;
  const idOf = (id: unknown) => (typeof id === 'string' ? (renamed.get(id) ?? id) : id);
  if (state.adapter === 'anthropic-messages') {
    return {
      ...state,
      blocks: state.blocks.map((block) => (block.type === 'tool_use' ? { ...block, id: idOf(block.id) } : block)),
    };
  }
  if (state.adapter === 'openai-responses') {
    return {
      ...state,
      items: state.items.map((item) =>
        item.type === 'function_call' ? { ...item, call_id: idOf(item.call_id) } : item,
      ),
    };
  }
  return {
    ...state,
    signatures: Object.fromEntries(
      Object.entries(state.signatures).map(([id, signature]) => [renamed.get(id) ?? id, signature]),
    ),
  };
}

/** The ids the step's calls were renamed from, to the ones they go on with; an id one of its calls kept stays. */
function renamedCalls(received: readonly AiToolCall[], kept: readonly AiToolCall[]): Map<string, string> {
  const keptIds = new Set(kept.map((call) => call.id));
  const renamed = new Map<string, string>();
  received.forEach((call, index) => {
    const id = kept[index]?.id;
    if (id && call.id !== id && !keptIds.has(call.id) && !renamed.has(call.id)) renamed.set(call.id, id);
  });
  return renamed;
}

/** What every step of one turn shares. */
interface Turn {
  deps: AgentDeps;
  input: AgentInput;
  w: UiStreamWriter;
  signal: AbortSignal;
  history: AiChatMessage[];
  usage: { inputTokens: number; cachedInputTokens: number; outputTokens: number };
  knownPlaceIds: Set<string>;
  /** Whether the turn used its one push (an empty, cut-off or announcing answer). */
  nudged: boolean;
  /**
   * Whether the turn already asked for the answer after a step that only
   * offered follow-ups. Apart from the push, so a turn that was pushed once
   * still gets its answer written (#2789); each is asked at most once.
   */
  askedForAnswer: boolean;
  /**
   * The next request may only be answered with text: the step after the ask
   * for the answer. Claude Sonnet 5.5 offered its follow-ups again instead of
   * writing, and the turn ended without an answer (#3016).
   */
  textOnlyNext: boolean;
  /** The chips of follow-ups offered before any answer, shown under the answer once it is written. */
  followUps: AssistantFollowUps | null;
}

function outcomeOf(turn: Turn, end: AgentOutcome['end'], code: AssistantErrorCode | null = null): AgentOutcome {
  return { end, code, ...turn.usage };
}

function finishTurn(turn: Turn, reason: 'stop' | 'tool-calls' | 'error'): void {
  if (turn.deps.quota) turn.w.quota(turn.deps.quota.used, turn.deps.quota.limit);
  turn.w.finish(reason);
}

/** What the model answered in one step. */
interface StepAnswer {
  text: string;
  received: AiToolCall[];
  providerState: AiProviderState | null;
  cutOff: boolean;
  /** The provider's own web searches of the step, as the steps the chat lists. */
  searches: AssistantMessagePart[];
  /** The pages the answer cites, in order, each once. */
  sources: AiSource[];
}

/**
 * The history as one model request carries it: the page images of the
 * newest `max` messages that have any, one image each; older messages go as
 * their text alone, which holds the page's description.
 */
function limitImages(history: readonly AiChatMessage[], max: number): AiChatMessage[] {
  let kept = 0;
  return history
    .slice()
    .reverse()
    .map((message) => {
      if (message.role === 'assistant' || !message.images?.length) return message;
      return { ...message, images: kept++ < max ? message.images.slice(0, 1) : undefined };
    })
    .reverse();
}

/**
 * A provider that refused the request over its images (a model that reads
 * none after all): the turn's history loses its images, the vision remembers
 * the model as text only, and the step is asked again, once. False for any
 * other failure, or when there was no image to drop.
 */
function dropImagesAfter(turn: Turn, err: unknown): boolean {
  const withImages = turn.history.some((message) => message.role !== 'assistant' && !!message.images?.length);
  if (!turn.deps.vision || !withImages || !isImageRefusal(err)) return false;
  turn.deps.vision.refused();
  turn.history.forEach((message, index) => {
    if (message.role !== 'assistant' && message.images) turn.history[index] = { ...message, images: undefined };
  });
  return true;
}

/**
 * A web search the provider runs itself, told as a step while it runs and
 * kept as one (ASSISTANT_WEB_SEARCH_STEP); the history leaves it out, since
 * the provider holds its own record of it.
 */
function searchStep(deps: AgentDeps, w: UiStreamWriter, query: string | null): AssistantMessagePart {
  const toolCallId = `web-${deps.newId()}`;
  const args = query ? { query: query.slice(0, 200) } : {};
  w.toolInput(toolCallId, ASSISTANT_WEB_SEARCH_STEP, args);
  return { type: 'tool-call', toolCallId, toolName: ASSISTANT_WEB_SEARCH_STEP, args, result: WEB_SEARCH_DONE };
}

/** What a finished web search step keeps as its result: the provider's results stay with the provider. */
const WEB_SEARCH_DONE = 'searched';

/** The searches of a step, told as done, and the pages its answer cites, as parts of the step. */
function searchParts(
  w: UiStreamWriter,
  answer: StepAnswer,
): { lead: AssistantMessagePart[]; tail: AssistantMessagePart[] } {
  for (const part of answer.searches) if (part.type === 'tool-call') w.toolOutput(part.toolCallId, WEB_SEARCH_DONE);
  if (answer.sources.length === 0) return { lead: answer.searches, tail: [] };
  const sources = { sources: answer.sources };
  w.sources(sources);
  return { lead: answer.searches, tail: [{ type: 'data-trek-sources', data: sources }] };
}

/** Streams one answer of the model; a failure or a stop ends the turn here, saved as far as it got. */
async function streamAnswer(turn: Turn, rowId: number): Promise<StepAnswer | AgentOutcome> {
  const { deps, input, w, signal } = turn;
  // Taken once: only the step right after the ask for the answer is held to text.
  const textOnly = turn.textOnlyNext;
  turn.textOnlyNext = false;
  const answer: StepAnswer = {
    text: '',
    received: [],
    providerState: null,
    cutOff: false,
    searches: [],
    sources: [],
  };
  try {
    const events = deps.client.stream(
      {
        system: input.system,
        context: input.context,
        messages: limitImages(turn.history, ASSISTANT_PAGE_IMAGE.perRequest),
        tools: deps.tools.specs(),
        cacheKey: input.cacheKey,
        webSearch: deps.webSearch === true && deps.client.webSearch,
        ...(textOnly ? { toolChoice: 'none' as const } : {}),
      },
      signal,
    );
    for await (const event of events) {
      if (event.type === 'text-delta') {
        answer.text += event.delta;
        w.text(event.delta);
      } else if (event.type === 'tool-call') answer.received.push(event.call);
      else if (event.type === 'usage') {
        turn.usage.inputTokens += event.inputTokens;
        turn.usage.cachedInputTokens += event.cachedInputTokens;
        turn.usage.outputTokens += event.outputTokens;
      } else if (event.type === 'provider-state') answer.providerState = event.state;
      else if (event.type === 'finish') answer.cutOff = event.reason === 'length';
      else if (event.type === 'web-search') answer.searches.push(searchStep(deps, w, event.query));
      else if (event.type === 'source' && answer.sources.length < MAX_ASSISTANT_SOURCES) {
        answer.sources.push({ url: event.source.url.slice(0, 2000), title: assistantSourceTitle(event.source.title) });
      }
    }
    return answer;
  } catch (err) {
    if (!signal.aborted && !answer.text && answer.received.length === 0 && dropImagesAfter(turn, err)) {
      return streamAnswer(turn, rowId);
    }
    const partial: StepRecord = {
      parts: answer.text ? [{ type: 'text', text: answer.text }] : [],
      providerState: null,
    };
    if (signal.aborted) {
      await deps.store.saveStep(rowId, partial, 'aborted');
      w.abort();
      return outcomeOf(turn, 'aborted');
    }
    const code = err instanceof AiProviderError ? err.code : 'generic';
    await deps.store.saveStep(rowId, partial, 'error');
    w.error(code);
    finishTurn(turn, 'error');
    return outcomeOf(turn, 'failed', code);
  }
}

/**
 * Runs the calls of one step in the order the model made them: a read at once,
 * a change described and held, a refused call answered with why.
 */
async function runCalls(turn: Turn, calls: AiToolCall[], collected: StepParts): Promise<HeldCall[]> {
  const { deps, w, signal } = turn;
  const writes = calls.filter((call) => deps.tools.kindOf(call.name, call.args) === 'write').length;
  const onlyBooking = calls.filter((call) => createsBooking(call.name)).length === 1;
  const held: HeldCall[] = [];
  let reads = 0;
  const runOne = async (call: AiToolCall): Promise<void> => {
    if (signal.aborted) return;
    const kind = deps.tools.kindOf(call.name, call.args);
    let prepared = kind ? deps.tools.pinArgs(call.name, call.args) : { error: `Unknown tool: ${call.name}` };
    if (!('error' in prepared)) {
      prepared = { args: withChallengingHikeLimit(call.name, prepared.args, deps.challengingHike) };
    }
    const unknownPlace = 'error' in prepared ? null : placeIdRefusal(call.name, prepared.args, turn.knownPlaceIds);
    if (unknownPlace) prepared = { error: unknownPlace };
    if (kind === 'write' && !('error' in prepared)) {
      const args = withBookingConfirmation(call.name, prepared.args, deps.bookingConfirmation, onlyBooking);
      prepared = { args };
      const duplicate = held.some((change) => change.toolName === call.name && isDeepStrictEqual(change.args, args));
      const refused = isDiagnosticPlaceWrite(call.name, args)
        ? DIAGNOSTIC_PLACE_REFUSAL
        : duplicate
          ? CHANGE_ALREADY_PROPOSED
          : await deps.refusalOf?.(call.name, args);
      if (refused) prepared = { error: refused };
    }
    if (kind === 'read' && !('error' in prepared)) reads += 1;
    const overCap = kind === 'write' ? writes > MAX_WRITES_PER_STEP : reads > MAX_READS_PER_STEP;
    if ('error' in prepared || overCap) {
      let refusal = kind === 'write' ? TOO_MANY_CHANGES : TOO_MANY_LOOKUPS;
      if ('error' in prepared) refusal = prepared.error;
      w.toolInput(call.id, call.name, call.args);
      w.toolError(call.id, refusal);
      collected.parts.push({
        type: 'tool-call',
        toolCallId: call.id,
        toolName: call.name,
        args: call.args,
        result: refusal,
        isError: true,
      });
      return;
    }
    if (kind === 'read') {
      await runRead(deps, { id: call.id, name: call.name, args: prepared.args }, w, collected);
      return;
    }
    const id = deps.newId();
    const preview = await deps.describe(call.name, id, prepared.args);
    held.push({ id, providerCallId: call.id, toolName: call.name, args: prepared.args, preview });
  };
  // One after another: the stream tells each call before the next one starts.
  await calls.reduce<Promise<void>>(async (previous, call) => {
    await previous;
    await runOne(call);
  }, Promise.resolve());
  return held;
}

/** Saves a step whose changes wait for the user and announces them; the turn ends there. */
async function holdChanges(turn: Turn, rowId: number, step: StepRecord, held: HeldCall[]): Promise<AgentOutcome> {
  const { w } = turn;
  for (const change of held) {
    const { id, toolName, args } = change;
    step.parts.push({ type: 'tool-call', toolCallId: id, toolName, args, approval: { id } });
  }
  step.parts.push(...held.map((change): AssistantMessagePart => ({ type: 'data-trek-change', data: change.preview })));
  await turn.deps.store.holdStep(rowId, step, held);
  for (const change of held) {
    w.toolInput(change.id, change.toolName, change.args);
    w.approvalRequest(change.id);
    w.change(change.preview);
  }
  w.finishStep();
  finishTurn(turn, 'tool-calls');
  return outcomeOf(turn, 'awaiting');
}

/** What a step that ran its reads hands on to the next one. */
interface StepCarry {
  text: string;
  calls: AiToolCall[];
  images: ReadonlyMap<string, AiImage[]>;
  modelTexts: ReadonlyMap<string, string>;
}

/**
 * Records a step that ran its reads, and hands their answers back for the
 * next one, a page image beside the answer of the look that brought it.
 */
async function carryOn(turn: Turn, rowId: number, step: StepRecord, answer: StepCarry): Promise<void> {
  await turn.deps.store.saveStep(rowId, step, 'complete');
  turn.w.finishStep();
  const { text, calls, images, modelTexts } = answer;
  turn.history.push({ role: 'assistant', text, toolCalls: calls, providerState: step.providerState });
  for (const part of step.parts) {
    // A web search is the provider's own record, kept in the provider state; an answer to it would
    // name a call the provider never made, and it refuses the next step over that.
    if (part.type !== 'tool-call' || part.toolName === ASSISTANT_WEB_SEARCH_STEP) continue;
    const seen = images.get(part.toolCallId);
    turn.history.push({
      role: 'tool',
      toolCallId: part.toolCallId,
      name: part.toolName,
      output: modelTexts.get(part.toolCallId) ?? outputText(part.result),
      ...(part.isError ? { isError: true } : {}),
      ...(seen ? { images: seen } : {}),
    });
  }
}

/** A follow-up call as the step keeps it: answered by the server, never run. */
function answeredAsk(call: AiToolCall): AssistantMessagePart {
  return { type: 'tool-call', toolCallId: call.id, toolName: call.name, args: call.args, result: FOLLOW_UPS_ANSWER };
}

/**
 * A step that offered follow-ups and wrote nothing: its calls are answered
 * that the user saw no answer yet, and the model is asked again, the step
 * replayed whole so a model that thought keeps its thinking.
 */
async function askForTheAnswer(turn: Turn, rowId: number, step: StepRecord & { asks: AiToolCall[] }): Promise<null> {
  const { asks, providerState } = step;
  turn.askedForAnswer = true;
  turn.textOnlyNext = true;
  turn.followUps = followUpsOf(asks[asks.length - 1].args);
  const parts = [...step.parts, ...asks.map((call) => ({ ...answeredAsk(call), result: WRITE_THE_ANSWER_ONLY }))];
  await turn.deps.store.saveStep(rowId, { parts, providerState }, 'complete');
  turn.w.finishStep();
  turn.history.push({ role: 'assistant', text: '', toolCalls: asks, providerState });
  for (const call of asks) {
    turn.history.push({ role: 'tool', toolCallId: call.id, name: call.name, output: WRITE_THE_ANSWER_ONLY });
  }
  return null;
}

/**
 * The calls that only hand the conversation on, to a trip's or a journey's own
 * chat: a card for the user, nothing the model reads further.
 */
const HANDOFF_TOOLS: ReadonlySet<string> = new Set([OPEN_TRIP_CHAT_TOOL, OPEN_JOURNEY_CHAT_TOOL]);

/** One step of the turn: the outcome when the turn ends with it, null when the model is asked again. */
async function runStep(turn: Turn, step: number): Promise<AgentOutcome | null> {
  const { deps, input, w, signal, history } = turn;
  const rowId = await deps.store.openStep();
  w.startStep();
  const answer = await streamAnswer(turn, rowId);
  if ('end' in answer) return answer;
  const { text, cutOff } = answer;
  const all = answer.received.map((call) => ({ ...call, id: uniqueCallId(call, input.usedCallIds, deps.newId) }));
  const providerState = withRenamedCalls(answer.providerState, renamedCalls(answer.received, all));
  // The follow-ups the model offers are the server's to answer: they never run, and alone they end the turn.
  const asks = all.filter((call) => call.name === ASSISTANT_FOLLOW_UPS_TOOL);
  const received = all.filter((call) => call.name !== ASSISTANT_FOLLOW_UPS_TOOL);

  const searched = searchParts(w, answer);
  const parts: AssistantMessagePart[] = [
    ...searched.lead,
    ...(text ? [{ type: 'text' as const, text }] : []),
    ...searched.tail,
  ];
  const empty = received.length === 0 && !text.trim();
  if (empty && asks.length > 0 && !turn.askedForAnswer)
    return askForTheAnswer(turn, rowId, { parts, providerState, asks });
  // An answer that offered follow-ups is finished, however it ends.
  const settled = asks.length > 0 && !empty;
  const announced = !settled && received.length === 0 && step === 0 && ANNOUNCED.test(text.trimEnd());
  const push =
    empty && turn.askedForAnswer
      ? ANSWER_NOW
      : empty || (!settled && received.length === 0 && cutOff)
        ? GO_ON
        : announced
          ? MAKE_THE_CALLS
          : null;
  // Follow-ups with no answer a second time end the turn: the model was already asked for the answer.
  const wordlessAgain = empty && asks.length > 0;
  if (push && !turn.nudged && !wordlessAgain) {
    turn.nudged = true;
    await deps.store.saveStep(rowId, { parts, providerState }, 'complete');
    w.finishStep();
    // An empty assistant message is one the providers refuse; only the push goes back.
    if (!empty) history.push({ role: 'assistant', text, toolCalls: [], providerState });
    history.push({ role: 'user', text: push });
    // Once the answer was asked for, the push is held to text as well. Claude
    // Sonnet 5.5 hands back the words it writes before a tool call as a hidden
    // thinking block: with tools open again it answers, offers follow-ups once
    // more, and the answer is lost a second time. The chips of the first offer
    // are kept in turn.followUps.
    if (turn.askedForAnswer) turn.textOnlyNext = true;
    return null;
  }
  if (empty) {
    await deps.store.saveStep(rowId, { parts, providerState }, 'error');
    w.error('empty_answer');
    finishTurn(turn, 'error');
    return outcomeOf(turn, 'failed', 'empty_answer');
  }
  // Every call is answered, so the provider's own record of the step stays whole when it is replayed.
  // Follow-ups beside other calls with no words before them: the answer they were meant for is hidden
  // in the model's thinking, so they are told none was seen, and their chips wait for the answer.
  const unseen = asks.length > 0 && !text.trim();
  if (unseen) turn.followUps = followUpsOf(asks[asks.length - 1].args);
  parts.push(...asks.map((call) => (unseen ? { ...answeredAsk(call), result: WRITE_THE_ANSWER } : answeredAsk(call))));
  if (received.length === 0) {
    const followUps = asks.length > 0 ? followUpsOf(asks[asks.length - 1].args) : turn.followUps;
    if (followUps) {
      parts.push({ type: 'data-trek-follow-ups', data: followUps });
      w.followUps(followUps);
    }
    await deps.store.saveStep(rowId, { parts, providerState }, 'complete');
    w.finishStep();
    finishTurn(turn, 'stop');
    return outcomeOf(turn, 'stop');
  }

  const calls = [...received, ...asks];
  const collected: StepParts = {
    parts,
    weather: [],
    knownPlaceIds: turn.knownPlaceIds,
    cards: 0,
    images: new Map(),
    modelTexts: new Map(),
  };
  const held = await runCalls(turn, received, collected);
  // One weather strip per step, whatever the step held: it is told before the changes.
  const weather = weatherOf(collected.weather);
  if (weather) {
    w.weather(weather);
    parts.push({ type: 'data-trek-weather', data: weather });
  }

  // A stopped step keeps what ran; the changes it was about to propose are dropped, never held.
  if (signal.aborted) {
    await deps.store.saveStep(rowId, { parts, providerState }, 'aborted');
    w.abort();
    return outcomeOf(turn, 'aborted');
  }
  if (held.length > 0) return holdChanges(turn, rowId, { parts, providerState }, held);
  // A step that wrote its answer and only handed the conversation on is the end of
  // the turn. Asked once more after the card, the model wrote the same answer again.
  if (text.trim() && received.every((call) => HANDOFF_TOOLS.has(call.name))) {
    const followUps = asks.length > 0 ? followUpsOf(asks[asks.length - 1].args) : turn.followUps;
    if (followUps) {
      parts.push({ type: 'data-trek-follow-ups', data: followUps });
      w.followUps(followUps);
    }
    await deps.store.saveStep(rowId, { parts, providerState }, 'complete');
    w.finishStep();
    finishTurn(turn, 'stop');
    return outcomeOf(turn, 'stop');
  }
  const { images, modelTexts } = collected;
  await carryOn(turn, rowId, { parts, providerState }, { text, calls, images, modelTexts });
  return null;
}

/** The steps from `step` on, each after the one before, until one ends the turn or the limit does. */
async function stepsFrom(turn: Turn, step: number): Promise<AgentOutcome> {
  if (step >= MAX_STEPS) {
    turn.w.error('max_steps');
    finishTurn(turn, 'error');
    return outcomeOf(turn, 'max_steps', 'max_steps');
  }
  return (await runStep(turn, step)) ?? stepsFrom(turn, step + 1);
}

/**
 * One assistant turn: the model is asked, the reads it calls are run and
 * answered, and it is asked again, until it answers without calling a tool,
 * proposes changes, fails, is stopped, or has taken MAX_STEPS steps.
 *
 * Changes are never run here. A step that proposes some is saved with them
 * held, each with its change card, and the turn ends; the user's decision
 * starts the next turn with their results in the history. Each step is saved
 * before its held changes are announced, so a card the client shows always
 * exists on the server.
 */
export async function runAgentLoop(
  deps: AgentDeps,
  input: AgentInput,
  w: UiStreamWriter,
  signal: AbortSignal,
): Promise<AgentOutcome> {
  const history = deps.vision ? await deps.vision.afterApply(input.history) : [...input.history];
  const knownPlaceIds = new Set(
    [...deps.card.places.values()].flatMap((place) => (place.googlePlaceId ? [place.googlePlaceId] : [])),
  );
  const turn: Turn = {
    deps,
    input,
    w,
    signal,
    history,
    usage: { inputTokens: 0, cachedInputTokens: 0, outputTokens: 0 },
    knownPlaceIds,
    nudged: false,
    askedForAnswer: false,
    textOnlyNext: false,
    followUps: null,
  };
  return stepsFrom(turn, 0);
}
