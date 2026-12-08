import { stripMarkdown } from '@trek/shared'
import { useCallback, useEffect, useState } from 'react'
import { BarChart3, Check, Clock, ListPlus, Lock, MoreHorizontal, Trash2, X } from 'lucide-react'
import Markdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import remarkBreaks from 'remark-breaks'
import { sanitizedMarkdownPlugins, sanitizedMarkdownComponents } from '../../../../components/shared/markdownSanitize'
import MContextMenu from '../../../components/MContextMenu'
import MIconBtn from '../../../components/MIconBtn'
import MDancingTrek from '../../../components/MDancingTrek'
import { useCollabPolls } from '../../../../components/Collab/useCollabPolls'
import { useAuthStore } from '../../../../store/authStore'
import MToggle from '../../../components/MToggle'
import CustomTimePicker from '../../../../components/shared/CustomTimePicker'
import { localIsoDate } from '../../../../utils/localDate'
import MSheet from '../../../components/MSheet'
import { AddFieldButton, FIELD_AREA_CLS, FORM_LABEL_CLS, FormSheetBody, FormSheetFooter, FormSheetHeader, FormSheetSection, SheetDateField } from '../sheets/PlSheetChrome'
import MConfirmSheet from '../../settings/MConfirmSheet'
import type { TripPlanner } from '../MTripShell'
import { PrimaryPill } from '../MTripShellParts'
import { CardGrid, SectionHeader, TabScroller } from './tabChrome'
import {
  formatPollCountdown,
  hasUserVoted,
  isPollActive,
  pollMaxVoteCount,
  splitPolls,
  totalPollVotes,
  type CollabPollData,
} from '../../../../components/Collab/collabModel'

interface MCollabPollsProps {
  planner: TripPlanner
}

interface PollFormSubmitData {
  question: string
  options: string[]
  multipleChoice: boolean
  deadline: string | null
}

/**
 * Trip-tab Collab / Polls. The list, its WebSocket listener and the poll
 * actions come from useCollabPolls, the hook the desktop panel reads too
 * (10-tab-databindings.md §8.5). The demo only has a placeholder,
 * so question/options/results/deadline/close/delete below is a new design in
 * the established mobile visual language, not a port of desktop markup.
 */
export default function MCollabPolls({ planner }: MCollabPollsProps) {
  const { t, tripId, toast } = planner
  const { user } = useAuthStore()
  const canEdit = planner.can('collab_edit', planner.trip)
  const currentUserId = user?.id ?? null

  const { polls, loading, createPoll, votePoll: handleVote, closePoll: handleClosePoll, deletePoll: handleDelete } =
    useCollabPolls({
      tripId,
      t,
      toast,
      replaceClosedPoll: true,
      matchVoteByPollId: true,
      tickOnlyWhileActive: true,
    })
  const [showForm, setShowForm] = useState(false)
  const [menuPollId, setMenuPollId] = useState<number | null>(null)
  const [pendingDeleteId, setPendingDeleteId] = useState<number | null>(null)
  const [collapsedClosed, setCollapsedClosed] = useState(false)

  const handleCreate = useCallback((data: PollFormSubmitData) => createPoll({
    question: data.question,
    options: data.options,
    // Server reads `data.multiple || data.multiple_choice`
    // (nest/collab/collab.service.ts), so both are sent and either shape lands.
    multiple: data.multipleChoice,
    multiple_choice: data.multipleChoice,
    deadline: data.deadline || undefined,
  }), [createPoll])

  if (loading) {
    return (
      <TabScroller>
        <div className="flex flex-col items-center px-8 pt-16 text-center">
          <MDancingTrek size={84} className="mb-1" />
          <p className="font-geist text-[0.8125rem] font-medium text-m-muted">{t('common.loading')}</p>
        </div>
      </TabScroller>
    )
  }

  const { active, closed } = splitPolls(polls)
  const menuPoll = polls.find(poll => poll.id === menuPollId)
  const add = canEdit && <PrimaryPill label={t('collab.polls.new')} onClick={() => setShowForm(true)} />

  return (
    <TabScroller wide="full">
      {polls.length > 0 && add && <div className="mb-3 flex justify-end">{add}</div>}

      {polls.length === 0 ? (
        <div className="flex min-h-full flex-1 flex-col items-center justify-center px-8 py-10 text-center">
          <MDancingTrek scene="polls" className="mb-2" />
          <p className="text-body font-medium text-m-muted">{t('collab.polls.empty')}</p>
          {add && <div className="mt-4 max-w-full">{add}</div>}
        </div>
      ) : (
        <>
          <CardGrid>
          {active.map(poll => (
            <PollCardRow
              key={poll.id}
              poll={poll}
              canEdit={canEdit}
              currentUserId={currentUserId}
              t={t}
              onVote={handleVote}
              onOpenMenu={() => setMenuPollId(poll.id)}
            />
          ))}
          </CardGrid>

          {closed.length > 0 && (
            <div>
              {active.length > 0 && (
                <SectionHeader
                  label={t('collab.polls.closedSection')}
                  count={closed.length}
                  open={!collapsedClosed}
                  onToggle={() => setCollapsedClosed(v => !v)}
                />
              )}
              {!collapsedClosed && (
                <CardGrid>
                {closed.map(poll => (
                <PollCardRow
                  key={poll.id}
                  poll={poll}
                  canEdit={canEdit}
                  currentUserId={currentUserId}
                  t={t}
                  onVote={handleVote}
                  onOpenMenu={() => setMenuPollId(poll.id)}
                />
                ))}
                </CardGrid>
              )}
            </div>
          )}
        </>
      )}

      <PollFormSheet open={showForm} onClose={() => setShowForm(false)} onSubmit={handleCreate} t={t} />

      {canEdit && menuPoll && (
        <MContextMenu
          open title={stripMarkdown(menuPoll.question)} icon={BarChart3} onClose={() => setMenuPollId(null)}
          actions={[
            ...(isPollActive(menuPoll) ? [{
              key: 'close', label: t('collab.polls.close'), icon: <Lock size={16} />,
              onClick: () => { void handleClosePoll(menuPoll.id) },
            }] : []),
            { key: 'delete', label: t('collab.polls.delete'), icon: <Trash2 size={16} />, onClick: () => setPendingDeleteId(menuPoll.id) },
          ]}
        />
      )}

      <MConfirmSheet
        open={pendingDeleteId !== null}
        onClose={() => setPendingDeleteId(null)}
        title={t('collab.polls.confirmDeleteTitle')}
        message={t('collab.polls.confirmDeleteBody')}
        confirmLabel={t('common.delete')}
        cancelLabel={t('common.cancel')}
        danger
        onConfirm={() => {
          if (pendingDeleteId !== null) handleDelete(pendingDeleteId)
          setPendingDeleteId(null)
        }}
      />
    </TabScroller>
  )
}

