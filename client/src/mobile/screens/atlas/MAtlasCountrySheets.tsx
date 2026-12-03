import { Briefcase, CalendarClock } from 'lucide-react';
import React from 'react';
import { useNavigate } from 'react-router';
import AtlasCountryPlaces from '../../../components/Atlas/AtlasCountryPlaces';
import CountryFlag from '../../../components/shared/CountryFlag';
import { countryStatus } from '../../../pages/atlas/atlasModel';
import type { AtlasGlobeState } from '../../../pages/atlas/useAtlasGlobe';
import MProgress from '../../components/MProgress';
import MSheet from '../../components/MSheet';
import { FormSheetBody, FormSheetHeader, FormSheetSection } from '../trip/sheets/PlSheetChrome';
import MAtlasCountryPopup from './MAtlasCountryPopup';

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
        form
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
  const subtitle = row
    ? `${row.tripCount} ${s.t('atlas.trips', { count: row.tripCount })}, ${row.placeCount} ${s.t('atlas.places', { count: row.placeCount })}`
    : undefined;
  return (
    <>
      <FormSheetHeader
        leading={
          <span className="grid size-10 flex-none place-items-center rounded-[13px] bg-m-ic">
            <CountryFlag code={d.a2} size={24} />
          </span>
        }
        title={s.resolveName(d.a2)}
        subtitle={subtitle}
        onClose={s.closeDialogs}
        closeLabel={s.t('common.close')}
      />
      <FormSheetBody className="space-y-3">
        {row && countryStatus(row) !== 'visited' && (
          <span className="inline-flex items-center gap-1.5 rounded-full bg-m-ic px-2.5 py-1 text-caption font-semibold text-m-muted">
            <CalendarClock size={14} aria-hidden /> {s.t('atlas.planned')}
          </span>
        )}

        {progress && progress.total > 0 && (
          <FormSheetSection>
            <div className="flex items-baseline justify-between">
              <span className="text-caption text-m-muted">{s.t('atlas.regions')}</span>
              <span className="text-body font-bold tabular-nums text-m-ink">
                {progress.visited} / {progress.total}
              </span>
            </div>
            <MProgress
              value={(progress.visited / Math.max(1, progress.total)) * 100}
              color="var(--m-act)"
              height={6}
              className="mt-2 !bg-m-sheetop"
            />
          </FormSheetSection>
        )}

        {tripsWithoutPlaces.length > 0 && (
          <div className="flex gap-2 overflow-x-auto">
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

        <div>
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
            className="min-h-11 w-full rounded-xl bg-m-ic px-3 py-2 text-control font-semibold"
            style={{ color: 'var(--m-st-danger)' }}
          >
            {s.t('atlas.unmark')}
          </button>
        )}
      </FormSheetBody>
    </>
  );
}
