import {
  Clock,
  Cloud,
  CloudLightning,
  CloudRain,
  ArrowUpDown,
  CloudSun,
  Frown,
  Grid,
  Image,
  Laugh,
  List,
  MapPin,
  Meh,
  Play,
  Smile,
  Snowflake,
  Sun,
  ThumbsDown,
  ThumbsUp,
} from 'lucide-react';
import { DAY_COLORS } from '../components/Journey/dayColors';
import JourneyDayJump from '../components/Journey/JourneyDayJump';
import JournalBody from '../components/Journey/JournalBody';
import JourneyLayeredMap from '../components/Journey/JourneyLayeredMap';
import MobileEntryView from '../components/Journey/MobileEntryView';
import MobileMapTimeline from '../components/Journey/MobileMapTimeline';
import PhotoLightbox from '../components/Journey/PhotoLightbox';
import EmptyState from '../components/shared/EmptyState';
import { PAGE_WIDTH, SharedFooter, SharedHero, SharedLoading, SharedTabBar, SharedTopBar } from './sharedTrip/SharedChrome';
import { useParams } from 'react-router';
import { getIntlLanguage, useTranslation } from '../i18n';
import { formatLocationName } from '../utils/formatters';
import { posterlessVideo } from './journeyDetail/JourneyDetailPage.helpers';
import { useJourneyPublic } from './journeyPublic/useJourneyPublic';
import { GuestEntryComments } from '../components/Journey/JourneyEntryComments';
import { JourneyPublicExpired, JourneyPublicPasswordCard } from './journeyPublic/JourneyPublicGate';
import { JourneyPublicFollow } from './journeyPublic/JourneyPublicFollow';

const MOOD_CONFIG: Record<string, { icon: typeof Smile; label: string; bg: string; text: string }> = {
  amazing: {
    icon: Laugh,
    label: 'Amazing',
    bg: 'bg-pink-50 dark:bg-pink-900/20',
    text: 'text-pink-600 dark:text-pink-400',
  },
  good: {
    icon: Smile,
    label: 'Good',
    bg: 'bg-amber-50 dark:bg-amber-900/20',
    text: 'text-amber-600 dark:text-amber-400',
  },
  neutral: {
    icon: Meh,
    label: 'Neutral',
    bg: 'bg-zinc-100 dark:bg-zinc-800',
    text: 'text-zinc-500 dark:text-zinc-400',
  },
  rough: {
    icon: Frown,
    label: 'Rough',
    bg: 'bg-violet-50 dark:bg-violet-900/20',
    text: 'text-violet-600 dark:text-violet-400',
  },
};

const WEATHER_CONFIG: Record<string, { icon: typeof Sun; label: string }> = {
  sunny: { icon: Sun, label: 'Sunny' },
  partly: { icon: CloudSun, label: 'Partly cloudy' },
  cloudy: { icon: Cloud, label: 'Cloudy' },
  rainy: { icon: CloudRain, label: 'Rainy' },
  stormy: { icon: CloudLightning, label: 'Stormy' },
  cold: { icon: Snowflake, label: 'Cold' },
};

function photoUrl(
  p: { photo_id: number },
  shareToken: string,
  kind: 'thumbnail' | 'preview' | 'original' = 'original'
): string {
  return `/api/public/journey/${shareToken}/photos/${p.photo_id}/${kind}`;
}

type SharedPhoto = { id: number | string; photo_id: number; caption?: string | null; media_type?: string | null };

// The lightbox opens on the original and shows the thumbnail the page already
// loaded until it arrives, instead of a black screen (#2907).
function lightboxPhoto(p: SharedPhoto, shareToken: string) {
  return {
    id: String(p.id),
    src: photoUrl(p, shareToken, 'original'),
    thumbSrc: photoUrl(p, shareToken, 'thumbnail'),
    caption: p.caption ?? null,
    mediaType: p.media_type,
  };
}