/* ------------------------------------------------------------------ */

function PollCardRow({ poll, canEdit, currentUserId, t, onVote, onOpenMenu }: {
  poll: CollabPollData
  canEdit: boolean
  currentUserId: number | null
  t: TripPlanner['t']
  onVote: (pollId: number, optionIndex: number) => void
  onOpenMenu: () => void
}) {
  const total = totalPollVotes(poll)
  const closed = !isPollActive(poll)
  const countdown = closed ? null : formatPollCountdown(poll.deadline, t)
  const voted = currentUserId != null && hasUserVoted(poll, currentUserId)
  const maxCount = pollMaxVoteCount(poll)

  return (
    <div className="mt-2 overflow-hidden rounded-[16px] border border-m-rowbr bg-m-sheetop">
      <div className="flex items-start gap-2 px-3 py-[10px]" style={closed ? { background: 'var(--m-card)' } : undefined}>
        <div className="min-w-0 flex-1">
          {/* Question is cross-user markdown (#2177): sanitized, raw HTML stays
              inert, links open in a new tab with rel protection (#1629).
              Heading/list sizes are em-based so they follow the text scale. */}
          <div className="break-words text-body font-semibold leading-snug text-m-ink [&_a]:underline [&_h1]:mb-1 [&_h1]:text-[1.35em] [&_h1]:leading-[1.2] [&_h2]:mb-1 [&_h2]:text-[1.2em] [&_h2]:leading-[1.25] [&_h3]:mb-1 [&_h3]:text-[1.1em] [&_h3]:leading-[1.3] [&_ol]:list-decimal [&_ol]:ps-4 [&_p]:mb-1 [&_ul]:list-disc [&_ul]:ps-4">
            <Markdown remarkPlugins={[remarkGfm, remarkBreaks]} rehypePlugins={sanitizedMarkdownPlugins} components={sanitizedMarkdownComponents}>
              {poll.question}
            </Markdown>
          </div>
          <div className="mt-[5px] flex flex-wrap items-center gap-[6px]">
            {closed ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-[color:var(--m-ic)] px-2 py-[2px] font-geist text-[0.5625rem] font-bold uppercase tracking-[.02em] text-m-faint">
                <Lock size={9} strokeWidth={2.4} /> {t('collab.polls.closed')}
              </span>
            ) : countdown ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-[rgba(232,161,58,.16)] px-2 py-[2px] font-geist text-[0.5625rem] font-bold uppercase tracking-[.02em] text-[color:var(--m-st-pending)]">
                <Clock size={9} strokeWidth={2.4} /> {countdown}
              </span>
            ) : null}
            {poll.multiple_choice && (
              <span className="rounded-full bg-[color:var(--m-ic)] px-2 py-[2px] font-geist text-[0.5625rem] font-bold uppercase tracking-[.02em] text-m-faint">
                {t('collab.polls.multiChoice')}
              </span>
            )}
            <span className="font-geist text-[0.625rem] text-m-faint">
              {t('collab.polls.votes', { n: total })}
            </span>
          </div>
        </div>
        {canEdit && (
          <MIconBtn variant="neutral" size={40} ariaLabel={`${t('files.menu')} (${stripMarkdown(poll.question)})`}
            ariaHaspopup="dialog" onClick={onOpenMenu}>
            <MoreHorizontal size={19} aria-hidden />
          </MIconBtn>
        )}
      </div>

      <div className="flex flex-col gap-[6px] px-3 pb-3 pt-[2px]">
        {poll.options.map((opt, idx) => {
          const count = opt.voters?.length || 0
          const pct = total > 0 ? Math.round((count / total) * 100) : 0
          const myVote = currentUserId != null && (opt.voters || []).some(v => String(v.user_id) === String(currentUserId))
          const isWinner = closed && count > 0 && count === maxCount
          // The share is a fill that differs from both the row's empty rest and the
          // card around it. At 6% ink it matched the card, so an option at 67% read
          // as a short white block at its end, the rest of the row.
          const fillTint = myVote
            ? 'color-mix(in srgb, var(--m-act) 20%, transparent)'
            : isWinner
              ? 'color-mix(in srgb, var(--m-st-confirmed) 22%, transparent)'
              : 'color-mix(in srgb, var(--m-ink) 13%, transparent)'

          return (
            <button
              key={idx}
              type="button"
              disabled={closed || !canEdit}
              aria-pressed={myVote}
              onClick={() => onVote(poll.id, idx)}
              className="relative flex min-h-11 items-start gap-2 overflow-hidden rounded-xl border border-m-rowbr bg-m-ic px-[12px] py-[10px] text-start disabled:cursor-default"
            >
              <span className="absolute inset-y-0 start-0" style={{ width: `${pct}%`, background: fillTint }} />
              <span
                className={`relative flex h-5 w-5 flex-none items-center justify-center border-2 ${
                  poll.multiple_choice ? 'rounded-[6px]' : 'rounded-full'
                }`}
                style={{ borderColor: myVote ? 'var(--m-act)' : 'var(--m-checkbr)', background: myVote ? 'var(--m-act)' : 'transparent' }}
              >
                {myVote && <Check size={11} strokeWidth={3} className="text-m-actfg" />}
              </span>
              {/* No truncate: long or multiline options wrap fully (#2177) */}
              <span className={`relative min-w-0 flex-1 whitespace-pre-wrap break-words text-[0.8125rem] [overflow-wrap:anywhere] ${myVote || isWinner ? 'font-bold' : 'font-medium'} text-m-ink`}>
                <bdi>{opt.text}</bdi>
              </span>
              {(voted || closed) && count > 0 && (
                <span className="relative flex flex-none [&>*+*]:-ms-1">
                  {(opt.voters || []).slice(0, 3).map(v => (
                    <span
                      key={v.user_id}
                      className="flex h-[18px] w-[18px] items-center justify-center overflow-hidden rounded-full border-2 border-[color:var(--m-ic)] bg-[color:var(--m-card)] font-geist text-[0.5rem] font-bold text-m-muted"
                    >
                      {v.avatar_url ? (
                        <img src={v.avatar_url} alt="" className="h-full w-full object-cover" />
                      ) : (
                        (v.username || '?')[0]?.toUpperCase() || '?'
                      )}
                    </span>
                  ))}
                </span>
              )}
              {(voted || closed) && (
                <span className="relative flex-none font-geist text-[0.75rem] font-bold text-m-muted">{pct}%</span>
              )}
            </button>
          )
        })}
      </div>
    </div>
  )
}

