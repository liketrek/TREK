import { useEffect, useMemo, useState } from 'react'
import { CalendarDays, ChevronDown, Loader2, Settings2, Trash2, X } from 'lucide-react'
import MSheet from '../../components/MSheet'
import MIconBtn from '../../components/MIconBtn'
import MToggle from '../../components/MToggle'
import ConfirmDialog from '../../../components/shared/ConfirmDialog'
import { useShallow } from 'zustand/react/shallow'
import { useVacayStore } from '../../../store/vacayStore'
import { useTranslation } from '../../../i18n'
import { useSchoolHolidayCountries } from '../../../components/Vacay/useSchoolHolidayCountries'
import {
  canAddHolidayCalendar, monthDayCap, parseHolidayRegion, useLeaveYear, useRegionOptions, useVacaySettings,
} from '../../../components/Vacay/useVacaySettings'
import { FALLBACK_PERSON_COLOR } from './vacayDayModel'
import type { VacayHolidayCalendar } from '../../../types'
import {
  AddFieldButton, FIELD_CLS, FormSheetBody, FormSheetHeader, FormSheetSection,
  SELECT_FIELD_CLS, SheetDateField } from '../trip/sheets/PlSheetChrome'
import { formOptionClass } from '../trip/sheets/formOptionClass'

const CALENDAR_COLORS = ['#fecaca', '#fed7aa', '#fde68a', '#bbf7d0', '#a5f3fc', '#c7d2fe', '#e9d5ff', '#fda4af']
const HINT = 'text-caption leading-snug text-m-muted'
const LABEL = 'text-control font-medium text-m-ink'
const CHOICE_ROW = 'flex flex-wrap gap-1.5'

interface Option { value: string; label: string }
type CalendarType = 'public_holiday' | 'school_holiday'

function ToggleRow({ label, hint, checked, onChange }: {
  label: string; hint?: string; checked: boolean; onChange: (value: boolean) => void
}) {
  return (
    <div className="flex min-h-11 items-center gap-3">
      <div className="min-w-0 flex-1">
        <p className={LABEL}>{label}</p>
        {hint && <p className={`mt-0.5 ${HINT}`}>{hint}</p>}
      </div>
      <MToggle ariaLabel={label} checked={checked} onChange={onChange} />
    </div>
  )
}

