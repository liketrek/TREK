import { CircleCheck, Download, FileText, type LucideIcon, MoreHorizontal, Pencil, Trash2 } from 'lucide-react';
import { useState } from 'react';

import type { useReservationCard } from '../../../../components/Planner/bookings/useReservationCard';
import type { useTranslation } from '../../../../i18n';
import type { Reservation } from '../../../../types';
import type { filesFor } from '../../../../utils/reservationFiles';
import MBadge from '../../../components/MBadge';
import MContextMenu from '../../../components/MContextMenu';
import MIconBtn from '../../../components/MIconBtn';
import MConfirmSheet from '../../settings/MConfirmSheet';
import { DETAIL_SECTION_TITLE } from '../sheets/MTripSheetUi';
import { ConfirmationCode, Field, RESERVATION_FIELD_LABEL, RESERVATION_FIELD_SURFACE } from './tabChrome';

/**
 * Pieces of the phone reservation card that the transports and bookings tabs
 * draw the same way. Each tab keeps its own card and decides what a tap does
 * (the transports tab opens the detail sheet, the bookings tab the edit modal);
 * these only paint the shared markup.
 */

type T = ReturnType<typeof useTranslation>['t'];
type CardState = ReturnType<typeof useReservationCard>;

export const RESERVATION_CARD_SURFACE =
  'mt-2 overflow-hidden rounded-2xl border border-m-rowbr bg-m-sheetop [--m-reservation-field:var(--m-ic)] [--m-reservation-field-border:transparent]';

export function reservationHeaderTint(color: string) {
  return `color-mix(in srgb, ${color} 8%, var(--m-sheetop))`;
}

export function CardTypeMarker({ icon: Icon, color }: { icon: LucideIcon; color: string }) {
  return (
    <span className="grid size-9 shrink-0 place-items-center rounded-full bg-m-sheetop" style={{ color }} aria-hidden>
      <Icon size={18} strokeWidth={2} />
    </span>
  );
}

/**
 * Header button: title, type pill and the needs-review badge. The title takes
 * the line first and may run to a second one; where it and the pills do not
 * fit side by side, the pills move under it rather than squeezing the title
 * down to a few letters ("Hotel The Celestine Kyot…"). On a wide window they
 * always stand under it, so the cards side by side in a row keep headers of
 * one height and their date rows on one line.
 */
export function CardTitleButton({ res, onOpen, t }: { res: Reservation; onOpen: () => void; t: T }) {
  return (
    <button
      type="button"
      onClick={onOpen}
      className="flex min-w-0 flex-1 flex-wrap items-center gap-x-[7px] gap-y-1 text-start"
    >
      <span
        dir="auto"
        className="line-clamp-2 min-w-0 flex-[1_1_auto] break-words text-body font-bold leading-tight text-m-ink wide:basis-full"
      >
        {res.title}
      </span>
      <span className="sr-only">{t(`reservations.type.${res.type}`)}</span>
      {!!res.needs_review && (
        <span className="max-w-full break-words rounded-full bg-m-sheetop px-2 py-0.5 text-caption font-medium text-m-muted">
          {t('reservations.needsReview')}
        </span>
      )}
    </button>
  );
}

export function CardActions({
  title,
  onEdit,
  onDelete,
  statusAction,
  t,
}: {
  title: string;
  onEdit: () => void;
  onDelete: () => void;
  statusAction?: { label: string; onClick: () => void };
  t: T;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <MIconBtn
        variant="neutral"
        size={40}
        ariaLabel={t('mobileNav.more')}
        ariaHaspopup="dialog"
        ariaExpanded={open}
        onClick={() => setOpen(true)}
      >
        <MoreHorizontal size={17} aria-hidden />
      </MIconBtn>
      {open && (
        <MContextMenu
          open
          title={title}
          onClose={() => setOpen(false)}
          actions={[
            { key: 'edit', label: t('common.edit'), icon: <Pencil size={17} aria-hidden />, onClick: onEdit },
            ...(statusAction ? [{ key: 'status', ...statusAction, icon: <CircleCheck size={17} aria-hidden /> }] : []),
            { key: 'delete', label: t('common.delete'), icon: <Trash2 size={17} aria-hidden />, onClick: onDelete },
          ]}
        />
      )}
    </>
  );
}

/**
 * Date and time row, followed by the booking code. The code sits outside the
 * row button so its reveal can be its own control. The calendar date never
 * shrinks; a long day title is cut instead, and a day range takes the full
 * width with the time under it.
 */
