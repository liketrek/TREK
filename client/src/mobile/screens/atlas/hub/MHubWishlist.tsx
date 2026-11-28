import { getIntlLanguage } from '@trek/shared';
import {
  CalendarCheck,
  CalendarClock,
  ChevronLeft,
  ChevronRight,
  Flag,
  Loader2,
  MapPin,
  Navigation,
  PenLine,
  Plus,
  Radar,
  Search,
  Star,
  Trash2,
  Undo2,
  X,
} from 'lucide-react';
import React from 'react';
import CountryFlag from '../../../../components/shared/CountryFlag';
import { splitWishes, visitedOn, whenLabeller, wishCountry } from '../../../../pages/atlas/atlasHubModel';
import type { BucketItem } from '../../../../pages/atlas/atlasModel';
import type { AtlasGlobeState } from '../../../../pages/atlas/useAtlasGlobe';
import { useGlobePlaceSearch } from '../../../../pages/atlas/useGlobePlaceSearch';
import MIconBtn from '../../../components/MIconBtn';
import MProgress from '../../../components/MProgress';
import MSheet from '../../../components/MSheet';
import MSwipeRow from '../../../components/MSwipeRow';
import { M_CARD, M_FIELD, M_INNER, MHubAction, MHubDawarichEntry, MHubEmpty, MHubHero, MHubSection } from './mHubKit';

/** The wishlist on the phone: the headline, one button to add, then open and reached wishes as rows that swipe. */
export default function MHubWishlist({ s }: { s: AtlasGlobeState }): React.ReactElement {
  const b = s.bucketState;
  const when = whenLabeller(s.language);
  const items = b.bucketList;
  const { open, reached, countries, nextDated } = splitWishes(items);
  const add = () => b.setShowBucketAdd(true);

  return (
    <div className="flex flex-col gap-4">
      {items.length === 0 ? (
        <MHubEmpty
          Icon={Star}
          title={s.t('atlas.bucketEmpty')}
          hint={s.t('atlas.bucketEmptyHint')}
          action={
            <MHubAction Icon={Plus} onClick={add}>
              {s.t('atlas.globe.newWish')}
            </MHubAction>
          }
        />
      ) : (
        <>
          <MHubHero value={items.length} unit={s.t('atlas.globe.wishes', { count: items.length })}>
            <MProgress value={(reached.length / items.length) * 100} height={6} />
            <div className="mt-2 flex items-center justify-between gap-3 text-caption text-m-muted">
              <span>{s.t('atlas.globe.wishesReached', { done: reached.length, count: items.length })}</span>
              <span className="inline-flex items-center gap-1">
                <Flag size={12} /> {countries}
              </span>
            </div>
            {nextDated && (
              <div className={`${M_INNER} mt-3 flex items-center gap-2.5 px-3 py-2.5`}>
                <CalendarClock size={15} className="text-m-muted" />
                <span className="min-w-0 flex-1 truncate text-caption font-semibold text-m-ink">{nextDated.name}</span>
                <span className="text-caption tabular-nums text-m-muted">{when(nextDated.target_date)}</span>
              </div>
            )}
          </MHubHero>
          <MHubAction Icon={Plus} onClick={add}>
            {s.t('atlas.globe.newWish')}
          </MHubAction>
          {s.dawarichEnabled && (
            <MHubDawarichEntry
              title={s.t('atlas.globe.dawarichWishes')}
              hint={s.t('atlas.globe.dawarichWishesHint')}
              onClick={() => s.openDawarich('wishes')}
            />
          )}
          {open.length > 0 && (
            <MHubSection title={s.t('atlas.globe.wishesOpen')} meta={open.length}>
              <div className={`${M_CARD} flex flex-col gap-1 p-1.5`}>
                {open.map((item) => (
                  <WishRow key={item.id} s={s} item={item} when={when(item.target_date)} />
                ))}
              </div>
            </MHubSection>
          )}
          {reached.length > 0 && (
            <MHubSection title={s.t('atlas.globe.wishesDone')} meta={reached.length}>
              <div className={`${M_CARD} flex flex-col gap-1 p-1.5`}>
                {reached.map((item) => (
                  <WishRow key={item.id} s={s} item={item} when={when(item.target_date)} />
                ))}
              </div>
            </MHubSection>
          )}
        </>
      )}
      <MSheet
        open={b.showBucketAdd}
        onClose={b.resetBucketAdd}
        variant="bottom"
        ariaLabel={s.t('atlas.globe.newWish')}
        discardGuard={b.bucketForm}
      >
        {b.showBucketAdd && <AddWishSheet s={s} />}
      </MSheet>
    </div>
  );
}

