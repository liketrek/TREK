import { Calendar, LockKeyhole, Power, RefreshCw } from 'lucide-react';
import { DayEventsSwitch, type IcsSubscribeModalProps } from '../../../../components/Planner/IcsSubscribeModal';
import { useIcsSubscription } from '../../../../components/Planner/useIcsSubscription';
import { useTranslation } from '../../../../i18n';
import MSheet from '../../../components/MSheet';
import MSubscribeLinks from './MSubscribeLinks';
import { FormSheetBody, FormSheetFooter, FormSheetHeader, FormSheetSection, SELECT_FIELD_CLS } from './PlSheetChrome';

export default function MIcsSubscribeSheet({ endpoint, title, description, onClose }: IcsSubscribeModalProps) {
  const { t } = useTranslation();
  const { loading, busy, feedUrl, httpsUrl, webcalUrl, mutate, dayEvents, toggleDayEvents } =
    useIcsSubscription(endpoint);
  const manageAction = `${SELECT_FIELD_CLS} gap-2 py-2 text-start disabled:opacity-40`;
  return (
    <MSheet open onClose={onClose} ariaLabel={title} form>
      <FormSheetHeader icon={Calendar} title={title} onClose={onClose} closeLabel={t('common.close')} />
      <FormSheetBody className="space-y-3">
        <p className="m-0 text-control leading-snug text-m-muted">{description}</p>
        {loading ? (
          <p role="status" className="py-2 text-control text-m-muted">
            {t('common.loading')}
          </p>
        ) : !feedUrl ? (
          <FormSheetSection>
            <div className="flex items-start gap-2">
              <LockKeyhole size={16} className="mt-0.5 flex-none text-m-muted" aria-hidden />
              <p className="m-0 text-caption leading-snug text-m-muted">{t('dashboard.ics.enableHint')}</p>
            </div>
          </FormSheetSection>
        ) : (
          <>
            <FormSheetSection>
              <DayEventsSwitch on={dayEvents} onToggle={toggleDayEvents} />
            </FormSheetSection>
            <MSubscribeLinks httpsUrl={httpsUrl} webcalUrl={webcalUrl} />
            <FormSheetSection>
              <div className="grid gap-2 min-[440px]:grid-cols-2">
                <button type="button" className={manageAction} disabled={busy} onClick={() => void mutate('PUT')}>
                  <RefreshCw size={15} className="flex-none" aria-hidden />
                  {t('dashboard.ics.regenerate')}
                </button>
                <button
                  type="button"
                  className={`${manageAction} !text-danger`}
                  disabled={busy}
                  onClick={() => void mutate('DELETE')}
                >
                  <Power size={15} className="flex-none" aria-hidden />
                  {t('dashboard.ics.turnOff')}
                </button>
              </div>
              <p className="mb-0 mt-2 text-caption leading-snug text-m-muted">{t('dashboard.ics.manageHint')}</p>
            </FormSheetSection>
          </>
        )}
      </FormSheetBody>
      {!loading && !feedUrl && (
        <FormSheetFooter
          onCancel={onClose}
          cancelLabel={t('common.cancel')}
          onSubmit={() => void mutate('POST')}
          submitLabel={t('dashboard.ics.enable')}
          submitDisabled={busy}
        />
      )}
    </MSheet>
  );
}
