import type { AssistantChangeLabelKey, AssistantChangeRow, AssistantPlanEdits } from '@trek/shared';
import {
  CalendarClock,
  CalendarDays,
  Clock,
  Hash,
  ListOrdered,
  LogIn,
  LogOut,
  type LucideIcon,
  Tag,
  Wallet,
} from 'lucide-react';

import { useTranslation } from '../../i18n';
import { useTripStore } from '../../store/tripStore';
import { FactChange } from './cards/parts/CardFacts';

/**
 * The few facts that tell a change apart at a glance, as badges on the line
 * under its name the way the planner's day list shows a place: when, what
 * kind, what it costs, a new order. A value that changes reads old to new.
 * The rest of what the change sets is not listed: the planner shows it once
 * applied.
 */

/** The fields worth a place on the line, each with its glyph, in this order. */
const KEY_FIELDS: Partial<Record<AssistantChangeLabelKey, LucideIcon>> = {
  day: CalendarDays,
  time: Clock,
  endTime: Clock,
  checkIn: LogIn,
  checkOut: LogOut,
  dueDate: CalendarClock,
  category: Tag,
  price: Wallet,
  quantity: Hash,
  order: ListOrdered,
};
const KEY_ORDER = Object.keys(KEY_FIELDS) as AssistantChangeLabelKey[];
const MAX_FACTS = 3;

/** "#3" is how a day comes from the server; it reads as "Day 3". */
function shown(row: AssistantChangeRow, value: string | null | undefined, dayWord: string): string {
  if (row.labelKey === 'day' && value && /^#\d+$/.test(value)) return `${dayWord} ${value.slice(1)}`;
  return value ?? '';
}

export default function AssistantChangeFields({
  rows,
  visit = false,
  edits,
}: {
  rows: AssistantChangeRow[];
  visit?: boolean;
  edits?: AssistantPlanEdits;
}) {
  const { t } = useTranslation();
  const categoryName = useTripStore((s) =>
    edits?.categoryId == null ? undefined : s.categories.find((category) => category.id === edits.categoryId)?.name
  );
  const dayWord = t('assistant.week.day');
  let editedRows = rows;
  if (visit && edits) {
    const fields = [
      ['time', edits.startTime],
      ['endTime', edits.endTime],
      ['category', edits.categoryId === null ? null : categoryName],
    ] as const;
    for (const [labelKey, after] of fields) {
      if (after === undefined) continue;
      editedRows = editedRows.filter((row) => row.labelKey !== labelKey);
      if (after) editedRows.push({ op: 'add', labelKey, before: null, after });
    }
  }
  const end = visit ? editedRows.find((row) => row.labelKey === 'endTime')?.after : undefined;
  const start = visit ? editedRows.find((row) => row.labelKey === 'time') : undefined;
  const visible =
    start?.after && end
      ? editedRows
          .filter((row) => row.labelKey !== 'endTime')
          .map((row) => (row === start ? { ...row, after: `${row.after} – ${end}` } : row))
      : editedRows;
  const facts = visible
    .filter((row) => row.labelKey in KEY_FIELDS && row.after)
    .sort((a, b) => KEY_ORDER.indexOf(a.labelKey) - KEY_ORDER.indexOf(b.labelKey))
    .slice(0, MAX_FACTS);
  if (facts.length === 0) return null;
  return (
    <>
      {facts.map((row, i) => {
        const changed = row.op !== 'add' && !!row.before;
        return (
          <FactChange
            key={`${row.labelKey}-${i}`}
            icon={KEY_FIELDS[row.labelKey] ?? Tag}
            before={changed ? shown(row, row.before, dayWord) : null}
            after={shown(row, row.after, dayWord)}
          />
        );
      })}
    </>
  );
}
