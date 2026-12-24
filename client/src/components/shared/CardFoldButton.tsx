import { ChevronDown, ChevronUp } from 'lucide-react';
import { useTranslation } from '../../i18n';
import { Tooltip } from './Tooltip';
import { CARD_HEAD_BUTTON } from './useCardFold';

/** Folding is not closing: the item stays selected, and only the close deselects it. */
export default function CardFoldButton({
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
