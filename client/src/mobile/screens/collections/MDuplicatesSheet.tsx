import type { PlacesLibraryDuplicate } from '@trek/shared';
import { CopyCheck, Loader2, Undo2 } from 'lucide-react';
import DuplicatePairCard from '../../../components/Collections/DuplicatePairCard';
import { pairKey, type usePlaceDuplicates } from '../../../components/Collections/usePlaceDuplicates';
import type { TranslationFn } from '../../../types';
import MSheet from '../../components/MSheet';
import { FormSheetBody, FormSheetHeader, SELECT_FIELD_CLS } from '../trip/sheets/PlSheetChrome';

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
      <FormSheetHeader
        icon={CopyCheck}
        title={t('collections.duplicates.title')}
        onClose={onClose}
        closeLabel={t('common.close')}
      />
      <FormSheetBody className="space-y-3">
        <p className="m-0 text-control leading-snug text-m-muted">{t('collections.duplicates.sub')}</p>
        {d.lastMerge && (
          <button
            type="button"
            onClick={() => void d.undo()}
            disabled={d.busy === 'undo'}
            className={`${SELECT_FIELD_CLS} gap-2 py-2 text-start disabled:opacity-40`}
          >
            <Undo2 size={16} className="flex-none text-m-muted" aria-hidden />
            <span className="min-w-0 break-words">{t('collections.duplicates.undo', { name: d.lastMerge.name })}</span>
          </button>
        )}
        {d.loading && d.pairs.length === 0 ? (
          <div className="flex justify-center py-10 text-m-faint">
            <Loader2 size={20} className="animate-spin" />
          </div>
        ) : d.pairs.length === 0 ? (
          <p className="m-0 rounded-[14px] bg-m-ic p-4 text-center text-control text-m-muted">
            {t('collections.duplicates.none')}
          </p>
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
      </FormSheetBody>
    </MSheet>
  );
}
