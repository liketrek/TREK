import { useState } from 'react';
import {
  ArrowLeft, ArrowRight, CalendarDays, Check, CircleAlert, ClipboardCheck, FileText, Inbox,
  LoaderCircle, Mail, MountainSnow, Plane, ReceiptText, RefreshCw, Unplug, X,
} from 'lucide-react';
import { Link } from 'react-router';
import { bookingListingPhoto, type BookingImportPreviewItem } from '@trek/shared';
import { useTranslation } from '../../i18n';
import { formatBytes } from '../../utils/formatBytes';
import AIThinkingBlock from '../ui/ai-thinking-block';
import { useGmailConnection } from './useGmailConnection';
import { useTravelDiscovery } from './useTravelDiscovery';
import { GmailThumbnail, ServiceThumbnail } from './ServiceThumbnail';
import './travelDiscovery.css';

type Discovery = ReturnType<typeof useTravelDiscovery>;
type Preview = Discovery['previews'][number];
type Connection = ReturnType<typeof useGmailConnection>;
const primary = 'inline-flex min-h-11 max-w-full items-center justify-center gap-2 rounded-lg bg-accent px-5 py-2 text-body font-semibold text-accent-text enabled:hover:bg-accent-hover disabled:cursor-not-allowed disabled:bg-surface-hover disabled:text-content-secondary';

function EmailActivity({ message }: { message: Discovery['activity'][number] }) {
  const { t } = useTranslation();
  const { number, stage, subject, bookings, receipts, files } = message;
  const label = stage === 'done' && !bookings && !receipts ? 'empty' : stage;
  const Icon = stage === 'partial' || stage === 'unreadable' ? CircleAlert : stage === 'receipts' ? ReceiptText : stage === 'done' ? Check : Mail;
  return <li className="flex items-start gap-2 border-b border-edge px-3 py-2 text-caption text-content-secondary">
    <Icon size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
    <div className="min-w-0">
      <div className="flex flex-wrap gap-x-3 tabular-nums">
        <strong className="text-accent-on">#{number} {t(`mailInbox.discover.stage.${label}`)}</strong>
        {files > 0 && <span>{t('mailInbox.discover.files')} {files}</span>}
        {bookings > 0 && <span>{t('mailInbox.discover.bookingCount')} {bookings}</span>}
        {receipts > 0 && <span>{t('mailInbox.discover.receiptCount')} {receipts}</span>}
      </div>
      <p dir="auto" className="line-clamp-2 text-body text-content">{subject || t('mailInbox.discover.untitled')}</p>
    </div>
  </li>;
}

function PartialScan({ issues }: { issues: Discovery['issues'] }) {
  const { t } = useTranslation();
  const reasons = Object.keys(issues) as (keyof typeof issues)[];
  return <div role="status" className="mb-5 flex items-start gap-2 text-body text-content-secondary">
    <CircleAlert className="shrink-0" size={18} />
    {reasons.length ? <div>
      <strong className="text-content">{t('mailInbox.discover.partial')}</strong>
      <ul className="mt-1 list-disc space-y-1 ps-4">
        {reasons.map((reason) => <li key={reason}>{t(`mailInbox.discover.issue.${reason}`)}
          {['unreadable', 'bookingParse', 'receiptParse', 'budgetAccess', 'missingRate'].includes(reason) && ` (${issues[reason]})`}
        </li>)}
      </ul>
    </div> : t('mailInbox.discover.truncated')}
  </div>;
}

