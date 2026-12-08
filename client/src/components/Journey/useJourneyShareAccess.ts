import { useRef, useState } from 'react';
import { useTranslation } from '../../i18n';
import { useToast } from '../shared/Toast';
import type { JourneyShareLink } from './useJourneyShareLink';
import { useJourneySubscribers } from './useJourneySubscribers';

type SetProtection = (change: { password?: string | null; expires_at?: string | null }) => Promise<boolean>;

/** The local day an ISO expiry falls on, for a date field. */
export function expiryDay(iso: string | null | undefined): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** A link picked to run out on a day works until that day is over, in the owner's zone. */
export function expiryIso(day: string): string | null {
  if (!day) return null;
  const end = new Date(`${day}T23:59:59`);
  return Number.isNaN(end.getTime()) ? null : end.toISOString();
}

/** Today as a date field's lower bound. */
function todayDay(): string {
  return expiryDay(new Date().toISOString());
}

/**
 * The owner's controls beside a journey's share switches (#2553, #1669), behind
 * the desktop share section and the phone settings sheet alike: the password
 * dialog, the expiry day, how often the link was opened, and the addresses that
 * follow it.
 */
export function useJourneyShareAccess(journeyId: number, link: JourneyShareLink | null, setProtection: SetProtection) {
  const { t, locale } = useTranslation();
  const toast = useToast();
  const [passwordOpen, setPasswordOpen] = useState(false);
  const [followersOpen, setFollowersOpen] = useState(false);
  const followers = useJourneySubscribers(journeyId, !!link?.allow_subscriptions);
  const expiryWrites = useRef<Promise<unknown>>(Promise.resolve());

  const savePassword = async (password: string) => {
    const ok = await setProtection({ password });
    if (ok) {
      setPasswordOpen(false);
      toast.success(t('journey.share.passwordSaved'));
    }
    return ok;
  };

  const removePassword = async () => {
    if (await setProtection({ password: null })) toast.success(t('journey.share.passwordRemoved'));
  };

  // A typed year passes through past ones (0002, 0020, 0202), and the last day typed is the one kept.
  const setExpiry = (day: string) => {
    if (day && day < todayDay()) return;
    const change = { expires_at: expiryIso(day) };
    expiryWrites.current = expiryWrites.current.then(() => setProtection(change));
  };

  const removeFollower = async (id: number) => {
    if (!(await followers.remove(id))) toast.error(t('journey.share.followerRemoveFailed'));
  };

  const views = link?.view_count ?? 0;
  const lastViewed = link?.last_viewed_at
    ? new Date(link.last_viewed_at).toLocaleDateString(locale || undefined, { day: 'numeric', month: 'short' })
    : null;

  return {
    hasPassword: !!link?.has_password,
    passwordOpen,
    setPasswordOpen,
    savePassword,
    removePassword,
    expiry: expiryDay(link?.expires_at),
    minExpiry: todayDay(),
    setExpiry,
    views,
    lastViewed,
    followers,
    followersOpen,
    setFollowersOpen,
    removeFollower,
  };
}