export default function MVacaySettingsSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t, language } = useTranslation()
  const { plan, updatePlan, isFused, users } = useVacayStore(useShallow(s => ({
    plan: s.plan, updatePlan: s.updatePlan, isFused: s.isFused, users: s.users,
  })))
  const {
    countries, publicHolidayCalendars, schoolHolidayCalendars, weekendDays, toggleWeekendDay,
    dissolveFusion, confirmingDissolve, askDissolve, cancelDissolve,
  } = useVacaySettings({ language, loadCountries: open })
  const { countries: schoolCountries, error: schoolCountryError } = useSchoolHolidayCountries(open)
  if (!plan) return null
  const weekdays = [t('vacay.sun'), t('vacay.mon'), t('vacay.tue'), t('vacay.wed'), t('vacay.thu'), t('vacay.fri'), t('vacay.sat')]

  return (
    <MSheet open={open} onClose={onClose} variant="card" material="glass" ariaLabel={t('vacay.settings')} form>
      <FormSheetHeader icon={Settings2} title={t('vacay.settings')} onClose={onClose} closeLabel={t('common.close')} />
      <FormSheetBody className="space-y-4">
        <FormSheetSection title={t('dayplan.exportCalendar')}>
          <div className="divide-y divide-m-rowbr">
            <div className="pb-2">
              <ToggleRow label={t('vacay.blockWeekends')} hint={t('vacay.blockWeekendsHint')}
                checked={plan.block_weekends !== false} onChange={value => updatePlan({ block_weekends: value })} />
              {plan.block_weekends !== false && (
                <div role="group" aria-label={t('vacay.weekendDays')} className="mt-2 grid grid-cols-4 gap-1.5 [@container(min-width:300px)]:grid-cols-7">
                  {[1, 2, 3, 4, 5, 6, 0].map(day => (
                    <button key={day} type="button" onClick={() => toggleWeekendDay(day)}
                      aria-pressed={weekendDays.includes(day)}
                      className={`${formOptionClass(weekendDays.includes(day))} justify-center !px-0 uppercase`}>
                      {weekdays[day]}
                    </button>
                  ))}
                </div>
              )}
            </div>
            <div className="flex min-h-11 flex-wrap items-center justify-between gap-2 pt-2">
              <span className={LABEL}>{t('vacay.weekStart')}</span>
              <div role="group" aria-label={t('vacay.weekStart')} className={CHOICE_ROW}>
                {([1, 0] as const).map(value => {
                  const active = (plan.week_start ?? 1) === value
                  return (
                    <button key={value} type="button" aria-pressed={active} onClick={() => updatePlan({ week_start: value })}
                      className={formOptionClass(active)}>
                      {t(value === 1 ? 'vacay.mon' : 'vacay.sun')}
                    </button>
                  )
                })}
              </div>
            </div>
          </div>
        </FormSheetSection>
        <FormSheetSection title={t('vacay.yearType')}>
          <YearTypeRows />
          <div className="mt-3 border-t border-m-rowbr pt-2">
            <ToggleRow label={t('vacay.carryOver')} hint={t('vacay.carryOverHint')}
              checked={plan.carry_over_enabled} onChange={value => updatePlan({ carry_over_enabled: value })} />
          </div>
        </FormSheetSection>
        <FormSheetSection>
          <div className="divide-y divide-m-rowbr">
            <HolidaySettings type="public_holiday" countries={countries} calendars={publicHolidayCalendars}
              label={t('vacay.publicHolidays')} hint={t('vacay.publicHolidaysHint')}
              enabled={plan.holidays_enabled} onToggle={value => updatePlan({ holidays_enabled: value })} />
            <HolidaySettings type="school_holiday" countries={schoolCountries} calendars={schoolHolidayCalendars}
              label={t('vacay.schoolHolidays')} hint={t('vacay.schoolHolidaysHint')} error={schoolCountryError}
              enabled={plan.school_holidays_enabled} onToggle={value => updatePlan({ school_holidays_enabled: value })} />
            <div className="pt-2">
              <ToggleRow label={t('vacay.companyHolidays')} hint={t('vacay.companyHolidaysNoDeduct')}
                checked={plan.company_holidays_enabled} onChange={value => updatePlan({ company_holidays_enabled: value })} />
            </div>
          </div>
        </FormSheetSection>
        {isFused && (
          <FormSheetSection title={t('vacay.dissolve')}>
            <p className={HINT}>{t('vacay.dissolveHint')}</p>
            <ul className="my-3 flex flex-wrap gap-1.5">
              {users.map(user => (
                <li key={user.id} className="flex min-w-0 items-center gap-2 rounded-full bg-m-sheetop px-3 py-1 text-caption font-medium">
                  <span className="size-2 shrink-0 rounded-full" style={{ background: user.color || FALLBACK_PERSON_COLOR }} aria-hidden />
                  <bdi className="break-all">{user.username}</bdi>
                </li>
              ))}
            </ul>
            <button type="button" onClick={askDissolve} className={`${formOptionClass(false)} !text-danger`}>
              {t('vacay.dissolveAction')}
            </button>
          </FormSheetSection>
        )}
      </FormSheetBody>
      <ConfirmDialog isOpen={confirmingDissolve} onClose={cancelDissolve}
        onConfirm={() => dissolveFusion(onClose)} title={t('vacay.dissolve')}
        message={t('vacay.dissolveHint')} confirmLabel={t('vacay.dissolveAction')} />
    </MSheet>
  )
}

function HolidaySettings({ type, countries, calendars, label, hint, enabled, onToggle, error }: {
  type: CalendarType; countries: Option[]; calendars: VacayHolidayCalendar[];
  label: string; hint: string; enabled: boolean; onToggle: (value: boolean) => void; error?: string | null
}) {
  const { t } = useTranslation()
  const [adding, setAdding] = useState(false)
  const { addHolidayCalendar, updateHolidayCalendar, deleteHolidayCalendar } = useVacayStore(useShallow(s => ({
    addHolidayCalendar: s.addHolidayCalendar,
    updateHolidayCalendar: s.updateHolidayCalendar,
    deleteHolidayCalendar: s.deleteHolidayCalendar,
  })))
  return (
    <div className="py-2 first:pt-0">
      <ToggleRow label={label} hint={hint} checked={enabled} onChange={onToggle} />
      {error && <p role="alert" className="mt-2 text-caption text-danger">{error}</p>}
      {enabled && (
        <div className="mt-2 space-y-2">
          {calendars.map(cal => (
            <CalendarEditor key={cal.id} cal={cal} countries={countries} calendarType={type}
              onUpdate={data => updateHolidayCalendar(cal.id, data)} onDelete={() => deleteHolidayCalendar(cal.id)} />
          ))}
          {adding ? (
            <AddCalendarDraft countries={countries} calendarType={type}
              onAdd={async data => { await addHolidayCalendar({ ...data, type }); setAdding(false) }}
              onCancel={() => setAdding(false)} />
          ) : (
            <AddFieldButton icon={CalendarDays} label={t('vacay.addCalendar')} onClick={() => setAdding(true)} />
          )}
        </div>
      )}
    </div>
  )
}