export function CardWhenAndCode({
  dayValue,
  dayDate = null,
  dayRange = false,
  timeValue,
  code,
  card,
  onOpen,
  t,
}: {
  dayValue: string;
  dayDate?: string | null;
  dayRange?: boolean;
  timeValue: string;
  code: string | null | undefined;
  card: CardState;
  onOpen: () => void;
  t: T;
}) {
  return (
    <>
      <button type="button" onClick={onOpen} className="block w-full text-start">
        <div className={`flex gap-2 ${dayRange ? 'flex-col' : ''}`}>
          <Field label={t('reservations.date')} className="flex-[1.4]">
            {dayDate ? (
              <span className="flex min-w-0 items-center justify-center gap-1.5">
                <span dir="auto" className="min-w-0 truncate">
                  {dayValue}
                </span>
                <MBadge tone="glass" caps={false}>
                  {dayDate}
                </MBadge>
              </span>
            ) : (
              dayValue
            )}
          </Field>
          {/* The time is never cut: a range keeps its end (the date gives way first). */}
          <Field label={t('reservations.time')} className="flex-1" tabular fit>
            {timeValue}
          </Field>
        </div>
      </button>

      {code && (
        <ConfirmationCode
          code={code}
          label={t('reservations.confirmationCode')}
          blurred={card.codeBlurred}
          onToggle={card.toggleCode}
        />
      )}
    </>
  );
}

/**
 * The booking's notes, inside the card body button. A transport card on the phone
 * never showed them, so notes typed into a flight were nowhere to be read
 * (reported on Discord, 15.10.2026); both cards now take them from here.
 */
export function CardNotes({ notes, label }: { notes: string | null | undefined; label?: string }) {
  if (!notes?.trim()) return null;
  return (
    <div className="mt-2">
      {label && <div className={RESERVATION_FIELD_LABEL}>{label}</div>}
      <p
        className={`${RESERVATION_FIELD_SURFACE} flex items-center whitespace-pre-wrap px-[10px] py-1.5 text-m-ink [overflow-wrap:anywhere]`}
      >
        <bdi>{notes}</bdi>
      </p>
    </div>
  );
}

/**
 * Attached files, under the card body button rather than inside it, so each row
 * can hold two real buttons: the name opens the file, the icon at the end saves
 * it (a PDF ticket that only opens in a viewer cannot be kept otherwise).
 */
export function CardFiles({
  files,
  card,
  t,
  detail = false,
}: {
  files: ReturnType<typeof filesFor>;
  card: Pick<CardState, 'openFile' | 'downloadFile'>;
  t: T;
  detail?: boolean;
}) {
  if (files.length === 0) return null;
  return (
    <section className={detail ? 'mt-4' : 'mt-2'}>
      <h3 className={detail ? `mb-2 ${DETAIL_SECTION_TITLE}` : RESERVATION_FIELD_LABEL}>{t('files.title')}</h3>
      <ul className={detail ? 'divide-y divide-m-rowbr rounded-[14px] bg-m-ic' : 'flex flex-col gap-1'}>
        {files.map((file) => (
          <li key={file.id} className={`flex items-stretch ${detail ? 'min-h-11' : RESERVATION_FIELD_SURFACE}`}>
            <button
              type="button"
              onClick={() => card.openFile(file)}
              className={`flex min-w-0 flex-1 items-center gap-2 pe-1 text-start ${detail ? 'py-2 ps-3' : 'py-1.5 ps-2.5'}`}
            >
              <FileText size={16} strokeWidth={1.8} className="shrink-0 text-m-muted" aria-hidden />
              <span
                dir="auto"
                className={`min-w-0 font-medium text-m-ink ${detail ? 'truncate text-caption' : '[overflow-wrap:anywhere]'}`}
              >
                {file.original_name}
              </span>
            </button>
            <button
              type="button"
              onClick={() => card.downloadFile(file)}
              aria-label={`${t('files.download')}: ${file.original_name}`}
              className="grid w-11 flex-none place-items-center text-m-muted"
            >
              <Download size={16} strokeWidth={2} aria-hidden />
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Confirmation sheet behind the delete button. */
export function CardDeleteSheet({ title, card, t }: { title: string; card: CardState; t: T }) {
  return (
    <MConfirmSheet
      open={card.confirmingDelete}
      onClose={card.cancelDelete}
      title={t('reservations.confirm.deleteTitle')}
      message={t(
        card.deleteTakesExpense ? 'reservations.confirm.deleteBodyWithExpense' : 'reservations.confirm.deleteBody',
        { name: title }
      )}
      confirmLabel={t('common.delete')}
      cancelLabel={t('common.cancel')}
      danger
      onConfirm={card.confirmDelete}
    />
  );
}
