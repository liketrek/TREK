import { Loader2, MapPin, Search, X } from 'lucide-react';
import React from 'react';
import CountryFlag from '../../components/shared/CountryFlag';
import type { AtlasGlobeState } from './useAtlasGlobe';

/** The search pill over the globe: countries in the user's language and regions by name. */
export default function AtlasGlobeSearch({
  s,
  className = 'start-1/2 top-[18px] w-[min(440px,calc(100%-220px))] -translate-x-1/2 rtl:translate-x-1/2',
  focusSignal = 0,
}: {
  s: AtlasGlobeState;
  className?: string;
  focusSignal?: number;
}): React.ReactElement {
  const [active, setActive] = React.useState(0);
  const inputRef = React.useRef<HTMLInputElement>(null);
  const results = s.results;

  // Asked from outside (the phone dock's search button): focus the field.
  React.useEffect(() => {
    if (focusSignal > 0) inputRef.current?.focus();
  }, [focusSignal]);

  React.useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (
        e.key === '/' &&
        document.activeElement?.tagName !== 'INPUT' &&
        document.activeElement?.tagName !== 'TEXTAREA'
      ) {
        e.preventDefault();
        inputRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActive((a) => Math.min(results.length - 1, a + 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActive((a) => Math.max(0, a - 1));
    } else if (e.key === 'Enter' && results[active]) {
      s.pickResult(results[active]);
      inputRef.current?.blur();
    } else if (e.key === 'Enter' && !results.length && s.placeHits[0]) {
      void s.pickPlace(s.placeHits[0]);
      inputRef.current?.blur();
    } else if (e.key === 'Escape') {
      s.setQuery('');
      inputRef.current?.blur();
    }
  };

  return (
    <div className={`absolute z-30 ${className}`}>
      <div className="ag-liquid ag-search flex h-11 items-center gap-2.5 rounded-full px-4">
        <Search size={16} className="shrink-0 text-content-muted" />
        <input
          ref={inputRef}
          value={s.query}
          onChange={(e) => {
            s.setQuery(e.target.value);
            setActive(0);
          }}
          onFocus={s.loadRegionSearch}
          onKeyDown={onKeyDown}
          placeholder={s.t('atlas.globe.search')}
          aria-label={s.t('atlas.globe.search')}
          className="min-w-0 flex-1 text-body text-content outline-none placeholder:text-content-muted"
          style={{ background: 'transparent', border: 'none', boxShadow: 'none', padding: 0, appearance: 'none' }}
        />
        {s.query ? (
          <button
            type="button"
            className="grid size-6 place-items-center text-content-muted"
            onClick={() => s.setQuery('')}
            aria-label="Clear"
          >
            <X size={14} />
          </button>
        ) : (
          <kbd className="hidden rounded-md border border-edge px-1.5 text-caption text-content-faint sm:inline">/</kbd>
        )}
      </div>
      {(results.length > 0 || s.placeHits.length > 0 || s.placesLoading) && (
        <div className="ag-liquid mt-2 overflow-hidden rounded-2xl p-1.5" role="listbox">
          {results.map((r, i) => (
            <button
              key={`${r.kind}:${r.kind === 'country' ? r.a2 : `${r.a2}:${r.code ?? r.name}`}`}
              type="button"
              role="option"
              aria-selected={i === active}
              onMouseEnter={() => setActive(i)}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => s.pickResult(r)}
              className={`flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-start text-body text-content ${i === active ? 'bg-surface-hover' : ''}`}
            >
              <CountryFlag code={r.a2} size={16} />
              <span className="flex-1 truncate">{r.name}</span>
              {r.kind === 'region' && (
                <span className="truncate text-caption text-content-muted">{s.resolveName(r.a2)}</span>
              )}
            </button>
          ))}
          {(s.placeHits.length > 0 || s.placesLoading) && (
            <div className="flex items-center gap-1.5 px-3 pb-1 pt-2 text-caption font-medium text-content-muted">
              {s.placesLoading && <Loader2 size={11} className="animate-spin" />}
              {s.t('atlas.searchPlaces')}
            </div>
          )}
          {s.placeHits.map((p) => (
            <button
              key={`${p.lat},${p.lng}`}
              type="button"
              role="option"
              aria-selected={false}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => void s.pickPlace(p)}
              className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-start text-body text-content hover:bg-surface-hover"
            >
              <MapPin size={15} className="shrink-0 text-content-muted" />
              <span className="min-w-0 flex-1">
                <span className="block truncate">{p.name}</span>
                {p.address && <span className="block truncate text-caption text-content-muted">{p.address}</span>}
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
