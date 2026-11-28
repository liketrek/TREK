import { Briefcase, CalendarClock, X } from 'lucide-react';
import React from 'react';
import { useNavigate } from 'react-router';
import AtlasCountryPlaces from '../../../components/Atlas/AtlasCountryPlaces';
import CountryFlag from '../../../components/shared/CountryFlag';
import { countryStatus } from '../../../pages/atlas/atlasModel';
import type { AtlasGlobeState } from '../../../pages/atlas/useAtlasGlobe';
import MIconBtn from '../../components/MIconBtn';
import MProgress from '../../components/MProgress';
import MSheet from '../../components/MSheet';
import MAtlasCountryPopup from './MAtlasCountryPopup';
import { M_CARD } from './hub/mHubKit';

/**
 * The globe's country and region sheets on the phone: the action card (mark,
 * wish, take off) and a country's own sheet with its trips and places.
 */
export default function MAtlasCountrySheets({ s }: { s: AtlasGlobeState }): React.ReactElement {
  return (
    <>
      <MAtlasCountryPopup
        atlas={{
          t: s.t,
          confirmAction: s.confirmAction,
          setConfirmAction: (v) => {
            s.setConfirmAction(v);
            if (typeof v !== 'function' && v === null) s.closeDialogs();
          },
          executeConfirmAction: s.executeConfirmAction,
          setData: s.setData,
          visitedRegions: s.regions,
          setVisitedRegions: s.setRegions,
          bucketList: s.bucket,
          setBucketList: s.setBucket,
          handleDeleteBucketItem: s.handleDeleteBucketItem,
        }}
      />
      <MSheet
        open={!!s.detail}
        onClose={s.closeDialogs}
        variant="bottom"
        ariaLabel={s.detail ? s.resolveName(s.detail.a2) : ''}
      >
        {s.detail && <CountrySheet s={s} />}
      </MSheet>
    </>
  );
}

function CountrySheet({ s }: { s: AtlasGlobeState }): React.ReactElement | null {
  const navigate = useNavigate();
  const d = s.detail;
  if (!d) return null;
  const row = s.data?.countries.find((c) => c.code === d.a2);
  const progress = s.progress;
  const placedTrips = new Set((d.data?.places ?? []).map((p) => p.trip_id));
  const tripsWithoutPlaces = (d.data?.trips ?? []).filter((trip) => !placedTrips.has(trip.id));
  const openTrip = (id: number) => navigate(`/trips/${id}`);
  return (
    <div className="flex min-h-0 flex-col overflow-y-auto px-5 pb-6 pt-5">
      <div className="flex items-center gap-3">
        <CountryFlag code={d.a2} size={30} />
        <div className="min-w-0 flex-1">
          <div className="truncate text-title font-bold text-m-ink">{s.resolveName(d.a2)}</div>
          {row && (
            <div className="text-caption text-m-muted">
              {row.tripCount} {s.t('atlas.trips', { count: row.tripCount })}, {row.placeCount}{' '}
              {s.t('atlas.places', { count: row.placeCount })}
            </div>
          )}
        </div>
        <MIconBtn variant="neutral" size={34} ariaLabel={s.t('common.close')} onClick={s.closeDialogs}>
          <X size={17} />
        </MIconBtn>
      </div>

      {row && countryStatus(row) !== 'visited' && (
        <span className="mt-3 inline-flex items-center gap-1.5 self-start rounded-full bg-[color:var(--m-ic)] px-2.5 py-1 text-caption font-semibold text-m-muted">
          <CalendarClock size={12} /> {s.t('atlas.planned')}
        </span>
      )}

      {progress && progress.total > 0 && (
        <div className={`${M_CARD} mt-4 px-4 py-3.5`}>
          <div className="flex items-baseline justify-between">
            <span className="text-caption text-m-muted">{s.t('atlas.regions')}</span>
            <span className="text-body font-bold tabular-nums text-m-ink">
              {progress.visited} / {progress.total}
            </span>
          </div>
          <MProgress value={(progress.visited / Math.max(1, progress.total)) * 100} height={6} className="mt-2" />
        </div>
      )}

      {tripsWithoutPlaces.length > 0 && (
        <div className="-mx-5 mt-4 flex gap-2 overflow-x-auto px-5">
          {tripsWithoutPlaces.map((trip) => (
            <button
              key={trip.id}
              type="button"
              onClick={() => openTrip(trip.id)}
              className="inline-flex flex-none items-center gap-1.5 rounded-full bg-[color:var(--m-ic)] px-3 py-2 text-caption font-semibold text-m-ink"
            >
              <Briefcase size={13} className="text-m-muted" /> {trip.title}
            </button>
          ))}
        </div>
      )}

      <div className="mt-4">
        {d.data ? (
          <AtlasCountryPlaces variant="mobile" detail={d.data} onOpenTrip={openTrip} />
        ) : (
          <div className="flex justify-center py-8">
            <div className="size-6 animate-spin rounded-full border-2 border-[color:var(--m-rowbr)] border-t-[color:var(--m-ink)]" />
          </div>
        )}
      </div>

      {d.data?.manually_marked && (
        <button
          type="button"
          onClick={s.askUnmarkDetail}
          className="mt-5 w-full rounded-[16px] bg-[color:var(--m-ic)] py-3 text-body font-semibold"
          style={{ color: 'var(--m-st-danger)' }}
        >
          {s.t('atlas.unmark')}
        </button>
      )}
    </div>
  );
}
