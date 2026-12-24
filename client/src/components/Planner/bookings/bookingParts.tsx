import type { CSSProperties, ReactNode } from 'react'
import { AlertCircle, ArrowLeftRight, Check, ChevronDown, ChevronUp, Clock, Download, FileText, Mail, Plane } from 'lucide-react'
import type { Reservation, TripFile } from '../../../types'
import type { ReservationTraveler } from '@trek/shared'
import { useTranslation } from '../../../i18n'
import { avatarSrc } from '../../../utils/avatarSrc'
import GuestBadge from '../../shared/GuestBadge'
import { Tooltip } from '../../shared/Tooltip'
import { PILL } from '../../shared/DialogShell'
import { useToast } from '../../shared/Toast'
import { parseMeta, typeInfo, type BookingGroup } from './bookingsModel'
import type { BookingFacts } from './bookingFacts'
import { downloadAttachment, openAttachment } from './openAttachment'

// The phone's card language on the desktop: small Geist eyebrows, framed value
// boxes, count pills. Sizes scale with the user's text size setting.
export const fs = (px: number, tier: 'caption' | 'body' | 'subtitle' = 'caption'): CSSProperties => ({ fontSize: `calc(${px}px * var(--fs-scale-${tier}, 1))` })
export const EYEBROW = 'font-geist font-bold uppercase tracking-[.08em] text-content-faint'
export const BOX = 'rounded-[10px] border border-edge-faint bg-surface-card'

export type StatusTone = 'confirmed' | 'pending' | 'transit'

export function toneOf(r: Reservation): StatusTone {
  if (r.type === 'transit') return 'transit'
  return r.status === 'confirmed' ? 'confirmed' : 'pending'
}

const TONE_VAR: Record<StatusTone, string> = { confirmed: 'var(--success)', pending: 'var(--warning)', transit: 'var(--info)' }

/** The status colour, and the head band's tint derived from it. */
export const toneColor = (tone: StatusTone) => TONE_VAR[tone]
export const toneTint = (tone: StatusTone) => `color-mix(in srgb, ${TONE_VAR[tone]} 11%, transparent)`

