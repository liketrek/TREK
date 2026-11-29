import type { PlacesLibraryDetail, PlacesLibraryDetailResponse, PlacesLibraryOrigin } from '@trek/shared';
import {
  Bookmark,
  BookmarkPlus,
  ChevronRight,
  Copy,
  Hotel,
  Loader2,
  Luggage,
  MapPin,
  MapPinOff,
  Navigation,
  NotebookPen,
  Star,
  Ticket,
  X,
} from 'lucide-react';
import { useRef, useState } from 'react';
import { tripLine } from '../../../components/Collections/libraryDates';
import { originName } from '../../../components/Collections/LibraryOrigins';
import {
  getNavigationTargets,
  navigationTargetLabel,
  openNavigationTarget,
} from '../../../components/Planner/placeNavigation';
import { NavigationMenu } from '../../../components/shared/NavigationMenu';
import type { TranslationFn } from '../../../types';
import { entityGradient } from '../../../utils/gradients';
import MSheet from '../../components/MSheet';
import { categoryMeta, STATUS_SPEC, tint, UNCATEGORIZED_META } from './collectionsMobileModel';
import { Eyebrow } from './MCollSheetKit';

type TripOrigin = Extract<PlacesLibraryOrigin, { kind: 'trip' }>;
type ListOrigin = Extract<PlacesLibraryOrigin, { kind: 'list' }>;
type TripDetail = Extract<PlacesLibraryDetail, { kind: 'trip' }>;
type ListDetail = Extract<PlacesLibraryDetail, { kind: 'list' }>;

interface MLibraryPlaceSheetProps {
  open: boolean;
  data: PlacesLibraryDetailResponse | null;
  loading: boolean;
  cover: string | null;
  language: string;
  onClose: () => void;
  onOpenList: (collectionId: number, collectionPlaceId: number) => void;
  onOpenTrip: (tripId: number, placeId: number) => void;
  onSaveToList: (origin: TripOrigin, detail: TripDetail) => void;
  onCopyToTrip: (collectionPlaceId: number) => void;
  t: TranslationFn;
}

const CARD = 'flex w-full flex-col gap-[9px] rounded-2xl border border-m-rowbr bg-m-sheet p-3 text-start';
const ICO = 'flex h-[34px] w-[34px] flex-none items-center justify-center rounded-[10px] bg-m-ic text-m-muted';
const CHIP =
  'inline-flex items-center gap-1 rounded-full border border-m-rowbr bg-m-ic px-[9px] py-[3px] text-caption font-semibold text-m-muted';
const ACTION =
  'flex flex-1 items-center justify-center gap-[6px] rounded-[13px] border border-m-rowbr bg-m-sheet px-2 py-[11px] text-caption font-semibold text-m-ink';

function Notes({ text, t }: { text: string | null; t: TranslationFn }) {
  if (!text?.trim()) return null;
  return (
    <span className="block rounded-xl bg-m-ic px-3 py-2">
      <span className="flex items-center gap-1 text-caption font-semibold text-m-faint">
        <NotebookPen size={11} /> {t('collections.notes')}
      </span>
      <span dir="auto" className="mt-1 block whitespace-pre-wrap text-body text-m-ink">
        {text}
      </span>
    </span>
  );
}

/**
 * One place of "All places" on the phone (PLC-08): the sheet a list's place opens
 * in, with the cover, then every trip and list the place sits in and what each
 * keeps of it, and the things to do with it at the bottom.
 */
