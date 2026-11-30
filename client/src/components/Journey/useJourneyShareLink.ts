import { useEffect, useState } from 'react';

import { journeyApi } from '../../api/client';
import { useCopied } from '../../hooks/useCopied';
import { useTranslation } from '../../i18n';
import { useToast } from '../shared/Toast';

export interface JourneyShareLink {
  token: string;
  share_timeline: boolean;
  share_gallery: boolean;
  share_map: boolean;
  /** JRN-04: the trips' plan and the recorded days on the shared map; off unless switched on. */
  share_plan?: boolean;
  share_recordings?: boolean;
  /** #2553: whether readers have to enter a password first; the password itself never comes back. */
  has_password?: boolean;
  /** When the link stops working (ISO, UTC), null for never. */
  expires_at?: string | null;
  /** Readers who opened the link, each counted once a day, and when the last one did (ISO, UTC). */
  view_count?: number;
  last_viewed_at?: string | null;
  /** #1702: readers without an account may comment under the shared entries (needs the timeline). */
  allow_comments?: boolean;
  /** #1669: readers may follow the link by email and get a daily mail about new entries. */
  allow_subscriptions?: boolean;
}

/**
 * A change to a link's protection (#2553): a new password or null to take it
 * off, an ISO expiry or null for never. What is left out stays as it is.
 */
interface JourneyShareProtectionChange {
  password?: string | null;
  expires_at?: string | null;
}

/** What the shared map can show besides the entries, each only while the map itself is shared. */
export type JourneyShareMapExtra = 'share_plan' | 'share_recordings';
/** What a reader may do besides reading (#1702, #1669); both off on a new link. */
export type JourneyShareInteraction = 'allow_comments' | 'allow_subscriptions';
export type JourneySharePermission =
  'share_timeline' | 'share_gallery' | 'share_map' | JourneyShareMapExtra | JourneyShareInteraction;

/** The switches a save sends only when they are the one switched, so a link read before they existed keeps them off. */
const SENT_ONLY_WHEN_SWITCHED: ReadonlySet<JourneySharePermission> = new Set([
  'share_plan',
  'share_recordings',
  'allow_comments',
  'allow_subscriptions',
]);

/** The map extras the share switches offer, with what each puts on the shared map. */
export const SHARE_MAP_EXTRAS: { key: JourneyShareMapExtra; labelKey: string; hintKey: string }[] = [
  { key: 'share_plan', labelKey: 'journey.share.plan', hintKey: 'journey.share.planHint' },
  { key: 'share_recordings', labelKey: 'journey.share.recordings', hintKey: 'journey.share.recordingsHint' },
];

/** The link as it reads after `change` was saved: the password is only ever known as there or not. */
function applyProtection(link: JourneyShareLink, change: JourneyShareProtectionChange): JourneyShareLink {
  return {
    ...link,
    ...(change.password !== undefined ? { has_password: change.password !== null } : {}),
    ...(change.expires_at !== undefined ? { expires_at: change.expires_at } : {}),
  };
}

/** The public address of a journey share token. */
export function journeyShareUrl(link: JourneyShareLink | null, origin: string): string {
  return link ? `${origin}/public/journey/${link.token}` : '';
}

/**
 * A journey's public share link, behind both the desktop share section and the phone
 * settings sheet, which render their own markup over it: load it, create it with every
 * section shared, switch a section on or off (rolled back when the server refuses),
 * delete it and copy its address.
 */
export function useJourneyShareLink(journeyId: number) {
  const { t } = useTranslation();
  const toast = useToast();
  const [link, setLink] = useState<JourneyShareLink | null>(null);
  const [loading, setLoading] = useState(true);
  const { copied, copy } = useCopied();
  /** The share token is the owner's to manage; a contributor is refused. */
  const [manageable, setManageable] = useState(true);

  useEffect(() => {
    journeyApi
      .getShareLink(journeyId)
      .then((d) => setLink(d.link || null))
      .catch((err: { response?: { status?: number } }) => {
        // A 403 is the server saying this is not yours to manage. Showing the
        // section anyway would offer an editor a "create link" button that is
        // refused the moment they press it.
        if (err?.response?.status === 403) setManageable(false);
      })
      .finally(() => setLoading(false));
  }, [journeyId]);

  const createLink = async () => {
    try {
      const res = await journeyApi.createShareLink(journeyId, {
        share_timeline: true,
        share_gallery: true,
        share_map: true,
      });
      setLink({ token: res.token, share_timeline: true, share_gallery: true, share_map: true });
      toast.success(t('journey.share.linkCreated'));
    } catch {
      toast.error(t('journey.share.createFailed'));
    }
  };

  const togglePerm = async (key: JourneySharePermission) => {
    if (!link) return;
    const previous = link;
    const updated = { ...previous, [key]: !previous[key] };
    setLink(updated);
    try {
      await journeyApi.createShareLink(journeyId, {
        share_timeline: updated.share_timeline,
        share_gallery: updated.share_gallery,
        share_map: updated.share_map,
        // The map extras and the reader switches go only when switched: a link read before they existed keeps them off.
        ...(SENT_ONLY_WHEN_SWITCHED.has(key) ? { [key]: !!updated[key] } : {}),
      });
    } catch {
      setLink(previous);
      toast.error(t('journey.share.updateFailed'));
    }
  };

  const deleteLink = async () => {
    try {
      await journeyApi.deleteShareLink(journeyId);
      setLink(null);
      toast.success(t('journey.share.linkDeleted'));
    } catch {
      toast.error(t('journey.share.deleteFailed'));
    }
  };

  /**
   * Set or take off the password, or change the expiry. Not optimistic: the
   * link only shows the new state once the server took it, and a refusal toasts
   * and leaves it as it was. Resolves whether it was saved, so a dialog knows
   * whether to close.
   */
  const setProtection = async (change: JourneyShareProtectionChange): Promise<boolean> => {
    if (!link) return false;
    try {
      await journeyApi.createShareLink(journeyId, change);
      setLink((current) => (current ? applyProtection(current, change) : current));
      return true;
    } catch {
      toast.error(t('journey.share.updateFailed'));
      return false;
    }
  };

  const shareUrl = journeyShareUrl(link, window.location.origin);

  const copyLink = () => copy(shareUrl);

  return { link, loading, manageable, copied, shareUrl, createLink, togglePerm, deleteLink, copyLink, setProtection };
}