function WishRow({ s, item, when }: { s: AtlasGlobeState; item: BucketItem; when: string | null }): React.ReactElement {
  const b = s.bucketState;
  const done = !!item.visited_at;
  const a2 = wishCountry(item.country_code);
  const country = a2 ? s.resolveName(a2) : null;
  const byRecording = item.visited_source === 'dawarich';
  const hasPlace = !!(item.lat && item.lng);
  const sub = [country && country !== item.name ? country : null, item.notes].filter(Boolean).join(', ');
  return (
    <MSwipeRow
      surface="var(--m-inner)"
      inset={4}
      leading={
        hasPlace
          ? {
              label: s.t('atlas.globe.showOnGlobe'),
              icon: Navigation,
              tone: 'accent',
              onAction: () => s.flyToPoint(Number(item.lng), Number(item.lat)),
            }
          : undefined
      }
      trailing={[
        {
          label: s.t('atlas.removeFromBucket'),
          icon: Trash2,
          tone: 'danger',
          onAction: () => void b.handleDeleteBucketItem(item.id),
        },
        ...(done && byRecording
          ? [
              {
                label: s.t('dawarich.bucket.clearVisit'),
                icon: Undo2,
                tone: 'neutral' as const,
                onAction: () => void b.handleClearBucketVisit(item.id),
              },
            ]
          : []),
      ]}
    >
      <button
        type="button"
        onClick={() => hasPlace && s.flyToPoint(Number(item.lng), Number(item.lat))}
        className={`${M_INNER} flex w-full items-center gap-3 px-3 py-3 text-start`}
      >
        <span className="grid size-10 flex-none place-items-center rounded-full bg-[color:var(--m-ic)]">
          {a2 ? <CountryFlag code={a2} size={20} /> : <Star size={16} style={{ color: 'var(--m-st-pending)' }} />}
        </span>
        <span className="min-w-0 flex-1">
          <span
            className={`block truncate text-body font-semibold ${done ? 'text-m-muted line-through' : 'text-m-ink'}`}
          >
            {item.name}
          </span>
          {sub && <span className="block truncate text-caption text-m-muted">{sub}</span>}
        </span>
        {done ? (
          <span
            className="inline-flex flex-none items-center gap-1 rounded-full bg-[color:var(--m-ic)] px-2 py-1 text-caption font-semibold tabular-nums"
            style={{ color: 'var(--m-st-confirmed)' }}
          >
            {byRecording ? <Radar size={11} /> : <CalendarCheck size={11} />} {visitedOn(item, s.language)}
          </span>
        ) : (
          when && (
            <span className="inline-flex flex-none items-center gap-1 rounded-full bg-[color:var(--m-ic)] px-2 py-1 text-caption font-semibold tabular-nums text-m-muted">
              <CalendarClock size={11} /> {when}
            </span>
          )
        )}
      </button>
    </MSwipeRow>
  );
}

