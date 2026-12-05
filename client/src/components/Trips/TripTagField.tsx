import { MAX_TRIP_TAGS, TRIP_TAG_NAME_MAX, tripTagKey, uniqueTripTags } from '@trek/shared';
import { Plus, X } from 'lucide-react';
import { useCallback, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useOverlay } from '../../hooks/overlayStack';
import { useAnchoredPosition } from '../../hooks/useAnchoredPosition';
import { useTranslation } from '../../i18n';
import { tripRepo } from '../../repo/tripRepo';
import { tripTagOptions } from './tripTags';

const chip = 'inline-flex min-w-0 max-w-full items-center gap-1 rounded-full px-2.5 py-1 text-caption font-medium';
const selectedFill = 'bg-[color:var(--m-act,var(--bg-inverse))] text-[color:var(--m-actfg,var(--text-inverse))]';
const selectedChip = `${chip} ${selectedFill}`;

export function TripTagChips({
  tags,
  className = '',
  chipClassName = selectedChip,
  limit = tags?.length ?? 0,
}: {
  tags?: string[];
  className?: string;
  chipClassName?: string;
  limit?: number;
}) {
  if (!tags?.length) return null;
  return (
    <div className={`flex min-w-0 flex-wrap gap-1.5 ${className}`} title={tags.join(', ')}>
      {tags.slice(0, limit).map((tag) => (
        <span key={tripTagKey(tag)} className={chipClassName}>
          <span dir="auto" className="truncate">
            {tag}
          </span>
        </span>
      ))}
      {tags.length > limit && <span className={chipClassName}>+{tags.length - limit}</span>}
    </div>
  );
}

function availableTags(options: string[], selected: Set<string>, query: string, unavailable: boolean) {
  if (unavailable) return [];
  return options.filter((tag) => !selected.has(tripTagKey(tag)) && tripTagKey(tag).includes(query)).slice(0, 6);
}

function ReadOnlyTripTags({
  tags,
  label,
  labelClass,
  className,
}: {
  tags: string[];
  label: string;
  labelClass: string;
  className: string;
}) {
  if (!tags.length) return null;
  return (
    <div className={className}>
      <div className={labelClass}>{label}</div>
      <TripTagChips tags={tags} className="mt-1.5" />
    </div>
  );
}