function YearTypeRows() {
  const { t, locale } = useTranslation()
  const { yearSettings, type, selectedYear, save, windowLabel } = useLeaveYear(locale)
  const monthOptions = useMemo(() => {
    const fmt = new Intl.DateTimeFormat(locale, { month: 'long' })
    return Array.from({ length: 12 }, (_, i) => ({ value: String(i + 1), label: fmt.format(new Date(2026, i, 1)) }))
  }, [locale])

  return (
    <div className="space-y-2">
      <div role="group" aria-label={t('vacay.yearType')} className={CHOICE_ROW}>
        {([
          { value: 'calendar', label: t('vacay.yearTypeCalendar') },
          { value: 'fiscal', label: t('vacay.yearTypeFiscal') },
          { value: 'anniversary', label: t('vacay.yearTypeAnniversary') },
        ] as const).map(({ value, label }) => (
          <button key={value} type="button" onClick={() => save({ year_type: value })} aria-pressed={type === value}
            className={formOptionClass(type === value)}>
            {label}
          </button>
        ))}
      </div>
      {type === 'fiscal' && (
        <div className="grid grid-cols-[minmax(0,2fr)_minmax(0,1fr)] gap-2">
          <SelectRow value={String(yearSettings.year_start_month)} placeholder={t('vacay.yearStartMonth')}
            options={monthOptions} onChange={v => save({ year_start_month: Number.parseInt(v, 10) })} />
          <SelectRow value={String(yearSettings.year_start_day)} placeholder={t('vacay.yearStartDay')}
            options={Array.from({ length: monthDayCap(yearSettings.year_start_month) }, (_, i) => ({ value: String(i + 1), label: String(i + 1) }))}
            onChange={v => save({ year_start_day: Number.parseInt(v, 10) })} />
        </div>
      )}
      {type === 'anniversary' && (
        <SheetDateField value={yearSettings.hire_date || ''} onChange={v => save({ hire_date: v || null })}
          placeholder={t('vacay.hireDate')} ariaLabel={t('vacay.hireDate')} />
      )}
      <p className={HINT}>{t('vacay.yearWindow', { year: selectedYear, window: windowLabel })}</p>
    </div>
  )
}

function SelectRow({ value, placeholder, options, onChange }: {
  value: string; placeholder: string; options: Option[]; onChange: (value: string) => void
}) {
  const selected = options.find(o => o.value === value)
  return (
    <span className={`${SELECT_FIELD_CLS} relative justify-between gap-2 focus-within:ring-1 focus-within:ring-m-act`}>
      <span className={`min-w-0 truncate ${selected ? '' : 'text-m-muted'}`}>{selected?.label ?? placeholder}</span>
      <ChevronDown size={16} className="shrink-0 text-m-muted" aria-hidden />
      <select value={selected ? value : ''} onChange={e => onChange(e.target.value)}
        aria-label={placeholder} className="absolute inset-0 w-full cursor-pointer opacity-0">
        <option value="" disabled>{placeholder}</option>
        {options.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
    </span>
  )
}

/** Color swatch that expands into the pastel preset palette. */
function ColorSwatch({ color, onPick }: { color: string; onPick: (color: string) => void }) {
  const { t } = useTranslation()
  const [openPalette, setOpenPalette] = useState(false)
  return (
    <span className="relative flex-none">
      <button
        type="button"
        onClick={() => setOpenPalette(o => !o)}
        aria-label={t('vacay.calendarColor')}
        aria-expanded={openPalette}
        className="grid size-11 place-items-center rounded-xl border border-m-rowbr bg-m-sheetop"
      >
        <span className="size-5 rounded-full" style={{ background: color }} aria-hidden />
      </button>
      {openPalette && (
        <span className="absolute start-0 top-12 z-10 grid grid-cols-4 gap-1 rounded-xl border border-m-rowbr bg-m-sheetop p-2 shadow-md">
          {CALENDAR_COLORS.map(c => (
            <button
              key={c}
              type="button"
              onClick={() => { onPick(c); setOpenPalette(false) }}
              aria-label={c}
              aria-pressed={c === color}
              className="grid size-10 place-items-center rounded-xl"
            >
              <span className={`size-6 rounded-full ${c === color ? 'ring-2 ring-m-act ring-offset-2 ring-offset-m-sheetop' : ''}`}
                style={{ background: c }} aria-hidden />
            </button>
          ))}
        </span>
      )}
    </span>
  )
}

function CalendarEditor({ cal, countries, calendarType = 'public_holiday', onUpdate, onDelete }: {
  cal: VacayHolidayCalendar
  countries: Option[]
  calendarType?: 'public_holiday' | 'school_holiday'
  onUpdate: (data: { region?: string; color?: string; label?: string | null }) => void
  onDelete: () => void
}) {
  const { t } = useTranslation()
  const [label, setLabel] = useState(cal.label || '')
  // A school-holiday group carries a `|group:…` suffix — strip it before the
  // country is read off, otherwise the region lookup finds nothing.
  const { country, region } = parseHolidayRegion(cal.region)
  const { regions, regionError } = useRegionOptions(country, calendarType)

  useEffect(() => { setLabel(cal.label || '') }, [cal.label])

  return (
    <div className="space-y-2 border-t border-m-rowbr pt-2">
      <div className="flex items-center gap-2">
        <ColorSwatch color={cal.color} onPick={c => { if (c !== cal.color) onUpdate({ color: c }) }} />
        <input
          value={label}
          onChange={e => setLabel(e.target.value)}
          onBlur={() => { const v = label.trim() || null; if (v !== cal.label) onUpdate({ label: v }) }}
          onKeyDown={e => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur() }}
          placeholder={t('vacay.calendarLabel')}
          aria-label={t('vacay.calendarLabel')}
          className={`${FIELD_CLS} flex-1`}
        />
        <MIconBtn variant="glass" size={40} onClick={onDelete} ariaLabel={t('common.delete')}>
          <Trash2 size={16} className="text-danger" aria-hidden />
        </MIconBtn>
      </div>
      <SelectRow value={country} placeholder={t('vacay.selectCountry')} options={countries} onChange={v => onUpdate({ region: v })} />
      {regionError && <p role="alert" className="text-caption text-danger">{t('schoolCatalog.loadError')}</p>}
      {regions.length > 0 && (
        <SelectRow value={region || (regions.some(option => option.value === country) ? country : '')} placeholder={t('vacay.selectRegion')} options={regions} onChange={v => onUpdate({ region: v })} />
      )}
    </div>
  )
}

