import { Search } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { searchText } from '../../../../components/Planner/bookings/bookingsModel';
import {
  listSections,
  useReservationListFilter,
} from '../../../../components/Planner/bookings/useReservationListFilter';
import type { Reservation } from '../../../../types';
import MDancingTrek from '../../../components/MDancingTrek';
import { CardGrid, CountPill, GROUP_HEADER_SURFACE, SectionHeader, TabScroller, TravelerFilterRow } from './tabChrome';
import type { MTabScreenProps } from './tabModel';

export default function MReservationList({
  planner,
  reservations,
  kind,
  renderRow,
}: {
  planner: MTabScreenProps['planner'];
  reservations: Reservation[];
  kind: 'bookings' | 'transport';
  renderRow: (reservation: Reservation, showStatus: boolean) => ReactNode;
}) {
  const { t, days, tripMembers } = planner;
  const [query, setQuery] = useState('');
  const search = query.trim().toLowerCase();
  const {
    travelerFilter,
    groups,
    showTravelerFilter,
    toggleTravelerFilter,
    clearTravelerFilter,
    collapsed,
    toggleSection,
  } = useReservationListFilter(
    reservations,
    days,
    tripMembers.length,
    search
      ? (reservation) =>
          searchText(
            reservation,
            t(`reservations.type.${reservation.type}`),
            !planner.settings.blur_booking_codes
          ).includes(search)
      : undefined
  );
  const sections = listSections(groups, t);
  const searchLabel = t('reservations.searchPlaceholder');

  return (
    <TabScroller wide="full">
      {reservations.length === 0 ? (
        <div className="flex min-h-full flex-col items-center justify-center px-8 py-10 text-center">
          <MDancingTrek scene={kind} className="mb-2" />
          <p className="text-caption text-m-muted">
            {t(kind === 'bookings' ? 'mobileTrip.bookingsEmpty' : 'mobileTrip.transportsEmpty')}
          </p>
        </div>
      ) : (
        <>
          <div className="flex items-center gap-2 wide:max-w-[428px]">
            <div
              role="search"
              className="flex h-11 min-w-0 flex-1 items-center gap-2 rounded-full border border-m-rowbr bg-m-sheetop px-3 focus-within:ring-1 focus-within:ring-m-act"
            >
              <Search size={16} className="flex-none text-m-muted" aria-hidden />
              <input
                type="search"
                enterKeyHint="search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                aria-label={searchLabel}
                placeholder={searchLabel}
                className="min-w-0 flex-1 bg-transparent text-body text-m-ink outline-none placeholder:text-m-faint"
              />
            </div>
            {showTravelerFilter && (
              <TravelerFilterRow
                members={tripMembers}
                active={travelerFilter}
                onToggle={toggleTravelerFilter}
                onClear={clearTravelerFilter}
                label={t('reservations.travelers.label')}
                allLabel={t('common.all')}
              />
            )}
          </div>
          {sections.length === 0 ? (
            <p role="status" className="px-3 py-8 text-center text-caption text-m-muted">
              {t('reservations.noMatches')}
            </p>
          ) : (
            sections.map((section) => (
              <div key={section.id}>
                {search ? (
                  <h2
                    className={`${GROUP_HEADER_SURFACE} mb-0.5 mt-4 flex items-center gap-2 text-control font-semibold`}
                  >
                    {section.label}
                    <CountPill>{section.rows.length}</CountPill>
                  </h2>
                ) : (
                  <SectionHeader
                    label={section.label}
                    count={section.rows.length}
                    open={!collapsed[section.id]}
                    onToggle={() => toggleSection(section.id)}
                    prominent
                  />
                )}
                {(search || !collapsed[section.id]) && (
                  <CardGrid>
                    {section.rows.map((reservation) => renderRow(reservation, section.id === 'past'))}
                  </CardGrid>
                )}
              </div>
            ))
          )}
        </>
      )}
    </TabScroller>
  );
}
