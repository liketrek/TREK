import { dbNow, type DbTimestamp } from '../../db/types';
import type { ToolUndo } from './cards/card-types';
import { argId, idIn } from './cards/card-values';
import type { AssistantApplied, AssistantChangeVerbKey } from '@trek/shared';

/**
 * Model calls per turn before the loop stops and asks the user whether to go
 * on. Only a guard against a model that loops; a whole week's plan fits well
 * inside.
 */
export const MAX_STEPS = 30;

/** Changes one step may propose at once (a week with places, notes and times); more come back as an error. */
export const MAX_WRITES_PER_STEP = 50;

/** Lookups one step may run; the rest come back to the model as an error (searches bill the instance's maps key). */
export const MAX_READS_PER_STEP = 30;

/** Answer cards one step shows; the reads past it answer the model as usual, without a card. */
export const MAX_CARDS_PER_STEP = 12;

/**
 * The most tools one request offers the model: OpenAI's APIs and Azure refuse
 * a longer list (`array_above_max_length`), whatever else the provider takes.
 */
export const MAX_OFFERED_TOOLS = 128;

/** Tools a trip turn may offer beside its session's own (read_attached_file, keep_attached_file), which loading groups leaves room for. */
export const TURN_ADDED_TOOLS = 2;

/** What a tool answer may cost the conversation, as JSON text, after it was cut down to its structure. */
export const MAX_TOOL_OUTPUT_CHARS = 40_000;

/** How long an applied change can be undone. */
export const UNDO_WINDOW_MS = 15 * 60_000;

/** How long a proposed change waits for a decision before it expires. */
export const APPROVAL_TTL_MS = 24 * 60 * 60_000;

/** The oldest a change still waiting at `now` may have been proposed and still be decided, as the database writes it. */
export function decisionCutoff(now: Date = new Date()): DbTimestamp {
  return dbNow(new Date(now.getTime() - APPROVAL_TTL_MS));
}

/** Turns (chat, decisions, undo) a user may start per minute. */
export const TURNS_PER_MINUTE = 30;

/**
 * What an assistant session may do, as the scopes an MCP client would hold:
 * everything a user can reach through MCP but deleting trips, share and
 * invite links (trips:share, journey:share), file contents and plugin tools,
 * whose tools the registry then never attaches. assistant-tool-offer.ts
 * denies the few tools inside these scopes that no approval makes safe.
 */
export const ASSISTANT_SCOPES: readonly string[] = [
  'trips:read',
  'trips:write',
  'places:read',
  'places:write',
  'collections:read',
  'collections:write',
  'atlas:read',
  'atlas:write',
  'packing:read',
  'packing:write',
  'todos:read',
  'todos:write',
  'budget:read',
  'budget:write',
  'reservations:read',
  'reservations:write',
  'collab:read',
  'collab:write',
  'notifications:read',
  'notifications:write',
  'vacay:read',
  'vacay:write',
  'geo:read',
  'weather:read',
  'journey:read',
  'journey:write',
  'files:read',
  'files:write',
  'settings:read',
  'settings:write',
];

/**
 * A writing tool: the verb its change card names, and what it touches once
 * applied. A `quiet` one is decided without a model turn after it: the user
 * proposed it, so there is nothing for the model to carry on with.
 */
export interface AssistantWriteTool {
  verbKey: AssistantChangeVerbKey;
  entity: AssistantApplied['entity'];
  quiet?: boolean;
}

/**
 * The core writing tools with a change card of their own: its verb and what
 * it touches once applied. The packages add theirs (cards/registry.ts merges
 * them into ASSISTANT_WRITE_TOOLS). Every other writing tool is held as a card
 * too, one built from its arguments (tool-call-generic.helpers.ts).
 */
