import { BellPlus, MailCheck } from 'lucide-react';
import { useId, useState, type FormEvent } from 'react';
import {
  DialogButton,
  DialogFooter,
  DialogHeader,
  DialogShell,
  DialogTile,
  FooterSpacer,
  NEUTRAL_TINT,
  fs,
} from '../../components/shared/DialogShell';
import { useTranslation } from '../../i18n';
import { GLASS } from '../sharedTrip/SharedChrome';
import type { PublicSocialOutcome } from './journeyPublicModel';

const OUTCOME_KEYS: Record<Exclude<PublicSocialOutcome, 'ok'>, string> = {
  closed: 'journey.follow.closed',
  gone: 'journey.public.notFoundMessage',
  locked: 'journey.comments.locked',
  rate_limited: 'common.tooManyAttempts',
  invalid: 'journey.follow.invalid',
  failed: 'journey.follow.failed',
};

/**
 * "Follow" on a shared journey (#1669): one glass pill in the hero, and a small
 * dialog that takes an address. The server answers the same for an address that
 * already follows, so the dialog always ends on "check your inbox".
 */
export function JourneyPublicFollow({
  onSubscribe,
}: {
  onSubscribe: (email: string, locale: string) => Promise<PublicSocialOutcome>;
}) {
  const { t, locale } = useTranslation();
  const labelId = useId();
  const [open, setOpen] = useState(false);
  const [email, setEmail] = useState('');
  const [trap, setTrap] = useState('');
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const close = () => {
    setOpen(false);
    setError(null);
  };

  const submit = async (e?: FormEvent) => {
    e?.preventDefault();
    if (busy || sent || !email.trim()) return;
    // Only a bot fills the field people never see: it is told all went well.
    if (trap) {
      setSent(true);
      return;
    }
    setBusy(true);
    setError(null);
    const outcome = await onSubscribe(email.trim(), locale || 'en');
    setBusy(false);
    if (outcome === 'ok') setSent(true);
    else setError(t(OUTCOME_KEYS[outcome]));
  };

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={`${GLASS} hover:opacity-90`}
        style={fs(12, 'body')}
      >
        <BellPlus size={13} strokeWidth={2} aria-hidden />
        {t('journey.follow.title')}
      </button>
      {open && (
        <DialogShell
          onClose={close}
          labelledBy={labelId}
          width="narrow"
          onSubmit={(e) => void submit(e)}
          header={
            <DialogHeader
              tile={<DialogTile>{sent ? <MailCheck size={18} /> : <BellPlus size={18} />}</DialogTile>}
              tint={NEUTRAL_TINT}
              labelId={labelId}
              onClose={close}
              title={sent ? t('journey.follow.sentTitle') : t('journey.follow.title')}
              sub={sent ? t('journey.follow.sentText') : t('journey.follow.text')}
              subWraps
            />
          }
          footer={
            <DialogFooter>
              <FooterSpacer />
              {sent ? (
                <DialogButton variant="primary" onClick={close}>
                  {t('common.close')}
                </DialogButton>
              ) : (
                <DialogButton variant="primary" onClick={() => void submit()} disabled={busy || !email.trim()}>
                  {t('journey.follow.title')}
                </DialogButton>
              )}
            </DialogFooter>
          }
        >
          {!sent && (
            <div className="flex flex-col gap-2 px-6 py-5">
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                autoFocus
                autoComplete="email"
                placeholder={t('common.email')}
                aria-label={t('common.email')}
                className="w-full rounded-xl border border-edge bg-surface px-3.5 py-2.5 text-body text-content outline-none placeholder:text-content-faint focus:border-content-faint"
              />
              {/* Left empty by people: the field sits off screen and out of the tab order. */}
              <input
                value={trap}
                onChange={(e) => setTrap(e.target.value)}
                name="website"
                tabIndex={-1}
                autoComplete="off"
                aria-hidden="true"
                className="absolute -start-[9999px] h-px w-px opacity-0"
              />
              {error && (
                <p role="alert" className="text-caption text-danger">
                  {error}
                </p>
              )}
              <p className="text-caption text-content-faint">{t('journey.follow.privacy')}</p>
            </div>
          )}
        </DialogShell>
      )}
    </>
  );
}
