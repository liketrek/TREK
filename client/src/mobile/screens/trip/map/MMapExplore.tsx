import { AlertTriangle, Check, ChevronDown, Loader2, RotateCw, Search } from 'lucide-react';
import { createElement, useState } from 'react';
import type { ExplorePoiCategory } from '../../../../components/Map/usePoiCategories';
import { findPoiCategory } from '../../../../components/Map/usePoiCategories';
import type { usePoiExplore } from '../../../../components/Map/usePoiExplore';
import { useTranslation } from '../../../../i18n';
import MIconBtn from '../../../components/MIconBtn';
import MSheet from '../../../components/MSheet';
import { INNER_CLS, TileHeader } from '../sheets/MTripSheetUi';

export default function MMapExplore({ poi }: { poi: ReturnType<typeof usePoiExplore> }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [activeKey] = poi.active;
  const active = activeKey ? findPoiCategory(poi.categories, activeKey) : undefined;
  const busy = active && poi.loadingKeys.has(active.key);
  const failed = active && poi.errorKeys.has(active.key);
  const searchLabel = t('poi.searchThisArea');
  const LeadingIcon = busy ? Loader2 : (active?.Icon ?? Search);

  const renderChoices = (choices: ExplorePoiCategory[]) => (
    <div className={`divide-y divide-[color:var(--m-rowbr)] overflow-hidden rounded-[18px] ${INNER_CLS}`}>
      {choices.map(({ key, label, Icon, color }) => (
        <button
          key={key}
          type="button"
          aria-pressed={poi.active.has(key)}
          onClick={() => {
            poi.toggle(key);
            setOpen(false);
          }}
          className="flex min-h-11 w-full items-center gap-2.5 px-3 py-2 text-start text-body font-medium"
        >
          <span
            className="grid size-8 flex-none place-items-center rounded-lg"
            style={{ background: `color-mix(in srgb, ${color} 12%, var(--m-ic))`, color }}
          >
            <Icon size={16} aria-hidden />
          </span>
          <span className="min-w-0 flex-1 break-words">{label}</span>
          {poi.active.has(key) && <Check size={17} className="flex-none" aria-hidden />}
        </button>
      ))}
    </div>
  );

  return (
    <>
      <div className="pointer-events-auto flex max-w-full items-center gap-2">
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-haspopup="dialog"
          aria-busy={busy}
          className="flex min-h-11 min-w-0 items-center gap-2 rounded-full border border-[color:var(--m-gbr)] bg-[color:var(--m-glass)] px-4 text-body font-semibold text-m-ink backdrop-blur-xl"
        >
          {createElement(LeadingIcon, {
            size: 16,
            className: `flex-none ${busy ? 'motion-safe:animate-spin' : ''}`,
            'aria-hidden': true,
          })}
          <span className="truncate">{active?.label ?? searchLabel}</span>
          <ChevronDown size={15} className="flex-none text-m-muted" aria-hidden />
        </button>
        {active && (poi.moved || failed) && (
          <MIconBtn ariaLabel={searchLabel} size={44} onClick={poi.searchArea}>
            {failed ? (
              <AlertTriangle size={17} className="text-[color:var(--m-st-pending)]" aria-hidden />
            ) : (
              <RotateCw size={17} aria-hidden />
            )}
          </MIconBtn>
        )}
      </div>
      <MSheet open={open} onClose={() => setOpen(false)} variant="card" material="glass" ariaLabel={searchLabel}>
        <div className="flex-none px-4 pt-4">
          <TileHeader
            icon={<Search size={19} aria-hidden />}
            title={searchLabel}
            onClose={() => setOpen(false)}
            closeLabel={t('common.close')}
          />
        </div>
        <div className="m-scroll-fade mt-2 min-h-0 flex-1 space-y-3 overflow-y-auto px-4 pb-4 pt-2">
          {renderChoices(poi.categories.core)}
          {poi.categories.plugin.length > 0 && (
            <section aria-label={t('poi.pluginCategories')}>
              <h3 className="mb-1.5 text-caption font-medium text-m-muted">{t('poi.pluginCategories')}</h3>
              {renderChoices(poi.categories.plugin)}
            </section>
          )}
        </div>
      </MSheet>
    </>
  );
}
