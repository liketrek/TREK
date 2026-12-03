import { CalendarDays, CalendarRange, Check, Search } from 'lucide-react';
import { useCallback, useMemo, useState } from 'react';
import { useTranslation } from '../../../../i18n';
import type { Day, TranslationFn } from '../../../../types';
import { dayDate, dayLabel } from '../../../../utils/dayLabel';
import { textMatchesSearch } from '../../../../utils/placeSearch';
import MSheet from '../../../components/MSheet';
import { INNER_CLS, SHEET_SECONDARY, TileHeader } from './MTripSheetUi';

interface MDayPickerSheetProps {
  open: boolean;
  onClose: () => void;
  days: Day[];
  selectedDayId: number | null;
  todayDayId: number | null;
  onSelect: (id: number) => void;
  onAllDays?: () => void;
  onManage?: () => void;
  t: TranslationFn;
}

const ROW_CLS = 'flex min-h-[52px] w-full items-center gap-3 px-3 py-2 text-start text-body font-medium';

export default function MDayPickerSheet({
  open,
  onClose,
  days,
  selectedDayId,
  todayDayId,
  onSelect,
  onAllDays,
  onManage,
  t,
}: MDayPickerSheetProps) {
  const { locale } = useTranslation();
  const [query, setQuery] = useState('');
  const close = () => {
    setQuery('');
    onClose();
  };
  const selectedRef = useCallback(
    (el: HTMLButtonElement | null) => {
      if (open && !query) el?.scrollIntoView?.({ block: 'nearest' });
    },
    [open, query]
  );
  const label = t('planner.days');
  const entries = useMemo(
    () =>
      days.map((day, index) => {
        const number = day.day_number ?? index + 1;
        const date = day.date && dayDate(day.date, locale);
        const title = dayLabel(day, index, t, locale);
        return { day, number, date, title };
      }),
    [days, locale, t]
  );
  const rows = query.trim()
    ? entries.filter(({ day, number, date, title }) =>
        textMatchesSearch([title, date, day.date, String(number), t('planner.dayN', { n: number })], query)
      )
    : entries;

  return (
    <MSheet open={open} onClose={close} variant="card" material="glass" ariaLabel={label}>
      <div className="flex-none px-4 pt-4">
        <TileHeader
          icon={<CalendarRange size={19} aria-hidden />}
          title={label}
          onClose={close}
          closeLabel={t('common.close')}
        />
        {days.length >= 8 && (
          <label className="mt-3 flex min-h-11 items-center gap-2 rounded-full border border-[color:var(--m-rowbr)] bg-[color:var(--m-ic)] px-3 text-m-muted focus-within:ring-1 focus-within:ring-[color:var(--m-act)]">
            <Search size={16} aria-hidden />
            <input
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              aria-label={t('common.search')}
              placeholder={t('common.search')}
              enterKeyHint="search"
              className="min-w-0 flex-1 bg-transparent py-2 text-body text-m-ink outline-none"
            />
          </label>
        )}
        {onAllDays && (
          <button
            type="button"
            className={`mt-2.5 rounded-[18px] ${INNER_CLS} ${ROW_CLS}`}
            onClick={() => {
              setQuery('');
              onAllDays();
            }}
            aria-pressed={selectedDayId == null}
          >
            <CalendarDays size={18} className="flex-none text-m-muted" aria-hidden />
            <span className="flex-1">{t('mobileTrip.allDays')}</span>
            {selectedDayId == null && <Check size={17} aria-hidden />}
          </button>
        )}
      </div>
      <div className="m-scroll-fade mt-2 min-h-0 flex-1 overflow-y-auto px-4 pb-4 pt-2">
        <div className={`divide-y divide-[color:var(--m-rowbr)] overflow-hidden rounded-[18px] ${INNER_CLS}`}>
          {rows.map(({ day, number, date, title }) => (
            <button
              key={day.id}
              type="button"
              ref={day.id === selectedDayId ? selectedRef : undefined}
              aria-current={day.id === selectedDayId ? 'true' : undefined}
              className={ROW_CLS}
              onClick={() => {
                setQuery('');
                onSelect(day.id);
              }}
            >
              <span
                aria-hidden
                className="grid size-8 flex-none place-items-center rounded-full bg-[color:var(--m-ic)] text-caption font-semibold tabular-nums text-m-muted"
              >
                {number}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate">{title}</span>
                {date && date !== title && <span className="block truncate text-caption text-m-muted">{date}</span>}
              </span>
              {day.id === todayDayId && (
                <span className="flex-none rounded-full bg-[color:var(--m-ic)] px-2 py-1 text-caption text-m-muted">
                  {t('mobileTrip.today')}
                </span>
              )}
              {day.id === selectedDayId && <Check size={17} className="flex-none" aria-hidden />}
            </button>
          ))}
          {rows.length === 0 && (
            <p className="px-3 py-3 text-body text-m-muted">{t('collections.empty.noMatchTitle')}</p>
          )}
        </div>
      </div>
      {onManage && (
        <div className="flex flex-none justify-end border-t border-[color:var(--m-rowbr)] px-4 py-3">
          <button
            type="button"
            className={SHEET_SECONDARY}
            onClick={() => {
              setQuery('');
              onManage();
            }}
          >
            {t('dayplan.reorderDays')}
          </button>
        </div>
      )}
    </MSheet>
  );
}