function AddCalendarDraft({ countries, calendarType = 'public_holiday', onAdd, onCancel }: {
  countries: Option[]
  calendarType?: 'public_holiday' | 'school_holiday'
  onAdd: (data: { region: string; color: string; label: string | null }) => void
  onCancel: () => void
}) {
  const { t } = useTranslation()
  const [region, setRegion] = useState('')
  const [color, setColor] = useState(CALENDAR_COLORS[0])
  const [label, setLabel] = useState('')

  const { country, region: selectedRegion } = parseHolidayRegion(region)
  const regionOptions = useRegionOptions(country, calendarType)
  const { regions, loadingRegions, regionError } = regionOptions

  // Adding is blocked while the region list is on its way: an empty list would
  // otherwise pass as "this country needs no region" and create a calendar that
  // draws nothing (#1813). The button shows a spinner so the wait is visible.
  const canAdd = canAddHolidayCalendar(country, region, regionOptions)

  return (
    <div className="space-y-2 border-t border-m-rowbr pt-2">
      <div className="flex items-center gap-2">
        <ColorSwatch color={color} onPick={setColor} />
        <input
          value={label}
          onChange={e => setLabel(e.target.value)}
          placeholder={t('vacay.calendarLabel')}
          aria-label={t('vacay.calendarLabel')}
          className={`${FIELD_CLS} flex-1`}
        />
        <MIconBtn variant="glass" size={40} onClick={onCancel} ariaLabel={t('common.cancel')}>
          <X size={16} className="text-m-muted" aria-hidden />
        </MIconBtn>
      </div>
      <SelectRow value={country} placeholder={t('vacay.selectCountry')} options={countries} onChange={setRegion} />
      {regionError && <p role="alert" className="text-caption text-danger">{t('schoolCatalog.loadError')}</p>}
      {regions.length > 0 && (
        <SelectRow value={selectedRegion || (regions.some(option => option.value === country) ? country : '')} placeholder={t('vacay.selectRegion')} options={regions} onChange={setRegion} />
      )}
      <button
        type="button"
        disabled={!canAdd}
        aria-busy={loadingRegions}
        onClick={() => onAdd({ region: region || country, color, label: label.trim() || null })}
        className={`${formOptionClass(true)} ms-auto justify-center disabled:opacity-40`}
      >
        {loadingRegions && <Loader2 size={16} className="animate-spin" aria-hidden />}
        {t('vacay.add')}
      </button>
    </div>
  )
}
