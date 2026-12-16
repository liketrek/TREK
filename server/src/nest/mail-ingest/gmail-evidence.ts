import { createHash } from 'node:crypto';
import type { HistoryPreview } from './gmail-history.store';

export const reference = (value?: string | null) => value?.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '') ?? '';
const fingerprint = (...values: unknown[]) => createHash('sha256').update(JSON.stringify(values)).digest('hex');

export function choiceKeys(preview: HistoryPreview) {
  return preview.items.map(item => fingerprint(preview.country, preview.start_date, item.type, item.reservation_time,
    item.title, item.confirmation_number, item.endpoints));
}

export function merchantKey(country: string, merchant: string) {
  return fingerprint(country, merchant.trim().toLowerCase());
}

export function evidence(preview: HistoryPreview, choices: Map<string, boolean>) {
  const { items, expenses = [], start_date, end_date } = preview;
  const keys = choiceKeys(preview);
  const timeline: { date: string; label: string; reason: string }[] = [];
  const references = items.map(item => reference(item.confirmation_number));
  const stays: { start: string; end: string }[] = [];
  const review: number[] = [];
  items.forEach((item, index) => {
    const stay = item._accommodation;
    const start = stay?.check_in?.slice(0, 10);
    const end = stay?.check_out?.slice(0, 10);
    const date = start ?? item.reservation_time?.slice(0, 10) ?? item.endpoints?.[0]?.local_date;
    const linked = references[index].length >= 4 && expenses.some(cost => reference(cost.reference) === references[index]);
    const uncertain = item.needs_review || choices.get(keys[index]) === false || /\b(cancelled|canceled|rescheduled|refunded)\b/i.test(item.title);
    const reason = uncertain ? 'uncertain' : linked ? 'linked' : item.type === 'flight' ? 'route'
      : choices.get(keys[index]) ? 'approved' : item.location || stay ? 'place' : 'likely';
    if (uncertain || reason === 'likely') review.push(index);
    if (start && end && start < end && !uncertain && end > start_date && start < end_date) stays.push({ start, end });
    const legs = item.type === 'flight' && !uncertain ? item.endpoints?.filter(point =>
      point.code && point.local_date && (point.role === 'from' || point.role === 'to')) : undefined;
    if (legs?.length) {
      for (const point of legs) timeline.push({ date: point.local_date!, label: `${point.code} / ${item.title}`,
        reason: point.role === 'from' ? 'departure' : 'arrival' });
    } else if (date) timeline.push({ date, label: [item.title, item.location || item._venue?.name].filter(Boolean).join(' / '), reason });
  });
  const gaps: { start: string; end: string }[] = [];
  let cursor = start_date;
  for (const stay of stays.sort((left, right) => left.start.localeCompare(right.start))) {
    if (cursor < stay.start) gaps.push({ start: cursor, end: stay.start });
    if (cursor < stay.end) cursor = stay.end;
  }
  if (cursor < end_date) gaps.push({ start: cursor, end: end_date });
  const nights = (start: string, end: string) => (Date.parse(end) - Date.parse(start)) / 86400000;
  const total = nights(start_date, end_date);
  const covered = total - gaps.reduce((sum, gap) => sum + nights(gap.start, gap.end), 0);
  const installments = new Map<string, { deposits: number; settlements: number; amount: number }>();
  for (const cost of expenses) {
    if (cost.kind !== 'deposit' && cost.kind !== 'settlement') continue;
    const key = reference(cost.reference);
    if (key.length < 4) continue;
    const group = `${key}:${cost.currency}`;
    const parts = installments.get(group) ?? { deposits: 0, settlements: 0, amount: 0 };
    if (cost.kind === 'deposit') parts.deposits++;
    else parts.settlements++;
    parts.amount += cost.amount;
    installments.set(group, parts);
  }
  let unmatched = 0;
  const duplicateExpenses: number[] = [];
  expenses.forEach((cost, index) => {
    const key = reference(cost.reference);
    const linked = key.length >= 4 && references.includes(key);
    if (!linked && cost.kind !== 'refund' && cost.kind !== 'fare') unmatched++;
    const parts = installments.get(`${key}:${cost.currency}`);
    const matchesTotal = (cost.kind ?? 'charge') === 'charge' && parts && parts.deposits > 0 &&
      parts.settlements === 1 && Math.abs(parts.amount - cost.amount) < 0.000001;
    const duplicate = matchesTotal || key.length >= 4 && expenses.slice(0, index).some(other => reference(other.reference) === key &&
      (other.kind ?? 'charge') === (cost.kind ?? 'charge') &&
      cost.date === other.date && (cost.currency !== other.currency || cost.amount === other.amount));
    const familiar = choices.get(merchantKey(preview.country, cost.merchant));
    if (duplicate && cost.kind !== 'refund' && cost.kind !== 'fare') duplicateExpenses.push(index);
    const reason = cost.kind && cost.kind !== 'charge' ? cost.kind : duplicate ? 'duplicate' : linked ? 'linked' : familiar ? 'familiar' : 'unmatched';
    timeline.push({ date: cost.date, label: `${cost.merchant} / ${cost.amount} ${cost.currency}`, reason });
  });
  return { review, total, covered, gaps, unmatched, duplicateExpenses, timeline: timeline.sort((left, right) => left.date.localeCompare(right.date)) };
}