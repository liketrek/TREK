import type { PlacesLibraryDuplicate, PlacesLibraryDuplicateSide } from '@trek/shared';
import { Bookmark, Check, Loader2, Luggage, MapPin } from 'lucide-react';
import React from 'react';
import type { TranslationFn } from '../../types';
import { originName } from './originName';

const LOOK = {
  dialog: {
    card: 'rounded-xl border border-edge-faint bg-surface-secondary p-3',
    side: 'flex min-w-0 flex-col gap-1.5 rounded-lg bg-surface-card p-2.5',
    name: 'truncate text-body font-semibold text-content',
    sub: 'text-caption text-content-faint',
    diff: 'rounded bg-warning-soft px-1 text-content',
    chip: 'inline-flex max-w-full items-center gap-1 rounded-full border border-edge-faint px-2 py-0.5 text-caption text-content-muted',
    keep: 'inline-flex items-center justify-center gap-1.5 rounded-lg border border-edge-faint bg-surface-secondary px-2.5 py-1.5 text-caption font-semibold text-content hover:bg-surface-hover disabled:opacity-50',
    reason: 'text-caption font-semibold text-content-muted',
    note: 'text-caption text-content-faint',
    link: 'text-caption font-semibold text-content-muted hover:text-content disabled:opacity-50',
  },
  sheet: {
    card: 'rounded-[14px] bg-m-ic p-3',
    side: 'flex min-w-0 flex-col gap-2 rounded-xl border border-m-rowbr bg-m-sheetop p-2.5',
    name: 'line-clamp-2 break-words text-control font-semibold leading-tight text-m-ink',
    sub: 'text-caption text-m-muted',
    diff: 'rounded bg-warning-soft px-1 text-m-ink',
    chip: 'inline-flex max-w-full items-center gap-1 rounded-full border border-m-rowbr bg-m-ic px-2 py-0.5 text-caption text-m-muted',
    keep: 'inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl bg-m-ic px-2 py-2 text-start text-caption font-semibold leading-tight text-m-ink disabled:opacity-50',
    reason: 'text-caption font-semibold text-m-muted',
    note: 'text-caption text-m-faint',
    link: 'min-h-11 rounded-xl px-2 text-start text-control font-medium text-m-muted active:bg-m-sheetop disabled:opacity-50',
  },
} as const;

type Look = (typeof LOOK)[keyof typeof LOOK];

function Side({
  side,
  differing,
  canMerge,
  busy,
  onKeep,
  look,
  t,
}: {
  side: PlacesLibraryDuplicateSide;
  differing: readonly string[];
  canMerge: boolean;
  busy: boolean;
  onKeep: () => void;
  look: Look;
  t: TranslationFn;
}) {
  const mark = (field: string, text: React.ReactNode) =>
    differing.includes(field) ? <span className={look.diff}>{text}</span> : text;
  return (
    <div className={look.side}>
      <span dir="auto" className={look.name}>
        {mark('name', side.name)}
      </span>
      {(side.address || differing.includes('address')) && (
        <span dir="auto" className={`${look.sub} flex items-start gap-1`}>
          <MapPin size={11} className="mt-0.5 flex-none" />{' '}
          {mark('address', side.address || t('collections.duplicates.noAddress'))}
        </span>
      )}
      <span className="flex flex-wrap gap-1">
        {side.origins.map((o) => (
          <span key={o.kind === 'trip' ? `t${o.place_id}` : `l${o.collection_place_id}`} className={look.chip}>
            {o.kind === 'trip' ? (
              <Luggage size={10} className="flex-none" />
            ) : (
              <Bookmark size={10} className="flex-none" />
            )}
            <span className="truncate">{originName(o)}</span>
          </span>
        ))}
      </span>
      {canMerge && (
        <button type="button" onClick={onKeep} disabled={busy} className={`mt-auto ${look.keep}`}>
          {busy ? (
            <Loader2 size={12} className="flex-none animate-spin" aria-hidden />
          ) : (
            <Check size={12} className="flex-none" aria-hidden />
          )}
          {t('collections.duplicates.keepThis')}
        </button>
      )}
    </div>
  );
}

/**
 * One suggested pair (PLC-13): both sides with what tells them apart marked, why they
 * look alike, a "keep this one" under each side and "not the same place" below. The
 * dialog and the phone sheet show the same card in their own colours.
 */
export default function DuplicatePairCard({
  pair,
  busy,
  onMerge,
  onDismiss,
  variant,
  t,
}: {
  pair: PlacesLibraryDuplicate;
  busy: boolean;
  onMerge: (leading: 'a' | 'b') => void;
  onDismiss: () => void;
  variant: 'dialog' | 'sheet';
  t: TranslationFn;
}): React.ReactElement {
  const look = LOOK[variant];
  const reason = pair.reasons.includes('provider_id')
    ? t('collections.duplicates.sameProvider')
    : t('collections.duplicates.sameNameNearby');
  return (
    <article className={`flex flex-col gap-2.5 ${look.card}`}>
      <span className={look.reason}>{reason}</span>
      <div className="grid grid-cols-2 gap-2">
        <Side
          side={pair.a}
          differing={pair.differing}
          canMerge={pair.can_merge}
          busy={busy}
          onKeep={() => onMerge('a')}
          look={look}
          t={t}
        />
        <Side
          side={pair.b}
          differing={pair.differing}
          canMerge={pair.can_merge}
          busy={busy}
          onKeep={() => onMerge('b')}
          look={look}
          t={t}
        />
      </div>
      {!pair.can_merge && <span className={look.note}>{t('collections.duplicates.cannotMerge')}</span>}
      <button type="button" onClick={onDismiss} disabled={busy} className={`self-start ${look.link}`}>
        {t('collections.duplicates.notSame')}
      </button>
    </article>
  );
}
