import { Monitor } from 'lucide-react';
import { useTranslation } from '../../i18n';

/**
 * The mobile tour overview gives the planning location as an informational row.
 */
export default function MPlanOnDesktopBadge({ className = '' }: { className?: string }) {
  const { t } = useTranslation();
  return (
    <span className={`flex max-w-full items-center justify-center gap-2 text-caption text-m-muted ${className}`}>
      <span aria-hidden="true" className="grid size-7 shrink-0 place-items-center rounded-lg bg-m-ic">
        <Monitor size={15} strokeWidth={1.8} />
      </span>
      <span className="min-w-0 break-words leading-snug">{t('mobileTrip.planOnDesktop')}</span>
    </span>
  );
}
