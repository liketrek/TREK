import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import {
  AlertCircle, ArrowDown, ArrowLeftRight, ArrowRight, ArrowUp, Check, ChevronDown, ChevronUp,
  Pencil, Plus, RotateCcw, Search, SlidersHorizontal, Trash2, Receipt,
} from 'lucide-react'
import MDancingTrek from '../../../components/MDancingTrek'
import MIconBtn from '../../../components/MIconBtn'
import MSheet from '../../../components/MSheet'
import CustomSelect from '../../../../components/shared/CustomSelect'
import { FormSheetBody, FormSheetFooter, FormSheetHeader, FormSheetSection } from '../sheets/PlSheetChrome'
import { formOptionClass } from '../sheets/formOptionClass'
import { useIsSplit } from '../../../../hooks/sizeClass'
import { useTranslation } from '../../../../i18n'
import { formatMoney } from '../../../../utils/formatters'
import { flowText } from '../../../../utils/flowText'
import { openFile } from '../../../../utils/fileDownload'
import MCostSheet from '../sheets/MCostSheet'
import { ReceiptPreviewModal } from '../../../../components/Budget/ReceiptPreviewModal'
import { useCostsLedger } from '../../../../components/Budget/useCostsLedger'
import { UNKNOWN_AMOUNT } from '../../../../components/Budget/CostsSummaryCard'
import { useExpenseLinks } from '../../../../components/Budget/useExpenseLinks'
import MCurrencyPicker from '../sheets/MCurrencyPicker'
import { finalBudgetFor, finalBudgetSources, formerParticipantRows, paidByUser, readUserNote } from '../../../../components/Budget/CostsPanel.helpers'
import { catMeta, COST_CAT_META } from '../../../../components/Budget/costsCategories'
import MConfirmSheet from '../../settings/MConfirmSheet'
import { CountPill, GROUP_HEADER_SURFACE, TabPanes } from './tabChrome'
import { AddPaymentSheet, MemberAvatar } from './MCostsPayment'
import { STATUS_COLOR, type MTabScreenProps } from './tabModel'
import {
  baseTotal, categoryFilterKeys, dayFilterKeys, groupLedgerByDay, isUnfinished, lineOf, memberShareOf,
  paymentAmount, paymentLineOf, tint, type CostsCtx, type CostsSettlement,
} from '../../../../components/Budget/costsModel'
import type { BudgetParticipantFinal } from '@trek/shared'
import type { BudgetItem, BudgetItemReceipt } from '../../../../types'

type TFn = (key: string, params?: Record<string, string | number>) => string
const BUDGET_SURFACE = { background: '#15151A', color: '#F5F5F7' }
const ROW_ACTIONS = 'flex w-11 flex-none flex-col rounded-full border border-[color:var(--m-gbr)] bg-[color:var(--m-glass)] p-1'
const ROW_ACTION = 'm-round-control grid min-h-8 flex-1 place-items-center rounded-full text-m-muted active:bg-[color:var(--m-ic)]'
const SUMMARY_PANEL = 'mt-2 rounded-2xl border border-m-rowbr bg-m-sheetop px-3 py-2.5'
const SUMMARY_HEADING = 'text-control font-semibold text-m-ink'

/**
 * Tab 3 — Kosten (`finanzplan`). Real `planner.budgetItems` + a server-computed
 * settlement (min-transfer, not in the store — `budgetApi.settlement`), summed
 * client-side exactly like the desktop `CostsPanel.tsx` (see `costsModel.ts`).
 * The shell owns the header (Add expense / CSV export); this panel watches
 * `shell.addExpenseSignal` / `shell.exportCostsCsvSignal` the way
 * `useTodoList.ts` watches `addItemSignal`. Add/edit reuses the desktop
 * `ExpenseModal` unchanged; "Add payment" is a small local sheet (no mobile or
 * exported desktop equivalent existed for it).
 */