function MonthProgress({ state }: { state: Discovery }) {
  const { t, locale } = useTranslation();
  const last = state.periods[state.periods.length - 1];
  if (!last) return state.searched ? <p className="pt-3 text-caption text-content-secondary">{t('mailInbox.discover.legacy')}</p> : null;
  const format = new Intl.DateTimeFormat(locale, { month: 'long', year: 'numeric', timeZone: 'UTC' });
  const label = ({ month, earlier }: typeof last) => {
    const name = format.format(new Date(`${month}-01T00:00:00Z`));
    return earlier ? `${t('mailInbox.discover.before')} ${name}` : name;
  };
  if (state.scanning) {
    if (last.phase !== state.phase) return null;
    const phaseRows = state.periods.filter((row) => row.phase === last.phase);
    return <div className="mb-4 text-caption text-content-secondary">
      <div className="flex items-center gap-3" aria-live="polite" aria-atomic="true">
        <CalendarDays size={24} aria-hidden="true" className="shrink-0" />
        <div className="min-w-0 flex-1">
          <strong key={last.key} className="sync-month block text-title text-content">{label(last)}</strong>
          {t(`mailInbox.discover.period.${last.stage}`)}
          {last.stage !== 'searching' && <span> &middot; {t('mailInbox.discover.checked')} {last.checked}</span>}
        </div>
        <span className="tabular-nums" dir="ltr">{last.index} / {last.total}</span>
      </div>
      <div className="sync-months mt-3 flex gap-1" aria-hidden="true">
        {Array.from({ length: Math.min(last.total, 25) }, (_, index) => {
          const row = phaseRows.find((entry) => entry.index === index + 1);
          return <span key={index} data-stage={row?.stage} data-current={row === last} />;
        })}
      </div>
    </div>;
  }
  const limited = state.periods.some((row) => row.limited);
  return <details className="border-b border-edge" open={limited || state.interrupted}>
    <summary className="cursor-pointer py-3 text-body font-semibold">{t('mailInbox.discover.coverage')} ({state.periods.length})</summary>
    <ul className="max-h-60 overflow-y-auto overscroll-contain text-caption text-content-secondary" tabIndex={0}>
      {[...state.periods].sort((left, right) => Number(right.limited) - Number(left.limited) || left.phase.localeCompare(right.phase) || left.index - right.index).map((row) =>
        <li key={row.key} className="flex flex-wrap items-center justify-between gap-x-3 border-t border-edge py-2">
          <span><strong className="block text-body text-content">{label(row)}</strong>{t(`mailInbox.discover.${row.phase}`)}</span>
          <span className="tabular-nums">{t('mailInbox.discover.checked')} {row.checked}</span>
          {(row.limited || row.stage !== 'done') && <strong className="basis-full">{t(row.limited ? 'mailInbox.discover.limited' : 'mailInbox.discover.unfinished')}</strong>}
        </li>)}
    </ul>
  </details>;
}

function Progress({ state }: { state: Discovery }) {
  const { t, locale } = useTranslation();
  const phases = [
    { id: 'flights', label: t('mailInbox.discover.flights'), Icon: Plane },
    { id: 'dates', label: t('mailInbox.discover.dates'), Icon: CalendarDays },
    ...(state.destinations === 0 ? [] : [{ id: 'related', label: t('mailInbox.discover.related'), Icon: ReceiptText }]),
    { id: 'review', label: t('mailInbox.discover.review'), Icon: ClipboardCheck },
  ];
  const current = phases.findIndex(({ id }) => id === state.phase);
  return <section className="py-5">
    {state.scanning && <>
      <ol className="sync-track mb-4 flex items-center justify-between" aria-hidden="true">
        {phases.map(({ id, Icon }, index) => <li key={id} data-step={index < current ? 'done' : index === current ? 'active' : 'next'}>
          <span>{index < current ? <Check size={18} /> : <Icon size={18} />}</span>
        </li>)}
      </ol>
      <MonthProgress state={state} />
      <AIThinkingBlock label={phases[current].label} locale={locale}>
        {state.activity.length > 0 && <ol className="sync-activity" aria-label={t('mailInbox.discover.activity')}>
          {state.activity.slice(0, state.matches.length ? 1 : 3).map((message) => <EmailActivity key={message.number} message={message} />)}
        </ol>}
        {((!state.activity.length && !state.periods.length) || state.matches.length > 0) && <DiscoveryFeed state={state} />}
      </AIThinkingBlock>
    </>}
    <dl className="grid grid-cols-2 gap-2 border-y border-edge py-3 text-center text-caption text-content-secondary">
      <div><dt>{t('mailInbox.discover.checked')}</dt><dd className="text-title font-semibold tabular-nums text-content">{state.countReported ? state.checked.toLocaleString(locale) : '-'}</dd></div>
      <div className="border-s border-edge" aria-live="polite" aria-atomic="true"><dt>{t('mailInbox.discover.matches')}</dt><dd className="text-title font-semibold tabular-nums text-accent-on">{state.flightCount.toLocaleString(locale)}</dd></div>
    </dl>
    {state.scanning && <details className="border-b border-edge py-3 text-caption">
      <summary className="cursor-pointer font-semibold">{t('mailInbox.discover.found')} ({state.findings.length})</summary>
      <p>{t('mailInbox.discover.relevant')}: {state.activity.filter(row => row.bookings || row.receipts).length} / {state.checked}</p>
      <p>{t('costs.expenses')}: {state.activity.reduce((sum, row) => sum + row.receipts, 0)} · {t('mailInbox.discover.docs')}: {state.activity.reduce((sum, row) => sum + row.files, 0)}</p>
      <ol className="max-h-60 overflow-auto">{state.findings.map((item, index) => <li className="break-words py-1" key={index}>{item.type} / {item.title}</li>)}</ol>
    </details>}
    {!state.scanning && <MonthProgress state={state} />}
    {!state.scanning && state.activity.length > 0 && <details className="border-b border-edge">
      <summary className="cursor-pointer py-3 text-body font-semibold">{t('mailInbox.discover.activity')} ({state.activity.length})</summary>
      <ol className="max-h-72 overflow-y-auto overscroll-contain" tabIndex={0} aria-label={t('mailInbox.discover.activity')}>
        {state.activity.map((message) => <EmailActivity key={message.number} message={message} />)}
      </ol>
    </details>}
  </section>;
}

