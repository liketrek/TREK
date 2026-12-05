import type { PlacesLibraryDuplicate } from '@trek/shared';
import { CopyCheck, Loader2, Undo2 } from 'lucide-react';
import React, { useId } from 'react';
import type { TranslationFn } from '../../types';
import {
  DialogButton,
  DialogFooter,
  DialogHeader,
  DialogShell,
  DialogTile,
  FooterSpacer,
  NEUTRAL_TINT,
} from '../shared/DialogShell';
import DuplicatePairCard from './DuplicatePairCard';
import { pairKey } from './usePlaceDuplicates';

interface DuplicatesDialogProps {
  pairs: PlacesLibraryDuplicate[];
  hasMore: boolean;
  loading: boolean;
  busy: string | null;
  lastMerge: { id: number; name: string } | null;
  onMerge: (pair: PlacesLibraryDuplicate, leading: 'a' | 'b') => void;
  onDismiss: (pair: PlacesLibraryDuplicate) => void;
  onUndo: () => void;
  onClose: () => void;
  t: TranslationFn;
}

/** The places that look like one another (PLC-13), to merge or to set apart for good. */
export default function DuplicatesDialog({
  pairs,
  hasMore,
  loading,
  busy,
  lastMerge,
  onMerge,
  onDismiss,
  onUndo,
  onClose,
  t,
}: DuplicatesDialogProps): React.ReactElement {
  const labelId = useId();
  return (
    <DialogShell
      onClose={onClose}
      labelledBy={labelId}
      width="detail"
      header={
        <DialogHeader
          tile={
            <DialogTile>
              <CopyCheck size={20} strokeWidth={1.9} className="text-content-muted" />
            </DialogTile>
          }
          tint={NEUTRAL_TINT}
          labelId={labelId}
          onClose={onClose}
          title={t('collections.duplicates.title')}
        />
      }
      footer={
        <DialogFooter>
          {lastMerge && (
            <DialogButton onClick={onUndo} disabled={busy === 'undo'} icon={<Undo2 size={14} />}>
              {t('collections.duplicates.undo', { name: lastMerge.name })}
            </DialogButton>
          )}
          <FooterSpacer />
          <DialogButton onClick={onClose}>{t('common.close')}</DialogButton>
        </DialogFooter>
      }
    >
      {loading && pairs.length === 0 ? (
        <div className="flex justify-center py-10 text-content-faint">
          <Loader2 size={20} className="animate-spin" />
        </div>
      ) : pairs.length === 0 ? (
        <p className="m-0 rounded-xl bg-surface-secondary px-4 py-8 text-center text-body text-content-faint">
          {t('collections.duplicates.none')}
        </p>
      ) : (
        <div className="flex flex-col gap-2.5">
          <p className="m-0 text-caption leading-normal text-content-muted">{t('collections.duplicates.sub')}</p>
          {pairs.map((pair) => (
            <DuplicatePairCard
              key={pairKey(pair)}
              pair={pair}
              busy={busy === pairKey(pair)}
              onMerge={(leading) => onMerge(pair, leading)}
              onDismiss={() => onDismiss(pair)}
              variant="dialog"
              t={t}
            />
          ))}
          {hasMore && (
            <p className="m-0 text-center text-caption text-content-faint">{t('collections.duplicates.more')}</p>
          )}
        </div>
      )}
    </DialogShell>
  );
}
