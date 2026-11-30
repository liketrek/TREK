import { BellOff, BellRing, CircleAlert, Loader2 } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useTranslation } from '../i18n';
import { useJourneyFollowPage } from './journeyFollow/useJourneyFollowPage';

/**
 * Where a follower's mail links land (#1669): the page confirms the address or
 * ends the subscription, then says so in one card.
 */
export default function JourneyFollowPage() {
  const { t } = useTranslation();
  const { state } = useJourneyFollowPage();

  let icon = <Loader2 size={20} className="animate-spin" />;
  let title = t('common.loading');
  let text = '';
  if (state.status === 'confirmed') {
    icon = <BellRing size={20} />;
    title = t('journey.follow.confirmedTitle');
    text = t('journey.follow.confirmedText', { title: state.title });
  } else if (state.status === 'unsubscribed') {
    icon = <BellOff size={20} />;
    title = t('journey.follow.unsubscribedTitle');
    text = t('journey.follow.unsubscribedText');
  } else if (state.status === 'invalid' || state.status === 'failed') {
    icon = <CircleAlert size={20} />;
    title = t(state.status === 'invalid' ? 'journey.follow.invalidTitle' : 'common.errorTitle');
    text = t(state.status === 'invalid' ? 'journey.follow.invalidText' : 'journey.follow.failed');
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-surface-secondary px-4">
      <div className="w-full max-w-sm rounded-[28px] border border-edge-faint bg-surface-card p-7 text-center shadow-sm">
        <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-surface-secondary text-content-muted">
          {icon}
        </div>
        <h1 className="text-subtitle font-bold text-content">{title}</h1>
        {text && <p className="mt-1.5 text-body text-content-muted">{text}</p>}
        {state.status === 'confirmed' && (
          <Link
            to={`/public/journey/${state.link}`}
            className="mt-5 inline-flex w-full items-center justify-center rounded-xl bg-accent py-2.5 text-body font-semibold text-accent-text transition-colors hover:bg-accent-hover"
          >
            {t('common.open')}
          </Link>
        )}
      </div>
    </div>
  );
}
