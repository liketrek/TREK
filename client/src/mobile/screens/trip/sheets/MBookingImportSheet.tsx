import { Download, FileText, Info, Upload, X } from 'lucide-react';
import TripMailForward from '../../../../components/MailIngest/TripMailForward';
import BookingImportModal, {
  type BookingImportModalProps,
  type BookingImportView,
} from '../../../../components/Planner/BookingImportModal';
import { useTranslation } from '../../../../i18n';
import MIconBtn from '../../../components/MIconBtn';
import MSheet from '../../../components/MSheet';
import { FormSheetBody, FormSheetFooter, FormSheetHeader, FormSheetSection, SELECT_FIELD_CLS } from './PlSheetChrome';

export default function MBookingImportSheet(props: Omit<BookingImportModalProps, 'renderContent'>) {
  return <BookingImportModal {...props} renderContent={(view) => <ImportContent {...view} />} />;
}

function ImportContent({
  tripId,
  files,
  fileInput,
  pickFiles,
  removeFile,
  dragHandlers,
  isDragOver,
  loading,
  error,
  available,
  readsPhotos,
  handleClose,
  handleParse,
}: BookingImportView) {
  const { t } = useTranslation();
  const title = t('reservations.import.cta');
  return (
    <MSheet open onClose={handleClose} ariaLabel={title} form>
      <FormSheetHeader icon={Download} title={title} onClose={handleClose} closeLabel={t('common.close')} />
      <FormSheetBody className="space-y-3">
        <FormSheetSection>
          {available === false ? (
            <p role="status" className="flex items-start gap-2 text-control text-m-muted">
              <Info size={16} className="mt-0.5 flex-none" aria-hidden />
              {t('reservations.import.unavailable')}
            </p>
          ) : (
            <>
              {fileInput}
              <button
                type="button"
                disabled={loading}
                onClick={pickFiles}
                {...dragHandlers}
                className={`${SELECT_FIELD_CLS} gap-2 py-2 text-start disabled:opacity-40 ${isDragOver ? 'ring-1 ring-m-act' : ''}`}
              >
                <Upload size={16} className="flex-none text-m-muted" aria-hidden />
                {t(isDragOver ? 'reservations.import.dropActive' : 'files.attach')}
              </button>
              <p className="mb-0 mt-2 text-caption leading-snug text-m-muted">
                {t('reservations.import.acceptedFormats')}
                {readsPhotos && <> {t('reservations.import.acceptedPhotos')}</>}
              </p>
            </>
          )}
          {files.length > 0 && (
            <ul className="mt-2 divide-y divide-m-rowbr rounded-xl border border-m-rowbr bg-m-sheetop px-2">
              {files.map((file, index) => (
                <li key={index} className="flex min-h-11 items-center gap-2 ps-1">
                  <FileText size={15} className="flex-none text-m-muted" aria-hidden />
                  <span dir="auto" className="min-w-0 flex-1 truncate text-control text-m-ink">
                    {file.name}
                  </span>
                  <MIconBtn
                    size={34}
                    disabled={loading}
                    ariaLabel={`${t('common.remove')}: ${file.name}`}
                    onClick={() => removeFile(index)}
                  >
                    <X size={15} aria-hidden />
                  </MIconBtn>
                </li>
              ))}
            </ul>
          )}
        </FormSheetSection>
        {error && (
          <p role="alert" className="text-control text-danger">
            {error}
          </p>
        )}
        <TripMailForward tripId={tripId} mobile />
      </FormSheetBody>
      <FormSheetFooter
        onCancel={handleClose}
        cancelLabel={t('common.cancel')}
        onSubmit={available === false ? undefined : () => void handleParse()}
        submitLabel={t(loading ? 'reservations.import.parsing' : 'common.import')}
        submitDisabled={files.length === 0 || loading || !available}
      />
    </MSheet>
  );
}