export const CORE_WRITE_TOOLS: Readonly<Record<string, AssistantWriteTool>> = {
  create_place: { verbKey: 'addPlace', entity: 'place' },
  create_and_assign_place: { verbKey: 'addPlaceToDay', entity: 'place' },
  update_place: { verbKey: 'updatePlace', entity: 'place' },
  assign_place_to_day: { verbKey: 'assignPlace', entity: 'assignment' },
  move_assignment: { verbKey: 'moveAssignment', entity: 'assignment' },
  unassign_place: { verbKey: 'removeFromDay', entity: 'assignment' },
  create_day_note: { verbKey: 'addDayNote', entity: 'day_note' },
  update_day_note: { verbKey: 'updateDayNote', entity: 'day_note' },
  create_packing_item: { verbKey: 'addPackingItem', entity: 'packing' },
  update_packing_item: { verbKey: 'updatePackingItem', entity: 'packing' },
  create_todo: { verbKey: 'addTodo', entity: 'todo' },
  create_budget_item: { verbKey: 'addBudgetItem', entity: 'budget' },
  update_budget_item: { verbKey: 'updateBudgetItem', entity: 'budget' },
};

/**
 * The step that reads a file the user attached. The server runs it itself
 * when the file arrives; it is no MCP tool and the model is never offered it.
 */
export const READ_BOOKING_FILE_TOOL = 'read_booking_file';

/** A booking read from an attached file, held as a change card like any write. */
export const IMPORT_BOOKING_TOOL = 'import_booking';

/**
 * P7: the step that reads a route file the user attached (GPX, KML, KMZ),
 * run by the server itself like the booking read, and each track or route it
 * found held as a change that takes it in as a tour through the model's
 * import_tour_gpx, named in its `via` argument.
 */
export const READ_TOUR_FILE_TOOL = 'read_tour_file';
export const IMPORT_TOUR_FILE_TOOL = 'import_tour_file';

/** What a held track of a route file runs as. */
const TOUR_FILE_VIA = 'import_tour_gpx';

/**
 * The text of a file the user attached in this conversation, for the model
 * to work with (assistant-attachment-tools.ts). It is no MCP tool and never
 * reaches a file of another conversation: the server offers it in a trip's
 * turns that hold an attachment with text, holds the first read of each file
 * as a card that asks the user to let its text go to the provider, and runs
 * later reads of that file at once.
 */
export const READ_ATTACHED_FILE_TOOL = 'read_attached_file';

/**
 * A file the user attached in this conversation, kept in the trip's Files,
 * on its own or attached to a booking, an expense or a place of the trip.
 * The server offers it to the model where the thread holds an attachment,
 * holds it as a change card like any write, and applies it with the Files
 * rights of the user (AssistantAttachmentsService.keep).
 */
export const KEEP_ATTACHED_FILE_TOOL = 'keep_attached_file';

/**
 * A place from the search results of an answer, suggested for a day by the
 * user ("+ Day 3"). Held as a change card like any write, without a model turn.
 */
export const ADD_FOUND_PLACE_TOOL = 'add_found_place';

/**
 * A proposal an answer showed as a card, taken by the user ("Plan this" on a
 * proposed hike or city walk). Held as a change card like a found place,
 * through the model's tool in its `via` argument, without a model turn.
 */
export const TAKE_PROPOSAL_TOOL = 'take_proposal';

/**
 * A fact or wish the user wants kept for this trip ("we are two"). It is no
 * MCP tool: the server offers it to the model itself, holds it as a change
 * card like any write and, once applied, adds it to the user's trip notes,
 * which come along with every later turn about the trip.
 */
export const REMEMBER_TOOL = 'remember_for_trip';

/**
 * A Studio turn's look at one page, as it stands or as a proposed edit would
 * leave it (journey-studio.md 4.3). It is no MCP tool: the server offers it to
 * the model in a journey's turns (assistant-book-preview.ts) and answers it as
 * a read, with the page's description, its findings and, for a model that
 * reads images, the page as the Studio draws it.
 */
export const PREVIEW_BOOK_PAGE_TOOL = 'preview_book_page';

/** The model's tools a found place is added through: a new place for the day, or one the trip has already. */
const FOUND_PLACE_VIA: ReadonlySet<string> = new Set([
  'create_and_assign_place',
  'assign_place_to_day',
  // "+ Tour": the place taken into the saved tour open in the planner as a stop (P6).
  'insert_tour_stop',
]);

