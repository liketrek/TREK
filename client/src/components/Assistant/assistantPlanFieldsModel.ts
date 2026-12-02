import type { AssistantChangeLabelKey, AssistantChangePreview, AssistantPlanEdits } from '@trek/shared';

export function isVisitProposal(preview: AssistantChangePreview | null | undefined) {
  return preview?.verbKey === 'addPlaceToDay' || preview?.verbKey === 'assignPlace';
}

export function isDayNoteProposal(preview: AssistantChangePreview | null | undefined) {
  return preview?.verbKey === 'addDayNote' || preview?.verbKey === 'updateDayNote';
}

export function planField(preview: AssistantChangePreview, field: AssistantChangeLabelKey) {
  return preview.rows.find((row) => row.labelKey === field)?.after;
}

export function dayNoteBody(preview: AssistantChangePreview) {
  return planField(preview, 'content') ?? (preview.verbKey === 'addDayNote' ? planField(preview, 'time') : undefined);
}

export function proposalNote(preview: AssistantChangePreview, edits: AssistantPlanEdits | undefined) {
  return isVisitProposal(preview)
    ? edits?.notes === undefined
      ? planField(preview, 'notes')
      : edits.notes
    : edits?.noteBody === undefined
      ? dayNoteBody(preview)
      : edits.noteBody;
}