function FlightDetails({ item }: { item: BookingImportPreviewItem }) {
  const { locale } = useTranslation();
  const from = item.endpoints?.find((endpoint) => endpoint.role === 'from');
  const to = item.endpoints?.find((endpoint) => endpoint.role === 'to');
  const date = from?.local_date ?? item.reservation_time?.slice(0, 10);
  const stamp = date && new Date(`${date}T00:00:00Z`);
  return <span className="flex flex-wrap items-center gap-x-3 gap-y-1 text-caption">
    {from?.code && to?.code && <bdi dir="ltr" className="inline-flex items-center gap-1 font-semibold text-accent-on">{from.code} <ArrowRight size={13} /> {to.code}</bdi>}
    {stamp && Number.isFinite(stamp.getTime()) && <time dateTime={date} className="text-content-muted">{stamp.toLocaleDateString(locale, { dateStyle: 'medium', timeZone: 'UTC' })}</time>}
  </span>;
}

function DiscoveryFeed({ state }: { state: Discovery }) {
  const { t, locale } = useTranslation();
  if (!state.matches.length) return <div aria-hidden="true" className="sync-wait flex items-center justify-center gap-4 px-6 text-content-muted">
    <Mail size={32} strokeWidth={1.5} />
    <div className="grid w-1/2 gap-2"><span /><span className="w-3/4" /><span className="w-1/2" /></div>
  </div>;
  return <ol aria-label={t('mailInbox.discover.title')} className="sync-feed">
    {state.matches.map(({ type, item, mail, sequence }) => {
      const destination = type === 'booking' && item.endpoints?.find((endpoint) => endpoint.role === 'to')?.code;
      return <li key={sequence}><div>
        <article className="flex min-w-0 items-center gap-3 px-1 py-3 sm:gap-4 sm:px-3">
          {type === 'booking' && item.type === 'flight' ? <div className="sync-ticket text-caption font-bold" aria-hidden="true">
            <ServiceThumbnail item={item} ticket subject={mail?.subject} />
            <span className="sync-destination">{destination && /^[A-Z]{3}$/.test(destination) ? destination : <Mail size={15} />}</span>
          </div> : <ServiceThumbnail item={item} />}
          <div className="min-w-0 grow">
            {type === 'booking' ? <FlightDetails item={item} /> : <div className="flex flex-wrap gap-x-3 text-caption text-content-secondary">
              <bdi className="font-semibold text-accent-on">{item.amount.toLocaleString(locale, { style: 'currency', currency: item.currency })}</bdi>
              <time dateTime={item.date}>{new Date(item.date).toLocaleDateString(locale, { dateStyle: 'medium', timeZone: 'UTC' })}</time>
            </div>}
            <h3 dir="auto" className="my-1 line-clamp-2 text-body font-semibold">{type === 'expense' ? item.merchant : mail?.subject || item.title}</h3>
            {type === 'booking' && mail?.subject && mail.subject !== item.title && <p dir="auto" className="line-clamp-2 text-caption font-semibold text-accent-on">{item.title}</p>}
            {mail?.snippet && mail.snippet !== (type === 'booking' ? item.title : item.merchant) && mail.snippet !== mail.subject && <p dir="auto" className="line-clamp-3 text-caption text-content-secondary">{mail.snippet}</p>}
          </div>
        </article>
      </div></li>;
    })}
  </ol>;
}

