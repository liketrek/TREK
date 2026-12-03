import { CloudCheck, CloudDownload, Download, RefreshCw, Settings2 } from 'lucide-react';
import { useState } from 'react';
import { offlineNoticeKey, type OfflineNotice } from '../../../../components/Settings/useOfflineSettings';
import { useTripOfflineStatus } from '../../../../components/Settings/useTripOfflineStatus';
import { useNetworkMode } from '../../../../hooks/useNetworkMode';
import { useTranslation } from '../../../../i18n';
import { useSettingsStore } from '../../../../store/settingsStore';
import { tripSyncManager, type PrepareProgress } from '../../../../sync/tripSyncManager';
import type { Trip } from '../../../../types';
import MMenuRow from '../../../components/MMenuRow';
import { FormSheetSection } from './PlSheetChrome';

export default function MTripOfflinePage({
  trip,
  open,
  onOpenSettings,
}: {
  trip?: Trip | null;
  open: boolean;
  onOpenSettings: () => void;
}) {
  const { t, language } = useTranslation();
  const { offline } = useNetworkMode();
  const is12h = useSettingsStore((s) => s.settings.time_format === '12h');
  const [revision, setRevision] = useState(0);
  const status = useTripOfflineStatus(trip, open, revision);
  const [busy, setBusy] = useState(false);
  const [phase, setPhase] = useState<PrepareProgress['phase']>('trips');
  const [notice, setNotice] = useState<OfflineNotice | null>(null);

  if (!open) return null;

  const canDownload = trip != null && trip.id > 0;
  const saved = status?.kind === 'saved';
  let subtitle: string | undefined;
  if (status?.kind === 'saved') {
    const savedAt = new Date(status.at);
    const time =
      new Date().toDateString() === savedAt.toDateString()
        ? savedAt.toLocaleTimeString(language, { hour: 'numeric', minute: '2-digit', hour12: is12h })
        : savedAt.toLocaleDateString(language, { day: 'numeric', month: 'short' });
    subtitle = t('mobileTrip.offlineSaved', { time });
  } else if (status) {
    subtitle = t(status.kind === 'off' ? 'mobileTrip.offlineOff' : 'mobileTrip.offlineNotSaved');
  }

  const save = async () => {
    if (!canDownload || offline || busy) return;
    setBusy(true);
    setPhase('trips');
    setNotice(null);
    try {
      const outcome = await tripSyncManager.prepareForOffline((progress) => setPhase(progress.phase), trip);
      if (outcome.status === 'skipped') setNotice({ kind: 'skipped', reason: outcome.reason });
    } catch (error) {
      console.error('[offline] could not save the selected trip:', error);
      setNotice({ kind: 'sync-failed' });
    } finally {
      setRevision((value) => value + 1);
      setBusy(false);
    }
  };
  const message = notice
    ? t(offlineNoticeKey(notice))
    : offline && !saved
      ? t('settings.offline.notice.offline')
      : undefined;

  return (
    <>
      <FormSheetSection>
        <div className="space-y-3">
          {subtitle && (
            <div className="flex items-center gap-3">
              <span
                className="grid size-9 flex-none place-items-center rounded-lg bg-m-sheetop text-m-muted"
                aria-hidden
              >
                {saved ? <CloudCheck size={18} /> : <CloudDownload size={18} />}
              </span>
              <p className="min-w-0 text-control font-medium text-m-ink" role="status">
                {subtitle}
              </p>
            </div>
          )}
          {canDownload && (
            <button
              type="button"
              className="flex min-h-11 w-full items-center justify-center gap-2 rounded-full bg-m-act px-3 py-2 text-control font-semibold text-m-actfg disabled:opacity-40"
              disabled={busy || offline}
              onClick={() => void save()}
            >
              {busy || saved ? (
                <RefreshCw size={16} className={busy ? 'animate-spin' : undefined} aria-hidden />
              ) : (
                <Download size={16} aria-hidden />
              )}
              {t(
                busy
                  ? 'settings.offline.prepare.running'
                  : saved
                    ? 'settings.offline.resync'
                    : 'settings.offline.prepare.button'
              )}
            </button>
          )}
          {busy && phase !== 'done' && (
            <p role="status" className="text-caption text-m-muted">
              {t(`settings.offline.prepare.phase.${phase}`)}
            </p>
          )}
          {message && (
            <p role="status" className="text-caption text-m-muted">
              {message}
            </p>
          )}
        </div>
      </FormSheetSection>
      <div className="overflow-hidden rounded-[14px] border border-m-rowbr bg-m-sheetop">
        <MMenuRow icon={Settings2} label={t('settings.title')} onClick={onOpenSettings} />
      </div>
    </>
  );
}
