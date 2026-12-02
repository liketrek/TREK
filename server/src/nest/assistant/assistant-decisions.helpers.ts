import { recordOf } from './cards/card-values';
import {
  editedPlaceEffect,
  type AssistantChangeLabelKey,
  type AssistantChangePreview,
  type AssistantMessagePart,
  type AssistantPlanEdits,
} from '@trek/shared';

/** Only the fields presented in the planner may override stored tool arguments. */
export function withPlanEdits(
  tool: string,
  args: Record<string, unknown>,
  edits: AssistantPlanEdits | undefined,
): Record<string, unknown> {
  if (!edits) return args;
  if (tool === 'create_day_note' || tool === 'update_day_note') {
    return {
      ...args,
      ...(edits.noteTitle === undefined ? {} : { text: edits.noteTitle }),
      ...(edits.noteBody === undefined ? {} : { time: edits.noteBody }),
    };
  }
  const creating = tool === 'create_and_assign_place';
  if (!creating && tool !== 'assign_place_to_day') return args;
  const next = { ...args };
  if (creating && edits.place) {
    for (const [field, value] of Object.entries(edits.place)) {
      if (value === null) delete next[field];
      else if (value !== undefined) next[field] = value;
    }
  }
  for (const [field, value] of [
    ['place_time', edits.startTime],
    ['end_time', edits.endTime],
    [creating ? 'assignment_notes' : 'notes', edits.notes],
    ['category_id', creating ? edits.categoryId : undefined],
  ] as const) {
    if (value === null) delete next[field];
    else if (value !== undefined) next[field] = value;
  }
  return next;
}

/** A successful decision describes the fields the traveler actually saved. */
export function appliedPlanPreview(
  preview: AssistantChangePreview | null,
  edits: AssistantPlanEdits | undefined,
  result: unknown,
): AssistantChangePreview | null {
  if (!preview || !edits || Object.keys(edits).length === 0) return null;
  const creating = preview.verbKey === 'addPlaceToDay';
  const visit = creating || preview.verbKey === 'assignPlace';
  const dayNote = preview.verbKey === 'addDayNote' || preview.verbKey === 'updateDayNote';
  if (!visit && !dayNote) return null;
  const patch = creating ? edits.place : undefined;
  const place = recordOf(recordOf(result).place);
  const category = recordOf(place.category).name;
  const title = dayNote ? edits.noteTitle : undefined;
  const categoryId = creating ? edits.categoryId : undefined;
  const changes: ReadonlyArray<[AssistantChangeLabelKey, string | null | undefined]> = [
    ['time', visit ? edits.startTime : undefined],
    ['endTime', visit ? edits.endTime : undefined],
    ['notes', visit ? edits.notes : undefined],
    ['title', title],
    ['content', dayNote ? edits.noteBody : undefined],
    ['address', patch?.address],
    ['description', patch?.description],
    ['website', patch?.website],
    ['phone', patch?.phone],
    ['email', patch?.email],
    [
      'category',
      categoryId === null ? null : categoryId !== undefined && typeof category === 'string' ? category : undefined,
    ],
  ];
  const rows = [...preview.rows];
  for (const [labelKey, value] of changes) {
    if (value === undefined) continue;
    const index = rows.findIndex((row) => row.labelKey === labelKey);
    if (index >= 0) rows[index] = { ...rows[index], after: value ?? '' };
    else if (value && rows.length < 12) rows.push({ op: 'add', labelKey, before: null, after: value });
  }
  return {
    ...preview,
    subject: patch?.name ?? title ?? preview.subject,
    rows,
    effect: creating ? editedPlaceEffect(preview, edits) : preview.effect,
  };
}

/** What the model is told about a change the user discarded. */
export const DISCARDED = { applied: false, reason: 'The user discarded this change.' };
/** ... one the user left undecided by asking something else. */
const CANCELLED = { applied: false, reason: 'The user moved on without deciding.' };
/** ... one that was approved but never ran. */
export const NOT_RUN = { applied: false, reason: 'The change could not be run.' };

/** What became of one decided change, as its message records it. */
export interface Outcome {
  approved: boolean;
  result: unknown;
  isError: boolean;
}

/** The parts of a message with the named held changes marked as left undecided. */
export function withCancelled(
  parts: readonly AssistantMessagePart[],
  cancelled: ReadonlySet<string>,
): AssistantMessagePart[] {
  return parts.map((part) =>
    part.type === 'tool-call' && cancelled.has(part.toolCallId)
      ? { ...part, result: CANCELLED, approval: { id: part.toolCallId, resolution: 'cancelled' as const } }
      : part,
  );
}

/** The parts of a message with each decided change carrying its outcome. */
export function withOutcomes(
  parts: readonly AssistantMessagePart[],
  outcomes: ReadonlyMap<string, Outcome>,
): AssistantMessagePart[] {
  return parts.map((part) => {
    const outcome = part.type === 'tool-call' ? outcomes.get(part.toolCallId) : undefined;
    if (part.type !== 'tool-call' || !outcome) return part;
    return {
      ...part,
      result: outcome.result,
      ...(outcome.isError ? { isError: true } : {}),
      approval: { id: part.toolCallId, approved: outcome.approved },
    };
  });
}