function toggle(indexes: number[], index: number) {
  return indexes.includes(index) ? indexes.filter((value) => value !== index) : [...indexes, index];
}

function illustrativePhoto(item: BookingImportPreviewItem) {
  const { type, title, metadata } = item;
  if (type === 'hotel' || item._accommodation) {
    const provider = typeof metadata?.provider === 'string' ? metadata.provider : '';
    if (/\b(airbnb|vrbo|apartment|vacation rental|condo|loft)\b/i.test(`${provider} ${title}`)) return 1643383;
    if (/\b(resort|pool|villa)\b/i.test(title)) return 258154;
    return 271624;
  }
  if (type === 'restaurant') return 941861;
  if (type === 'event' || type === 'activity' || type === 'tour') {
    if (/\b(hike|hiking|trek|trekking|mountain|trail|outdoor)\b/i.test(title)) return 1271619;
    if (type === 'event' || /\b(concert|festival|gig)\b/i.test(title)) return 1190297;
    return 346885;
  }
}

function BookingPhoto({ listing, fallback }: { listing?: string; fallback: number }) {
  const illustration = `/images/sync/pexels-${fallback}.webp`;
  const [src, setSrc] = useState<string | null>(listing ?? illustration);
  if (!src) return null;
  return <span className="relative shrink-0 h-20 w-28 bg-surface-hover" aria-hidden="true">
    <img key={src} src={src} alt="" loading="lazy" decoding="async" referrerPolicy="no-referrer"
      className="absolute inset-0 size-full object-cover" onError={() => setSrc(src === illustration ? null : illustration)} />
  </span>;
}

