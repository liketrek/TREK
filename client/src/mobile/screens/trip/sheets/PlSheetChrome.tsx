import { ComponentProps, HTMLAttributes, ReactNode, useState } from 'react'
import { ChevronDown, Plus, Trash2, X } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import MIconBtn from '../../../components/MIconBtn'
import { edgeFadeClass, useEdgeFade } from '../../../components/useEdgeFade'
import { CustomDatePicker } from '../../../../components/shared/CustomDateTimePicker'
import { DETAIL_SECTION_TITLE } from './MTripSheetUi'

/**
 * Shared chrome of the form sheets (expense, payment, booking, transport, note,
 * place edit, new trip, import): the header with its 40px icon tile, the
 * scrolling body, field labels, the standard field surfaces and the
 * delete/cancel/save footer. Header, body and footer are what MSheet's `form`
 * lays out (mobile.css, m-form-sheet), so a form uses all three.
 */

const FIELD_SURFACE = 'min-w-0 rounded-xl border border-m-rowbr bg-m-sheetop text-control font-medium text-m-ink'
const FIELD_FOCUS = 'outline-none focus-visible:ring-1 focus-visible:ring-m-act'

export const FORM_LABEL_CLS = 'm-form-label text-control font-medium text-m-ink'

export function formOptionClass(active: boolean) {
  return `flex min-h-10 items-center gap-1.5 rounded-full border px-3 py-1.5 text-start text-caption font-semibold ${
    active ? 'border-transparent bg-m-act text-m-actfg' : 'border-m-rowbr bg-m-sheetop text-m-ink'
  }`
}

export const FIELD_CLS =
  `${FIELD_SURFACE} ${FIELD_FOCUS} box-border min-h-11 w-full px-3 py-2 placeholder:text-m-muted`

/**
 * A field that holds more than its input: a currency before or after the
 * amount, a search icon. The field is the wrapper; the input inside it
 * stays clear (bg-transparent, no border), so only one box is painted.
 */
export const AMOUNT_FIELD_CLS =
  `${FIELD_SURFACE} flex min-h-11 w-full items-center gap-1.5 px-3 focus-within:ring-1 focus-within:ring-m-act`

/**
 * Two fields side by side where the form is wide enough for both, one above
 * the other where it is not (a phone upright, a narrow Split View): a day
 * named "Departure" with its date beside it read "Depa…" in half a phone.
 */
export const FORM_PAIR_CLS = 'grid grid-cols-1 gap-2 [@container(min-width:400px)]:grid-cols-2'

/** A button that opens a picker, drawn as the field it fills in. */
export const SELECT_FIELD_CLS =
  `${FIELD_SURFACE} ${FIELD_FOCUS} flex min-h-11 w-full items-center overflow-hidden px-3`

/**
 * A button that adds something (opening hours, a file, an expense), drawn as an
 * empty field of the form: its icon, the action in the placeholder's grey and a
 * plus at the end, so it reads as one more field and not as a card of its own.
 */
export function AddFieldButton({ icon: Icon, label, ariaLabel, onClick, disabled, pressed, ariaExpanded }: {
  icon: LucideIcon
  label: string
  ariaLabel?: string
  onClick: () => void
  disabled?: boolean
  /** Drawn as switched on, for a button that opens a list under it. */
  pressed?: boolean
  ariaExpanded?: boolean
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={ariaLabel}
      aria-expanded={ariaExpanded}
      className={`${SELECT_FIELD_CLS} gap-2 text-start disabled:opacity-40 ${pressed ? '!border-transparent !bg-m-act !text-m-actfg' : 'text-m-muted'}`}
    >
      <Icon size={14} strokeWidth={2} aria-hidden="true" className="flex-none" />
      <span className="min-w-0 flex-1 break-words py-2">{label}</span>
      <Plus size={14} strokeWidth={2.2} aria-hidden="true" className="flex-none" />
    </button>
  )
}

export const FIELD_AREA_CLS =
  `${FIELD_SURFACE} ${FIELD_FOCUS} box-border w-full resize-none px-3 py-2.5 leading-snug placeholder:text-m-muted`

/**
 * A date field of the form sheets: the shared picker inside the standard
 * field. Its "type the date" button moves into the picker's popup (the
 * picker's borderless mode), so the date has the field's whole width and
 * keeps its year where a second round button used to take the room.
 */
export function SheetDateField(props: Omit<ComponentProps<typeof CustomDatePicker>, 'borderless' | 'style'>) {
  return (
    <div className={`${FIELD_SURFACE} flex min-h-11 w-full items-center focus-within:ring-1 focus-within:ring-m-act [&>*]:min-w-0 [&>*]:flex-1`}>
      <CustomDatePicker {...props} borderless />
    </div>
  )
}

