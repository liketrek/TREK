import type { AssistantChangeEffect, AssistantChangePreview, AssistantPlanEdits } from './assistant.schema';

/** Project a pending place's typed edits onto the position and category shown on the map. */
export function editedPlaceEffect(
  preview: Pick<AssistantChangePreview, 'effect' | 'subject'>,
  edits: AssistantPlanEdits | undefined,
): AssistantChangeEffect | null | undefined {
  const { effect } = preview;
  if (!effect || effect.kind !== 'add' || effect.placeId !== null || !edits) return effect;
  const patch = edits.place;
  const lat = patch?.lat === undefined ? effect.place?.lat : patch.lat;
  const lng = patch?.lng === undefined ? effect.place?.lng : patch.lng;
  return {
    ...effect,
    place:
      lat == null || lng == null
        ? null
        : {
            lat,
            lng,
            name: patch?.name ?? effect.place?.name ?? preview.subject,
            categoryId: edits.categoryId === undefined ? (effect.place?.categoryId ?? null) : edits.categoryId,
          },
  };
}
