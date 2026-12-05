import { Loader2, MapPin, MapPinCheck, MapPinOff, Search } from 'lucide-react';
import React from 'react';
import type { MapMatch } from '../../repo/mapMatchRepo';
import type { TranslationFn } from '../../types';
import { useLocationSearch } from '../shared/useLocationSearch';

interface CollectionLocationSearchProps {
  /** A hit was picked and waits for the save: the row says so instead of the hint. */
  picked: boolean;
  onPick: (spot: MapMatch) => void;
  t: TranslationFn;
}

/**
 * The "find the position" row of the saved place's edit form (#2837). The form
 * had an address and two coordinate fields but no search, so a place saved with
 * a typed address had no way back onto the map short of looking the numbers up
 * elsewhere. A pick fills only the coordinates (and an empty address).
 */
export function CollectionLocationSearch({ picked, onPick, t }: CollectionLocationSearchProps): React.ReactElement {
  const { query, setQuery, results, searching, noResults, search, pick } = useLocationSearch(onPick);
  return (
    <div className="col-detail-field">
      <div className="col-detail-label">
        <Search size={12} /> {t('collections.findPosition')}
      </div>
      {!picked && (
        <p className="flex items-start gap-1.5 text-caption text-content-muted">
          <MapPinOff size={13} strokeWidth={2} aria-hidden="true" className="mt-px flex-none text-warning" />
          {t('collections.findPositionHint')}
        </p>
      )}
      {picked && (
        <p className="flex items-start gap-1.5 text-caption text-content-muted" role="status">
          <MapPinCheck size={13} strokeWidth={2} aria-hidden="true" className="mt-px flex-none text-success" />
          {t('collections.findPositionPicked')}
        </p>
      )}
      <form
        className="col-detail-link-row"
        role="search"
        onSubmit={(e) => {
          e.preventDefault();
          void search();
        }}
      >
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={t('collections.findPositionPlaceholder')}
          aria-label={t('collections.findPosition')}
          className="col-detail-input flex-1"
        />
        <button
          type="submit"
          className="col-detail-icon-btn"
          disabled={!query.trim() || searching}
          aria-label={t('common.search')}
        >
          {searching ? <Loader2 size={14} className="animate-spin" /> : <Search size={14} />}
        </button>
      </form>
      {noResults && <p className="text-caption text-content-faint">{t('planner.noPlacesFound')}</p>}
      {results.length > 0 && (
        <ul className="flex flex-col gap-0.5" aria-label={t('collections.findPosition')}>
          {results.map((spot, i) => (
            <li key={`${spot.lat},${spot.lng},${i}`}>
              <button
                type="button"
                onClick={() => pick(spot)}
                className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-start hover:bg-surface-hover"
              >
                <MapPin size={13} className="flex-none text-content-faint" />
                <span className="min-w-0 flex-1 truncate text-body text-content">{spot.label}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
