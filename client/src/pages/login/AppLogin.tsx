import { Eye, EyeOff, Fingerprint, Shield } from 'lucide-react';
import ToggleSwitch from '../../components/Settings/ToggleSwitch';
import PasswordChecklist from '../../components/shared/PasswordChecklist';
import { useTranslation } from '../../i18n';
import { AppAuthScreen, Field, Notice } from './AppAuthScreen';
import { heading as headingOf, oidcLoginHref, oidcOnlyHref, submitLabel, type LoginStep } from './loginModel';
import { mfaCodeInputProps } from './mfaCodeInput';
import { IDP_LOGIN_URL, type useLogin } from './useLogin';

type Login = ReturnType<typeof useLogin>;

/**
 * The sign-in screen inside the iOS and Android app. It follows the app's own
 * address screen (native-shell/), so it continues it instead of looking like a
 * web page: the same landscape on top, the card with the server just connected
 * to, the same fields and buttons. Everything it does comes from useLogin, as
 * on the browser's LoginPage; only the look and the missing language menu
 * (the device decides, see useLogin) differ.
 */
export default function AppLogin({ login }: { login: Login }) {
  return (
    <AppAuthScreen leaving={login.showTakeoff}>
      <AppLoginContent login={login} />
    </AppAuthScreen>
  );
}

function AppLoginContent({ login }: { login: Login }) {
  const { t } = useTranslation();
  if (login.redirectScreen) {
    return (
      <div className="al-wait" role="status" aria-live="polite">
        <span className="al-spin" aria-hidden="true" />
        <p>{t('login.oidcRedirecting', { name: login.idpName })}</p>
        {login.idpSlow && (
          <a href={IDP_LOGIN_URL} onClick={login.handleSsoClick}>
            {t('login.oidcRedirectSlow', { name: login.idpName })}
          </a>
        )}
      </div>
    );
  }
  if (login.configWait) {
    return (
      <div className="al-wait" role="status" aria-label={t('common.loading')}>
        <span className="al-spin" aria-hidden="true" />
      </div>
    );
  }
  if (login.oidcOnly) return <OidcOnly login={login} />;
  return <Credentials login={login} />;
}

function OidcOnly({ login }: { login: Login }) {
  const { t } = useTranslation();
  return (
    <div className="al-form">
      <h1 className="al-title">{t('login.title')}</h1>
      <p className="al-sub">{login.noRedirect ? t('login.oidcLoggedOut') : t('login.oidcOnly')}</p>
      {login.error && <Notice>{login.error}</Notice>}
      <a className="al-cta" href={oidcOnlyHref(login.inviteToken)} onClick={login.handleSsoClick}>
        <Shield size={18} aria-hidden="true" />
        {t('login.oidcSignIn', { name: login.appConfig?.oidc_display_name || 'SSO' })}
      </a>
    </div>
  );
}

function stepOf(login: Login): LoginStep {
  return {
    mode: login.mode,
    mfaStep: login.mfaStep,
    passwordChangeStep: login.passwordChangeStep,
    hasUsers: !!login.appConfig?.has_users,
  };
}

function Credentials({ login }: { login: Login }) {
  const { t } = useTranslation();
  const step = stepOf(login);
  const heading = headingOf(step, t);
  const onMfa = login.mode === 'login' && login.mfaStep && !login.passwordChangeStep;
  const onAccount = !(login.mode === 'login' && login.mfaStep) && !login.passwordChangeStep;
  return (
    <>
      <form className="al-form" onSubmit={(e) => void login.handleSubmit(e)}>
        <h1 className="al-title">{heading.title}</h1>
        {/* The plain sign-in needs no line under its heading; the other steps say what they ask for. */}
        {!heading.plain && <p className="al-sub">{heading.subtitle}</p>}
        <Notices login={login} />
        {login.passwordChangeStep && <NewPassword login={login} />}
        {onMfa && <MfaCode login={login} />}
        {onAccount && <Account login={login} />}
        <button type="submit" className="al-cta" disabled={login.isLoading}>
          {login.isLoading && <span className="al-spin" aria-hidden="true" />}
          {submitLabel(step, login.isLoading, t)}
        </button>
      </form>
      <OtherWays login={login} />
      <ModeSwitch login={login} />
      {login.mode === 'login' && onAccount && (
        <button type="button" className="al-forgot" onClick={() => void login.navigate('/forgot-password')}>
          {t('login.forgotPassword')}
        </button>
      )}
    </>
  );
}

function Notices({ login }: { login: Login }) {
  const { t } = useTranslation();
  return (
    <>
      {login.error && <Notice>{login.error}</Notice>}
      {login.insecureCookie && !login.appConfig?.managed && (
        <Notice tone="warn">
          <b>{t('login.insecureCookie.title')}</b>
          {t('login.insecureCookie.body')}
          <br />
          <a href="https://github.com/liketrek/TREK/wiki/Troubleshooting" target="_blank" rel="noopener noreferrer">
            {t('login.insecureCookie.link')}
          </a>
        </Notice>
      )}
      {login.passwordChangeStep && <Notice tone="warn">{t('settings.mustChangePassword')}</Notice>}
    </>
  );
}

function NewPassword({ login }: { login: Login }) {
  const { t } = useTranslation();
  return (
    <>
      <Field
        label={t('settings.newPassword')}
        type="password"
        autoComplete="new-password"
        value={login.newPassword}
        onChange={(e) => login.setNewPassword(e.target.value)}
        required
      />
      <PasswordChecklist password={login.newPassword} className="al-check" tone="light" />
      <Field
        label={t('settings.confirmPassword')}
        type="password"
        autoComplete="new-password"
        value={login.confirmPassword}
        onChange={(e) => login.setConfirmPassword(e.target.value)}
        required
      />
    </>
  );
}