// The share route answers 404 for the thumbnail of a clip that has no poster, and
// an <img> pointed at it draws the broken-image glyph (#2341). The black ground
// the layouts give a video stands in for the picture.
function ClipTile() {
  return <span className="block h-full w-full bg-black" />;
}

function formatDate(d: string, locale?: string): { weekday: string; monthDay: string } {
  const date = new Date(d + 'T00:00:00');
  return {
    weekday: date.toLocaleDateString(locale || 'en', { weekday: 'long' }),
    monthDay: date.toLocaleDateString(locale || 'en', { month: 'long', day: 'numeric' }),
  };
}

export default function JourneyPublicPage() {
  const { token } = useParams();
  return <JourneyPublicContent key={token} />;
}

function JourneyPublicContent() {
  const { t } = useTranslation();
  // Page = wiring container: the share fetch, view state and all timeline/map
  // derivations live in the hook; the render helpers below stay next to the JSX.
  const {
    token,
    data,
    loading,
    error,
    access,
    unlock,
    social,
    isMobile,
    locale,
    view,
    setView,
    lightbox,
    setLightbox,
    showLangPicker,
    setShowLangPicker,
    mapRef,
    feedRef,
    activeEntryId,
    setActiveEntryId,
    viewingEntry,
    setViewingEntry,
    handleMarkerClick,
    perms,
    journey,
    stats,
    timelineEntries,
    groupedEntries,
    sortedDates,
    displayDates,
    newestFirst,
    openAtEntryId,
    setNewestFirst,
    sidebarMapItems,
    allPhotos,
    stopNumberById,
    mapPhotos,
    mapLayers,
    entryTitleOf,
    desktopTwoColumn,
  } = useJourneyPublic();

  if (loading) return <SharedLoading />;
  if (access === 'locked') return <JourneyPublicPasswordCard onUnlock={unlock} />;
  if (access === 'expired') return <JourneyPublicExpired />;

  if (error || !data) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-zinc-50 dark:bg-zinc-950">
        <div className="text-center">
          <h1 className="mb-2 text-2xl font-bold text-zinc-900 dark:text-white">{t('journey.public.notFound')}</h1>
          <p className="text-zinc-500">{t('journey.public.notFoundMessage')}</p>
        </div>
      </div>
    );
  }

  // A visitor of a share link has no settings of their own, so the CARTO key
  // travels in the payload; without it every tile carries the watermark.
  const cartoApiKey: string | undefined = data.cartoApiKey;

  // In desktop two-column mode the map is always visible — exclude the standalone 'map' tab
  const availableViews = [
    perms.share_timeline && { id: 'timeline' as const, icon: List, label: t('journey.share.timeline') },
    perms.share_gallery && { id: 'gallery' as const, icon: Grid, label: t('journey.share.gallery') },
    !desktopTwoColumn &&
    !isMobile &&
    perms.share_map && { id: 'map' as const, icon: MapPin, label: t('journey.share.map') },
  ].filter(Boolean) as { id: 'timeline' | 'gallery' | 'map'; icon: any; label: string }[];

  // The hook cannot build these: the thumbnail URL needs the share token, which is
  // the credential for the byte proxy.
  const photoLayer = token
    ? mapPhotos.map((p: { id: string; lat: number; lng: number; photoId: number }) => ({
      id: p.id,
      lat: p.lat,
      lng: p.lng,
      thumbUrl: photoUrl({ photo_id: p.photoId }, token, 'thumbnail'),
    }))
    : [];

  // A photo hit on the map opens the photos it holds, as the gallery would.
  const openMapPhotos = (ids: string[]) => {
    const wanted = new Set(ids);
    const picked = allPhotos.filter((p) => wanted.has(String(p.id)));
    if (!token || picked.length === 0) return;
    setLightbox({
      photos: picked.map((p) => lightboxPhoto(p, token)),
      index: 0,
    });
  };

  // The map tab only exists while the timeline is not shared, so an entry is shown on the map itself.
  const focusEntryOnMap = (entryId: string) => {
    setActiveEntryId(entryId);
    mapRef.current?.focusMarker(entryId);
  };

  // Shared timeline renderer used in both layout modes
  const renderTimeline = () => (
    <div className="flex flex-col gap-6">
      {sortedDates.length === 0 && (
        <EmptyState scene="journey" title={t('journey.detail.noEntries')} />
      )}
      {/* The owner publishes a reading order; the reader may flip it. Only the order
          changes — the day colours and the stop numbers stay chronological. */}
      {sortedDates.length > 1 && (
        <div className="flex justify-end">
          <button
            type="button"
            onClick={() => setNewestFirst(!newestFirst)}
            aria-pressed={newestFirst}
            className="inline-flex items-center gap-1.5 rounded-full border border-zinc-200 px-3 py-1.5 text-[11px] font-semibold text-zinc-600 hover:border-zinc-400 dark:border-zinc-700 dark:text-zinc-300 dark:hover:border-zinc-500"
          >
            <ArrowUpDown size={12} />
            {newestFirst ? t('memories.newest') : t('memories.oldest')}
          </button>
        </div>
      )}
      {displayDates.map((date) => {
        const dayEntries = groupedEntries.get(date)!;
        const fd = formatDate(date, getIntlLanguage(locale));
        // Day index stays chronological even when the feed reads newest-first, so a
        // day keeps its colour and its number whichever way round it is shown.
        const dayIdx = sortedDates.indexOf(date);
        const dayColor = DAY_COLORS[dayIdx % DAY_COLORS.length];
        return (
          <div key={date} data-day={date}>
            {/* Day header */}
            <div className="mb-4 flex items-center gap-3">
              <div
                className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-xl text-[14px] font-bold text-white"
                style={{ background: dayColor }}
              >
                {dayIdx + 1}
              </div>
              <div>
                <div className="text-[14px] font-semibold text-zinc-900 first-letter:uppercase dark:text-white">{fd.weekday}</div>
                <div className="text-[11px] text-zinc-500">
                  {fd.monthDay}
                </div>
              </div>
            </div>

            {/* Entries */}
            <div className="flex flex-col gap-4 ps-[52px]">
              {dayEntries.map((entry) => {
                const photos = entry.photos || [];
                const mood = entry.mood ? MOOD_CONFIG[entry.mood] : null;
                const weather = entry.weather ? WEATHER_CONFIG[entry.weather] : null;
                const prosArr = entry.pros_cons?.pros ?? [];
                const consArr = entry.pros_cons?.cons ?? [];
                const hasProscons = prosArr.length > 0 || consArr.length > 0;
                const lightboxPhotos = photos.map((p) => lightboxPhoto(p, token!));

                const isActive = activeEntryId === String(entry.id);
                return (
                  <div
                    key={entry.id}
                    data-entry-id={String(entry.id)}
                    onMouseEnter={() => {
                      if (!desktopTwoColumn) return;
                      setActiveEntryId(String(entry.id));
                      mapRef.current?.highlightMarker(String(entry.id));
                    }}
                    style={
                      isActive && desktopTwoColumn
                        ? { outline: `2px solid ${dayColor}`, outlineOffset: '3px', borderRadius: '16px' }
                        : undefined
                    }
                    className="overflow-hidden rounded-2xl border border-zinc-200 bg-white dark:border-zinc-700 dark:bg-zinc-900"
                  >
                    {/* Photo area */}
                    {photos.length === 1 && (
                      <button
                        type="button"
                        className="relative block w-full cursor-pointer text-start"
                        onClick={() => setLightbox({ photos: lightboxPhotos, index: 0 })}
                      >
                        <div className={`relative h-64 w-full ${photos[0].media_type === 'video' ? 'bg-black' : ''}`}>
                          {!posterlessVideo(photos[0]) && (
                            <img
                              src={photoUrl(photos[0], token!, photos[0].media_type === 'video' ? 'thumbnail' : 'original')}
                              className={`h-full w-full ${photos[0].media_type === 'video' ? 'object-contain' : 'object-cover'
                                }`}
                              alt=""
                            />
                          )}

                          {photos[0].media_type === 'video' && (
                            <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                              <span className="flex h-12 w-12 items-center justify-center rounded-full bg-black/60 text-white backdrop-blur">
                                <Play size={20} className="ml-0.5" fill="currentColor" />
                              </span>
                            </div>
                          )}
                        </div>
                        <div
                          className="pointer-events-none absolute inset-x-0 bottom-0"
                          style={{
                            background:
                              'linear-gradient(to top, rgba(0,0,0,0.55) 0%, rgba(0,0,0,0.15) 60%, transparent 100%)',
                            height: '65%',
                          }}
                        />
                        {entry.location_name && (
                          <div className="absolute start-4 top-3">
                            <span className="inline-flex items-center gap-1 rounded-full bg-black/40 px-2.5 py-1 text-[10px] font-semibold text-white backdrop-blur-sm">
                              <MapPin size={10} className="flex-shrink-0" />
                              <span className="max-w-[200px] truncate">{formatLocationName(entry.location_name)}</span>
                            </span>
                          </div>
                        )}
                        {entry.title && (
                          <div className="pointer-events-none absolute bottom-4 inset-x-5">
                            <h3 className="text-[18px] font-bold leading-tight text-white drop-shadow-sm">
                              {entry.title}
                            </h3>
                          </div>
                        )}
                      </button>
                    )}
                    {photos.length === 2 && (
                      <div className="grid grid-cols-2 gap-0.5 overflow-hidden">
                        {photos.slice(0, 2).map((p, i) => (
                          <button
                            key={p.id}
                            type="button"
                            className={`relative block h-52 w-full cursor-pointer overflow-hidden ${p.media_type === 'video' ? 'bg-black' : ''
                              }`}
                            onClick={() => setLightbox({ photos: lightboxPhotos, index: i })}
                          >
                            {!posterlessVideo(p) && (
                              <img
                                src={photoUrl(p, token!, 'preview')}
                                alt=""
                                className={`h-full w-full ${p.media_type === 'video' ? 'object-contain' : 'object-cover'
                                  }`}
                              />
                            )}

                            {p.media_type === 'video' && (
                              <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                                <span className="flex h-10 w-10 items-center justify-center rounded-full bg-black/60 text-white backdrop-blur">
                                  <Play size={17} className="ml-0.5" fill="currentColor" />
                                </span>
                              </div>
                            )}
                          </button>
                        ))}
                      </div>
                    )}

                    {photos.length >= 3 && (
                      <div className="flex overflow-hidden" style={{ height: 280, gap: 2 }}>
                        <button
                          type="button"
                          className="min-w-0 flex-1 cursor-pointer"
                          onClick={() => setLightbox({ photos: lightboxPhotos, index: 0 })}
                        >
                          {posterlessVideo(photos[0]) ? (
                            <ClipTile />
                          ) : (
                            <img
                              src={photoUrl(photos[0], token!, 'preview')}
                              alt=""
                              className={`h-full w-full ${photos[0].media_type === 'video' ? 'object-contain bg-black' : 'object-cover'
                                }`}
                            />
                          )}
                        </button>
                        <div className="flex min-w-0 flex-1 flex-col" style={{ gap: 2 }}>
                          <button
                            type="button"
                            className="min-h-0 flex-1 cursor-pointer"
                            onClick={() => setLightbox({ photos: lightboxPhotos, index: 1 })}
                          >
                            {posterlessVideo(photos[1]) ? (
                              <ClipTile />
                            ) : (
                              <img
                                src={photoUrl(photos[1], token!, 'preview')}
                                alt=""
                                className={`h-full w-full ${photos[1].media_type === 'video' ? 'object-contain bg-black' : 'object-cover'
                                  }`}
                              />
                            )}
                          </button>
                          <button
                            type="button"
                            className="relative min-h-0 flex-1 cursor-pointer"
                            onClick={() => setLightbox({ photos: lightboxPhotos, index: 2 })}
                          >
                            {posterlessVideo(photos[2]) ? (
                              <ClipTile />
                            ) : (
                              <img
                                src={photoUrl(photos[2], token!, 'preview')}
                                alt=""
                                className={`h-full w-full ${photos[2].media_type === 'video' ? 'object-contain bg-black' : 'object-cover'
                                  }`}
                              />
                            )}
                            {photos.length > 3 && (
                              <div className="absolute inset-0 flex items-center justify-center bg-black/40">
                                <span className="flex items-center gap-1 text-[13px] font-semibold text-white">
                                  <Image size={13} /> +{photos.length - 3}
                                </span>
                              </div>
                            )}
                          </button>
                        </div>
                      </div>
                    )
                    }

                    {/* Content */}
                    {/* Stays a div: the story renders user markdown, links included,
                        and a link may not sit inside a <button>. */}
                    <div
                      role="button"
                      tabIndex={0}
                      className="cursor-pointer px-5 pb-5 pt-4"
                      onClick={() => setViewingEntry(entry)}
                      onKeyDown={(e) => {
                        if (e.target !== e.currentTarget) return;
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          setViewingEntry(entry);
                        }
                      }}
                    >
                      {/* Title (only when no single photo — photo has it in overlay) */}
                      {photos.length !== 1 && entry.title && (
                        <h3 className="mb-2 text-[16px] font-semibold leading-snug tracking-tight text-zinc-900 dark:text-white">
                          {entry.title}
                        </h3>
                      )}

                      {/* The number the map marker carries, so the timeline is the key
                          to the map rather than a second, unrelated numbering (#1962).
                          Outside the photo-count gate below: a single-photo entry puts
                          its title and location in the image overlay, but the stop
                          number has to be readable either way. */}
                      {stopNumberById.has(String(entry.id)) && (
                        <div className="mb-2">
                          <span
                            className="inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-full px-1.5 text-[10px] font-bold text-white"
                            style={{ background: dayColor }}
                          >
                            {stopNumberById.get(String(entry.id))}
                          </span>
                        </div>
                      )}

                      {/* Location + time badges */}
                      {(entry.location_name || entry.entry_time) && photos.length !== 1 && (
                        <div className="mb-2 flex flex-wrap items-center gap-2">
                          {entry.location_name && (
                            <span className="inline-flex items-center gap-1 text-[11px] text-zinc-500">
                              <MapPin size={11} className="flex-shrink-0" />
                              {formatLocationName(entry.location_name)}
                            </span>
                          )}
                          {entry.entry_time && (
                            <span className="inline-flex items-center gap-1 text-[11px] text-zinc-400">
                              <Clock size={11} />
                              {entry.entry_time.slice(0, 5)}
                            </span>
                          )}
                        </div>
                      )}
                      {entry.entry_time && photos.length === 1 && (
                        <div className="mb-2 flex items-center gap-1 text-[11px] text-zinc-400">
                          <Clock size={11} />
                          {entry.entry_time.slice(0, 5)}
                        </div>
                      )}

                      {/* Story */}
                      {entry.story && (
                        <div className="text-[13px] leading-relaxed text-zinc-700 dark:text-zinc-300">
                          <JournalBody text={entry.story} />
                        </div>
                      )}

                      {/* Pros & Cons */}
                      {hasProscons && (
                        <div
                          className={`mt-4 grid gap-3 ${prosArr.length > 0 && consArr.length > 0 ? 'grid-cols-2' : 'grid-cols-1'}`}
                        >
                          {prosArr.length > 0 && (
                            <div
                              className="rounded-xl border border-green-200 p-3 dark:border-green-800/30"
                              style={{ background: 'linear-gradient(180deg, #F0FDF4 0%, white 100%)' }}
                            >
                              <div className="mb-2 flex items-center gap-1 text-[10px] font-bold uppercase tracking-wide text-green-700">
                                <ThumbsUp size={10} /> Pros
                              </div>
                              {prosArr.map((p, i) => (
                                <div key={i} className="mb-1 flex items-start gap-1.5 text-[12px] text-green-900">
                                  <span className="mt-[6px] h-[5px] w-[5px] flex-shrink-0 rounded-full bg-green-500" />
                                  {p}
                                </div>
                              ))}
                            </div>
                          )}
                          {consArr.length > 0 && (
                            <div
                              className="rounded-xl border border-red-200 p-3 dark:border-red-800/30"
                              style={{ background: 'linear-gradient(180deg, #FEF2F2 0%, white 100%)' }}
                            >
                              <div className="mb-2 flex items-center gap-1 text-[10px] font-bold uppercase tracking-wide text-red-700">
                                <ThumbsDown size={10} /> Cons
                              </div>
                              {consArr.map((c, i) => (
                                <div key={i} className="mb-1 flex items-start gap-1.5 text-[12px] text-red-900">
                                  <span className="mt-[6px] h-[5px] w-[5px] flex-shrink-0 rounded-full bg-red-500" />
                                  {c}
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      )}

                      {/* Mood + weather */}
                      {(mood || weather) && (
                        <div className="mt-3 flex items-center gap-1.5 border-t border-zinc-100 pt-3 dark:border-zinc-800">
                          {mood && (
                            <span
                              className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-medium ${mood.bg} ${mood.text}`}
                            >
                              <mood.icon size={11} /> {mood.label}
                            </span>
                          )}
                          {weather && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-zinc-100 px-2 py-0.5 text-[10px] font-medium text-zinc-600 dark:bg-zinc-800 dark:text-zinc-400">
                              <weather.icon size={11} /> {weather.label}
                            </span>
                          )}
                        </div>
                      )}

                      {social.commentsOpen && (
                        <div className="mt-3 border-t border-edge-faint pt-3">
                          <GuestEntryComments entryId={entry.id} thread={social} />
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div >
        );
      })}
    </div >
  );

  // Shared gallery renderer
  const renderGallery = () => (
    <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3 md:grid-cols-4">
      {allPhotos.map((photo, idx) => (
        <button
          key={photo.id}
          type="button"
          className="relative block aspect-square w-full cursor-pointer overflow-hidden rounded-lg"
          onClick={() =>
            setLightbox({
              photos: allPhotos.map((p) => lightboxPhoto(p, token!)),
              index: idx,
            })
          }
        >
          {posterlessVideo(photo) ? (
            <ClipTile />
          ) : (
            <img
              src={photoUrl(photo, token!, 'thumbnail')}
              className={`h-full w-full transition-transform hover:scale-105 ${photo.media_type === 'video'
                ? 'object-contain bg-black'
                : 'object-cover'
                }`}
              alt=""
              loading="lazy"
            />
          )}
          {photo.media_type === 'video' && (
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
              <span className="flex h-9 w-9 items-center justify-center rounded-full bg-black/55 text-white backdrop-blur">
                <Play size={16} className="ml-0.5" fill="currentColor" />
              </span>
            </div>
          )}
        </button>
      ))}
    </div>
  );

  // The same frame as a shared trip (#2541): the planner's top bar, the journey as
  // a postcard, and the views as tabs that stay in reach. The mobile map view keeps
  // its own floating switch above the full screen map.
  const firstDate = sortedDates[0];
  const lastDate = sortedDates[sortedDates.length - 1];
  const heroStats = [
    { key: 'entries', value: stats.entries, label: t('journey.stats.entries', { count: stats.entries }) },
    { key: 'photos', value: stats.photos, label: t('journey.stats.photos', { count: stats.photos }) },
    { key: 'places', value: stats.places, label: t('journey.stats.places', { count: stats.places }) },
  ].filter(st => st.value > 0);
  const floatingSwitch = isMobile && view === 'timeline' && perms.share_timeline && perms.share_map;

  return (
    <div className="flex min-h-screen flex-col bg-surface-secondary" style={{ fontFamily: 'var(--font-system)' }}>
      <SharedTopBar title={journey.title} locale={locale} langOpen={showLangPicker} onLangOpenChange={setShowLangPicker} />
      <div className={`${PAGE_WIDTH} pt-5`}>
        <SharedHero
          trip={{ title: journey.title, description: journey.subtitle, cover_image: journey.cover_image, start_date: firstDate, end_date: lastDate }}
          stats={heroStats}
          action={social.canSubscribe ? <JourneyPublicFollow onSubscribe={social.subscribe} /> : undefined}
        />
        {!floatingSwitch && (
          <SharedTabBar tabs={availableViews.map(v => ({ id: v.id, label: v.label, icon: v.icon }))} active={view} onChange={id => setView(id as typeof view)} />
        )}
      </div>

      {/* Content */}
      {desktopTwoColumn ? (
        // ── Desktop two-column: scrollable timeline feed + sticky map ──────────
        <div className="mx-auto flex w-full max-w-[1440px]" style={{ alignItems: 'flex-start' }}>
          {/* Left: feed */}
          <div ref={feedRef} className="min-w-0 flex-1 px-8 py-6 xl:max-w-[50%]">
            {view === 'timeline' && perms.share_timeline && renderTimeline()}
            {view === 'gallery' && perms.share_gallery && renderGallery()}
            {/* Every day and its entries one click away, as in the journal itself (#2998). */}
            {view === 'timeline' && perms.share_timeline && sortedDates.length > 1 && (
              <div className="pointer-events-none sticky bottom-0 z-20 h-0">
                <div className="pointer-events-auto absolute inset-x-0 bottom-6 mx-auto w-fit">
                  <JourneyDayJump
                    feedRef={feedRef}
                    days={sortedDates.map((date, i) => ({
                      date,
                      color: DAY_COLORS[i % DAY_COLORS.length],
                      entries: (groupedEntries.get(date) ?? []).map(e => ({ id: e.id, title: e.title || e.location_name || t('journey.detail.newEntry') })),
                    }))}
                  />
                </div>
              </div>
            )}
          </div>

          {/* Right: sticky map — matches auth page aside proportions */}
          <aside
            className="flex-shrink-0"
            style={{
              width: '44%',
              minWidth: 420,
              maxWidth: 760,
              position: 'sticky',
              top: 0,
              height: '100dvh',
              paddingBlock: 16,
              paddingInlineEnd: 16,
              paddingInlineStart: 0,
              alignSelf: 'flex-start',
            }}
          >
            <div className="h-full overflow-hidden rounded-2xl border border-zinc-200 shadow-sm dark:border-zinc-800">
              <JourneyLayeredMap
                ref={mapRef}
                engine="leaflet"
                layers={mapLayers}
                onOpenEntry={handleMarkerClick}
                entryTitleOf={entryTitleOf}
                checkins={[]}
                entries={sidebarMapItems as any}
                photos={photoLayer}
                onPhotoClick={openMapPhotos}
                height={9999}
                fullScreen
                activeMarkerId={activeEntryId ?? undefined}
                onMarkerClick={handleMarkerClick}
                cartoApiKey={cartoApiKey}
              />
            </div>
          </aside>
        </div>
      ) : (
        // ── Single-column layout (mobile + desktop-without-map) ───────────────
        <div className="mx-auto w-full max-w-[900px] px-4 py-6 md:px-8">
          {/* Floating view toggle — visible above the fullscreen map on mobile */}
          {isMobile && view === 'timeline' && perms.share_timeline && perms.share_map && availableViews.length > 1 && (
            <div
              className="fixed inset-x-0 z-50 flex justify-center px-4"
              style={{ top: 'calc(env(safe-area-inset-top, 0px) + 12px)' }}
            >
              <div className="flex overflow-hidden rounded-lg border border-zinc-200 bg-white/90 shadow-lg backdrop-blur-lg dark:border-zinc-700 dark:bg-zinc-800/90">
                {availableViews.map((v) => (
                  <button type="button"
                    key={v.id}
                    onClick={() => setView(v.id)}
                    className={`flex items-center gap-1.5 px-3 py-[7px] text-[12px] font-medium ${view === v.id
                      ? 'bg-zinc-900 text-white dark:bg-white dark:text-zinc-900'
                      : 'text-zinc-500 hover:text-zinc-700 dark:hover:text-zinc-300'
                      }`}
                  >
                    <v.icon size={13} />
                    {v.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Mobile combined map+timeline (public, read-only) */}
          {isMobile && view === 'timeline' && perms.share_timeline && perms.share_map && (
            <MobileMapTimeline
              entries={timelineEntries}
              initialEntryId={openAtEntryId}
              mapEntries={sidebarMapItems as any}
              dark={document.documentElement.classList.contains('dark')}
              readOnly
              onEntryClick={(entry) => setViewingEntry(entry as any)}
              publicPhotoUrl={(photoId) => `/api/public/journey/${token}/photos/${photoId}/preview`}
              carouselBottom="calc(env(safe-area-inset-bottom, 16px) + 8px)"
              cartoApiKey={cartoApiKey}
              layers={mapLayers}
              entryTitleOf={entryTitleOf}
              photos={photoLayer}
              onPhotoClick={openMapPhotos}
              controlsTop={availableViews.length > 1 ? 'calc(env(safe-area-inset-top, 0px) + 56px)' : undefined}
              showMood={journey.show_mood !== 0}
              showWeather={journey.show_weather !== 0}
            />
          )}

          {/* Timeline (desktop, or mobile without map permission) */}
          {(!isMobile || !perms.share_map) && view === 'timeline' && perms.share_timeline && renderTimeline()}

          {/* Gallery */}
          {view === 'gallery' && perms.share_gallery && renderGallery()}

          {/* Map (standalone tab — only in single-column mode) */}
          {view === 'map' && perms.share_map && (
            <div className="overflow-hidden rounded-2xl border border-zinc-200 dark:border-zinc-700">
              <JourneyLayeredMap
                ref={mapRef}
                engine="leaflet"
                layers={mapLayers}
                onOpenEntry={focusEntryOnMap}
                entryTitleOf={entryTitleOf}
                checkins={[]}
                entries={sidebarMapItems as any}
                photos={photoLayer}
                onPhotoClick={openMapPhotos}
                height={500}
                cartoApiKey={cartoApiKey}
              />
            </div>
          )}
        </div>
      )}

      <SharedFooter />

      {/* Lightbox */}
      {lightbox && (
        <PhotoLightbox photos={lightbox.photos} startIndex={lightbox.index} onClose={() => setLightbox(null)} />
      )}

      {/* Mobile entry detail view (public share) */}
      {viewingEntry && (
        <MobileEntryView
          entry={viewingEntry as any}
          readOnly
          publicPhotoUrl={(photoId, size = 'original') =>
            `/api/public/journey/${token}/photos/${photoId}/${size}`
          }
          comments={social.commentsOpen ? <GuestEntryComments entryId={viewingEntry.id} thread={social} /> : undefined}
          onClose={() => setViewingEntry(null)}
          onEdit={() => { }}
          onDelete={() => { }}
          onPhotoClick={(photos, idx) =>
            setLightbox({
              photos: photos.map((p) => lightboxPhoto(p, token!)),
              index: idx,
            })
          }
        />
      )}
    </div>
  );
}
