import {
  JOURNEY_SHARE_PASSWORD_MAX_LENGTH,
  JOURNEY_SHARE_PASSWORD_MIN_LENGTH,
  journeySharePasswordSchema,
} from '@trek/shared';
import { Lock } from 'lucide-react';
import { useId, useState, type FormEvent } from 'react';
import { useTranslation } from '../../i18n';
import {
  DialogButton,
  DialogFooter,
  DialogHeader,
  DialogShell,
  DialogTile,
  FooterSpacer,
  NEUTRAL_TINT,
} from '../shared/DialogShell';

/**
 * Asks the owner for a share link's new password (#2553). The old one is never
 * shown: a password is only ever set anew or taken off.
 */
export default function JourneySharePasswordDialog({
  onSave,
  onClose,
}: {
  onSave: (password: string) => Promise<boolean>;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const labelId = useId();
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const valid = journeySharePasswordSchema.safeParse(password).success;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!valid || busy) return;
    setBusy(true);
    await onSave(password);
    setBusy(false);
  };

  return (
    <DialogShell
      onClose={onClose}
      labelledBy={labelId}
      width="narrow"
      onSubmit={(e) => void submit(e)}
      header={
        <DialogHeader
          tile={
            <DialogTile>
              <Lock size={18} />
            </DialogTile>
          }
          tint={NEUTRAL_TINT}
          labelId={labelId}
          onClose={onClose}
          title={t('journey.share.passwordTitle')}
          sub={t('journey.share.passwordText')}
          subWraps
        />
      }
      footer={
        <DialogFooter>
          <FooterSpacer />
          <DialogButton onClick={onClose}>{t('common.cancel')}</DialogButton>
          <DialogButton variant="primary" type="submit" disabled={!valid || busy}>
            {t('common.save')}
          </DialogButton>
        </DialogFooter>
      }
    >
      <div className="flex flex-col gap-2 px-6 py-5">
        <input
          type="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          autoFocus
          autoComplete="new-password"
          maxLength={JOURNEY_SHARE_PASSWORD_MAX_LENGTH}
          placeholder={t('common.password')}
          aria-label={t('common.password')}
          className="w-full rounded-xl border border-edge bg-surface px-3.5 py-2.5 text-body text-content outline-none placeholder:text-content-faint focus:border-content-faint"
        />
        <p className="text-caption text-content-faint">
          {t('journey.share.passwordRule', { minLength: JOURNEY_SHARE_PASSWORD_MIN_LENGTH })}
        </p>
      </div>
    </DialogShell>
  );
}