/** The model's tools a taken proposal is created through: a hike, a bike tour or a run, a city walk, a paddle or ski tour, a wanderer trail imported. */
const PROPOSAL_VIA: ReadonlySet<string> = new Set([
  'create_hike',
  'create_tour',
  'create_city_walk',
  'create_paddle_tour',
  'create_ski_tour',
  'import_wanderer_trail',
]);

/**
 * Changes the server applies itself: a booking from an attached file, a search
 * result the user picked, a note the user wants kept. They are held, decided
 * and recorded like the writes above, and no MCP tool has their names; only the
 * note is offered to the model, by the session itself (REMEMBER_SPEC). A booking is applied by the server
 * itself; a found place deliberately goes through the MCP tool named in its
 * `via` argument, so it is applied with the user's rights, broadcast and
 * undone exactly like the same change proposed by the model.
 */
export const ASSISTANT_SERVER_WRITE_TOOLS: Readonly<Record<string, AssistantWriteTool>> = {
  [IMPORT_BOOKING_TOOL]: { verbKey: 'importBooking', entity: 'reservation', quiet: true },
  [IMPORT_TOUR_FILE_TOOL]: { verbKey: 'importTour', entity: 'tour' },
  // The card names the verb of the `via` tool; these are its fallbacks.
  [ADD_FOUND_PLACE_TOOL]: { verbKey: 'addPlaceToDay', entity: 'place', quiet: true },
  [TAKE_PROPOSAL_TOOL]: { verbKey: 'addTour', entity: 'tour', quiet: true },
  [REMEMBER_TOOL]: { verbKey: 'rememberNote', entity: 'memory' },
  // Held only until the user let the model read the file; it writes nothing but that agreement.
  [READ_ATTACHED_FILE_TOOL]: { verbKey: 'readAttachment', entity: 'other' },
  [KEEP_ATTACHED_FILE_TOOL]: { verbKey: 'keepFile', entity: 'file' },
};

/**
 * The tool a held call runs as: for a found place or a taken proposal the
 * model's tool in its `via` argument, for anything else the call's own. A
 * `via` that is not one of the tools it may name is returned as it is, so it
 * finds no card, run or undo.
 */
export function writeToolOf(toolName: string, args: Record<string, unknown>): string {
  const via = typeof args.via === 'string' ? args.via : '';
  if (toolName === ADD_FOUND_PLACE_TOOL) return FOUND_PLACE_VIA.has(via) ? via : toolName;
  if (toolName === TAKE_PROPOSAL_TOOL) return PROPOSAL_VIA.has(via) ? via : toolName;
  if (toolName === IMPORT_TOUR_FILE_TOOL) return via === TOUR_FILE_VIA ? via : toolName;
  return toolName;
}

export const DIAGNOSTIC_PLACE_REFUSAL =
  'This is a diagnostic placeholder, not a place to add. Do not retry it. Use the tool for the latest user request; for a booking, use the bookings group and call create_reservation or create_transport.';

export function createsPlace(tool: string): boolean {
  return tool === 'create_place' || tool === 'create_and_assign_place' || tool === 'create_place_accommodation';
}

export function isDiagnosticPlaceWrite(tool: string, args: Record<string, unknown>): boolean {
  return (
    createsPlace(tool) &&
    typeof args.name === 'string' &&
    /^__(?:probe|test|dummy|placeholder)(?:[-_ ]?\d+)?__$/iu.test(args.name.trim())
  );
}

/** The arguments a found place or a taken proposal runs its `via` tool with: what that tool takes, nothing else. */
export function foundPlaceArgs(args: Record<string, unknown>): Record<string, unknown> {
  if (args.via === 'assign_place_to_day') {
    const { dayId, placeId, place_time, end_time, notes } = args;
    return {
      dayId,
      placeId,
      ...(place_time === undefined ? {} : { place_time }),
      ...(end_time === undefined ? {} : { end_time }),
      ...(notes === undefined ? {} : { notes }),
    };
  }
  if (args.via === TOUR_FILE_VIA) {
    // The track's own name stays with the card; the import takes the file's text, its name and the type.
    const { gpx, file_name, tour_type } = args;
    return { gpx, ...(file_name !== undefined ? { file_name } : {}), tour_type };
  }
  if (args.via === 'insert_tour_stop') {
    const { placeId, expected_revision, stop, after_key } = args;
    return { placeId, expected_revision, stop, ...(after_key !== undefined ? { after_key } : {}) };
  }
  const { via: _via, ...rest } = args;
  return rest;
}

