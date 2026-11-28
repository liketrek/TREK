import { CalendarCheck, CalendarClock, Flag, Navigation, Plus, Radar, Star, Trash2, Undo2 } from 'lucide-react';
import React from 'react';
import CountryFlag from '../../components/shared/CountryFlag';
import { fs } from '../../components/shared/DialogShell';
import AtlasGlobeWishAdd from './AtlasGlobeWishAdd';
import {
  HubBar,
  HubDawarichEntry,
  HubEmpty,
  HubGhost,
  HubHero,
  HubIconButton,
  HubPill,
  HubPrimary,
  HubRow,
  HubRows,
  HubSection,
  HubTiles,
} from './atlasHubKit';
import { splitWishes, visitedOn, whenLabeller, wishCountry } from './atlasHubModel';
import type { BucketItem } from './atlasModel';
import type { AtlasGlobeState } from './useAtlasGlobe';

/**
 * The bucket list in the Atlas hub: how many wishes and how many came true as
 * the headline, the add form, then the open wishes (soonest first) and the
 * reached ones with when they were reached.
 */
export default function AtlasGlobeWishlist({ s }: { s: AtlasGlobeState }): React.ReactElement {
  const b = s.bucketState;
  const when = whenLabeller(s.language);
  const items = b.bucketList;
  const { open, reached, countries, nextDated } = splitWishes(items);
  const tiles = [
    { Icon: Flag, value: countries, label: s.t('atlas.countries', { count: countries }) },
    ...(nextDated
      ? [{ Icon: CalendarClock, value: when(nextDated.target_date) ?? '', label: s.t('atlas.globe.nextWish') }]
      : []),
  ];

  return (
    <div className="flex flex-col gap-5">
      {b.showBucketAdd && <AtlasGlobeWishAdd s={s} />}
      {s.dawarichEnabled && items.length > 0 && (
        <HubDawarichEntry
          title={s.t('atlas.globe.dawarichWishes')}
          hint={s.t('atlas.globe.dawarichWishesHint')}
          onClick={() => s.openDawarich('wishes')}
        />
      )}

      {items.length === 0 ? (
        !b.showBucketAdd && (
          <HubEmpty
            Icon={Star}
            title={s.t('atlas.bucketEmpty')}
            hint={s.t('atlas.bucketEmptyHint')}
            action={
              <HubPrimary Icon={Plus} onClick={() => b.setShowBucketAdd(true)}>
                {s.t('atlas.globe.newWish')}
              </HubPrimary>
            }
          />
        )
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-[1.2fr_1fr]">
            <HubHero
              value={items.length}
              unit={s.t('atlas.globe.wishes', { count: items.length })}
              glow="var(--warning)"
            >
              <HubBar share={reached.length / items.length} />
              <div className="mt-2 text-content-muted" style={fs(12, 'caption')}>
                {s.t('atlas.globe.wishesReached', { done: reached.length, count: items.length })}
              </div>
            </HubHero>
            <HubTiles cols={tiles.length > 1 ? 'grid-cols-2 sm:grid-cols-1' : 'grid-cols-1'} tiles={tiles} />
          </div>

          {open.length > 0 && (
            <HubSection
              title={s.t('atlas.globe.wishesOpen')}
              meta={open.length}
              action={
                !b.showBucketAdd && (
                  <HubGhost Icon={Plus} onClick={() => b.setShowBucketAdd(true)}>
                    {s.t('atlas.globe.newWish')}
                  </HubGhost>
                )
              }
            >
              <HubRows>
                {open.map((item) => (
                  <WishRow key={item.id} s={s} item={item} when={when(item.target_date)} />
                ))}
              </HubRows>
            </HubSection>
          )}
          {reached.length > 0 && (
            <HubSection
              title={s.t('atlas.globe.wishesDone')}
              meta={reached.length}
              action={
                !open.length &&
                !b.showBucketAdd && (
                  <HubGhost Icon={Plus} onClick={() => b.setShowBucketAdd(true)}>
                    {s.t('atlas.globe.newWish')}
                  </HubGhost>
                )
              }
            >
              <HubRows>
                {reached.map((item) => (
                  <WishRow key={item.id} s={s} item={item} when={when(item.target_date)} />
                ))}
              </HubRows>
            </HubSection>
          )}
        </>
      )}
    </div>
  );
}

function WishRow({ s, item, when }: { s: AtlasGlobeState; item: BucketItem; when: string | null }): React.ReactElement {
  const b = s.bucketState;
  const done = !!item.visited_at;
  const a2 = wishCountry(item.country_code);
  const country = a2 ? s.resolveName(a2) : null;
  const byRecording = item.visited_source === 'dawarich';
  const sub = [country && country !== item.name ? country : null, item.notes].filter(Boolean).join(', ');
  return (
    <HubRow>
      <span className="grid size-9 flex-none place-items-center rounded-full bg-surface-card">
        {a2 ? <CountryFlag code={a2} size={18} /> : <Star size={15} className="text-warning" />}
      </span>
      <span className="min-w-0 flex-1">
        <span
          className={`block truncate font-medium ${done ? 'text-content-muted line-through' : 'text-content'}`}
          style={fs(13.5, 'body')}
        >
          {item.name}
        </span>
        {sub && (
          <span className="block truncate text-content-muted" style={fs(11.5, 'caption')}>
            {sub}
          </span>
        )}
      </span>
      {done ? (
        <HubPill tone="var(--success)">
          {byRecording ? <Radar size={11} /> : <CalendarCheck size={11} />} {visitedOn(item, s.language)}
        </HubPill>
      ) : (
        when && (
          <HubPill>
            <CalendarClock size={11} /> {when}
          </HubPill>
        )
      )}
      {done && byRecording && (
        <HubIconButton label={s.t('dawarich.bucket.clearVisit')} onClick={() => void b.handleClearBucketVisit(item.id)}>
          <Undo2 size={14} />
        </HubIconButton>
      )}
      {item.lat && item.lng ? (
        <HubIconButton
          label={s.t('atlas.globe.showOnGlobe')}
          onClick={() => s.flyToPoint(Number(item.lng), Number(item.lat))}
        >
          <Navigation size={14} />
        </HubIconButton>
      ) : null}
      <HubIconButton
        danger
        label={s.t('atlas.removeFromBucket')}
        onClick={() => void b.handleDeleteBucketItem(item.id)}
      >
        <Trash2 size={14} />
      </HubIconButton>
    </HubRow>
  );
}
