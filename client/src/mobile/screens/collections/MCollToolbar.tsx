import { List, Map as MapIcon, Search, SlidersHorizontal, X } from 'lucide-react';
import { useRef } from 'react';
import type { TranslationFn } from '../../../types';
import MIconBtn from '../../components/MIconBtn';

interface MCollToolbarProps {
  view: 'list' | 'map';
  onView: (view: 'list' | 'map') => void;
  search: string;
  searchLabel: string;
  onSearch: (value: string) => void;
  filtersOpen: boolean;
  filterCount: number;
  onOpenFilters?: () => void;
  t: TranslationFn;
}

export default function MCollToolbar({
  view,
  onView,
  search,
  searchLabel,
  onSearch,
  filtersOpen,
  filterCount,
  onOpenFilters,
  t,
}: MCollToolbarProps) {
  const searchInput = useRef<HTMLInputElement>(null);
  return (
    <div className="flex flex-none items-center gap-2">
      <div className="flex flex-none rounded-full border border-m-gbr bg-m-glass p-0.5">
        {(['list', 'map'] as const).map((value) => {
          const Icon = value === 'list' ? List : MapIcon;
          return (
            <button
              key={value}
              type="button"
              onClick={() => onView(value)}
              aria-label={t(value === 'list' ? 'collections.view.list' : 'collections.view.map')}
              aria-pressed={view === value}
              className={`grid size-10 place-items-center rounded-full ${view === value ? 'bg-m-act text-m-actfg' : 'text-m-muted'}`}
            >
              <Icon size={16} aria-hidden />
            </button>
          );
        })}
      </div>
      <div className="flex min-h-11 min-w-0 flex-1 items-center gap-2 rounded-full border border-m-gbr bg-m-glass pe-1.5 ps-3 text-control font-medium text-m-ink focus-within:ring-1 focus-within:ring-m-act">
        <Search size={16} className="flex-none text-m-muted" aria-hidden />
        <input
          ref={searchInput}
          value={search}
          onChange={(event) => onSearch(event.target.value)}
          enterKeyHint="search"
          placeholder={searchLabel}
          aria-label={searchLabel}
          className="min-w-0 flex-1 bg-transparent py-2 outline-none placeholder:text-m-muted"
        />
        {search && (
          <MIconBtn
            variant="neutral"
            size={32}
            ariaLabel={t('places.clearSearch')}
            onClick={() => {
              onSearch('');
              searchInput.current?.focus();
            }}
          >
            <X size={15} aria-hidden />
          </MIconBtn>
        )}
      </div>
      {onOpenFilters && (
        <MIconBtn
          ariaLabel={t('places.filters')}
          ariaExpanded={filtersOpen}
          ariaHaspopup="dialog"
          size={44}
          onClick={onOpenFilters}
        >
          <SlidersHorizontal size={17} aria-hidden />
          {filterCount > 0 && (
            <span
              aria-hidden
              className="absolute -end-0.5 -top-0.5 grid min-h-[18px] min-w-[18px] place-items-center rounded-full bg-m-act px-0.5 text-caption font-semibold text-m-actfg"
            >
              {filterCount}
            </span>
          )}
        </MIconBtn>
      )}
    </div>
  );
}
