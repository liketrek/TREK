import { Mail, RefreshCw, Unplug } from 'lucide-react';
import { useTranslation } from '../../i18n';
import { useGmailConnection } from './useGmailConnection';

export function GmailConnectionControls({ connection, disabled = false }: { connection: ReturnType<typeof useGmailConnection>; disabled?: boolean }) {
  const { t } = useTranslation();
  const { status, busy: pending, error, act } = connection;
  const busy = pending || disabled;
  const buttonClass = 'inline-flex min-h-11 items-center gap-2 rounded-lg bg-surface-card px-3 py-2 text-caption font-semibold text-content hover:bg-surface-hover disabled:opacity-50';
  return <section className="flex min-w-0 flex-col gap-2 border-b border-edge pb-3">
    <div className="flex items-center gap-2 text-body font-semibold text-content"><Mail size={15} />Gmail{status && <span className="text-caption font-normal text-content-muted">{t(status.connected ? 'settings.plugins.oauth.connected' : 'settings.plugins.oauth.notConnected')}</span>}</div>
    {status?.email && <div className="break-all text-caption text-content-muted">{status.email}</div>}
    {status?.last_scan && <time className="text-caption text-content-muted" dateTime={status.last_scan}>{new Date(status.last_scan).toLocaleString()}</time>}
    <div className="flex flex-wrap gap-2">
      <button type="button" className={buttonClass} disabled={busy || !status?.configured} onClick={() => void act('connect')}>
        <Mail size={14} />{t('settings.plugins.oauth.connect')}
      </button>
      {status?.connected && <>
        <button type="button" className={buttonClass} disabled={busy} onClick={() => void act('scan')}><RefreshCw size={14} />{t('settings.pluginActivity.refresh')}</button>
        <button type="button" className={buttonClass} disabled={busy} onClick={() => void act('disconnect')}><Unplug size={14} />{t('settings.plugins.oauth.disconnect')}</button>
      </>}
    </div>
    {busy && <div role="status" className="text-caption text-content-muted">{t('common.loading')}</div>}
    {(error || status?.error) && <div role="alert" className="text-caption text-content-muted">{t('mailInbox.actionError')}</div>}
  </section>;
}

export default function GmailConnection() {
  const connection = useGmailConnection();
  return <GmailConnectionControls connection={connection} />;
}