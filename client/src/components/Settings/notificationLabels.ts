/**
 * Labels for the notification matrix, shared by the desktop and phone settings
 * and the admin's defaults for users (#1536), so the three can never name an
 * event differently.
 */

export interface NotificationChannelDescriptor {
  id: string
  source?: 'builtin' | 'plugin'
  labelKey?: string
  label?: string
  settingsPath?: string
  active: boolean
  configured: boolean
}

// The table below is read through a variable, which the i18n key scan cannot
// follow; a label added since is named in a *Key binding so it reads as used.
const journeyInviteLabelKey = 'settings.notifyJourneyInvite'
const journeyCommentLabelKey = 'settings.notifyJourneyComment'
const journeyEntryPublishedLabelKey = 'settings.notifyJourneyEntryPublished'

export const EVENT_LABEL_KEYS: Record<string, string> = {
  trip_invite: 'settings.notifyTripInvite',
  booking_change: 'settings.notifyBookingChange',
  trip_reminder: 'settings.notifyTripReminder',
  todo_due: 'settings.notifyTodoDue',
  vacay_invite: 'settings.notifyVacayInvite',
  vacay_share: 'settings.notifyVacayShare',
  collection_invite: 'settings.notifyCollectionInvite',
  journey_invite: journeyInviteLabelKey,
  journey_comment: journeyCommentLabelKey,
  journey_entry_published: journeyEntryPublishedLabelKey,
  synology_session_cleared: 'settings.notifySynologySessionCleared',
  plugin_notification: 'settings.notifyPluginNotification',
  photos_shared: 'settings.notifyPhotosShared',
  collab_message: 'settings.notifyCollabMessage',
  packing_tagged: 'settings.notifyPackingTagged',
  wanderer_source_hint: 'settings.notifyWandererSourceHint',
  version_available: 'settings.notifyVersionAvailable',
  flight_departed: 'settings.notifyFlightDeparted',
  flight_delayed: 'settings.notifyFlightDelayed',
  flight_landed: 'settings.notifyFlightLanded',
  mail_booking_added: 'settings.notifyMailBookingAdded',
  mail_booking_pending: 'settings.notifyMailBookingPending',
  gmail_discovery_complete: 'notif.gmail_discovery_complete.title',
  mail_ingest_paused: 'settings.notifyMailIngestPaused',
}

/** Plugin channels have no i18n; the server sends their display name outright. */
export function channelLabel(ch: { id: string; labelKey?: string; label?: string }, t: (k: string) => string): string {
  if (ch.labelKey) return t(ch.labelKey) || ch.id
  return ch.label || ch.id
}

/** True when the admin switched this cell off for everyone (#1536). */
export function isLockedCell(locked: Record<string, string[]> | undefined, eventType: string, channel: string): boolean {
  return !!locked?.[eventType]?.includes(channel)
}