export function Eyebrow({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <div className={`${FORM_LABEL_CLS} ${className}`}>{children}</div>
}

export function FormSheetSection({ title, children, className = '' }: {
  title?: ReactNode
  children: ReactNode
  className?: string
}) {
  return (
    <div className={className}>
      {title && <h3 className={`mb-2 ${DETAIL_SECTION_TITLE}`}>{title}</h3>}
      <div className="rounded-[14px] bg-m-ic p-3">{children}</div>
    </div>
  )
}

interface FormSheetHeaderProps {
  /** 40px rounded icon tile left of the title (place edit / import sheets). */
  icon?: LucideIcon
  title: ReactNode;
  /** Geist 11.5px subline under the title (note sheet: "Day n · title"). */
  subtitle?: ReactNode
  /** Replaces the icon tile, e.g. a back button on the import sub-steps. */
  leading?: ReactNode
  /** A 34px action before the close button (the booking's Wallet pass). */
  trailing?: ReactNode
  onClose: () => void
  closeLabel: string
  closeDisabled?: boolean
}

/** Form-sheet header with an optional leading control and a shared close button. */
export function FormSheetHeader({ icon: Icon, title, subtitle, leading, trailing, onClose, closeLabel, closeDisabled }: FormSheetHeaderProps) {
  return (
    <div data-entry-form="" className="m-fs-head flex flex-none items-center gap-3 px-[18px] pb-3 pt-4">
      {leading}
      {!leading && Icon && (
        <span className="flex h-10 w-10 flex-none items-center justify-center rounded-[13px] bg-[color:var(--m-ic)]">
          <Icon size={19} strokeWidth={1.8} aria-hidden />
        </span>
      )}
      <div className="min-w-0 flex-1">
        {/* Two lines before it ends in an ellipsis: "Редактировать бронирование"
            and "Eintrag bearbeiten" were cut after one at phone width. */}
        {title && <h2 className="line-clamp-2 break-words text-subtitle font-bold leading-tight text-m-ink">{title}</h2>}
        {subtitle && <div className="mt-0.5 truncate text-caption text-m-muted">{subtitle}</div>}
      </div>
      {trailing}
      <MIconBtn ariaLabel={closeLabel} onClick={onClose} disabled={closeDisabled} variant="neutral" size={36} className="m-fs-close">
        <X size={16} strokeWidth={2} aria-hidden />
      </MIconBtn>
    </div>
  )
}

/**
 * The form's fields, between the header and the footer: the one part that
 * scrolls. It fades out at the top once scrolled and at the foot while more
 * waits below, so a field the footer cuts reads as "the form goes on". It is
 * the container its rows measure themselves against (FORM_PAIR_CLS), since a
 * form is as narrow on a phone as it is wide in a form sheet.
 */
export function FormSheetBody({ className = '', children, ...rest }: HTMLAttributes<HTMLDivElement>) {
  const [el, setEl] = useState<HTMLDivElement | null>(null)
  const fade = useEdgeFade(el, 'y')
  return (
    <div
      ref={setEl}
      className={`m-fs-body min-h-0 flex-1 overflow-y-auto px-[18px] pb-4 pt-[2px] [container-type:inline-size] ${edgeFadeClass(fade, 'y')} ${className}`}
      {...rest}
    >
      {children}
    </div>
  )
}

export function FormSheetDisclosure({ label, open, onOpenChange, children }: {
  label: string
  open: boolean
  onOpenChange: (open: boolean) => void
  children: ReactNode
}) {
  return (
    <details open={open} onToggle={e => onOpenChange(e.currentTarget.open)} className="group mt-4 rounded-[14px] bg-m-ic">
      <summary className={`flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 rounded-[14px] px-3 ${DETAIL_SECTION_TITLE} [&::-webkit-details-marker]:hidden`}>
        {label}
        <ChevronDown size={17} className="flex-none text-m-muted group-open:rotate-180" aria-hidden />
      </summary>
      <div className="px-3 pb-3">{children}</div>
    </details>
  )
}

interface FormSheetFooterProps {
  /** Renders the 42px delete circle; two-tap confirm is the caller's business. */
  onDelete?: () => void
  deleteLabel?: string
  /** Delete circle switches to the danger surface while armed. */
  deleteArmed?: boolean
  onCancel: () => void
  cancelLabel: string
  cancelDisabled?: boolean
  onSubmit?: () => void
  submitLabel?: string
  submitDisabled?: boolean
}

/** Footer row: optional delete circle left, cancel + primary pill right. */
const FOOT_ACTION = 'flex min-h-11 min-w-0 items-center justify-center rounded-full px-4 py-2 text-center text-control font-semibold leading-tight [overflow-wrap:anywhere]'

export function FormSheetFooter({
  onDelete, deleteLabel, deleteArmed = false,
  onCancel, cancelLabel, cancelDisabled = false, onSubmit, submitLabel, submitDisabled = false,
}: FormSheetFooterProps) {
  return (
    <div className="m-fs-foot flex flex-none items-center gap-2 border-t border-[color:var(--m-rowbr)] px-[18px] pb-4 pt-3">
      {onDelete && (
        <button
          type="button"
          onClick={onDelete}
          aria-label={deleteLabel}
          className={`m-round-control flex size-11 flex-none items-center justify-center rounded-full border ${
            deleteArmed
              ? 'border-transparent bg-[color:var(--m-st-danger)] text-white'
              : 'border-[color:var(--m-rowbr)] bg-[color:var(--m-ic)] text-m-muted'
          }`}
        >
          <Trash2 size={15} strokeWidth={2} />
        </button>
      )}
      <button
        type="button"
        onClick={onCancel}
        disabled={cancelDisabled}
        className={`${FOOT_ACTION} ms-auto bg-m-ic text-m-ink disabled:opacity-40`}
      >
        {cancelLabel}
      </button>
      {onSubmit && (
        <button
          type="button"
          onClick={onSubmit}
          disabled={submitDisabled}
          className={`${FOOT_ACTION} bg-m-act text-m-actfg disabled:cursor-not-allowed disabled:opacity-40`}
        >
          {submitLabel}
        </button>
      )}
    </div>
  )
}
