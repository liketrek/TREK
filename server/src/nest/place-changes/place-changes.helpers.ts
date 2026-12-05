import type {
  PlaceChangeClear,
  PlaceChangeWrite,
  PlaceDetailsRow,
  SavedPlaceDetailsRow,
  TripPlaceDetailsRow,
} from '../../db/repositories/PlaceChangeLog.repository';
import { AUTOMATIC_CHANGE, type ChangeEditor, type ChangeTarget } from './place-changes.types';
import type { PlaceHistoryField } from '@trek/shared';

/** What a place holds of each field its history follows, null where it holds none. */
export type DetailsSnapshot = Partial<Record<PlaceHistoryField, string | null>>;

/** A stored value as the history keeps it: text, with an empty or blank one read as none. */
export function historyValue(value: string | number | null | undefined): string | null {
  if (value === null || value === undefined) return null;
  const text = String(value);
  return text.trim() === '' ? null : text;
}

/** The coordinates as one value, none unless both are there. */
export function positionValue(lat: number | null, lng: number | null): string | null {
  return lat === null || lng === null ? null : `${lat},${lng}`;
}

function commonSnapshot(row: PlaceDetailsRow): DetailsSnapshot {
  return {
    name: historyValue(row.name),
    address: historyValue(row.address),
    position: positionValue(row.lat, row.lng),
    category: historyValue(row.category_name),
    description: historyValue(row.description),
    notes: historyValue(row.notes),
    website: historyValue(row.website),
    phone: historyValue(row.phone),
    image: historyValue(row.image_url),
  };
}

export function tripPlaceSnapshot(row: TripPlaceDetailsRow): DetailsSnapshot {
  return { ...commonSnapshot(row), opening_hours: historyValue(row.opening_hours) };
}

export function savedPlaceSnapshot(row: SavedPlaceDetailsRow): DetailsSnapshot {
  return { ...commonSnapshot(row), status: historyValue(row.status) };
}

export const targetKey = (target: ChangeTarget): string => `${target.kind}:${target.id}`;

/** What a write did to one place: the fields it set to a new value, and the ones it cleared. */
interface DetailsDiff {
  changed: Array<{ field: PlaceHistoryField; old_value: string | null; new_value: string }>;
  cleared: PlaceHistoryField[];
}

export function diffDetails(before: DetailsSnapshot, after: DetailsSnapshot): DetailsDiff {
  const diff: DetailsDiff = { changed: [], cleared: [] };
  for (const field of Object.keys(after) as PlaceHistoryField[]) {
    const old = before[field] ?? null;
    const now = after[field] ?? null;
    if (old === now) continue;
    if (now === null) diff.cleared.push(field);
    else diff.changed.push({ field, old_value: old, new_value: now });
  }
  return diff;
}

/** The rows a diff writes and drops for one place, by who made it. */
export function changeRowsOf(
  target: ChangeTarget,
  diff: DetailsDiff,
  editor: ChangeEditor,
): { writes: PlaceChangeWrite[]; clear: PlaceChangeClear } {
  const owner = {
    place_id: target.kind === 'trip' ? target.id : null,
    collection_place_id: target.kind === 'list' ? target.id : null,
  };
  const automatic = editor === AUTOMATIC_CHANGE;
  return {
    writes: diff.changed.map((change) => ({
      ...owner,
      ...change,
      user_id: automatic ? null : editor,
      automatic: automatic ? 1 : 0,
    })),
    clear: { ...owner, fields: diff.cleared },
  };
}
