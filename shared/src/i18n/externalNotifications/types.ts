export interface EmailStrings {
  footer: string;
  manage: string;
  madeWith: string;
  openTrek: string;
}

export interface EventText {
  title: string;
  body: string;
}

export type EventTextFn = (params: Record<string, string>) => EventText;

export interface PasswordResetStrings {
  subject: string;
  greeting: string;
  body: string;
  ctaIntro: string;
  expiry: string;
  ignore: string;
}

export type NotificationEventKey =
  | 'trip_invite'
  | 'booking_change'
  | 'flight_departed'
  | 'flight_delayed'
  | 'flight_landed'
  | 'trip_reminder'
  | 'todo_due'
  | 'vacay_invite'
  | 'vacay_share'
  | 'collection_invite'
  | 'journey_invite'
  | 'journey_comment'
  | 'journey_entry_published'
  | 'photos_shared'
  | 'collab_message'
  | 'packing_tagged'
  | 'version_available'
  | 'replica_failure'
  | 'paddle_region_requested'
  | 'synology_session_cleared'
  | 'wanderer_source_hint'
  | 'mail_booking_added'
  | 'mail_booking_pending'
  | 'mail_ingest_paused'
  | 'plugin_notification';

/**
 * The mails a reader without an account gets for following a journey's share
 * link (#1669). `{journey}` stands for the journey's title wherever it appears.
 */
export interface JourneySubscriptionStrings {
  /** Subject of the mail that asks to confirm the address. */
  confirmSubject: string;
  /** Its text: what was asked for, and that ignoring it sends nothing more. */
  confirmBody: string;
  /** Its button. */
  confirmCta: string;
  /** Subject of the daily mail about new entries. */
  digestSubject: string;
  /** The line above the list of new entries. */
  digestIntro: string;
  /** Its button, to the shared journey. */
  digestCta: string;
  /** Why the mail came. */
  footer: string;
  /** The link that stops the mails. */
  unsubscribe: string;
}

export interface NotificationLocale {
  email: EmailStrings;
  events: Record<NotificationEventKey, EventTextFn>;
  passwordReset: PasswordResetStrings;
  journeySubscription: JourneySubscriptionStrings;
}