/** Adding a wish on the phone: where, when and a note, as one sheet with the save at its foot. */
function AddWishSheet({ s }: { s: AtlasGlobeState }): React.ReactElement {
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
  const label = (text: string) => (
    <div className="px-1 text-caption font-bold uppercase tracking-wide text-m-muted">{text}</div>
  );

  return (
    <div className="flex min-h-0 flex-col">
      <div className="flex items-center gap-3 px-5 pb-2 pt-5">
        <div className="min-w-0 flex-1 text-title font-bold text-m-ink">{s.t('atlas.globe.newWish')}</div>
        <MIconBtn variant="neutral" size={34} ariaLabel={s.t('common.cancel')} onClick={b.resetBucketAdd}>
          <X size={17} />
        </MIconBtn>
      </div>
      <div className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto px-5 pb-4 pt-2">
        <div className="flex flex-col gap-2">
          {label(s.t('atlas.globe.wishWhere'))}
          {picked ? (
            <div className={`${M_INNER} flex items-center gap-3 px-3 py-3`}>
              <span
                className="grid size-10 flex-none place-items-center rounded-full bg-[color:var(--m-ic)]"
                style={{ color: 'var(--m-st-pending)' }}
              >
                {b.bucketForm.lat ? <MapPin size={17} /> : <Star size={16} />}
              </span>
              <span className="min-w-0 flex-1">
                <input
                  value={b.bucketForm.name}
                  onChange={(e) => b.setBucketForm({ ...b.bucketForm, name: e.target.value })}
                  aria-label={s.t('atlas.bucketNamePlaceholder')}
                  className="w-full bg-transparent text-body font-bold text-m-ink outline-none"
                />
                <span className="block truncate text-caption text-m-muted">
                  {b.bucketForm.address ||
                    s.t(b.bucketForm.lat ? 'atlas.globe.showOnGlobe' : 'atlas.globe.wishNoPlace')}
                </span>
              </span>
              <button
                type="button"
                onClick={() => b.setBucketForm({ ...b.bucketForm, name: '', lat: '', lng: '', address: undefined })}
                className="rounded-full bg-[color:var(--m-ic)] px-3 py-1.5 text-caption font-semibold text-m-ink"
              >
                {s.t('atlas.globe.change')}
              </button>
            </div>
          ) : (
            <>
              <div className="relative">
                <Search
                  size={16}
                  className="pointer-events-none absolute start-3.5 top-1/2 -translate-y-1/2 text-m-muted"
                />
                <input
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder={s.t('atlas.globe.wishSearch')}
                  enterKeyHint="search"
                  className={`${M_FIELD} ps-10`}
                />
                {placesLoading && (
                  <Loader2 size={16} className="absolute end-3.5 top-1/2 -translate-y-1/2 animate-spin text-m-muted" />
                )}
              </div>
              {(placeHits.length > 0 || query.trim()) && (
                <div className={`${M_CARD} flex flex-col p-1`}>
                  {placeHits.map((p) => (
                    <button
                      key={`${p.lat},${p.lng}`}
                      type="button"
                      onClick={() => b.handleSelectBucketPoi(p)}
                      className="flex items-center gap-3 rounded-[14px] px-3 py-3 text-start active:bg-[color:var(--m-ic)]"
                    >
                      <MapPin size={16} className="flex-none text-m-muted" />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-body font-semibold text-m-ink">{p.name}</span>
                        {p.address && <span className="block truncate text-caption text-m-muted">{p.address}</span>}
                      </span>
                    </button>
                  ))}
                  {query.trim() && (
                    <button
                      type="button"
                      onClick={takeName}
                      className="flex items-center gap-3 rounded-[14px] px-3 py-3 text-start text-m-muted active:bg-[color:var(--m-ic)]"
                    >
                      <PenLine size={16} className="flex-none" />
                      <span className="truncate text-body">
                        {s.t('atlas.globe.wishJustName', { name: query.trim() })}
                      </span>
                    </button>
                  )}
                </div>
              )}
            </>
          )}
        </div>

        <div className="flex flex-col gap-2">
          {label(s.t('atlas.globe.wishWhen'))}
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                b.setBucketPoiYear(0);
                b.setBucketPoiMonth(0);
              }}
              aria-pressed={year === 0}
              className={`rounded-full px-4 py-2.5 text-body font-semibold ${year === 0 ? 'bg-m-act text-m-actfg' : 'bg-[color:var(--m-ic)] text-m-ink'}`}
            >
              {s.t('atlas.globe.someday')}
            </button>
            <div
              className={`flex flex-1 items-center justify-between rounded-full p-1 ${year ? 'bg-m-act text-m-actfg' : 'bg-[color:var(--m-ic)] text-m-ink'}`}
            >
              <button
                type="button"
                aria-label={s.t('atlas.globe.yearEarlier')}
                onClick={() => b.setBucketPoiYear((year || thisYear) - 1)}
                className="grid size-9 place-items-center rounded-full"
              >
                <ChevronLeft size={17} />
              </button>
              <button
                type="button"
                onClick={() => b.setBucketPoiYear(year || thisYear)}
                className="text-body font-bold tabular-nums"
              >
                {year || thisYear}
              </button>
              <button
                type="button"
                aria-label={s.t('atlas.globe.yearLater')}
                onClick={() => b.setBucketPoiYear((year || thisYear) + 1)}
                className="grid size-9 place-items-center rounded-full"
              >
                <ChevronRight size={17} />
              </button>
            </div>
          </div>
          <div
            className={`grid grid-cols-4 gap-1.5 ${year ? '' : 'pointer-events-none opacity-40'}`}
            aria-disabled={!year}
          >
            {months.map((m, i) => {
              const on = month === i + 1;
              return (
                <button
                  key={m}
                  type="button"
                  aria-pressed={on}
                  onClick={() => b.setBucketPoiMonth(on ? 0 : i + 1)}
                  className={`rounded-[12px] py-2.5 text-caption font-semibold ${on ? 'bg-m-act text-m-actfg' : 'bg-[color:var(--m-ic)] text-m-ink'}`}
                >
                  {m}
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex flex-col gap-2">
          {label(s.t('atlas.globe.wishNote'))}
          <textarea
            rows={3}
            value={b.bucketForm.notes}
            onChange={(e) => b.setBucketForm({ ...b.bucketForm, notes: e.target.value })}
            placeholder={s.t('atlas.bucketNotesPlaceholder')}
            className={`${M_FIELD} resize-none`}
          />
        </div>
      </div>
      <div className="border-t border-[color:var(--m-rowbr)] px-5 pb-5 pt-3">
        <MHubAction Icon={Star} disabled={!b.bucketForm.name.trim()} onClick={() => void b.handleAddBucketItem()}>
          {s.t('atlas.globe.wishSave')}
        </MHubAction>
      </div>
    </div>
  );
}