function MfaCode({ login }: { login: Login }) {
  const { t } = useTranslation();
  const back = () => {
    login.setMfaStep(false);
    login.setMfaToken('');
    login.setMfaCode('');
    login.setError('');
  };
  return (
    <>
      {/* The account the code belongs to, for password managers (see MfaCodeStep). */}
      <input
        type="text"
        name="username"
        autoComplete="username"
        value={login.email}
        readOnly
        tabIndex={-1}
        aria-hidden="true"
        className="sr-only"
      />
      <Field
        label={t('login.mfaCodeLabel')}
        {...mfaCodeInputProps(login.mfaCode, login.setMfaCode, t('login.mfaPlaceholder'))}
      />
      <p className="al-hint">{t('login.mfaHint')}</p>
      <button type="button" className="al-back" onClick={back}>
        {t('login.mfaBack')}
      </button>
    </>
  );
}

function Account({ login }: { login: Login }) {
  const { t } = useTranslation();
  const registering = login.mode === 'register';
  return (
    <>
      {registering && (
        <Field
          label={t('login.username')}
          type="text"
          autoComplete="username"
          autoCapitalize="none"
          value={login.username}
          onChange={(e) => login.setUsername(e.target.value)}
          required
          placeholder="admin"
        />
      )}
      <Field
        label={t('common.email')}
        type="email"
        autoComplete={registering ? 'email' : 'username'}
        inputMode="email"
        autoCapitalize="none"
        value={login.email}
        onChange={(e) => login.setEmail(e.target.value)}
        required
        placeholder={t('login.emailPlaceholder')}
      />
      <Field
        label={t('common.password')}
        type={login.showPassword ? 'text' : 'password'}
        autoComplete={registering ? 'new-password' : 'current-password'}
        value={login.password}
        onChange={(e) => login.setPassword(e.target.value)}
        required
        placeholder="••••••••"
        after={
          <button
            type="button"
            className="al-eye"
            onClick={() => login.setShowPassword((v) => !v)}
            aria-label={t('native.claim.showPassword')}
            aria-pressed={login.showPassword}
          >
            {login.showPassword ? <EyeOff size={19} /> : <Eye size={19} />}
          </button>
        }
      />
      {registering && <PasswordChecklist password={login.password} className="al-check" tone="light" />}
      {!registering && <LoginOptions login={login} />}
    </>
  );
}

function LoginOptions({ login }: { login: Login }) {
  const { t } = useTranslation();
  const toggle = () => login.setRememberMe(!login.rememberMe);
  return (
    <div className="al-options">
      <div className="al-remember">
        <ToggleSwitch on={login.rememberMe} onToggle={toggle} label={t('login.rememberMe')} />
        {/* The caption repeats the switch's own name; a tap on it is a shortcut for the switch. */}
        <span aria-hidden="true" onClick={toggle}>
          {t('login.rememberMe')}
        </span>
      </div>
    </div>
  );
}

/** Which of the ways in besides the password this server offers on this step. */
function otherWaysOf(login: Login): { sso: boolean; passkey: boolean; demo: boolean } {
  const config = login.appConfig;
  const onFirstStep = login.mode === 'login' && !login.mfaStep && !login.passwordChangeStep;
  return {
    sso: !!(config?.oidc_configured && config.oidc_login && !login.oidcOnly),
    passkey: !!(config?.passkey_login && config.passkey_configured && onFirstStep),
    demo: !!config?.demo_mode,
  };
}

/** SSO, a passkey and the demo: the ways in besides the password. */
function OtherWays({ login }: { login: Login }) {
  const { t } = useTranslation();
  const ways = otherWaysOf(login);
  if (!ways.sso && !ways.passkey && !ways.demo) return null;
  return (
    <div className="al-alt">
      {(ways.sso || ways.passkey) && <div className="al-or">{t('common.or')}</div>}
      {ways.sso && <SsoButton login={login} />}
      {ways.passkey && (
        <button
          type="button"
          className="al-cta2"
          onClick={() => void login.handlePasskeyLogin()}
          disabled={login.isLoading}
        >
          <Fingerprint size={18} aria-hidden="true" />
          {t('login.passkey.signIn')}
        </button>
      )}
      {ways.demo && (
        <button
          type="button"
          className="al-cta al-demo"
          onClick={() => void login.handleDemoLogin()}
          disabled={login.isLoading}
        >
          {t('login.demoHint')}
        </button>
      )}
    </div>
  );
}

function SsoButton({ login }: { login: Login }) {
  const { t } = useTranslation();
  return (
    <a
      className="al-cta2"
      href={oidcLoginHref(login.inviteToken, login.mode, login.rememberMe)}
      onClick={login.handleSsoClick}
    >
      <Shield size={18} aria-hidden="true" />
      {t('login.oidcSignIn', { name: login.appConfig?.oidc_display_name || 'SSO' })}
    </a>
  );
}

function ModeSwitch({ login }: { login: Login }) {
  const { t } = useTranslation();
  const config = login.appConfig;
  if (!login.showRegisterOption || !config?.has_users || config?.demo_mode || login.passwordChangeStep) return null;
  const toggle = () => {
    login.setMode((m) => (m === 'login' ? 'register' : 'login'));
    login.setError('');
    login.setMfaStep(false);
    login.setMfaToken('');
    login.setMfaCode('');
  };
  return (
    <p className="al-switch">
      {t(login.mode === 'login' ? 'login.noAccount' : 'login.hasAccount')}{' '}
      <button type="button" onClick={toggle}>
        {t(login.mode === 'login' ? 'login.register' : 'login.signIn')}
      </button>
    </p>
  );
}