export function Eyebrow({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <div className={`${EYEBROW} ${className}`} style={fs(9.5)}>{children}</div>
}

/** An uppercase label over a framed value, the field every phone card is made of. */
export function Field({ label, children, className = '', tabular = false }: { label: string; children: ReactNode; className?: string; tabular?: boolean }) {
  return (
    <div className={`min-w-0 ${className}`}>
      <Eyebrow className="mb-[3px]">{label}</Eyebrow>
      <div className={`${BOX} truncate px-[10px] py-[7px] text-center font-semibold text-content ${tabular ? 'tabular-nums' : ''}`} style={fs(12.5, 'body')}>
        {children}
      </div>
    </div>
  )
}

/** Content longer than a field (a route, notes, people, files) under its own label, like every field. */
export function Block({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <Eyebrow className="mb-[3px]">{label}</Eyebrow>
      {children}
    </div>
  )
}

/** When a booking is: its day or day range beside its time, the time under a range that needs the width. */
export function WhenFields({ facts }: { facts: BookingFacts }) {
  const { t } = useTranslation()
  if (!facts.day && !facts.time) return null
  return (
    <div className={`flex gap-2 ${facts.day?.range ? 'flex-col' : ''}`}>
      {facts.day && (
        <Field label={t('reservations.date')} className="flex-[1.4]">
          {facts.day.date ? (
            // The date never shrinks; a long day title is cut instead.
            <span className="flex min-w-0 items-center justify-center gap-1.5">
              <span className="min-w-0 truncate">{facts.day.label}</span>
              <span className="flex-none font-medium text-content-faint">{facts.day.date}</span>
            </span>
          ) : facts.day.label}
        </Field>
      )}
      {facts.time && <Field label={t('reservations.time')} className="flex-1" tabular>{facts.time}</Field>}
    </div>
  )
}

/** The stops of a journey in one framed line, the type's icon between them. */
export function RouteBox({ type, facts }: { type: string; facts: BookingFacts }) {
  const { t } = useTranslation()
  if (facts.endpoints.length < 2) return null
  const info = typeInfo(type)
  return (
    <Block label={t('reservations.routeLabel')}>
      <div className={`${BOX} flex flex-wrap items-center justify-center gap-2 px-[10px] py-2 font-semibold text-content`} style={fs(12.5, 'body')}>
        {facts.endpoints.map((ep, i) => (
          <span key={ep.id ?? i} className="inline-flex min-w-0 items-center gap-2">
            {i > 0 && <info.Icon size={13} strokeWidth={2.2} className="flex-none" style={{ color: info.color }} />}
            <span className="truncate">{ep.name}</span>
          </span>
        ))}
      </div>
    </Block>
  )
}

export function CountPill({ children }: { children: ReactNode }) {
  return (
    <span className="whitespace-nowrap rounded-full bg-surface-tertiary px-2 py-[2px] font-geist font-bold text-content-muted" style={fs(10)}>
      {children}
    </span>
  )
}

export function BookingGroupHeading({ group, open }: { group: BookingGroup; open: boolean }) {
  const { label, dayDate, dayTitle, items } = group
  const Chevron = open ? ChevronUp : ChevronDown
  return (
    <>
      <span className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
        <span className="inline-flex min-h-6 max-w-full items-center gap-2 rounded-full border border-edge-faint bg-surface-input px-2.5 font-geist font-semibold text-content" style={fs(11)}>
          <span>{label}</span>
          {dayDate && <span className="border-s border-edge ps-2 font-medium text-content-muted">{dayDate}</span>}
        </span>
        {dayTitle && <span className="min-w-0 max-w-full truncate font-geist font-semibold text-content" dir="auto" style={fs(11.5)}>{dayTitle}</span>}
      </span>
      <span className="ms-auto flex flex-none items-center gap-2">
        <span className="inline-grid min-h-6 min-w-6 place-items-center rounded-full border border-edge-faint bg-surface-input px-1.5 font-geist font-semibold tabular-nums text-content-muted" style={fs(11)}>{items.length}</span>
        <Chevron size={14} strokeWidth={2} aria-hidden className="text-content-muted" />
      </span>
    </>
  )
}

export function SectionHead({ group, open, onToggle }: { group: BookingGroup; open: boolean; onToggle: () => void }) {
  const StatusIcon = group.id === 'confirmed' ? Check : group.id === 'pending' ? Clock : group.id === 'transit' ? ArrowLeftRight : null
  const Chevron = open ? ChevronUp : ChevronDown
  return (
    <button type="button" onClick={onToggle} aria-expanded={open} className="mb-3 flex min-h-11 w-full items-center gap-2 rounded-xl border border-edge-faint bg-surface-secondary px-3 py-1.5 text-start transition-colors hover:bg-surface-hover">
      {StatusIcon ? (
        <>
          <span className="grid size-7 shrink-0 place-items-center rounded-lg bg-surface-input text-content-muted">
            <StatusIcon size={15} strokeWidth={2} aria-hidden="true" />
          </span>
          <span className="min-w-0 flex-1 truncate text-control font-semibold text-content">{group.label}</span>
          <span className="inline-grid size-6 shrink-0 place-items-center rounded-full bg-surface-input text-caption font-medium tabular-nums text-content-muted">{group.items.length}</span>
          <Chevron size={14} strokeWidth={2} aria-hidden className="shrink-0 text-content-muted" />
        </>
      ) : <BookingGroupHeading group={group} open={open} />}
    </button>
  )
}

/** Text label for the shared trip's booking cards. */
export function TypeChip({ type }: { type: string }) {
  const { t } = useTranslation()
  const info = typeInfo(type)
  return (
    <span className="inline-flex flex-none items-center gap-1 rounded-full border border-edge-faint bg-surface-card px-2 py-[2px] font-geist font-bold uppercase tracking-[.06em] text-content-muted" style={fs(9.5)}>
      <info.Icon size={11} strokeWidth={2.2} style={{ color: info.color }} />
      {t(info.chipKey)}
    </span>
  )
}

export function BookingTypeMarker({ booking, inHeader = false }: { booking: Reservation; inHeader?: boolean }) {
  const { t } = useTranslation()
  const info = typeInfo(booking.type)
  const tone = toneOf(booking)
  const status = tone === 'transit' ? null : t(tone === 'confirmed' ? 'reservations.confirmed' : 'reservations.pending')
  const label = [t(info.chipKey), status].filter(Boolean).join(', ')
  return (
    <span role="img" aria-label={label} title={label}
      className="grid size-8 flex-none place-items-center rounded-full"
      style={{ background: inHeader ? 'var(--bg-input)' : toneTint(tone), color: info.color }}>
      <info.Icon size={16} strokeWidth={2} aria-hidden />
    </span>
  )
}

/** The square tile with the type's icon, used by rows and the detail pane. */
export function TypeTile({ type, size = 32, raised = false }: { type: string; size?: number; raised?: boolean }) {
  const info = typeInfo(type)
  return (
    <span className={`grid flex-none place-items-center ${raised ? 'rounded-[14px] bg-surface-card shadow-sm' : 'rounded-[10px] bg-surface-tertiary'}`} style={{ width: size, height: size }}>
      <info.Icon size={Math.round(size * 0.47)} strokeWidth={1.9} style={{ color: info.color }} />
    </span>
  )
}

/**
 * The warning icon beside a booking's name on a card or row, or with `pill` a
 * header pill in the detail dialog. With `onConfirm` (the right to edit) the
 * pill is the "looks right" switch that takes the mark off.
 */
export function ReviewPill({ pill = false, onConfirm }: { pill?: boolean; onConfirm?: () => void }) {
  const { t } = useTranslation()
  const content = (
    <>
      <AlertCircle size={13} strokeWidth={2.2} className="text-warning" />
      {t('reservations.needsReview')}
    </>
  )
  if (pill && onConfirm) {
    return (
      <Tooltip label={`${t('reservations.needsReviewHint')} ${t('reservations.reviewConfirmHint')}`}>
        <button type="button" onClick={onConfirm} aria-label={t('reservations.reviewConfirm')} className={`${PILL} hover:opacity-80`} style={fs(12, 'body')}>
          {content}
        </button>
      </Tooltip>
    )
  }
  return (
    <Tooltip label={t('reservations.needsReviewHint')}>
      {pill ? (
        <span className={PILL} style={fs(12, 'body')}>
          {content}
        </span>
      ) : (
        <span role="img" aria-label={t('reservations.needsReview')} className="grid flex-none place-items-center text-warning">
          <AlertCircle size={14} strokeWidth={2.2} />
        </span>
      )}
    </Tooltip>
  )
}

/**
 * Added from a forwarded booking mail (mail-ingest), in the detail dialog's
 * head: where a person looks up where a booking came from. The card and the
 * list leave it out, their head is the booking itself.
 */
export function MailPill({ r }: { r: Reservation }) {
  const { t } = useTranslation()
  if (r.external_source !== 'mail') return null
  return (
    <Tooltip label={t('mailInbox.fromMailHint')}>
      <span className={PILL} style={fs(12, 'body')}>
        <Mail size={13} strokeWidth={2.2} className="text-content-faint" />
        {t('mailInbox.fromMail')}
      </span>
    </Tooltip>
  )
}

/**
 * The AirTrail link of a booking. A multi-leg import is detached from sync by
 * design (#1535), which is not the same as a flight removed upstream (#1646).
 */
export function AirTrailPill({ r, pill = false }: { r: Reservation; pill?: boolean }) {
  const { t } = useTranslation()
  if (r.external_source !== 'airtrail') return null
  const meta = parseMeta(r)
  const multiLeg = !r.sync_enabled && ((Array.isArray(meta.legs) && meta.legs.length > 1) || (r.endpoints || []).length > 2)
  const live = !!r.sync_enabled || multiLeg
  return (
    <Tooltip label={r.sync_enabled ? t('reservations.airtrail.syncedHint') : multiLeg ? t('reservations.airtrail.layoverHint') : t('reservations.airtrail.notSyncedHint')}>
      {pill ? (
        <span className={PILL} style={fs(12, 'body')}>
          <Plane size={13} strokeWidth={2.2} className={live ? 'text-info' : 'text-content-faint'} />
          {live ? t('reservations.airtrail.synced') : t('reservations.airtrail.notSynced')}
        </span>
      ) : (
        <span
          className={`inline-flex flex-none items-center gap-1 rounded-full px-2 py-[2px] font-geist font-bold uppercase tracking-[.03em] ${live ? 'bg-info-soft text-info' : 'bg-surface-tertiary text-content-faint'}`}
          style={fs(9)}
        >
          <Plane size={10} />
          {live ? t('reservations.airtrail.synced') : t('reservations.airtrail.notSynced')}
        </span>
      )}
    </Tooltip>
  )
}

/** A round 26 px action on a card head, quiet until the card is hovered or focused. */
export function RoundAction({ label, onClick, children, danger = false }: { label: string; onClick: () => void; children: ReactNode; danger?: boolean }) {
  return (
    <Tooltip label={label}>
      <button
        type="button"
        onClick={e => { e.stopPropagation(); onClick() }}
        aria-label={label}
        className={`grid h-[26px] w-[26px] flex-none place-items-center rounded-full bg-surface-card text-content-muted opacity-60 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100 focus-visible:opacity-100 ${danger ? 'hover:text-danger' : 'hover:text-content'}`}
      >
        {children}
      </button>
    </Tooltip>
  )
}

/**
 * A traveller's round face: the picture where there is one, else the first
 * letter of the name on the accent. Sized and ringed by the caller.
 */
export function TravelerAvatar({ src, name, className = '', style }: { src: string | null; name?: string | null; className?: string; style?: CSSProperties }) {
  return (
    <span className={`grid flex-none place-items-center overflow-hidden rounded-full bg-accent font-bold text-accent-text ${className}`} style={{ ...fs(9), ...style }}>
      {src ? <img src={src} alt="" className="h-full w-full object-cover" /> : name?.[0]?.toUpperCase()}
    </span>
  )
}

/** Who a booking is for, as the phone shows them: avatar and name in a soft chip. */
export function TravelerChips({ travelers }: { travelers: ReservationTraveler[] }) {
  if (travelers.length === 0) return null
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {travelers.map(tv => {
        const src = tv.avatar_url || avatarSrc(tv.avatar)
        return (
          <span key={tv.user_id} className={`${BOX} flex items-center gap-1.5 rounded-full py-[3px] ps-[3px] pe-2.5`}>
            <TravelerAvatar src={src} name={tv.username} className="h-5 w-5" />
            <span className="truncate font-semibold text-content" style={fs(12, 'body')}>{tv.username}</span>
            {!!tv.is_guest && <GuestBadge size="xs" customTooltip />}
          </span>
        )
      })}
    </div>
  )
}