export default function MCostsTab({ planner, shell }: MTabScreenProps) {
  const { t, tripId, trip, tripMembers, budgetItems, days, toast } = planner
  const { locale } = useTranslation()
  const split = useIsSplit()
  const canEdit = planner.can('budget_edit', trip)

  // The display and trip currencies, the server-computed settlement, totals,
  // filters and the ledger writes: the same ledger the desktop panel runs on.
  const {
    me, base, tripCurrency, ctx, settlement, settlementError, loadSettlement, flows, balancesKnown, splitting, tracksPaid, knownNames,
    search, setSearch, segment, setSegment, catFilter, setCatFilter, dayFilter, setDayFilter,
    totals, filtered, filteredSettlements, catBreakdown, leftOutLabel, toggleLeftOutCat, countAllCats, exportCsv: handleExportCsv,
    deleteExpense, undoSettlement: handleUndoSettlement, setBase, baseOptions,
  } = useCostsLedger({ tripId, trip, budgetItems, memberCount: tripMembers.length, actions: planner.tripActions, canEdit, t, toast })

  const hasExpenses = budgetItems.length > 0
  const hasLedger = hasExpenses || (settlement?.settlements?.length ?? 0) > 0
  const [filtersOpen, setFiltersOpen] = useState(false)
  const [summaryOpen, setSummaryOpen] = useState(false)
  const activeFilters = Number(splitting && segment !== 'all') + Number(Boolean(catFilter)) + Number(Boolean(dayFilter))
  // One traveler's final-budget breakdown open at a time; the list stays scannable.
  const [expandedFinalId, setExpandedFinalId] = useState<number | null>(null)
  const [addPaymentOpen, setAddPaymentOpen] = useState(false)
  const [editingSettlement, setEditingSettlement] = useState<CostsSettlement | null>(null)
  const [expenseModalOpen, setExpenseModalOpen] = useState(false)
  const [editingExpense, setEditingExpense] = useState<BudgetItem | null>(null)
  const [confirmDelete, setConfirmDelete] = useState<BudgetItem | null>(null)
  const [previewReceipts, setPreviewReceipts] = useState<{ receipts: BudgetItemReceipt[]; initialIndex: number } | null>(null)
  useExpenseLinks(tripId, budgetItems, (e) => { if (canEdit) { setEditingExpense(e); setExpenseModalOpen(true) } })

  const groups = useMemo(() => groupLedgerByDay(filtered, filteredSettlements), [filtered, filteredSettlements])
  const catKeys = useMemo(() => categoryFilterKeys(budgetItems), [budgetItems])
  const dayKeys = useMemo(() => dayFilterKeys(budgetItems), [budgetItems])

  // Someone who left the trip is no longer a member, but the expenses still name them (#2604).
  const personName = (id: number) => (id === me ? t('costs.you') : tripMembers.find(p => p.id === id)?.username || knownNames.get(id) || '?')
  // The members, then whoever left the trip with money still on their name, so the rows add up.
  const memberIds = tripMembers.map(p => p.id)
  const asPerson = (r: { user_id: number; username: string; avatar_url?: string | null }) => ({ id: r.user_id, username: r.username, avatar_url: r.avatar_url ?? null })
  const balancePeople = [...tripMembers, ...formerParticipantRows(memberIds, settlement?.balances || [], b => Math.abs(b.balance) >= 0.005).map(asPerson)]
  const finalPeople = [...tripMembers, ...formerParticipantRows(memberIds, settlement?.finalBudgets || [], f => Math.abs(f.final) >= 0.005 || Math.abs(f.expenses) >= 0.005).map(asPerson)]

  const shortDate = (dateIso: string) => {
    try {
      return new Date(dateIso + 'T00:00:00Z').toLocaleDateString(locale, { day: 'numeric', month: 'short', timeZone: 'UTC' })
    } catch {
      return dateIso
    }
  }
  const dayOptionLabel = (dateIso: string) => {
    const dayNumber = days.find(d => d.date && d.date.slice(0, 10) === dateIso)?.day_number
    return dayNumber != null ? `${t('dayplan.dayN', { n: dayNumber })} · ${shortDate(dateIso)}` : shortDate(dateIso)
  }
  const groupLabel = (dateIso: string) => {
    if (!dateIso) return t('costs.noDate')
    try {
      return new Date(dateIso + 'T00:00:00Z').toLocaleDateString(locale, { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' })
    } catch {
      return dateIso
    }
  }

  // Header intent signals (spec 03 §3.8 addExpense/csvGo) — increment-only
  // counters the shell owns; pattern mirrors useTodoList.ts's addItemSignal.
  const lastAddSignal = useRef(shell.addExpenseSignal)
  useEffect(() => {
    if (canEdit && shell.addExpenseSignal !== lastAddSignal.current && shell.addExpenseSignal > 0) {
      setEditingExpense(null)
      setExpenseModalOpen(true)
    }
    lastAddSignal.current = shell.addExpenseSignal
  }, [canEdit, shell.addExpenseSignal])

  const lastCsvSignal = useRef(shell.exportCostsCsvSignal)
  useEffect(() => {
    if (shell.exportCostsCsvSignal !== lastCsvSignal.current && shell.exportCostsCsvSignal > 0) {
      handleExportCsv()
    }
    lastCsvSignal.current = shell.exportCostsCsvSignal
  }, [shell.exportCostsCsvSignal, handleExportCsv])

  const handleDeleteExpense = (item: BudgetItem) => deleteExpense(item.id)

  const handleTogglePaid = async (itemId: number, userId: number, paid: boolean) => {
    try {
      await planner.tripActions.toggleBudgetMemberPaid(tripId, itemId, userId, paid)
    } catch {
      toast.error(t('common.unknownError'))
    }
  }

  const spend = formatMoney(totals.totalSpend, base, locale)
  const outstanding = formatMoney(totals.outstanding, base, locale)
  // A trip of one shows what is still to pay while something is (#3474).
  const stillToPay = tracksPaid && totals.outstandingCount > 0
  const shares = hasExpenses && splitting && (
    <dl className="flex flex-wrap gap-x-6 gap-y-2">
      <div>
        <dt className="text-caption opacity-75">{t('costs.yourShare')}</dt>
        <dd dir="ltr" className="m-0 text-body font-semibold tabular-nums">{formatMoney(totals.myShare, base, locale)}</dd>
      </div>
      <div>
        <dt className="text-caption opacity-75">{t('costs.youPaid')}</dt>
        <dd dir="ltr" className="m-0 text-body font-semibold tabular-nums">{formatMoney(totals.myPaid, base, locale)}</dd>
      </div>
    </dl>
  )

  // The summary: what the trip costs and who owes whom. Beside the expenses on
  // a window with room for two panes, above them everywhere else.
  const summary = (
    <>
      {/* Hero — "Total Trip Spend" (spec §3.1). Fixed dark card, both themes. */}
      {split && hasExpenses && <div className="rounded-[20px] p-4 shadow-[0_18px_44px_-18px_rgba(0,0,0,.5)]" style={BUDGET_SURFACE}>
        <div className="font-geist text-[0.625rem] font-bold uppercase tracking-[.09em]" style={{ color: 'rgba(245,245,247,.55)' }}>
          {t('costs.totalSpend')}
        </div>
        <div className="mt-1 font-geist text-[1.875rem] font-extrabold tabular-nums tracking-[-0.02em]">
          {spend}
        </div>
        {/* Categories left out below (#2819) leave this total too, which it says. */}
        {leftOutLabel && <div className="mt-[2px] text-caption opacity-70">{leftOutLabel}</div>}
        {stillToPay && <div className="mt-2 flex flex-wrap items-center gap-x-2 text-caption opacity-75">
          <span>{t('costs.stillToPay')}</span>
          <span dir="ltr" className="font-semibold tabular-nums">{outstanding}</span>
        </div>}
        {shares && <div className="mt-2">{shares}</div>}
      </div>}

      {splitting && <>
      {/* You owe / You're owed (spec §3.2). The two tiles stand level and each
          amount sits at the foot of its tile, so a label that wraps in one of
          them (German "Dir wird geschuldet") leaves both amounts on one line. */}
      <div className="mt-[10px] flex gap-2">
        <div className="flex flex-1 flex-col rounded-2xl border border-[color:var(--m-rowbr)] bg-m-card p-[13px]">
          <span className="flex h-[30px] w-[30px] items-center justify-center self-start rounded-[10px]" style={{ background: 'rgba(214,39,59,.12)', color: STATUS_COLOR.danger }}>
            <ArrowDown size={15} strokeWidth={2.2} />
          </span>
          <div className="mt-2 text-[0.8125rem] font-bold text-m-ink">{t('costs.youOwe')}</div>
          <div className="font-geist text-[0.59375rem] text-m-faint">{t('costs.youOweSub')}</div>
          <div className="mt-auto pt-1 font-geist text-[1.1875rem] font-extrabold tabular-nums" style={{ color: balancesKnown && totals.owe > 0.5 ? STATUS_COLOR.danger : 'var(--m-ink)' }}>
            {balancesKnown ? formatMoney(totals.owe, base, locale) : UNKNOWN_AMOUNT}
          </div>
        </div>
        <div className="flex flex-1 flex-col rounded-2xl border border-[color:var(--m-rowbr)] bg-m-card p-[13px]">
          <span className="flex h-[30px] w-[30px] items-center justify-center self-start rounded-[10px]" style={{ background: 'rgba(47,163,122,.12)', color: STATUS_COLOR.confirmed }}>
            <ArrowUp size={15} strokeWidth={2.2} />
          </span>
          <div className="mt-2 text-[0.8125rem] font-bold text-m-ink">{t('costs.youreOwed')}</div>
          <div className="font-geist text-[0.59375rem] text-m-faint">{t('costs.youreOwedSub')}</div>
          <div className="mt-auto pt-1 font-geist text-[1.1875rem] font-extrabold tabular-nums" style={{ color: balancesKnown && totals.owed > 0.5 ? STATUS_COLOR.confirmed : 'var(--m-ink)' }}>
            {balancesKnown ? formatMoney(totals.owed, base, locale) : UNKNOWN_AMOUNT}
          </div>
        </div>
      </div>

      {/* Outstanding amount (spec §3.3) — only when unpaid expenses exist */}
      {split && totals.outstandingCount > 0 && (
        <div className="mt-2 flex items-center gap-[10px] rounded-2xl border border-[color:var(--m-rowbr)] bg-m-card px-[13px] py-[11px]">
          <span className="flex h-8 w-8 flex-none items-center justify-center rounded-[11px]" style={{ background: 'rgba(232,161,58,.14)', color: STATUS_COLOR.pending }}>
            <AlertCircle size={16} strokeWidth={2.2} />
          </span>
          <div className="min-w-0 flex-1">
            <div className="text-[0.78125rem] font-bold text-m-ink">{t('costs.outstanding')}</div>
            <div className="font-geist text-[0.59375rem] text-m-faint"><b>{totals.outstandingCount}</b> {t('costs.outstandingItems', { count: totals.outstandingCount })}</div>
          </div>
          <div className="flex-none font-geist text-[0.9375rem] font-extrabold tabular-nums" style={{ color: STATUS_COLOR.pending }}>
            {outstanding}
          </div>
        </div>
      )}

      {/* Settle up (spec §3.4) */}
      <div className={SUMMARY_PANEL}>
        <div className="flex min-h-9 w-full items-center gap-2">
          <h3 className={`flex min-w-0 flex-1 items-center gap-2 ${SUMMARY_HEADING}`}>
            <span className="min-w-0">{t('costs.settleUp')}</span>
            {flows.length > 0 && <CountPill>{flows.length}</CountPill>}
          </h3>
          {canEdit && (
            <button
              type="button"
              onClick={() => setAddPaymentOpen(true)}
              aria-label={t('costs.addPayment')}
              aria-haspopup="dialog"
              className="-my-1 grid size-11 flex-none place-items-center rounded-full text-m-ink"
            >
              <span className="m-round-control grid size-8 place-items-center rounded-full bg-m-ic" aria-hidden>
                <Plus size={16} strokeWidth={2} />
              </span>
            </button>
          )}
        </div>

        {flows.length === 0 ? (balancesKnown && totals.outstandingCount === 0 && (
          <div className="py-[14px] text-center">
            <span className="mx-auto flex h-10 w-10 items-center justify-center rounded-full" style={{ background: 'rgba(47,163,122,.14)', color: STATUS_COLOR.confirmed }}>
              <Check size={19} strokeWidth={2.5} />
            </span>
            <div className="mt-[7px] text-[0.84375rem] font-bold text-m-ink">{t('costs.everyoneSquare')}</div>
            <div className="mt-[2px] font-geist text-[0.65625rem] text-m-faint">{t('costs.nothingOutstanding')}</div>
          </div>
        )) : (
          <div className="mt-[6px]">
            {flows.map((f, i) => (
              <div key={i} className="flex items-center gap-2 border-b border-[color:var(--m-rowbr)] py-2 last:border-b-0">
                <span dir="auto" className="min-w-0 flex-1 truncate text-[0.78125rem] font-semibold text-m-ink">{personName(f.from.user_id)}</span>
                <ArrowRight size={12} strokeWidth={2.2} className="flex-none text-m-faint" />
                <span dir="auto" className="min-w-0 flex-1 truncate text-[0.78125rem] font-semibold text-m-ink">{personName(f.to.user_id)}</span>
                <span dir="ltr" className="ms-auto flex-none font-geist text-[0.78125rem] font-extrabold tabular-nums text-m-ink">{formatMoney(f.amount, base, locale)}</span>
              </div>
            ))}
          </div>
        )}

        <h3 className="mb-1 mt-2 text-caption font-semibold text-m-muted">{t('costs.balances')}</h3>
        <div className="divide-y divide-m-rowbr rounded-xl bg-m-ic px-2.5">
        {balancePeople.map(p => {
          const balance = settlement?.balances.find(b => b.user_id === p.id)?.balance ?? 0
          const pos = balance > 0.01
          const neg = balance < -0.01
          return (
            <div key={p.id} className="flex min-h-11 items-center gap-2 py-1.5">
              <MemberAvatar name={p.username} avatarUrl={p.avatar_url} variant="accent" size={24} />
              <span className="min-w-0 flex-1 truncate text-control font-medium text-m-ink">{p.id === me ? t('costs.you') : p.username}</span>
              <span dir="ltr" className="ms-auto flex-none text-control font-semibold tabular-nums" style={{ color: pos ? STATUS_COLOR.confirmed : neg ? STATUS_COLOR.danger : 'var(--m-muted)' }}>
                {pos ? '+' : neg ? '−' : ''}
                {formatMoney(Math.abs(balance), base, locale)}
              </span>
            </div>
          )
        })}
        </div>
      </div>

      {/* Final budget — what the trip costs each traveler; the arithmetic opens on tap */}
      <div className={SUMMARY_PANEL}>
        <h3 className={`mb-1 flex min-h-9 items-center ${SUMMARY_HEADING}`}>{t('costs.finalBudget')}</h3>
        <div className="divide-y divide-m-rowbr rounded-xl bg-m-ic px-2.5">
        {settlementError ? (
          <p className="py-[14px] text-center font-geist text-[0.71875rem] text-m-muted">{t('common.unknownError')}</p>
        ) : finalPeople.map(p => {
          const row = finalBudgetFor(settlement?.finalBudgets || [], p)
          const open = expandedFinalId === p.id
          return (
            <div key={p.id}>
              <button
                type="button"
                aria-expanded={open}
                onClick={() => setExpandedFinalId(open ? null : p.id)}
                className="flex min-h-11 w-full items-center gap-2 py-1.5 text-start"
              >
                <MemberAvatar name={p.username} avatarUrl={p.avatar_url} variant="accent" size={24} />
                <span dir="auto" className="min-w-0 flex-1 truncate text-control font-medium text-m-ink">{personName(p.id)}</span>
                <span dir="ltr" className="ms-auto flex-none text-control font-semibold tabular-nums text-m-ink">{formatMoney(row.final, base, locale)}</span>
                {open
                  ? <ChevronUp size={13} strokeWidth={2.2} className="flex-none text-m-faint" />
                  : <ChevronDown size={13} strokeWidth={2.2} className="flex-none text-m-faint" />}
              </button>
              {open && (
                <FinalBudgetBreakdown row={row} items={budgetItems} ctx={ctx} base={base} locale={locale} t={t} personName={personName} />
              )}
            </div>
          )
        })}
        </div>
      </div>

      </>}

      {/* By category (spec §3.5). A tap leaves a category out of the totals
          for a look without it (#2819); the row stays, dimmed. */}
      {hasExpenses && <div className={SUMMARY_PANEL}>
        <div className="flex items-center gap-2">
          <h3 className={SUMMARY_HEADING}>{t('costs.byCategory')}</h3>
          {leftOutLabel && (
            <button
              type="button"
              onClick={countAllCats}
              className="ms-auto flex flex-none items-center gap-1 rounded-full border border-[color:var(--m-rowbr)] bg-[color:var(--m-ic)] px-[9px] py-[3px] text-caption font-semibold text-m-muted"
            >
              <RotateCcw size={11} strokeWidth={2.2} />
              {t('costs.breakdown.countAll')}
            </button>
          )}
        </div>
        {/* What is left out is said once, under the total above. */}
        {!leftOutLabel && catBreakdown.length > 1 && <p className="mt-1 text-caption text-m-faint">{t('costs.breakdown.hint')}</p>}
        {catBreakdown.length === 0 ? (
          <p className="mt-2 font-geist text-[0.71875rem] text-m-faint">{t('costs.noCategories')}</p>
        ) : (
          catBreakdown.map(c => {
            const meta = COST_CAT_META[c.key]
            const name = t(meta.labelKey)
            const action = c.leftOut ? t('costs.breakdown.countIn', { category: name }) : t('costs.breakdown.leaveOut', { category: name })
            return (
              <button
                key={c.key}
                type="button"
                aria-label={action}
                onClick={() => toggleLeftOutCat(c.key)}
                aria-pressed={!c.leftOut}
                className={`mt-2 block min-h-11 w-full rounded-xl bg-m-ic px-2.5 py-2 text-start ${c.leftOut ? 'opacity-60' : ''}`}
              >
                <span className="flex items-center gap-[7px]">
                  <span className="h-2 w-2 flex-none rounded-full" style={{ background: meta.color }} />
                  <span className="min-w-0 flex-1 truncate text-control font-medium text-m-ink">{name}</span>
                  <span dir="ltr" className={`ms-auto flex-none text-control font-semibold tabular-nums text-m-ink ${c.leftOut ? 'line-through' : ''}`}>{formatMoney(c.amount, base, locale)}</span>
                </span>
                <span className="mt-1.5 block h-1 overflow-hidden rounded-full bg-m-rowbr">
                  <span className="block h-full rounded-full" style={{ width: `${c.widthPct}%`, background: meta.color }} />
                </span>
              </button>
            )
          })
        )}
      </div>}

    </>
  )
  const summaryPane = split ? summary : (
    <details open={summaryOpen} onToggle={event => setSummaryOpen(event.currentTarget.open)} className="group">
      <summary
        className={`flex min-h-16 cursor-pointer list-none items-center gap-3 rounded-[22px] px-4 py-3 text-start shadow-[0_12px_30px_-24px_var(--m-dim)] [&::-webkit-details-marker]:hidden ${shares ? 'group-open:rounded-b-none group-open:shadow-none' : ''}`}
        style={BUDGET_SURFACE}
      >
        <span className="min-w-0 flex-1">
          <span className="block text-caption font-semibold opacity-75">{t('budget.title')}</span>
          {hasExpenses && <strong dir="ltr" className="mt-0.5 block text-[1.5rem] font-semibold leading-tight tracking-tight tabular-nums">{spend}</strong>}
          {leftOutLabel && <span className="mt-1 block text-caption opacity-75">{leftOutLabel}</span>}
          {stillToPay && (
            <span className="mt-1 flex flex-wrap items-center gap-x-2 text-caption opacity-75">
              <span>{t('costs.stillToPay')}</span>
              <span dir="ltr" className="font-semibold tabular-nums">{outstanding}</span>
            </span>
          )}
          {totals.outstandingCount > 0 && splitting && (
            <span className="mt-1 flex flex-wrap items-center gap-x-2 text-caption opacity-75">
              <span>{totals.outstandingCount} {t('costs.outstandingItems', { count: totals.outstandingCount })}</span>
              {outstanding !== spend && <span dir="ltr" className="font-semibold tabular-nums">{outstanding}</span>}
            </span>
          )}
        </span>
        <span className="grid size-9 flex-none place-items-center rounded-full" style={{ background: 'rgba(245,245,247,.12)' }}>
          <ChevronDown size={18} className="group-open:rotate-180" aria-hidden />
        </span>
      </summary>
      {shares && <div className="rounded-b-[22px] border border-t-0 border-[color:var(--m-rowbr)] bg-m-card px-4 py-3 text-m-ink">{shares}</div>}
      <div className="mt-2">{summary}</div>
    </details>
  )

  return (
    <>
    <TabPanes aside={hasLedger ? summaryPane : null} asideLabel={t('budget.title')}>
      {!hasLedger ? (
        <section aria-label={t('costs.expenses')} className="flex min-h-[clamp(280px,48dvh,520px)] flex-col items-center justify-center py-8 text-center">
          <MDancingTrek scene="costs" className="mb-2" />
          <p className="max-w-[32ch] text-body font-medium text-m-muted">{t('costs.emptyText')}</p>
          {canEdit && (
            <button
              type="button"
              onClick={() => { setEditingExpense(null); setExpenseModalOpen(true) }}
              className="mt-4 inline-flex min-h-11 items-center gap-2 rounded-full bg-m-act px-4 py-2 text-body font-semibold text-m-actfg"
            >
              <Plus size={17} aria-hidden />
              {t('costs.addExpense')}
            </button>
          )}
        </section>
      ) : (
      <section aria-label={t('costs.expenses')}>
      {/* The currency the tab reads the trip in (#1683) sits by the heading, as on the desktop. */}
      <div className={`${GROUP_HEADER_SURFACE} mt-4 flex items-center gap-2 !py-0 pe-1 split:mt-0`}>
        <h2 className={`min-w-0 flex-1 ${SUMMARY_HEADING}`}>{t('costs.expenses')}</h2>
        <MCurrencyPicker value={base} options={baseOptions} onChange={setBase} />
      </div>
      <div className="mt-2 flex items-center gap-2">
        <label className="flex min-h-11 min-w-0 flex-1 items-center gap-2 rounded-full border border-m-rowbr bg-m-sheetop px-3 trek-field-focus">
          <Search size={16} className="shrink-0 text-m-muted" aria-hidden />
          <input type="search" value={search} onChange={event => setSearch(event.target.value)} enterKeyHint="search"
            placeholder={t('costs.searchPlaceholder')} aria-label={t('costs.searchPlaceholder')}
            className="min-w-0 flex-1 bg-transparent text-control text-m-ink outline-none placeholder:text-m-muted" />
        </label>
        <MIconBtn ariaLabel={t('places.filters')} ariaHaspopup="dialog" ariaExpanded={filtersOpen}
          size={44} onClick={() => setFiltersOpen(true)}>
          <SlidersHorizontal size={17} aria-hidden />
          {activeFilters > 0 && (
            <span className="absolute -end-0.5 -top-0.5 rounded-full bg-m-act px-1.5 text-caption font-semibold text-m-actfg">
              {activeFilters}
            </span>
          )}
        </MIconBtn>
      </div>
      <MSheet open={filtersOpen} onClose={() => setFiltersOpen(false)} ariaLabel={t('places.filters')} wideWidth="compact" form>
        <FormSheetHeader icon={SlidersHorizontal} title={t('places.filters')} onClose={() => setFiltersOpen(false)} closeLabel={t('common.close')} />
        <FormSheetBody className="space-y-3">
          {splitting && (
            <FormSheetSection>
              <div role="group" aria-label={t('costs.expenses')} className="flex flex-wrap gap-1.5">
                {(['all', 'mine', 'owed'] as const).map(value => (
                  <button type="button" key={value} aria-pressed={segment === value}
                    className={formOptionClass(segment === value)} onClick={() => setSegment(value)}>
                    {t('costs.filter.' + value)}
                  </button>
                ))}
              </div>
            </FormSheetSection>
          )}
          <FormSheetSection>
            <div className="space-y-2">
              <CustomSelect ariaLabel={t('costs.category')} value={catFilter} onChange={value => setCatFilter(String(value))}
                options={[
                  { value: '', label: t('costs.filter.allCategories') },
                  ...catKeys.map(value => {
                    const { Icon, labelKey, color } = COST_CAT_META[value]
                    return { value, label: t(labelKey), icon: <Icon size={16} style={{ color }} aria-hidden /> }
                  }),
                ]} />
              <CustomSelect ariaLabel={t('costs.day')} value={dayFilter} onChange={value => setDayFilter(String(value))}
                searchable={dayKeys.length > 7}
                options={[{ value: '', label: t('costs.filter.allDays') }, ...dayKeys.map(value => ({ value, label: dayOptionLabel(value) }))]} />
            </div>
          </FormSheetSection>
        </FormSheetBody>
        <FormSheetFooter onCancel={() => { setSegment('all'); setCatFilter(''); setDayFilter('') }}
          cancelLabel={t('reservations.resetFilters')} cancelDisabled={activeFilters === 0} />
      </MSheet>

      {/* Expense groups (spec §3.7) — expenses and recorded settle-up payments, day-merged */}
      {groups.map(g => {
        const groupTotal = g.entries.reduce((a, en) => en.kind === 'expense' ? a + baseTotal(en.item, ctx) : a, 0)
        const total = formatMoney(groupTotal, base, locale)
        return (
          <div key={g.dateKey || 'no-date'}>
            <div className="mt-4 flex flex-wrap items-center justify-between gap-x-2 gap-y-1 px-1">
              <h3 className="min-w-0 text-control font-semibold text-m-ink">{groupLabel(g.dateKey)}</h3>
              <span className="ms-auto rounded-lg bg-m-sheetop px-2.5 py-1 text-caption font-semibold tabular-nums text-m-ink">
                <span aria-hidden>{total}</span>
                <span className="sr-only">{t('costs.spent', { amount: total })}</span>
              </span>
            </div>
            {g.entries.map(en => en.kind === 'expense' ? (
              <ExpenseRow
                key={'e' + en.item.id}
                item={en.item}
                ctx={ctx}
                base={base}
                locale={locale}
                t={t}
                canEdit={canEdit}
                splitting={splitting}
                tracksPaid={tracksPaid}
                onEdit={() => {
                  setEditingExpense(en.item)
                  setExpenseModalOpen(true)
                }}
                onDelete={() => setConfirmDelete(en.item)}
                onTogglePaid={(userId, paid) => handleTogglePaid(en.item.id, userId, paid)}
                onPreviewReceipts={(receipts) => setPreviewReceipts({ receipts, initialIndex: 0 })}
              />
            ) : (
              <PaymentRow
                key={'s' + en.settlement.id}
                settlement={en.settlement}
                ctx={ctx}
                base={base}
                locale={locale}
                t={t}
                personName={personName}
                canEdit={canEdit}
                onEdit={() => setEditingSettlement(en.settlement)}
                onUndo={() => handleUndoSettlement(en.settlement.id)}
              />
            ))}
          </div>
        )
      })}

      {groups.length === 0 && <p className="py-6 text-center text-caption text-m-muted">{t('costs.noMatch')}</p>}
      </section>
      )}
      {!hasLedger && splitting && summaryPane}
    </TabPanes>

      {/* Add / edit expense — the shared desktop modal (spec §3.9); not rebuilt here. */}
      {expenseModalOpen && (
        <MCostSheet
          tripId={tripId}
          base={base}
          people={tripMembers}
          me={me}
          editing={editingExpense}
          onClose={() => setExpenseModalOpen(false)}
          onSaved={() => {
            setExpenseModalOpen(false)
            planner.tripActions.loadBudgetItems(tripId)
            loadSettlement()
          }}
        />
      )}

      <AddPaymentSheet
        open={addPaymentOpen || editingSettlement != null}
        editing={editingSettlement}
        onClose={() => {
          setAddPaymentOpen(false)
          setEditingSettlement(null)
        }}
        tripId={tripId}
        base={base}
        tripCurrency={tripCurrency}
        people={tripMembers}
        me={me}
        nameOf={personName}
        toast={toast}
        t={t}
        onSaved={() => {
          setAddPaymentOpen(false)
          setEditingSettlement(null)
          loadSettlement()
        }}
      />

      <MConfirmSheet
        open={confirmDelete != null}
        onClose={() => setConfirmDelete(null)}
        title={t('costs.confirm.deleteTitle')}
        message={t((confirmDelete?.receipts || []).length > 0 ? 'costs.confirm.deleteBodyReceipts' : 'costs.confirm.deleteBody', { name: confirmDelete?.name ?? '' })}
        confirmLabel={t('common.delete')}
        cancelLabel={t('common.cancel')}
        danger
        onConfirm={() => {
          const item = confirmDelete
          setConfirmDelete(null)
          if (item) void handleDeleteExpense(item)
        }}
      />

      {previewReceipts && (
        <ReceiptPreviewModal
          receipts={previewReceipts.receipts}
          initialIndex={previewReceipts.initialIndex}
          onClose={() => setPreviewReceipts(null)}
        />
      )}
    </>
  )
}

/** Expense details, total and editing actions in one ledger row. */
function ExpenseRow({ item, ctx, base, locale, t, canEdit, splitting, tracksPaid, onEdit, onDelete, onTogglePaid, onPreviewReceipts }: {
  item: BudgetItem
  ctx: CostsCtx
  base: string
  locale: string
  t: TFn
  canEdit: boolean
  /** False with nothing to split (#2689): hide the member shares. */
  splitting: boolean
  /** A trip of one, which still marks what is to be paid (#3474). */
  tracksPaid: boolean
  onEdit: () => void
  onDelete: () => void
  onTogglePaid: (userId: number, paid: boolean) => void
  onPreviewReceipts: (receipts: BudgetItemReceipt[]) => void
}) {
  const meta = catMeta(item.category)
  const Icon = meta.Icon
  const total = baseTotal(item, ctx)
  const line = lineOf(item.total_price || 0, item, ctx, total)
  const unfinished = (splitting || tracksPaid) && isUnfinished(item, ctx)
  const members = splitting ? item.members || [] : []
  const note = readUserNote(item)

  // No swipe here: edit and delete stand beside the card already, and a swipe
  // put a second, larger pair of the same buttons next to them.
  return (
    <div className="mt-2 flex items-stretch gap-1.5">
      <div className="min-w-0 flex-1 rounded-2xl border border-[color:var(--m-rowbr)] bg-m-card px-3 py-3">
        <div className="flex items-center gap-[10px]">
          <span aria-hidden className="grid size-9 flex-none place-items-center rounded-full" style={{ background: tint(meta.color, 0.14), color: meta.color }}>
            <Icon size={16} strokeWidth={2} />
          </span>
          <div className="min-w-0 flex-1 self-start">
            <div className="flex min-w-0 items-center gap-1.5">
              <span dir="auto" className="truncate text-body font-semibold leading-6 text-m-ink">{item.name}</span>
              {(item.receipts || []).length > 0 && (
                <button
                  type="button"
                  onClick={(ev) => {
                    ev.stopPropagation()
                    onPreviewReceipts(item.receipts!)
                  }}
                  title={t('costs.viewReceipt')}
                  className="inline-flex items-center gap-1 rounded-full border border-[color:var(--m-rowbr)] bg-[color:var(--m-ic)] px-2 py-0.5 text-[0.625rem] font-semibold text-m-muted active:scale-95 transition-all"
                >
                  <Receipt size={11} className="text-m-faint" />
                  <span>{t('costs.receipts', { count: item.receipts!.length })}{item.receipts!.length > 1 ? ` (${item.receipts!.length})` : ''}</span>
                </button>
              )}
            </div>
            <div className="text-caption text-m-muted">{t(meta.labelKey)}</div>
            {line && (
              <div dir="auto" className="mt-[1px] truncate font-geist text-[0.59375rem] text-m-faint">
                {formatMoney(line.entered.amount, line.entered.currency, locale)} {'→'} {formatMoney(line.into.amount, line.into.currency, locale)}
              </div>
            )}
            {members.length > 0 && (
              <div className="mt-[5px] flex flex-wrap gap-1">
                {members.map(m => (
                  <button
                    key={m.user_id}
                    type="button"
                    disabled={!canEdit}
                    aria-pressed={Boolean(m.paid)}
                    onClick={() => onTogglePaid(m.user_id, !m.paid)}
                    className={`inline-flex items-center gap-1 rounded-full py-[2px] ps-[3px] pe-[7px] ${
                      m.paid ? 'border-2 border-[color:var(--m-st-confirmed)]' : 'border border-[color:var(--m-rowbr)] bg-[color:var(--m-ic)]'
                    }`}
                  >
                    <MemberAvatar name={m.username} avatarUrl={m.avatar_url} variant="accent" size={14} />
                    <span dir="ltr" className="font-geist text-[0.5625rem] font-bold tabular-nums text-m-ink">
                      {formatMoney(memberShareOf(item, m.user_id, ctx), base, locale)}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>
          <div className="flex-none self-start text-end">
            <span dir="ltr" className="block text-body font-semibold leading-6 tabular-nums text-m-ink">{formatMoney(total, base, locale)}</span>
            {unfinished && <span className="block text-caption text-m-muted">{t(tracksPaid ? 'costs.stillToPay' : 'costs.unfinished')}</span>}
          </div>
        </div>

        {note && <RowNote note={note} />}
      </div>

      {canEdit && (
        <div className={ROW_ACTIONS}>
          <button type="button" onClick={onEdit} aria-label={`${t('common.edit')}: ${item.name}`} className={ROW_ACTION}>
            <Pencil size={12} strokeWidth={2} />
          </button>
          <button type="button" onClick={onDelete} aria-label={`${t('common.delete')}: ${item.name}`} className={ROW_ACTION}>
            <Trash2 size={12} strokeWidth={2} />
          </button>
        </div>
      )}
    </div>
  )
}

/**
 * A row's note, folded to one line until tapped: a phone row has no width to
 * spare for it. Expenses and payments (#2340) share it.
 */
function RowNote({ note }: { note: string }) {
  const [open, setOpen] = useState(false)
  return (
    <button
      type="button"
      aria-expanded={open}
      onClick={() => setOpen(v => !v)}
      className="mt-[7px] flex w-full items-center gap-[7px] rounded-xl bg-[color:var(--m-ic)] px-[9px] py-[6px] text-start"
    >
      <span className={`min-w-0 flex-1 text-[0.6875rem] leading-[1.5] text-m-muted ${open ? 'whitespace-pre-wrap [overflow-wrap:anywhere]' : 'truncate'}`}>
        {note}
      </span>
      <ChevronDown
        size={12}
        strokeWidth={2}
        className={`flex-none text-m-faint transition-transform duration-200 ${open ? 'rotate-180' : ''}`}
        aria-hidden
      />
    </button>
  )
}

/**
 * A recorded settle-up payment mixed into the day-grouped ledger (spec 03
 * §3.7 desktop parity — see `CostsPanel.tsx`'s `SettlementRow`). Edit opens
 * `AddPaymentSheet` pre-filled; undo deletes it outright (the recorded
 * transfer is what closes the flow, so undoing it reopens the flow — same
 * as desktop's `undoSettlement`, no confirmation prompt either).
 */
function PaymentRow({ settlement, ctx, base, locale, t, personName, canEdit, onEdit, onUndo }: {
  settlement: CostsSettlement
  ctx: CostsCtx
  base: string
  locale: string
  t: TFn
  personName: (id: number) => string
  canEdit: boolean
  onEdit: () => void
  onUndo: () => void
}) {
  // At the rate it was settled at, not today's (#1445), as on the desktop ledger.
  // A transfer without a currency was entered in the display currency, not the trip's.
  const amount = paymentAmount(settlement, ctx)
  const line = paymentLineOf(settlement, ctx, amount)
  const who = flowText([personName(settlement.from_user_id), personName(settlement.to_user_id)])
  return (
    <div className="mt-2 flex items-stretch gap-1.5">
      <div className="relative min-w-0 flex-1 rounded-2xl border border-[color:var(--m-rowbr)] bg-m-card px-3 py-[12px]">
        <div className="flex items-center gap-[10px]">
          <span className="grid size-9 flex-none place-items-center rounded-full" style={{ background: 'rgba(47,163,122,.12)', color: STATUS_COLOR.confirmed }}>
            <ArrowLeftRight size={17} strokeWidth={2.2} />
          </span>
          <div className="min-w-0 flex-1 self-start">
            <div className="truncate text-body font-semibold leading-6 text-m-ink">{t('costs.payment')}</div>
            <div className="truncate font-geist text-[0.65625rem] text-m-faint">{who}</div>
            {line && (
              <div dir="auto" className="mt-[1px] truncate font-geist text-[0.59375rem] text-m-faint">
                {formatMoney(line.entered.amount, line.entered.currency, locale)} {'→'} {formatMoney(line.into.amount, line.into.currency, locale)}
              </div>
            )}
          </div>
          <span dir="ltr" className="flex-none self-start text-body font-semibold leading-6 tabular-nums text-m-ink">
            {formatMoney(amount, base, locale)}
          </span>
        </div>
        {settlement.note && <RowNote note={settlement.note} />}
      </div>

      {canEdit && (
        <div className={ROW_ACTIONS}>
          <button type="button" onClick={onEdit} aria-label={`${t('common.edit')}: ${who}`} className={ROW_ACTION}>
            <Pencil size={12} strokeWidth={2} />
          </button>
          <button type="button" onClick={onUndo} aria-label={`${t('costs.undo')}: ${who}`} className={ROW_ACTION}>
            <RotateCcw size={12} strokeWidth={2} />
          </button>
        </div>
      )}
    </div>
  )
}

/**
 * The three lines behind one traveler's final budget, then the rows they come
 * from. Figures and rows are the server's, in the display currency and netted
 * with the balances; each line is signed by what it does to the final, so the
 * column reads as a subtraction and the rows add up to the line above them.
 */
function FinalBudgetBreakdown({ row, items, ctx, base, locale, t, personName }: {
  row: BudgetParticipantFinal
  items: BudgetItem[]
  ctx: CostsCtx
  base: string
  locale: string
  t: TFn
  personName: (id: number) => string
}) {
  const signed = (v: number) => (v < 0 ? '−' : '+') + formatMoney(Math.abs(v), base, locale)
  const { fronted, moved, outstanding } = finalBudgetSources(row, items)
  const transfer = (fromId: number, toId: number) => flowText([personName(fromId), personName(toId)])
  // Beside a converted row's name, what was entered, as the list above names it (#2525).
  const nameOf = (itemId: number, name: string, shown: number) => {
    const e = items.find(i => i.id === itemId)
    const entered = e ? lineOf(paidByUser(e, row.user_id), e, ctx, shown)?.entered : null
    return entered ? `${name} (${formatMoney(entered.amount, entered.currency, locale)})` : name
  }
  const line = (key: string, label: string, value: string) => (
    <div key={key} className="flex items-baseline gap-2 py-[2px] font-geist text-[0.6875rem]">
      <span className="min-w-0 flex-1 truncate text-m-muted">{label}</span>
      <span dir="ltr" className="flex-none font-semibold tabular-nums text-m-ink">{value}</span>
    </div>
  )
  // Capped and scrollable so a long trip's list can't push the page away.
  const section = (title: string, rows: ReactNode[]) => rows.length > 0 && (
    <div className="mt-2">
      <div className="font-geist text-[0.5625rem] font-bold uppercase tracking-[.09em] text-m-faint">{title}</div>
      <div className="mt-1 max-h-[160px] overflow-y-auto">{rows}</div>
    </div>
  )
  return (
    <div className="mb-2 rounded-xl bg-[color:var(--m-ic)] px-[11px] py-[9px]">
      {line('expenses', t('costs.finalExpenses'), signed(row.expenses))}
      {line('reimbursed', t('costs.finalReimbursed'), signed(-row.reimbursed))}
      {line('pending', t('costs.finalPending'), signed(-row.pending))}
      {section(t('costs.finalExpenses'), fronted.map(r => line(`e${r.item_id}`, nameOf(r.item_id, r.name, r.amount), signed(r.amount))))}
      {section(t('costs.finalReimbursed'), moved.map(r => line(`s${r.settlement_id}`, transfer(r.from_user_id, r.to_user_id), signed(-r.amount))))}
      {section(t('costs.finalPending'), outstanding.map((r, i) => line(`f${i}`, transfer(r.from_user_id, r.to_user_id), signed(-r.amount))))}
    </div>
  )
}

