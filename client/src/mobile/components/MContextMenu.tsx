import { X, type LucideIcon } from 'lucide-react';
import type { ReactElement } from 'react';
import { useTranslation } from '../../i18n';
import MIconBtn from './MIconBtn';
import MSheet from './MSheet';

/**
 * A labelled list of context actions for cards and page controls.
 */

interface ContextAction {
  key: string;
  label: string;
  icon: ReactElement;
  onClick: () => void;
  pressed?: boolean;
}

interface MContextMenuProps {
  open: boolean;
  title: string;
  icon?: LucideIcon;
  actions: ContextAction[];
  onClose: () => void;
}

export default function MContextMenu({ open, title, icon: Icon, actions, onClose }: MContextMenuProps) {
  const { t } = useTranslation();
  return (
    <MSheet open={open} covered={!open} onClose={onClose} variant="bottom" wideWidth="compact" ariaLabel={title}>
      <header className="flex flex-none items-center gap-3 px-[18px] pb-3 pt-4">
        {Icon && (
          <span className="grid size-10 flex-none place-items-center rounded-[13px] bg-m-ic" aria-hidden>
            <Icon size={19} strokeWidth={1.8} />
          </span>
        )}
        <h2 dir="auto" className="line-clamp-2 min-w-0 flex-1 break-words text-subtitle font-bold">
          {title}
        </h2>
        <MIconBtn ariaLabel={t('common.close')} onClick={onClose} variant="neutral" size={36}>
          <X size={16} aria-hidden />
        </MIconBtn>
      </header>
      <div className="min-h-0 overflow-y-auto overscroll-contain px-[18px] pb-4">
        <div className="divide-y divide-m-rowbr overflow-hidden rounded-2xl bg-m-ic">
          {actions.map((action) => {
            const danger = action.key === 'delete';
            return (
              <button
                key={action.key}
                type="button"
                disabled={!open}
                aria-pressed={action.pressed}
                onClick={() => {
                  onClose();
                  action.onClick();
                }}
                className={`flex min-h-12 w-full items-center gap-3 px-3 py-2 text-start text-control font-semibold active:bg-m-rowbr ${
                  danger ? 'text-[color:var(--m-st-danger)]' : 'text-m-ink'
                }`}
              >
                <span
                  className={`grid size-8 flex-none place-items-center rounded-lg bg-m-sheetop ${danger ? '' : 'text-m-muted'}`}
                  aria-hidden
                >
                  {action.icon}
                </span>
                <span className="min-w-0 flex-1 break-words">{action.label}</span>
              </button>
            );
          })}
        </div>
      </div>
    </MSheet>
  );
}