/** Stacked avatars for a dense row, named in the tooltip and for screen readers. */
export function TravelerStack({ travelers, max = 3 }: { travelers: ReservationTraveler[]; max?: number }) {
  if (travelers.length === 0) return null
  const names = travelers.map(tv => tv.username).join(', ')
  return (
    <Tooltip label={names}>
      <span className="flex items-center" aria-label={names}>
        {travelers.slice(0, max).map((tv, i) => {
          const src = tv.avatar_url || avatarSrc(tv.avatar)
          return (
            <TravelerAvatar key={tv.user_id} src={src} name={tv.username} className="h-[22px] w-[22px] border-2 border-surface-card" style={{ marginInlineStart: i ? -7 : 0 }} />
          )
        })}
        {travelers.length > max && <span className="ms-1 font-geist font-semibold text-content-faint" style={fs(10.5)}>+{travelers.length - max}</span>}
      </span>
    </Tooltip>
  )
}

/** Opens an attached file, and says so when it cannot. */
export function useOpenFile() {
  const { t } = useTranslation()
  const toast = useToast()
  return (f: TripFile) => openAttachment(f, () => toast.error(t('files.openError')))
}

/** Saves an attached file, and says so when it cannot. */
function useDownloadFile() {
  const { t } = useTranslation()
  const toast = useToast()
  return (f: TripFile) => downloadAttachment(f, () => toast.error(t('files.downloadError')))
}

