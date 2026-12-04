import { Calendar, CalendarPlus, Check, ChevronDown, ChevronRight, Copy } from 'lucide-react';
import { useSubscribeLinks } from '../../../../components/Planner/useSubscribeLinks';
import { useTranslation } from '../../../../i18n';
import MIconBtn from '../../../components/MIconBtn';
import { FormSheetSection, SELECT_FIELD_CLS } from './PlSheetChrome';

export default function MSubscribeLinks({ httpsUrl, webcalUrl }: { httpsUrl: string; webcalUrl: string }) {
  const { t } = useTranslation();
  const { googleUrl, manualLinks } = useSubscribeLinks(httpsUrl, webcalUrl);
  const linkClass = `${SELECT_FIELD_CLS} gap-2 py-2 no-underline`;
  return (
    <FormSheetSection>
      <div className="space-y-2">
        <a href={googleUrl} target="_blank" rel="noopener noreferrer" className={linkClass}>
          <CalendarPlus size={16} className="flex-none text-m-muted" aria-hidden />
          <span className="min-w-0 flex-1">{t('dashboard.ics.addGoogle')}</span>
          <ChevronRight size={15} className="flex-none text-m-muted rtl:rotate-180" aria-hidden />
        </a>
        <a href={webcalUrl} className={linkClass}>
          <Calendar size={16} className="flex-none text-m-muted" aria-hidden />
          <span className="min-w-0 flex-1">{t('dashboard.ics.addApple')}</span>
          <ChevronRight size={15} className="flex-none text-m-muted rtl:rotate-180" aria-hidden />
        </a>
        <details className="group">
          <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 rounded-xl px-2 text-control font-medium text-m-ink [&::-webkit-details-marker]:hidden">
            {t('dashboard.ics.copyManually')}
            <ChevronDown size={16} className="flex-none text-m-muted group-open:rotate-180" aria-hidden />
          </summary>
          <div className="space-y-2">
            {manualLinks.map((link) => (
              <UrlRow key={link.label} {...link} copyLabel={t('common.copy')} />
            ))}
          </div>
        </details>
      </div>
    </FormSheetSection>
  );
}

function UrlRow({
  label,
  hint,
  url,
  copied,
  onCopy,
  copyLabel,
}: {
  label: string;
  hint: string;
  copyLabel: string;
  url: string;
  copied: boolean;
  onCopy: () => void;
}) {
  return (
    <div className="rounded-xl border border-m-rowbr bg-m-sheetop px-3 py-2">
      <div className="text-control font-medium text-m-ink">{label}</div>
      <div className="text-caption text-m-muted">{hint}</div>
      <div className="mt-1 flex items-center gap-2">
        <code dir="ltr" className="min-w-0 flex-1 truncate text-caption text-m-muted">
          {url}
        </code>
        <MIconBtn ariaLabel={copyLabel} size={44} onClick={onCopy}>
          {copied ? <Check size={16} aria-hidden /> : <Copy size={16} aria-hidden />}
        </MIconBtn>
      </div>
    </div>
  );
}
