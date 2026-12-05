import { ChevronDown, File, FileDown } from 'lucide-react';
import type {
  GpxImportTypeFieldProps,
  GpxPreviewSectionProps,
} from '../../../../components/Tours/GpxImportTypeSection';
import type { GpxPreviewFrameProps } from '../../../../components/Tours/TourGpxPreviewDialog';
import { useTranslation } from '../../../../i18n';
import MSheet from '../../../components/MSheet';
import { DETAIL_SECTION_TITLE } from './MTripSheetUi';
import { FIELD_CLS, FormSheetBody, FormSheetFooter, FormSheetHeader } from './PlSheetChrome';

export default function MGpxPreviewFrame({
  fileNames,
  busy,
  canImport,
  confirmLabel,
  onCancel,
  onImport,
  map,
  tracks,
  options,
}: GpxPreviewFrameProps) {
  const { t } = useTranslation();
  const title = t('tours.import.previewTitle');
  const fileLabel = fileNames.length === 1 ? fileNames[0] : t('tours.import.previewFiles', { count: fileNames.length });

  return (
    <MSheet open onClose={onCancel} form ariaLabel={title}>
      <FormSheetHeader
        icon={FileDown}
        title={title}
        onClose={onCancel}
        closeLabel={t('common.close')}
        closeDisabled={busy}
      />
      <FormSheetBody className="space-y-3" aria-busy={busy}>
        <div className="flex items-start gap-2 rounded-[14px] bg-m-ic px-3 py-2.5">
          <File size={16} aria-hidden className="mt-0.5 flex-none text-m-muted" />
          <span dir="auto" className="min-w-0 break-words text-body font-semibold text-m-ink">
            {fileLabel}
          </span>
        </div>
        {map}
        {tracks}
        {options}
      </FormSheetBody>
      <FormSheetFooter
        onCancel={onCancel}
        cancelLabel={t('common.cancel')}
        cancelDisabled={busy}
        onSubmit={onImport}
        submitLabel={busy ? t('common.loading') : confirmLabel}
        submitDisabled={!canImport}
      />
    </MSheet>
  );
}

export function MGpxPreviewSection({ label, children }: GpxPreviewSectionProps) {
  return (
    <section>
      <h3 className={`mb-2 ${DETAIL_SECTION_TITLE}`}>{label}</h3>
      {children}
    </section>
  );
}

export function MGpxImportTypeField({ value, onChange, labelId, types }: GpxImportTypeFieldProps) {
  const { t } = useTranslation();
  return (
    <div className="relative">
      <select
        aria-labelledby={labelId}
        value={value}
        onChange={(event) => {
          const next = types.find((type) => type === event.target.value);
          if (next) onChange(next);
        }}
        className={`${FIELD_CLS} appearance-none pe-9`}
      >
        {types.map((type) => (
          <option key={type} value={type}>
            {t(`tourTypes.${type}`)}
          </option>
        ))}
      </select>
      <ChevronDown
        size={16}
        aria-hidden
        className="pointer-events-none absolute end-3 top-1/2 -translate-y-1/2 text-m-muted"
      />
    </div>
  );
}