/**
 * The attached files, one framed row each: the name opens the file, the icon at
 * the end saves it. Two sibling buttons rather than one row button, since
 * buttons cannot nest; both stop the click so the card around them stays put.
 */
export function FileRows({ files }: { files: TripFile[] }) {
  const { t } = useTranslation()
  const open = useOpenFile()
  const download = useDownloadFile()
  if (files.length === 0) return null
  return (
    <div className="flex flex-col gap-1">
      {files.map(f => (
        <div key={f.id} className={`${BOX} flex items-stretch overflow-hidden`}>
          <button
            type="button"
            onClick={e => { e.stopPropagation(); open(f) }}
            className="flex min-w-0 flex-1 items-center gap-1.5 py-[7px] pe-1 ps-[10px] text-start hover:bg-surface-hover"
          >
            <FileText size={12} strokeWidth={2} className="flex-none text-content-muted" />
            <Tooltip label={f.original_name}>
              <span className="truncate font-geist font-semibold text-content-muted" style={fs(11.5)}>{f.original_name}</span>
            </Tooltip>
          </button>
          <Tooltip label={t('files.download')}>
            <button
              type="button"
              onClick={e => { e.stopPropagation(); download(f) }}
              aria-label={`${t('files.download')}: ${f.original_name}`}
              className="grid flex-none place-items-center px-[9px] text-content-faint hover:bg-surface-hover hover:text-content"
            >
              <Download size={12} strokeWidth={2} />
            </button>
          </Tooltip>
        </div>
      ))}
    </div>
  )
}
