import { getIntlLanguage } from '@trek/shared';
import { ChevronLeft, ChevronRight, Loader2, MapPin, PenLine, Search, Sparkles, Star, X } from 'lucide-react';
import React from 'react';
import { fs } from '../../components/shared/DialogShell';
import { HUB_CARD, HUB_FIELD, HUB_INSET, HubGhost, HubGlow, HubIconButton, HubPrimary } from './atlasHubKit';
import type { AtlasGlobeState } from './useAtlasGlobe';
import { useGlobePlaceSearch } from './useGlobePlaceSearch';

function StepLabel({ n, children }: { n: number; children: React.ReactNode }): React.ReactElement {
  return (
    <div className="flex items-center gap-2 font-semibold text-content" style={fs(13, 'body')}>
      <span
        className="grid size-5 place-items-center rounded-full bg-surface-tertiary tabular-nums text-content-secondary"
        style={fs(11, 'caption')}
      >
        {n}
      </span>
      {children}
    </div>
  );
}

/**
 * Adding a wish: where (a place from the search, or just a name), when (a year
 * alone or a month of it, past years included, or "some day") and a note. The
 * note survives picking a place; cancel clears everything.
 */
export default function AtlasGlobeWishAdd({ s }: { s: AtlasGlobeState }): React.ReactElement {
  const b = s.bucketState;
  const lang = getIntlLanguage(s.language);
  const [query, setQuery] = React.useState('');
  const { placeHits, placesLoading } = useGlobePlaceSearch(query, s.placeLang);
  const picked = !!b.bucketForm.name;
  const thisYear = new Date().getFullYear();
  const year = b.bucketPoiYear;
  const month = b.bucketPoiMonth;
  const months = Array.from({ length: 12 }, (_, i) => new Date(2000, i).toLocaleString(lang, { month: 'short' }));

  const takeName = () => {
    const name = query.trim();
    if (!name) return;
    b.setBucketForm({ ...b.bucketForm, name, lat: '', lng: '', address: undefined });
    setQuery('');
  };

  return (
    <div className={`${HUB_CARD} relative flex flex-col gap-5 overflow-hidden p-5`}>
      <HubGlow color="var(--warning)" />
      <div className="relative flex items-center gap-3">
        <span className="grid size-10 place-items-center rounded-[12px] bg-warning-soft text-warning">
          <Sparkles size={18} />
        </span>
        <div className="min-w-0 flex-1">
          <div className="font-semibold text-content" style={fs(16, 'subtitle')}>
            {s.t('atlas.globe.newWish')}
          </div>
          <div className="text-content-muted" style={fs(12, 'caption')}>
            {s.t('atlas.globe.newWishHint')}
          </div>
        </div>
        <HubIconButton label={s.t('common.cancel')} onClick={b.resetBucketAdd}>
          <X size={15} />
        </HubIconButton>
      </div>

      {/* 1. Where */}
      <div className="relative flex flex-col gap-2.5">
        <StepLabel n={1}>{s.t('atlas.globe.wishWhere')}</StepLabel>
        {picked ? (
          <div className={`${HUB_INSET} flex items-center gap-3 px-3 py-2.5`}>
            <span className="grid size-9 flex-none place-items-center rounded-full bg-surface-card text-warning">
              {b.bucketForm.lat ? <MapPin size={16} /> : <Star size={15} />}
            </span>
            <span className="min-w-0 flex-1">
              <input
                value={b.bucketForm.name}
                onChange={(e) => b.setBucketForm({ ...b.bucketForm, name: e.target.value })}
                aria-label={s.t('atlas.bucketNamePlaceholder')}
                className="w-full bg-transparent font-semibold text-content outline-none"
                style={fs(14, 'body')}
              />
              <span className="block truncate text-content-muted" style={fs(11.5, 'caption')}>
                {b.bucketForm.address ||
                  (b.bucketForm.lat
                    ? `${Number(b.bucketForm.lat).toFixed(3)}, ${Number(b.bucketForm.lng).toFixed(3)}`
                    : s.t('atlas.globe.wishNoPlace'))}
              </span>
            </span>
            <HubGhost
              onClick={() => b.setBucketForm({ ...b.bucketForm, name: '', lat: '', lng: '', address: undefined })}
            >
              {s.t('atlas.globe.change')}
            </HubGhost>
          </div>
        ) : (
          <>
            <div className="relative">
              <Search
                size={15}
                className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-content-muted"
              />
              <input
                autoFocus
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key !== 'Enter') return;
                  e.preventDefault();
                  if (placeHits[0]) b.handleSelectBucketPoi(placeHits[0]);
                  else takeName();
                }}
                placeholder={s.t('atlas.globe.wishSearch')}
                className={`${HUB_FIELD} py-2.5 ps-9`}
                style={fs(14, 'body')}
              />
              {placesLoading && (
                <Loader2
                  size={15}
                  className="absolute end-3 top-1/2 -translate-y-1/2 animate-spin text-content-muted"
                />
              )}
            </div>
            {(placeHits.length > 0 || query.trim().length > 0) && (
              <div className="flex flex-col gap-1 rounded-[13px] border border-edge-faint bg-surface-tertiary p-1">
                {placeHits.map((p) => (
                  <button
                    key={`${p.lat},${p.lng}`}
                    type="button"
                    onClick={() => b.handleSelectBucketPoi(p)}
                    className="flex items-center gap-2.5 rounded-[10px] px-2.5 py-2 text-start hover:bg-surface-card"
                  >
                    <MapPin size={14} className="flex-none text-content-muted" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-content" style={fs(13, 'body')}>
                        {p.name}
                      </span>
                      {p.address && (
                        <span className="block truncate text-content-muted" style={fs(11, 'caption')}>
                          {p.address}
                        </span>
                      )}
                    </span>
                  </button>
                ))}
                {query.trim() && (
                  <button
                    type="button"
                    onClick={takeName}
                    className="flex items-center gap-2.5 rounded-[10px] px-2.5 py-2 text-start text-content-secondary hover:bg-surface-card"
                  >
                    <PenLine size={14} className="flex-none" />
                    <span className="truncate" style={fs(13, 'body')}>
                      {s.t('atlas.globe.wishJustName', { name: query.trim() })}
                    </span>
                  </button>
                )}
              </div>
            )}
          </>
        )}
      </div>

      {/* 2. When */}
      <div className="relative flex flex-col gap-2.5">
        <StepLabel n={2}>{s.t('atlas.globe.wishWhen')}</StepLabel>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              b.setBucketPoiYear(0);
              b.setBucketPoiMonth(0);
            }}
            aria-pressed={year === 0}
            className={`rounded-full px-3.5 py-1.5 font-medium transition-colors ${year === 0 ? 'bg-accent text-accent-text' : 'bg-surface-tertiary text-content-secondary hover:text-content'}`}
            style={fs(12.5, 'caption')}
          >
            {s.t('atlas.globe.someday')}
          </button>
          <div
            className={`inline-flex items-center rounded-full p-0.5 ${year ? 'bg-accent text-accent-text' : 'bg-surface-tertiary text-content-secondary'}`}
          >
            <button
              type="button"
              aria-label={s.t('atlas.globe.yearEarlier')}
              onClick={() => b.setBucketPoiYear((year || thisYear) - 1)}
              className="grid size-7 place-items-center rounded-full"
            >
              <ChevronLeft size={14} />
            </button>
            <button
              type="button"
              onClick={() => b.setBucketPoiYear(year || thisYear)}
              className="min-w-[52px] px-1 text-center font-semibold tabular-nums"
              style={fs(13, 'body')}
            >
              {year || thisYear}
            </button>
            <button
              type="button"
              aria-label={s.t('atlas.globe.yearLater')}
              onClick={() => b.setBucketPoiYear((year || thisYear) + 1)}
              className="grid size-7 place-items-center rounded-full"
            >
              <ChevronRight size={14} />
            </button>
          </div>
        </div>
        <div
          className={`grid grid-cols-6 gap-1.5 transition-opacity ${year ? '' : 'pointer-events-none opacity-40'}`}
          aria-disabled={!year}
        >
          {months.map((label, i) => {
            const on = month === i + 1;
            return (
              <button
                key={label}
                type="button"
                onClick={() => b.setBucketPoiMonth(on ? 0 : i + 1)}
                aria-pressed={on}
                className={`rounded-[10px] py-1.5 font-medium transition-colors ${on ? 'bg-accent text-accent-text' : 'bg-surface-tertiary text-content-secondary hover:text-content'}`}
                style={fs(12, 'caption')}
              >
                {label}
              </button>
            );
          })}
        </div>
      </div>

      {/* 3. Note */}
      <div className="relative flex flex-col gap-2.5">
        <StepLabel n={3}>{s.t('atlas.globe.wishNote')}</StepLabel>
        <textarea
          rows={2}
          value={b.bucketForm.notes}
          onChange={(e) => b.setBucketForm({ ...b.bucketForm, notes: e.target.value })}
          placeholder={s.t('atlas.bucketNotesPlaceholder')}
          className={`${HUB_FIELD} resize-none`}
          style={fs(13.5, 'body')}
        />
      </div>

      <div className="relative flex items-center justify-end gap-2 border-t border-edge-faint pt-4">
        <HubGhost onClick={b.resetBucketAdd}>{s.t('common.cancel')}</HubGhost>
        <HubPrimary Icon={Star} disabled={!b.bucketForm.name.trim()} onClick={() => void b.handleAddBucketItem()}>
          {s.t('atlas.globe.wishSave')}
        </HubPrimary>
      </div>
    </div>
  );
}