export default function MLibraryPlaceSheet({
  open,
  data,
  loading,
  cover,
  language,
  onClose,
  onOpenList,
  onOpenTrip,
  onSaveToList,
  onCopyToTrip,
  t,
}: MLibraryPlaceSheetProps) {
  const [navOpen, setNavOpen] = useState(false);
  const navRef = useRef<HTMLButtonElement | null>(null);
  const entry = data?.entry ?? null;
  const meta = categoryMeta(entry?.category) ?? UNCATEGORIZED_META;
  const CatIcon = meta.icon;
  const targets = entry
    ? getNavigationTargets({ name: entry.name, address: entry.address, lat: entry.lat, lng: entry.lng })
    : [];
  const pairs =
    entry && data
      ? entry.origins.map((origin, i) => ({ origin, detail: data.details[i] })).filter((p) => p.detail)
      : [];
  const trips = pairs.filter(
    (p): p is { origin: TripOrigin; detail: TripDetail } => p.origin.kind === 'trip' && p.detail.kind === 'trip'
  );
  const lists = pairs.filter(
    (p): p is { origin: ListOrigin; detail: ListDetail } => p.origin.kind === 'list' && p.detail.kind === 'list'
  );
  const description = pairs.map((p) => p.detail.info.description).find((d) => d?.trim());

  return (
    <MSheet open={open} onClose={onClose} ariaLabel={entry?.name ?? t('collections.library.title')}>
      <div
        className="relative h-[150px] flex-none overflow-hidden"
        style={
          cover ? undefined : { backgroundImage: entityGradient(entry ? entry.name.length + entry.key.length : 0) }
        }
      >
        {cover && <img src={cover} alt="" className="absolute inset-0 h-full w-full object-cover" />}
        <div className="absolute inset-0 bg-gradient-to-b from-transparent to-black/60" />
        <div className="absolute inset-x-3 top-3 flex items-center gap-2">
          {entry?.category && (
            <span
              className="inline-flex min-w-0 items-center gap-1 rounded-full bg-m-sheetop px-[10px] py-[3px] text-caption font-bold"
              style={{ color: meta.color }}
            >
              <CatIcon size={12} className="flex-none" /> <span className="truncate">{entry.category.name}</span>
            </span>
          )}
          <button
            type="button"
            onClick={onClose}
            aria-label={t('common.close')}
            className="ms-auto flex h-8 w-8 items-center justify-center rounded-full bg-black/30 text-white"
          >
            <X size={16} />
          </button>
        </div>
        {entry && (
          <h2 dir="auto" className="absolute inset-x-4 bottom-3 m-0 truncate text-title font-extrabold text-white">
            {entry.name}
          </h2>
        )}
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-4 pt-3">
        {loading && !entry ? (
          <div className="flex justify-center py-10 text-m-faint">
            <Loader2 size={20} className="animate-spin" />
          </div>
        ) : (
          entry && (
            <>
              {entry.address && (
                <p dir="auto" className="m-0 flex items-center gap-1 text-caption text-m-muted">
                  <MapPin size={12} className="flex-none" /> {entry.address}
                </p>
              )}
              {(entry.lat == null || entry.lng == null) && (
                <p className="m-0 mt-1 flex items-center gap-1 text-caption text-m-muted">
                  <MapPinOff size={12} className="flex-none text-warning" /> {t('places.noCoordinates')}
                </p>
              )}
              {description && (
                <p dir="auto" className="m-0 mt-3 whitespace-pre-wrap text-body text-m-ink">
                  {description}
                </p>
              )}

              {trips.length > 0 && (
                <>
                  <Eyebrow className="mb-[6px] mt-4">{t('collections.library.inTrips').toUpperCase()}</Eyebrow>
                  <div className="flex flex-col gap-2">
                    {trips.map(({ origin, detail }) => {
                      const line = tripLine(origin, detail, language, t);
                      return (
                        <button
                          key={origin.place_id}
                          type="button"
                          className={CARD}
                          onClick={() => onOpenTrip(origin.trip_id, origin.place_id)}
                          aria-label={`${t('collections.library.openTrip')}: ${originName(origin)}`}
                        >
                          <span className="flex items-center gap-[10px]">
                            <span className={ICO}>
                              <Luggage size={15} />
                            </span>
                            <span className="min-w-0 flex-1">
                              <span dir="auto" className="block truncate text-body font-bold text-m-ink">
                                {originName(origin)}
                              </span>
                              {line && <span className="block truncate text-caption text-m-muted">{line}</span>}
                            </span>
                            {origin.read_only && <span className={CHIP}>{t('collections.library.readOnly')}</span>}
                            <ChevronRight size={16} className="flex-none text-m-faint rtl:-scale-x-100" />
                          </span>
                          {(detail.has_accommodation || detail.has_reservation || detail.info.name !== entry.name) && (
                            <span className="flex flex-wrap gap-[6px]">
                              {detail.info.name !== entry.name && (
                                <span className={CHIP}>
                                  {t('collections.library.calledHere', { name: detail.info.name })}
                                </span>
                              )}
                              {detail.has_accommodation && (
                                <span className={CHIP}>
                                  <Hotel size={11} /> {t('collections.library.stay')}
                                </span>
                              )}
                              {detail.has_reservation && (
                                <span className={CHIP}>
                                  <Ticket size={11} /> {t('collections.library.booking')}
                                </span>
                              )}
                            </span>
                          )}
                          <Notes text={detail.notes} t={t} />
                        </button>
                      );
                    })}
                  </div>
                </>
              )}

              {lists.length > 0 && (
                <>
                  <Eyebrow className="mb-[6px] mt-4">{t('collections.library.inLists').toUpperCase()}</Eyebrow>
                  <div className="flex flex-col gap-2">
                    {lists.map(({ origin, detail }) => {
                      const status = STATUS_SPEC[origin.status];
                      const StatusIcon = status.icon;
                      return (
                        <button
                          key={origin.collection_place_id}
                          type="button"
                          className={CARD}
                          onClick={() => onOpenList(origin.collection_id, origin.collection_place_id)}
                          aria-label={`${t('collections.library.openList')}: ${originName(origin)}`}
                        >
                          <span className="flex items-center gap-[10px]">
                            <span className={ICO}>
                              <Bookmark size={15} />
                            </span>
                            <span dir="auto" className="min-w-0 flex-1 truncate text-body font-bold text-m-ink">
                              {originName(origin)}
                            </span>
                            <span
                              className="inline-flex flex-none items-center gap-1 rounded-full px-[9px] py-[3px] text-caption font-bold"
                              style={{ background: tint(status.color, '1f'), color: status.color }}
                            >
                              <StatusIcon size={11} /> {t(status.labelKey)}
                            </span>
                            <ChevronRight size={16} className="flex-none text-m-faint rtl:-scale-x-100" />
                          </span>
                          {(detail.labels.length > 0 ||
                            detail.rating.average != null ||
                            detail.info.name !== entry.name) && (
                            <span className="flex flex-wrap gap-[6px]">
                              {detail.info.name !== entry.name && (
                                <span className={CHIP}>
                                  {t('collections.library.calledHere', { name: detail.info.name })}
                                </span>
                              )}
                              {detail.labels.map((label) => (
                                <span key={label.id} className={CHIP}>
                                  <span
                                    className="h-2 w-2 rounded-full"
                                    style={{ background: label.color || 'var(--m-act)' }}
                                  />{' '}
                                  {label.name}
                                </span>
                              ))}
                              {detail.rating.average != null && (
                                <span className={CHIP}>
                                  <Star size={11} />{' '}
                                  {t('collections.library.rating', {
                                    rating: detail.rating.average.toFixed(1),
                                    count: detail.rating.count,
                                  })}
                                </span>
                              )}
                            </span>
                          )}
                          <Notes text={detail.notes} t={t} />
                        </button>
                      );
                    })}
                  </div>
                </>
              )}

              <div className="mt-4 flex gap-2">
                {targets.length > 0 && (
                  <>
                    <button
                      ref={navRef}
                      type="button"
                      className={ACTION}
                      onClick={() => (targets.length === 1 ? openNavigationTarget(targets[0]) : setNavOpen((o) => !o))}
                    >
                      <Navigation size={14} />{' '}
                      {targets.length === 1 ? navigationTargetLabel(targets[0], t) : t('inspector.navigation')}
                    </button>
                    {navOpen && (
                      <NavigationMenu
                        targets={targets}
                        anchor={navRef.current}
                        onClose={() => setNavOpen(false)}
                        title={t('inspector.navigation')}
                      />
                    )}
                  </>
                )}
                {trips[0] && (
                  <button
                    type="button"
                    className={ACTION}
                    onClick={() => onSaveToList(trips[0].origin, trips[0].detail)}
                  >
                    <BookmarkPlus size={14} /> {t('inspector.saveToCollection')}
                  </button>
                )}
                {lists[0] && (
                  <button
                    type="button"
                    className={ACTION}
                    onClick={() => onCopyToTrip(lists[0].origin.collection_place_id)}
                  >
                    <Copy size={14} /> {t('collections.copyToTrip')}
                  </button>
                )}
              </div>
            </>
          )
        )}
      </div>
    </MSheet>
  );
}