const BARE_DAY = /^(\d{4})-(\d{2})-(\d{2})$/

/**
 * The instant a deadline from the picker stands for. With its time cleared the picker
 * hands back the day alone, and `new Date('2030-08-01')` reads that as UTC midnight,
 * hours off the reader's own day; a day without a time runs to its end on their clock.
 */
function deadlineInstant(value: string): string | null {
  const day = BARE_DAY.exec(value)
  const date = day ? new Date(Number(day[1]), Number(day[2]) - 1, Number(day[3]), 23, 59) : new Date(value)
  return Number.isNaN(date.getTime()) ? null : date.toISOString()
}

function PollFormSheet({ open, onClose, onSubmit, t }: {
  open: boolean
  onClose: () => void
  onSubmit: (data: PollFormSubmitData) => Promise<void>
  t: TripPlanner['t']
}) {
  const [question, setQuestion] = useState('')
  const [options, setOptions] = useState(['', ''])
  const [multipleChoice, setMultipleChoice] = useState(false)
  const [deadline, setDeadline] = useState('')
  const [submitting, setSubmitting] = useState(false)

  useEffect(() => {
    if (!open) return
    setQuestion('')
    setOptions(['', ''])
    setMultipleChoice(false)
    setDeadline('')
  }, [open])

  const trimmedOptions = options.map(o => o.trim()).filter(Boolean)
  // A time the picker could not read yet keeps Create off instead of failing without a word.
  const deadlineAt = deadline ? deadlineInstant(deadline) : null
  const canSubmit = question.trim().length > 0 && trimmedOptions.length >= 2 && !submitting && (!deadline || deadlineAt != null)
  const [deadlineDate = '', deadlineTime = ''] = deadline.split('T')

  const handleSubmit = async () => {
    if (!canSubmit) return
    setSubmitting(true)
    try {
      await onSubmit({
        question: question.trim(),
        options: trimmedOptions,
        multipleChoice,
        deadline: deadlineAt,
      })
      onClose()
    } catch {
      // onSubmit already surfaced a toast
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <MSheet open={open} onClose={onClose} form ariaLabel={t('collab.polls.new')}>
      <FormSheetHeader icon={BarChart3} title={t('collab.polls.new')} onClose={onClose} closeLabel={t('common.close')} />

      <FormSheetBody className="space-y-4">
        <FormSheetSection>
          <label className="grid gap-1.5">
            <span className={FORM_LABEL_CLS}>{t('collab.polls.question')} *</span>
            <textarea
              rows={2}
              dir="auto"
              value={question}
              onChange={e => setQuestion(e.target.value)}
              maxLength={300}
              aria-required="true"
              placeholder={t('collab.polls.questionPlaceholder')}
              className={FIELD_AREA_CLS}
            />
          </label>
          <p className="mt-1.5 text-caption text-m-muted">{t('collab.polls.markdownHint')}</p>
        </FormSheetSection>

        <FormSheetSection title={t('collab.polls.options')}>
          <div className="grid gap-1.5">
            {options.map((opt, i) => (
              <div key={i} className="flex items-center gap-1.5">
                <textarea
                  rows={1}
                  dir="auto"
                  value={opt}
                  onChange={e => setOptions(prev => prev.map((o, j) => (j === i ? e.target.value : o)))}
                  aria-label={t('collab.polls.optionPlaceholder', { n: i + 1 })}
                  placeholder={t('collab.polls.optionPlaceholder', { n: i + 1 })}
                  maxLength={200}
                  className={`${FIELD_AREA_CLS} min-h-11 max-h-32 [field-sizing:content]`}
                />
                {options.length > 2 && (
                  <MIconBtn variant="neutral" size={44} onClick={() => setOptions(prev => prev.filter((_, j) => j !== i))}
                    ariaLabel={`${t('common.delete')} ${t('collab.polls.optionPlaceholder', { n: i + 1 })}`} className="!bg-m-sheetop">
                    <X size={16} aria-hidden />
                  </MIconBtn>
                )}
              </div>
            ))}
            <AddFieldButton icon={ListPlus} label={t('collab.polls.addOption').replace(/^\+\s*/, '')}
              onClick={() => setOptions(prev => [...prev, ''])} />
            <div className="mt-1 flex min-h-11 items-center gap-3 border-t border-m-rowbr pt-2">
              <span className={`min-w-0 flex-1 ${FORM_LABEL_CLS}`}>{t('collab.polls.multiChoice')}</span>
              <MToggle checked={multipleChoice} onChange={setMultipleChoice} ariaLabel={t('collab.polls.multiChoice')} />
            </div>
          </div>
        </FormSheetSection>

        <FormSheetSection title={t('collab.polls.deadline')}>
          <div className="grid grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)] items-center gap-2">
            <SheetDateField value={deadlineDate} min={localIsoDate()} ariaLabel={t('collab.polls.deadline')} clearLabel={t('collab.polls.clearDeadline')}
              onChange={date => setDeadline(date ? `${date}T${deadlineTime || '12:00'}` : '')} />
            <CustomTimePicker value={deadlineTime}
              onChange={time => setDeadline(time ? `${deadlineDate || localIsoDate()}T${time}` : deadlineDate || localIsoDate())} />
          </div>
        </FormSheetSection>
      </FormSheetBody>

      <FormSheetFooter
        onCancel={onClose}
        cancelLabel={t('common.cancel')}
        onSubmit={handleSubmit}
        submitLabel={t('collab.polls.create')}
        submitDisabled={!canSubmit}
      />
    </MSheet>
  )
}