function Suggestion({ preview, state, busy }: { preview: Preview; state: Discovery; busy: boolean }) {
  const { t, locale } = useTranslation();
  const country = new Intl.DisplayNames([locale], { type: 'region' }).of(preview.country) ?? preview.country;
  const saved = preview.existing_trip;
  const [title, setTitle] = useState(saved?.title ?? country);
  const report = preview.evidence;
  const [selected, setSelected] = useState(() => preview.items.flatMap((item, index) => item.needs_review || report?.review.includes(index) ? [] : [index]));
  const [expenses, setExpenses] = useState<number[]>([]);
  const [documents, setDocuments] = useState<number[]>([]);
  const [partial, setPartial] = useState<Awaited<ReturnType<Discovery['add']>>>();
  const locked = busy || Boolean(partial);
  const files = preview.documents ?? [];
  const eligible = (index: number, bookings = selected, costs = expenses) =>
    files[index].indexes.some((target) => bookings.includes(target)) ||
    files[index].expense_indexes.some((target) => costs.includes(target));
  const changeSelection = (bookings: number[], costs: number[]) => {
    setSelected(bookings);
    setExpenses(costs);
    setDocuments((previous) => previous.filter((index) => eligible(index, bookings, costs)));
  };
  const submit = async () => {
    const outcome = await state.add(preview, title.trim(), selected, expenses, documents.filter((index) => eligible(index)));
    if (outcome) setPartial(outcome);
  };
  const currency = preview.expenses[expenses[0]]?.currency;
  const money = (amount: number, code: string) => new Intl.NumberFormat(locale, {
    style: 'currency', currency: code, currencyDisplay: 'code',
  }).format(amount);
  const canAdd = selected.length > 0 || (saved && expenses.length > 0);
  const dateFormat = new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeZone: 'UTC' });
  const row = 'flex min-h-14 cursor-pointer items-center gap-3 py-3 text-body';
  const checkbox = 'size-5 shrink-0 accent-accent disabled:opacity-50';
  return <article className="sync-stage min-w-0 border-t border-edge pt-5">
    {saved && <p className="mb-1 text-caption font-semibold text-accent-on">{country} &middot; {saved.currency}</p>}
    <h3 className="text-title font-semibold"><bdi>{saved?.title ?? country}</bdi></h3>
    <p className="mb-4 mt-1 flex items-center gap-2 text-caption text-content-secondary"><CalendarDays size={16} />
      {dateFormat.format(new Date(preview.start_date))} / {dateFormat.format(new Date(preview.end_date))}
    </p>
    {!saved && <label className="block text-caption text-content-secondary">{t('common.name')}
      <input value={title} maxLength={120} disabled={locked} onChange={(event) => setTitle(event.target.value)} className="mt-1 min-h-11 w-full rounded-lg border border-edge bg-surface-input px-3 text-body text-content" />
    </label>}
    {report && <details className="border-b border-edge py-3 text-caption" open={report.gaps.length > 0}>
      <summary className="cursor-pointer font-semibold">{t('mailInbox.discover.timeline')} / {report.covered} / {report.total} {t('mailInbox.discover.nights')}</summary>
      <p className="py-2">{t('mailInbox.discover.docs')}: {files.length} · {t('mailInbox.discover.unmatched')}: {report.unmatched}</p>
      {report.gaps.map(gap => <p key={gap.start}>{t('mailInbox.discover.gap')}: {gap.start} &ndash; {gap.end}</p>)}
      <ol className="max-h-64 divide-y divide-edge overflow-auto">{report.timeline.map((row, index) => <li key={index} className="break-words py-2">
        <time>{row.date}</time> / {row.label}<span className="block text-content-secondary">{t(`mailInbox.discover.${row.reason}`)}</span>
      </li>)}</ol>
    </details>}
    {preview.items.length > 0 && <fieldset className="mt-5 min-w-0">
      <legend className="text-caption font-semibold text-content-muted">{t('reservations.title')} ({selected.length}/{preview.items.length})</legend>
      <div className="mt-2 grid grid-cols-1 gap-y-1.5">
        {preview.items.map((item, index) => {
          const fallback = illustrativePhoto(item);
          const listing = bookingListingPhoto(item._listing_photo);
          const venue = item._venue?.name;
          return <label key={index} className={fallback ? 'sync-booking min-w-0 cursor-pointer flex items-stretch gap-2 rounded-lg border border-edge bg-surface-card overflow-hidden' : 'col-span-full border-b border-edge py-1.5'}>
            {fallback && <BookingPhoto key={`${item.title}:${listing}:${fallback}`} listing={listing} fallback={fallback} />}
            <span className={fallback ? 'flex min-w-0 flex-1 items-start gap-2 p-2' : row}>
              <input type="checkbox" className={checkbox} checked={selected.includes(index)} disabled={locked} onChange={() => changeSelection(toggle(selected, index), expenses)} />
              <ServiceThumbnail item={item} />
              <span className="min-w-0"><bdi className={fallback ? 'text-caption font-semibold' : undefined}>{item.title}</bdi>
                {fallback && venue && venue !== item.title && <bdi className="block text-caption text-content-secondary">{venue}</bdi>}
                <FlightDetails item={item} />
                {item.confirmation_number && <bdi className="block text-caption text-content-muted">{item.confirmation_number}</bdi>}
                {item.needs_review && <span className="block text-caption font-semibold text-content-secondary">{t('reservations.needsReview')}</span>}
              </span>
            </span>
          </label>;
        })}
      </div>
    </fieldset>}
    {preview.expenses.length > 0 && <fieldset className="mt-4 min-w-0 divide-y divide-edge">
      <legend className="text-caption font-semibold text-content-muted">{t('costs.expenses')} ({expenses.length}/{preview.expenses.length})</legend>
      {!saved && preview.expenses.some((expense) => expense.currency !== preview.expenses[0].currency) && <p className="py-2 text-caption text-content-secondary">{t('mailInbox.discover.currency')}</p>}
      {preview.expenses.map((expense, index) => {
        const foreign = saved && saved.currency !== expense.currency;
        const rate = foreign ? saved.rates[expense.currency] : 1;
        const disabled = expense.kind === 'refund' || expense.kind === 'fare' || (saved ? !rate : Boolean(currency && currency !== expense.currency));
        return <label key={index} className={row}>
          <input type="checkbox" className={checkbox} checked={expenses.includes(index)} disabled={locked || disabled} onChange={() => changeSelection(selected, toggle(expenses, index))} />
          <ServiceThumbnail item={expense} />
          <span className="min-w-0 grow">
            <span className="flex flex-wrap items-baseline justify-between gap-x-3">
              <bdi>{expense.merchant}</bdi><bdi className="text-caption font-semibold tabular-nums">{money(expense.amount, expense.currency)}</bdi>
            </span>
            {report?.duplicateExpenses?.includes(index) && <span className="block text-caption font-semibold text-content-secondary">{t('mailInbox.discover.duplicate')}</span>}
            <span className="flex flex-wrap justify-between gap-x-2 text-caption text-content-muted">
              {expense.kind && expense.kind !== 'charge' && <span>{t(`mailInbox.discover.${expense.kind}`)}</span>}
              <span>{dateFormat.format(new Date(expense.date))} <bdi>{expense.reference}</bdi></span>
              {foreign && rate > 0 && <bdi className="tabular-nums">{money(expense.amount / rate, saved.currency)}</bdi>}
            </span>
            {foreign && rate > 0 && <span className="block text-caption text-content-secondary">{t('costs.liveRate')} &middot; <bdi dir="ltr">1 {saved.currency} = {rate.toLocaleString(locale, { maximumSignificantDigits: 10 })} {expense.currency}</bdi></span>}
          </span>
        </label>;
      })}
    </fieldset>}
    {files.length > 0 && <fieldset className="mt-4 min-w-0 divide-y divide-edge">
      <legend className="text-caption font-semibold text-content-muted">{t('files.title')} ({documents.length}/{files.length})</legend>
      <p className="py-2 text-caption text-content-secondary">{t('mailInbox.discover.filePrivacy')}</p>
      {files.map((file, index) => {
        const available = eligible(index);
        const targets = [
          ...file.indexes.map((target) => preview.items[target]?.title),
          ...file.expense_indexes.map((target) => preview.expenses[target]?.merchant),
        ].filter(Boolean);
        return <label key={index} className={`${row} has-[:disabled]:cursor-default`}>
          <input type="checkbox" className={checkbox} checked={documents.includes(index)} disabled={locked || !available}
            onChange={() => setDocuments((previous) => toggle(previous, index))} />
          <FileText size={20} className="shrink-0 text-content-muted" aria-hidden="true" />
          <span className="min-w-0 grow [overflow-wrap:anywhere]">
            <bdi className={available ? 'font-semibold' : 'text-content-muted'}>{file.file_name}</bdi>
            <bdi className="block text-caption text-content-secondary">{targets.join(' \u00b7 ')}</bdi>
          </span>
          <bdi className="shrink-0 text-caption tabular-nums text-content-muted">{formatBytes(file.size)}</bdi>
        </label>;
      })}
    </fieldset>}
    {partial ? <div className="mt-3 border-t border-edge pt-3">
      <p role="alert" className="flex items-start gap-2 text-body"><CircleAlert size={18} className="shrink-0" />
        <span>{t('mailInbox.discover.fileFailure')}: {partial.failed.toLocaleString(locale)}</span>
      </p>
      <Link to={`/trips/${partial.tripId}`} className={`${primary} mt-3 w-full`}>{t('tours.stats.openTrip')}<ArrowRight size={18} className="rtl:rotate-180" /></Link>
    </div> : <button type="button" className={`${primary} mt-3 w-full`} disabled={busy || !title.trim() || !canAdd} onClick={() => void submit()}>
      {state.adding === preview.preview_id ? <LoaderCircle className="motion-safe:animate-spin" size={18} /> : <Check size={18} />}
      {state.adding === preview.preview_id ? t('common.loading') : saved ? t('tripLists.add') : t('mailInbox.action.add')}
    </button>}
  </article>;
}

