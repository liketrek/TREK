import { Clock, Lock } from 'lucide-react';
import { useState, type FormEvent, type ReactNode } from 'react';
import { useTranslation } from '../../i18n';
import type { PublicUnlockOutcome } from './journeyPublicModel';

const OUTCOME_KEYS: Record<Exclude<PublicUnlockOutcome, 'ok' | 'expired'>, string> = {
  wrong: 'journey.public.passwordWrong',
  rate_limited: 'common.tooManyAttempts',
  failed: 'journey.public.passwordFailed',
};

function GateFrame({
  icon,
  title,
  text,
  children,
}: {
  icon: ReactNode;
  title: string;
  text: string;
  children?: ReactNode;
}) {
  return (
    <div className="flex min-h-screen items-center justify-center bg-surface-secondary px-4">
      <div className="w-full max-w-sm rounded-[28px] border border-edge-faint bg-surface-card p-7 text-center shadow-sm">
        <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-surface-secondary text-content-muted">
          {icon}
        </div>
        <h1 className="text-subtitle font-bold text-content">{title}</h1>
        <p className="mt-1.5 text-body text-content-muted">{text}</p>
        {children}
      </div>
    </div>
  );
}

/** A shared journey behind a password (#2553): one field, and why it did not open. */
export function JourneyPublicPasswordCard({
  onUnlock,
}: {
  onUnlock: (password: string) => Promise<PublicUnlockOutcome>;
}) {
  const { t } = useTranslation();
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!password || busy) return;
    setBusy(true);
    setError(null);
    const outcome = await onUnlock(password);
    setBusy(false);
    if (outcome === 'ok' || outcome === 'expired') return;
    setError(t(OUTCOME_KEYS[outcome]));
  };

  return (
    <GateFrame icon={<Lock size={20} />} title={t('journey.public.lockedTitle')} text={t('journey.public.lockedText')}>
      <form onSubmit={(e) => void submit(e)} className="mt-5 flex flex-col gap-2.5">
        <input
          type="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          autoFocus
          autoComplete="current-password"
          placeholder={t('common.password')}
          aria-label={t('common.password')}
          className="w-full rounded-xl border border-edge bg-surface px-3.5 py-2.5 text-body text-content outline-none placeholder:text-content-faint focus:border-content-faint"
        />
        <button
          type="submit"
          disabled={!password || busy}
          className="w-full rounded-xl bg-accent py-2.5 text-body font-semibold text-accent-text transition-colors hover:bg-accent-hover disabled:opacity-50"
        >
          {t('journey.public.unlock')}
        </button>
        {error && (
          <p role="alert" className="text-caption text-danger">
            {error}
          </p>
        )}
      </form>
    </GateFrame>
  );
}

/** A shared journey whose owner let the link run out. */
export function JourneyPublicExpired() {
  const { t } = useTranslation();
  return (
    <GateFrame
      icon={<Clock size={20} />}
      title={t('journey.public.expiredTitle')}
      text={t('journey.public.expiredText')}
    />
  );
}
