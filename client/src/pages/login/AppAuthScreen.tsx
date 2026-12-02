import { AlertCircle, Globe, Lock } from 'lucide-react';
import { useEffect, useRef, type InputHTMLAttributes, type ReactNode } from 'react';
import { useNativeServer } from '../../components/Settings/useNativeServer';
import { useTranslation } from '../../i18n';
import { lightStatusBarIcons } from '../../native/appBoot';
import { reportNativeFailure } from '../../native/reportFailure';
import './appLogin.css';

export function AppAuthScreen({ children, leaving }: { children: ReactNode; leaving?: boolean }) {
  useEffect(() => lightStatusBarIcons(), []);
  return (
    <div className={leaving ? 'app-login al-leaving' : 'app-login'}>
      <AppAuthHero />
      <main className="al-body">{children}</main>
    </div>
  );
}

function AppAuthHero() {
  const { t } = useTranslation();
  const { host, changeServer } = useNativeServer();
  const hero = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const box = hero.current;
    if (!box) return;
    let cancelled = false;
    // Keep the landscape in the position where the address screen leaves it.
    void import('../../../native-shell/scenery')
      .then(({ startScenery, cameraForPlan }) => {
        if (!cancelled) startScenery(box, { frame: 320, camera: cameraForPlan(1), haze: false });
      })
      .catch(reportNativeFailure);
    return () => {
      cancelled = true;
      box.querySelector('canvas.scenery')?.remove();
    };
  }, []);

  return (
    <div className="al-hero" ref={hero}>
      <img className="al-logo" src="/logo-light.svg" alt="TREK" />
      {host && (
        <div className="al-card">
          <div className="al-card-text">
            <small>
              <Lock size={12} strokeWidth={2.6} aria-hidden="true" />
              {t('native.connect.yourTrek')}
            </small>
            <div className="al-host" dir="ltr">
              <Globe size={17} aria-hidden="true" />
              <span>{host}</span>
            </div>
          </div>
          <button type="button" className="al-change" onClick={changeServer} aria-label={t('native.changeServer')}>
            {t('common.change')}
          </button>
        </div>
      )}
    </div>
  );
}

export function Notice({ tone, children }: { tone?: 'warn'; children: ReactNode }) {
  return (
    <div className={tone ? `al-notice ${tone}` : 'al-notice'} role={tone ? 'status' : 'alert'}>
      <AlertCircle size={18} aria-hidden="true" />
      <div>{children}</div>
    </div>
  );
}

export function Field({
  label,
  after,
  ...input
}: { label: string; after?: ReactNode } & InputHTMLAttributes<HTMLInputElement>) {
  return (
    <div className={after ? 'al-fld-wrap with-after' : 'al-fld-wrap'}>
      <label className="al-fld">
        <span className="al-lab">{label}</span>
        <input {...input} />
      </label>
      {after && <span className="al-after">{after}</span>}
    </div>
  );
}