function SyncSession({ connection }: { connection: Connection }) {
  const { t } = useTranslation();
  const state = useTravelDiscovery(t('mailInbox.actionError'), connection.status?.connected ? connection.status.discovery_id : undefined);
  const last = state.periods[state.periods.length - 1];
  const { status, busy, error, act } = connection;
  const locked = busy || state.scanning || state.adding !== null;
  const disconnect = t('settings.plugins.oauth.disconnect');
  return <>
    <div className="flex flex-wrap items-center gap-3 border-y border-edge py-4">
      <div className="flex min-w-0 flex-1 basis-44 items-center gap-3">
        <GmailThumbnail />
        <div className="min-w-0 text-caption text-content-secondary">
          <div className="flex flex-wrap items-center gap-x-2"><strong className="text-body text-content">Gmail</strong>
            {status && t(status.connected ? 'settings.plugins.oauth.connected' : 'settings.plugins.oauth.notConnected')}
          </div>
          {status?.email && <bdi>{status.email}</bdi>}
        </div>
      </div>
      {status?.connected && <button type="button" className="grid size-11 place-items-center rounded-lg text-content-muted hover:bg-surface-hover disabled:opacity-50" disabled={locked} aria-label={disconnect} title={disconnect} onClick={() => void act('disconnect')}><Unplug size={18} /></button>}
      {busy || (!status && !error) ? <span role="status" className="text-caption">{t('common.loading')}</span>
        : !status ? <button type="button" className={primary} onClick={() => window.location.reload()}><RefreshCw size={17} />{t('settings.pluginActivity.refresh')}</button>
        : !status.connected ? <button type="button" className={primary} disabled={!status.configured} onClick={() => void act('connect')}><Mail size={18} />{t('settings.plugins.oauth.connect')}</button>
        : state.scanning ? <button type="button" className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border border-edge px-4 py-2 text-body font-semibold hover:bg-surface-hover" onClick={state.cancel}><X size={17} />{t('common.cancel')}</button>
        : <button type="button" className={primary} disabled={locked || !status.configured} onClick={() => void state.search()}><RefreshCw size={17} />{t('mailInbox.discover.search')}</button>}
    </div>
    {(state.error || error || status?.error || (status && !status.configured)) && <p role="alert" className="my-4 flex items-start gap-2 text-body"><CircleAlert size={18} className="shrink-0" /><span>
      {state.interrupted && <strong className="block">{t('mailInbox.discover.interrupted')} &middot; {t(`mailInbox.discover.${state.phase}`)}
        {last?.phase === state.phase && ` (${last.earlier ? `${t('mailInbox.discover.before')} ` : ''}${last.month})`}</strong>}
      {state.error || t('mailInbox.actionError')}</span></p>}
    {status?.connected && !locked && <details className="py-2 text-caption">
      <summary className="cursor-pointer">{t('mailInbox.discover.advanced')}</summary>
      {(['gaps', 'full', 'background'] as const).map(mode => <button key={mode} type="button" className="flex min-h-11 items-center gap-2" onClick={() => void state.search(undefined, mode)}><RefreshCw size={16} />{t(`mailInbox.discover.${mode}`)}</button>)}
    </details>}
    {(state.scanning || state.searched || state.interrupted) && <Progress state={state} />}
    {state.searched && state.truncated && <PartialScan issues={state.issues} />}
    {state.searched && !state.previews.length && <p role="status" className="flex items-center gap-3 py-3 text-body text-content-secondary"><Inbox size={22} className="shrink-0" />
      {state.countReported && !state.checked ? t('mailInbox.discover.noMail') : state.truncated ? t('mailInbox.discover.noSuggestions') : t('mailInbox.discover.empty')}</p>}
    {state.destinations === 0 && <p className="text-body text-content-secondary">{t('mailInbox.discover.noDestination')}</p>}
    {state.searched && state.previews.length > 0 && <section>
      <h2 className="mb-4 text-body font-semibold" aria-live="polite">{t('notif.action.review')} ({state.previews.length})</h2>
      <div className="grid gap-5">{state.previews.map((preview) => <Suggestion key={preview.preview_id} preview={preview} busy={locked} state={state} />)}</div>
    </section>}
  </>;
}

export default function TravelDiscovery() {
  const { t } = useTranslation();
  const connection = useGmailConnection();
  return <main className="travel-sync mx-auto min-h-screen w-full max-w-2xl px-4 pb-16 pt-4 text-content sm:px-8 sm:pt-8">
    <Link to="/dashboard" className="inline-flex min-h-11 items-center gap-2 text-caption text-content-secondary"><ArrowLeft size={18} className="rtl:rotate-180" />{t('nav.myTrips')}</Link>
    <header className="flex items-center justify-between gap-4 pb-5 pt-2">
      <h1 className="text-title font-bold">{t('mailInbox.discover.title')}</h1>
      <div aria-hidden="true" className="sync-postmark"><Plane size={23} /><MountainSnow size={42} strokeWidth={1.3} /></div>
    </header>
    <SyncSession key={connection.status?.connected ? connection.status.email || 'connected' : 'offline'} connection={connection} />
  </main>;
}