export function TripTagField({
  tags,
  draft,
  onChange,
  onDraftChange,
  readOnly,
  inputClass,
  labelClass,
  className = '',
}: {
  tags: string[];
  draft: string;
  onChange: (tags: string[]) => void;
  onDraftChange: (draft: string) => void;
  readOnly?: boolean;
  inputClass: string;
  labelClass: string;
  className?: string;
}) {
  const { t, locale } = useTranslation();
  const id = useId();
  const menuId = `${id}-suggestions`;
  const inputRef = useRef<HTMLInputElement>(null);
  const rowRef = useRef<HTMLDivElement | null>(null);
  const boundaryRef = useRef<HTMLElement | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const request = useRef<Promise<unknown> | null>(null);
  const [active, setActive] = useState(false);
  const [highlighted, setHighlighted] = useState(-1);
  const [options, setOptions] = useState<string[]>([]);
  const selected = new Set(tags.map((tag) => tripTagKey(tag)));
  const draftKey = tripTagKey(draft);
  const atLimit = tags.length >= MAX_TRIP_TAGS;
  const canAdd = !atLimit && draftKey.length > 0 && !selected.has(draftKey);
  const suggestions = availableTags(options, selected, draftKey, !!readOnly || atLimit);
  const setAnchor = useCallback((row: HTMLDivElement | null) => {
    rowRef.current = row;
    boundaryRef.current = row?.closest<HTMLElement>('.overflow-y-auto') ?? null;
  }, []);
  const closeMenu = useCallback(() => {
    setActive(false);
    setHighlighted(-1);
  }, []);
  const position = useAnchoredPosition(rowRef, active && suggestions.length > 0, {
    estimatedHeight: 116,
    boundary: { ref: boundaryRef, onAnchorHidden: closeMenu },
  });
  const menuOpen = active && suggestions.length > 0 && !!position;
  const activeTag = menuOpen ? suggestions[highlighted] : undefined;
  const { flipped, ...menuStyle } = position ?? { flipped: false };
  useOverlay(menuOpen, closeMenu, true);

  const add = (name: string) => {
    if (atLimit || !tripTagKey(name)) return;
    onChange(uniqueTripTags([...tags, name]));
    onDraftChange('');
    setHighlighted(-1);
    inputRef.current?.focus({ preventScroll: true });
  };

  if (readOnly) {
    return (
      <ReadOnlyTripTags tags={tags} label={t('mobileJourney.tags')} labelClass={labelClass} className={className} />
    );
  }

  return (
    <div
      className={`relative space-y-2 ${className}`}
      onBlur={(event) => {
        if (event.relatedTarget !== inputRef.current && !menuRef.current?.contains(event.relatedTarget)) closeMenu();
      }}
    >
      {atLimit ? (
        <span className={labelClass}>{t('mobileJourney.tags')}</span>
      ) : (
        <label htmlFor={id} className={labelClass}>
          {t('mobileJourney.tags')}
        </label>
      )}
      {tags.length > 0 && (
        <div className="flex min-w-0 flex-wrap gap-1.5">
          {tags.map((tag) => (
            <span key={tripTagKey(tag)} className={`trek-form-chip ${selectedChip} py-0 pe-0`}>
              <span className="truncate" dir="auto" title={tag}>
                {tag}
              </span>
              <button
                type="button"
                aria-label={`${t('common.remove')}: ${tag}`}
                onClick={() => onChange(tags.filter((name) => tripTagKey(name) !== tripTagKey(tag)))}
                className="grid size-8 shrink-0 place-items-center rounded-full hover:opacity-75 focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-4 focus-visible:outline-current"
              >
                <X size={14} aria-hidden />
              </button>
            </span>
          ))}
        </div>
      )}
      {!atLimit && (
        <div ref={setAnchor} className="flex items-center gap-2">
          <input
            ref={inputRef}
            id={id}
            type="text"
            autoComplete="off"
            dir="auto"
            maxLength={TRIP_TAG_NAME_MAX}
            placeholder={t('dashboard.tags.placeholder')}
            value={draft}
            role="combobox"
            aria-autocomplete="list"
            aria-expanded={menuOpen}
            aria-controls={menuOpen ? menuId : undefined}
            aria-activedescendant={activeTag ? `${menuId}-${highlighted}` : undefined}
            onChange={(event) => {
              onDraftChange(event.target.value);
              setActive(true);
              setHighlighted(-1);
            }}
            onFocus={() => {
              setActive(true);
              request.current ??= tripRepo
                .list()
                .then(({ trips, archivedTrips }) => setOptions(tripTagOptions([...trips, ...archivedTrips], locale)))
                .catch(() => {
                  request.current = null;
                });
            }}
            onKeyDown={(event) => {
              if (event.nativeEvent.isComposing) return;
              if ((event.key === 'ArrowDown' || event.key === 'ArrowUp') && suggestions.length) {
                event.preventDefault();
                const backwards = event.key === 'ArrowUp';
                const last = suggestions.length - 1;
                const next = backwards
                  ? highlighted <= 0
                    ? last
                    : highlighted - 1
                  : highlighted >= last
                    ? 0
                    : highlighted + 1;
                setActive(true);
                setHighlighted(next);
                menuRef.current?.children[next]?.scrollIntoView({ block: 'nearest' });
              }
              if (event.key === 'Enter' && (activeTag || draftKey)) {
                event.preventDefault();
                if (activeTag || canAdd) add(activeTag ?? draft);
              }
            }}
            className={`min-w-0 flex-1 ${inputClass}`}
          />
          <button
            type="button"
            aria-label={t('mobileJourney.addTag')}
            title={t('mobileJourney.addTag')}
            onClick={() => add(draft)}
            disabled={!canAdd}
            className={`trek-form-control trek-form-square grid size-11 shrink-0 place-items-center rounded-[10px] border focus-visible:ring-2 focus-visible:ring-accent ${canAdd ? `border-transparent ${selectedFill} hover:opacity-85` : 'border-edge bg-transparent text-content opacity-50'}`}
          >
            <Plus size={19} aria-hidden />
          </button>
        </div>
      )}
      {menuOpen &&
        position &&
        createPortal(
          <div
            ref={menuRef}
            id={menuId}
            className="trek-select-menu fixed z-[var(--z-overlay)] flex flex-wrap content-start gap-1.5 overflow-y-auto overscroll-contain rounded-xl border border-edge bg-surface-card p-2 shadow-lg"
            data-side={flipped ? 'top' : 'bottom'}
            style={menuStyle}
            role="listbox"
            aria-label={t('dashboard.tags.existing')}
          >
            {suggestions.map((tag, index) => (
              <button
                type="button"
                key={tripTagKey(tag)}
                id={`${menuId}-${index}`}
                role="option"
                aria-selected={index === highlighted}
                tabIndex={-1}
                className={`${chip} min-h-8 border border-edge text-content hover:bg-surface-hover ${index === highlighted ? 'bg-surface-hover' : 'bg-surface-card'}`}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => add(tag)}
              >
                <Plus className="shrink-0" size={12} aria-hidden />
                <span dir="auto" className="truncate">
                  {tag}
                </span>
              </button>
            ))}
          </div>,
          document.body
        )}
    </div>
  );
}
