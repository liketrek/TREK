import { CheckCircle2, Eye, EyeOff } from 'lucide-react';
import PasswordChecklist from '../../components/shared/PasswordChecklist';
import { useTranslation } from '../../i18n';
import { AppAuthScreen, Field, Notice } from '../login/AppAuthScreen';
import { mfaCodeInputProps } from '../login/mfaCodeInput';
import type { useResetPassword } from './useResetPassword';

type Reset = ReturnType<typeof useResetPassword>;

export default function AppResetPassword({ reset }: { reset: Reset }) {
  const { t } = useTranslation();
  return (
    <AppAuthScreen>
      {reset.success ? (
        <div className="al-form">
          <div className="al-recovery-feedback" role="status">
            <CheckCircle2 className="al-recovery-icon" size={28} aria-hidden="true" />
            <h1 className="al-title">{t('login.resetPasswordSuccessTitle')}</h1>
            <p className="al-sub">{t('login.resetPasswordSuccessBody')}</p>
          </div>
          <button type="button" className="al-cta" onClick={() => void reset.navigate('/login')}>
            {t('login.signIn')}
          </button>
        </div>
      ) : !reset.token || reset.linkInvalid ? (
        <div className="al-form">
          <h1 className="al-title">{t('login.resetPasswordInvalidLink')}</h1>
          <Notice>{t('login.resetPasswordInvalidLinkBody')}</Notice>
          <button type="button" className="al-cta" onClick={() => void reset.navigate('/forgot-password')}>
            {t('login.forgotPasswordSubmit')}
          </button>
        </div>
      ) : (
        <ResetForm reset={reset} />
      )}
    </AppAuthScreen>
  );
}

function ResetForm({ reset }: { reset: Reset }) {
  const { t } = useTranslation();
  const inputType = reset.showPw ? 'text' : 'password';
  const title = reset.mfaRequired ? t('login.mfaTitle') : t('login.resetPasswordTitle');
  const action = reset.mfaRequired ? t('login.resetPasswordVerify') : t('login.resetPasswordSubmit');
  return (
    <form className="al-form" onSubmit={(event) => void reset.handleSubmit(event)}>
      <h1 className="al-title">{title}</h1>
      <p className="al-sub">{t(reset.mfaRequired ? 'login.resetPasswordMfaBody' : 'login.resetPasswordBody')}</p>
      {reset.error && <Notice>{reset.error}</Notice>}
      {reset.mfaRequired ? (
        <Field
          label={t('login.mfaCode')}
          {...mfaCodeInputProps(reset.mfaCode, reset.setMfaCode, t('login.mfaPlaceholder'))}
        />
      ) : (
        <>
          <Field
            label={t('login.newPassword')}
            type={inputType}
            name="new-password"
            autoComplete="new-password"
            value={reset.pw}
            onChange={(event) => reset.setPw(event.target.value)}
            required
            after={
              <button
                type="button"
                className="al-eye"
                aria-label={t('native.claim.showPassword')}
                aria-pressed={reset.showPw}
                onClick={() => reset.setShowPw((visible) => !visible)}
              >
                {reset.showPw ? <EyeOff size={18} aria-hidden="true" /> : <Eye size={18} aria-hidden="true" />}
              </button>
            }
          />
          <PasswordChecklist password={reset.pw} className="al-check" tone="light" />
          <Field
            label={t('login.confirmPassword')}
            type={inputType}
            name="confirm-password"
            autoComplete="new-password"
            value={reset.pw2}
            onChange={(event) => reset.setPw2(event.target.value)}
            required
          />
        </>
      )}
      <button type="submit" className="al-cta" disabled={reset.isLoading}>
        {reset.isLoading && <span className="al-spin" aria-hidden="true" />}
        {reset.isLoading ? t('common.loading') : action}
      </button>
    </form>
  );
}
