import { ChevronDown, ChevronUp } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from '../../i18n';
import { Tooltip } from './Tooltip';

/** The round buttons in the head of a card over the map. */
export const CARD_HEAD_BUTTON =
  'grid h-8 w-8 flex-none place-items-center rounded-full bg-surface-card text-content-muted shadow-sm transition-colors hover:text-content';

/** Folded for the item on show only; any other selected, coming back included, opens in full. */
export function useCardFold(id: number | undefined): { collapsed: boolean; toggle: () => void } {
  const [foldedId, setFoldedId] = useState<number | null>(null);
  if (foldedId !== null && foldedId !== id) setFoldedId(null);
  const collapsed = foldedId !== null && foldedId === id;
  return { collapsed, toggle: () => setFoldedId(collapsed ? null : (id ?? null)) };
}

/** Folding is not closing: the item stays selected, and only the close deselects it. */
export function CardFoldButton({
  collapsed,
  onToggle,
  className = '',
}: {
  collapsed: boolean;
  onToggle: () => void;
  className?: string;
}) {
  const { t } = useTranslation();
  const label = collapsed ? t('common.expand') : t('common.collapse');
  return (
    <Tooltip label={label}>
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={!collapsed}
        aria-label={label}
        className={`${CARD_HEAD_BUTTON} ${className}`}
      >
        {collapsed ? <ChevronUp size={15} strokeWidth={2.2} /> : <ChevronDown size={15} strokeWidth={2.2} />}
      </button>
    </Tooltip>
  );
}
