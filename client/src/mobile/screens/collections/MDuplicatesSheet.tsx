import type { PlacesLibraryDuplicate } from '@trek/shared';
import { CopyCheck, Loader2, Undo2 } from 'lucide-react';
import DuplicatePairCard from '../../../components/Collections/DuplicatePairCard';
import { pairKey, type usePlaceDuplicates } from '../../../components/Collections/usePlaceDuplicates';
import type { TranslationFn } from '../../../types';
import MSheet from '../../components/MSheet';
import { SheetHeader } from './MCollSheetKit';

/** The phone's look at places that seem to be one place (PLC-13); the logic is the dialog's. */
export default function MDuplicatesSheet({
  open,
  d,
  onClose,
  t,
}: {
  open: boolean;
  /** The screen's duplicates, which also drive the count on its chip. */
  d: ReturnType<typeof usePlaceDuplicates>;
  onClose: () => void;
  t: TranslationFn;
}) {
  return (
    <MSheet open={open} onClose={onClose} ariaLabel={t('collections.duplicates.title')}>
      <SheetHeader
        icon={<CopyCheck size={19} strokeWidth={1.8} />}
        title={t('collections.duplicates.title')}
        onClose={onClose}
        closeLabel={t('common.close')}
      />
      <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-4 pt-3">
        <p className="m-0 mb-3 text-caption text-m-muted">{t('collections.duplicates.sub')}</p>
        {d.lastMerge && (
          <button
            type="button"
            onClick={() => void d.undo()}
            disabled={d.busy === 'undo'}
            className="mb-3 flex w-full items-center justify-center gap-2 rounded-full border border-m-rowbr bg-m-sheetop py-[9px] text-caption font-semibold text-m-ink"
          >
            <Undo2 size={14} /> {t('collections.duplicates.undo', { name: d.lastMerge.name })}
          </button>
        )}
        {d.loading && d.pairs.length === 0 ? (
          <div className="flex justify-center py-10 text-m-faint">
            <Loader2 size={20} className="animate-spin" />
          </div>
        ) : d.pairs.length === 0 ? (
          <p className="m-0 py-10 text-center text-body text-m-faint">{t('collections.duplicates.none')}</p>
        ) : (
          <div className="flex flex-col gap-2">
            {d.pairs.map((pair: PlacesLibraryDuplicate) => (
              <DuplicatePairCard
                key={pairKey(pair)}
                pair={pair}
                busy={d.busy === pairKey(pair)}
                onMerge={(leading) => void d.merge(pair, leading)}
                onDismiss={() => void d.dismiss(pair)}
                variant="sheet"
                t={t}
              />
            ))}
            {d.hasMore && (
              <p className="m-0 text-center text-caption text-m-faint">{t('collections.duplicates.more')}</p>
            )}
          </div>
        )}
      </div>
    </MSheet>
  );
}
