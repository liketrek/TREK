import { ArrowRight, Loader2, MapPin, MapPinCheck, MapPinOff, Search } from 'lucide-react';
import { useLocationSearch } from '../../../components/shared/useLocationSearch';
import type { MapMatch } from '../../../repo/mapMatchRepo';
import type { TranslationFn } from '../../../types';
import { AMOUNT_FIELD_CLS } from '../trip/sheets/PlSheetChrome';

interface MCollLocationSearchProps {
  picked: boolean;
  onPick: (spot: MapMatch) => void;
  t: TranslationFn;
}

/**
 * The phone twin of the "find the position" row (#2837). The edit sheet has no
 * coordinate fields, so before this a saved place without a position could not get
 * one on the phone at all. Only a picked hit is sent with the save.
 */
export default function MCollLocationSearch({ picked, onPick, t }: MCollLocationSearchProps) {
  const { query, setQuery, results, searching, noResults, search, pick } = useLocationSearch(onPick);
  return (
    <>
      {!picked && (
        <p className="mb-2 flex items-start gap-1.5 text-caption text-m-muted">
          <MapPinOff size={13} strokeWidth={2} aria-hidden="true" className="mt-px flex-none text-warning" />
          {t('collections.findPositionHint')}
        </p>
      )}
      {picked && (
        <p className="mb-2 flex items-start gap-1.5 text-caption text-m-muted" role="status">
          <MapPinCheck size={13} strokeWidth={2} aria-hidden="true" className="mt-px flex-none text-success" />
          {t('collections.findPositionPicked')}
        </p>
      )}
      <form
        role="search"
        className={`${AMOUNT_FIELD_CLS} pe-1`}
        onSubmit={(e) => {
          e.preventDefault();
          void search();
        }}
      >
        <Search size={15} strokeWidth={2} className="flex-none text-m-muted" aria-hidden />
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={t('collections.findPositionPlaceholder')}
          aria-label={t('collections.findPosition')}
          enterKeyHint="search"
          className="min-w-0 flex-1 bg-transparent py-2 outline-none placeholder:text-m-muted"
        />
        <button
          type="submit"
          disabled={!query.trim() || searching}
          aria-label={t('common.search')}
          className="grid size-9 flex-none place-items-center rounded-lg bg-m-ic text-m-ink disabled:opacity-40"
        >
          {searching ? (
            <Loader2 size={16} className="animate-spin" aria-hidden />
          ) : (
            <ArrowRight size={16} className="rtl:rotate-180" aria-hidden />
          )}
        </button>
      </form>
      {noResults && <p className="mt-2 text-caption text-m-faint">{t('planner.noPlacesFound')}</p>}
      {results.length > 0 && (
        <ul
          className="mt-2 overflow-hidden rounded-xl border border-m-rowbr bg-m-sheetop"
          aria-label={t('collections.findPosition')}
        >
          {results.map((spot, i) => (
            <li key={`${spot.lat},${spot.lng},${i}`} className="border-b border-m-rowbr last:border-b-0">
              <button
                type="button"
                onClick={() => pick(spot)}
                className="flex w-full items-center gap-2.5 px-3 py-2.5 text-start"
              >
                <MapPin size={15} className="flex-none text-m-faint" />
                <span className="min-w-0 flex-1 truncate text-body text-m-ink">{spot.label}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
