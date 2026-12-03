import { Bold, Code, Heading2, Italic, Link2, List, ListChecks, Strikethrough } from 'lucide-react';
import { useRef } from 'react';
import type { Reservation } from '../../types';
import { parseReservationMetadata } from '../../utils/flightLegs';
import { formatTime, splitReservationDateTime } from '../../utils/formatters';
import { transitSummary } from './bookings/transitParts';
import { fmtTransitDuration } from './transitDisplay';

export interface TransitJourneyModalProps {
  reservation: Reservation;
  onClose: () => void;
  /** Partial field update — endpoints + itinerary stay untouched. */
  onSave: (fields: { title: string; notes: string | null }) => Promise<unknown>;
  onDelete: () => Promise<unknown>;
  onChangeRoute: () => void;
  /** Switch to the full transport editor (travelers, costs, files, code, status). */
  onEditDetails?: () => void;
  canEdit: boolean;
}

export function transitJourneyFacts(
  reservation: Reservation,
  t: Parameters<typeof fmtTransitDuration>[1],
  locale: string,
  timeFormat: string
) {
  const { date, time } = splitReservationDateTime(reservation.reservation_time);
  const { time: endTime } = splitReservationDateTime(reservation.reservation_end_time);
  const timeText = time
    ? [time, endTime]
        .filter(Boolean)
        .map((value) => formatTime(value, locale, timeFormat))
        .join(' – ')
    : '';
  const dateStr = date
    ? new Date(date + 'T00:00:00Z').toLocaleDateString(locale, {
        weekday: 'long',
        day: 'numeric',
        month: 'long',
        timeZone: 'UTC',
      })
    : '';
  const transit = transitSummary(parseReservationMetadata(reservation));
  const statTiles = transit
    ? [
        { value: transit.duration ? fmtTransitDuration(transit.duration, t) : '—', label: t('transit.durationLabel') },
        { value: String(transit.transfers), label: t('transit.transfersLabel') },
        {
          value: transit.walk > 59 ? t('transit.min', { count: Math.round(transit.walk / 60) }) : '—',
          label: t('transit.walkLabel'),
        },
      ]
    : [];
  return { dateStr, timeText, legs: transit?.legs ?? [], statTiles };
}

type FormatAction = { wrap?: [string, string]; linePrefix?: string };

export const TRANSIT_NOTE_TOOLS: { Icon: typeof Bold; label: string; action: FormatAction }[] = [
  { Icon: Bold, label: 'Bold', action: { wrap: ['**', '**'] } },
  { Icon: Italic, label: 'Italic', action: { wrap: ['*', '*'] } },
  { Icon: Strikethrough, label: 'Strikethrough', action: { wrap: ['~~', '~~'] } },
  { Icon: Heading2, label: 'Heading', action: { linePrefix: '## ' } },
  { Icon: List, label: 'List', action: { linePrefix: '- ' } },
  { Icon: ListChecks, label: 'Checklist', action: { linePrefix: '- [ ] ' } },
  { Icon: Link2, label: 'Link', action: { wrap: ['[', '](https://)'] } },
  { Icon: Code, label: 'Code', action: { wrap: ['`', '`'] } },
];

export function useTransitNoteFormatting(notes: string, setNotes: (value: string) => void) {
  const notesRef = useRef<HTMLTextAreaElement | null>(null);
  // Markdown toolbar: wrap the selection / prefix the current lines, then
  // restore focus and a sensible cursor.
  const applyMd = (action: FormatAction) => {
    const el = notesRef.current;
    if (!el) return;
    const start = el.selectionStart ?? 0;
    const end = el.selectionEnd ?? 0;
    const value = notes;
    let next = value;
    let selStart = start;
    let selEnd = end;
    if (action.wrap) {
      const [pre, post] = action.wrap;
      const selected = value.slice(start, end);
      next = value.slice(0, start) + pre + selected + post + value.slice(end);
      selStart = start + pre.length;
      selEnd = selStart + selected.length;
    } else if (action.linePrefix) {
      const prefix = action.linePrefix;
      const lineStart = value.lastIndexOf('\n', start - 1) + 1;
      const block = value.slice(lineStart, end);
      const prefixed = block
        .split('\n')
        .map((l) => prefix + l)
        .join('\n');
      next = value.slice(0, lineStart) + prefixed + value.slice(end);
      selStart = start + prefix.length;
      selEnd = end + (prefixed.length - block.length);
    }
    setNotes(next);
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(selStart, selEnd);
    });
  };

  return { notesRef, applyMd };
}