/** Calls the server makes on its own: replayed to the model as a note, never as a call of an unknown tool. */
export const ASSISTANT_SERVER_TOOLS: ReadonlySet<string> = new Set([
  READ_BOOKING_FILE_TOOL,
  READ_TOUR_FILE_TOOL,
  ...Object.keys(ASSISTANT_SERVER_WRITE_TOOLS),
]);

/**
 * The server's tools the model calls itself. TREK answers them, but they are
 * calls in the provider's own record of the step, so a replayed step has to
 * answer them like any other; the rest of the server's tools are steps the
 * server took, which the provider never saw.
 */
export const ASSISTANT_MODEL_CALLED_SERVER_TOOLS: ReadonlySet<string> = new Set([
  REMEMBER_TOOL,
  READ_ATTACHED_FILE_TOOL,
  KEEP_ATTACHED_FILE_TOOL,
]);

/** The largest file the assistant reads. */
export const MAX_ATTACHMENT_BYTES = 10 * 1024 * 1024;

/** The argument every trip tool takes; the server sets it to the trip the conversation is about. */
export const PINNED_ARG = 'tripId';

/**
 * Arguments the model never chooses. `forced` ones are set to a fixed value
 * (place details stay on the cheap lookup, which the instance pays for);
 * `stripped` ones are taken away (a picture URL would be loaded by every
 * member's browser, a tracking pixel the model could plant). Neither appears
 * in the schema the model sees. The packages add theirs (ASSISTANT_ARG_POLICY).
 */
export const CORE_ARG_POLICY: Readonly<
  Record<string, { forced?: Readonly<Record<string, unknown>>; stripped?: readonly string[] }>
> = {
  get_place_details: { forced: { expand: false, refresh: false } },
  create_place: { stripped: ['image_url', 'price', 'currency'] },
  create_and_assign_place: { stripped: ['image_url', 'price', 'currency'] },
  update_place: { stripped: ['image_url'] },
  bulk_update_places: { stripped: ['image_url'] },
  update_trip: { stripped: ['cover_image'] },
};

/**
 * The way back from an applied change, for the server only: the tool that
 * removes what the change created, and its arguments, from the arguments the
 * change ran with and the result it gave. Null when the result does not name
 * what was created, which offers no undo. The model is never offered these
 * tools, except the removal it may also propose itself; they run in a session
 * of their own that holds nothing else. The packages add theirs
 * (ASSISTANT_UNDO_MAP).
 */
export const CORE_UNDO_MAP: Readonly<Record<string, ToolUndo>> = {
  create_place: {
    tool: 'delete_place',
    args: (_args, result) => {
      const placeId = idIn(result, 'place');
      return placeId ? { placeId } : null;
    },
  },
  create_and_assign_place: {
    tool: 'delete_place',
    args: (_args, result) => {
      const placeId = idIn(result, 'place');
      return placeId ? { placeId } : null;
    },
  },
  assign_place_to_day: {
    tool: 'unassign_place',
    args: (args, result) => {
      const assignmentId = idIn(result, 'assignment');
      const dayId = argId(args, 'dayId');
      return assignmentId && dayId ? { dayId, assignmentId } : null;
    },
  },
  create_day_note: {
    tool: 'delete_day_note',
    args: (args, result) => {
      const noteId = idIn(result, 'note');
      const dayId = argId(args, 'dayId');
      return noteId && dayId ? { dayId, noteId } : null;
    },
  },
  create_packing_item: {
    tool: 'delete_packing_item',
    args: (_args, result) => {
      const itemId = idIn(result, 'item');
      return itemId ? { itemId } : null;
    },
  },
  create_todo: {
    tool: 'delete_todo',
    args: (_args, result) => {
      const itemId = idIn(result, 'item');
      return itemId ? { itemId } : null;
    },
  },
  create_budget_item: {
    tool: 'delete_budget_item',
    args: (_args, result) => {
      const itemId = idIn(result, 'item');
      return itemId ? { itemId } : null;
    },
  },
};
