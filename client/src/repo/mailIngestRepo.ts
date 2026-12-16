import {
  gmailCallbackSchema,
  gmailDiscoveryEventSchema,
  type GmailDiscoveryEvent,
  gmailConnectSchema,
  gmailHistoryCreatedSchema,
  gmailHistoryDiscoverySchema,
  gmailHistoryPreviewSchema,
  gmailStatusSchema,
  mailIngestAddressResponseSchema,
  mailIngestAdminStatusResponseSchema,
  mailIngestAdminTestResponseSchema,
  mailIngestCandidateResponseSchema,
  mailIngestInboxCountResponseSchema,
  mailIngestInboxResponseSchema,
  mailIngestMessagePreviewResponseSchema,
  mailIngestPrefillResponseSchema,
  mailIngestSettingsResponseSchema,
  mailIngestUploadResponseSchema,
  type gmailHistoryConfirmSchema,
} from '@trek/shared';
import type { z } from 'zod';
import { mailIngestApi, type MailIngestAction } from '../api/mailIngest';
import { requireOnline } from './onlineOnly';

/**
 * The booking mail import: the person's settings and forwarding addresses,
 * the inbox of bookings read from forwarded mails, the actions on them, and
 * the admin's transport settings and status.
 *
 * **Deliberately online-only, and no Dexie table.** Every action asks the
 * server to decide (which trip, whether it is a duplicate, whether the mail
 * may still be undone), so there is nothing an offline copy could do.
 * Answers are parsed against the shared contracts rather than cast, so a
 * server that answered something else fails here, naming the field.
 */
export const mailIngestRepo = {
  async gmailDiscover(onEvent: (event: GmailDiscoveryEvent) => void, signal?: AbortSignal, month?: string, mode?: 'full' | 'gaps' | 'background' | 'stop', discoveryId?: string) {
    requireOnline();
    let result: import('@trek/shared').GmailDiscoveryEvent & { type: 'complete' } | undefined;
    await mailIngestApi.gmailDiscover((value) => {
      const event = gmailDiscoveryEventSchema.parse(value);
      if (event.type === 'error') throw new Error('Gmail discovery failed');
      if (event.type === 'complete') result = event;
      onEvent(event);
    }, signal, month, mode, discoveryId);
    if (!result) throw new Error('Gmail discovery ended before completion');
    return gmailHistoryDiscoverySchema.parse(result.result);
  },
  async gmailHistory(country: string, month: string) {
    requireOnline();
    return gmailHistoryPreviewSchema.parse(await mailIngestApi.gmailHistory(country, month));
  },
  async gmailConfirm(body: z.infer<typeof gmailHistoryConfirmSchema>) {
    requireOnline();
    return gmailHistoryCreatedSchema.parse(await mailIngestApi.gmailConfirm(body));
  },
  async gmailStatus() {
    requireOnline();
    return gmailStatusSchema.parse(await mailIngestApi.gmailStatus());
  },
  async gmailConnect(native = false) {
    requireOnline();
    return gmailConnectSchema.parse(await mailIngestApi.gmailConnect(native));
  },
  async gmailComplete(params: URLSearchParams) {
    requireOnline();
    const body = gmailCallbackSchema.parse(Object.fromEntries(params));
    return gmailStatusSchema.parse(await mailIngestApi.gmailComplete(body));
  },
  async gmailScan() {
    requireOnline();
    return gmailStatusSchema.parse(await mailIngestApi.gmailScan());
  },
  async gmailDisconnect() {
    requireOnline();
    return gmailStatusSchema.parse(await mailIngestApi.gmailDisconnect());
  },
  async settings() {
    requireOnline();
    return mailIngestSettingsResponseSchema.parse(await mailIngestApi.settings());
  },

  async updateSettings(body: { enabled?: boolean; ai_enabled?: boolean; auto_add?: boolean }) {
    requireOnline();
    return mailIngestSettingsResponseSchema.parse(await mailIngestApi.updateSettings(body));
  },

  async renewAddress() {
    requireOnline();
    return mailIngestAddressResponseSchema.parse(await mailIngestApi.renewAddress());
  },

  async tripAddress(tripId: number) {
    requireOnline();
    return mailIngestAddressResponseSchema.parse(await mailIngestApi.tripAddress(tripId)).address;
  },

  async createTripAddress(tripId: number) {
    requireOnline();
    return mailIngestAddressResponseSchema.parse(await mailIngestApi.createTripAddress(tripId)).address;
  },

  async inbox(before?: number) {
    requireOnline();
    return mailIngestInboxResponseSchema.parse(await mailIngestApi.inbox({ status: 'open', before }));
  },

  async inboxCount() {
    requireOnline();
    return mailIngestInboxCountResponseSchema.parse(await mailIngestApi.inboxCount()).pending;
  },

  async preview(messageId: number) {
    requireOnline();
    return mailIngestMessagePreviewResponseSchema.parse(await mailIngestApi.preview(messageId));
  },

  async prefill(candidateId: number) {
    requireOnline();
    return mailIngestPrefillResponseSchema.parse(await mailIngestApi.prefill(candidateId));
  },

  async act(candidateId: number, action: MailIngestAction, body: Record<string, unknown> = {}) {
    requireOnline();
    return mailIngestCandidateResponseSchema.parse(await mailIngestApi.act(candidateId, action, body)).candidate;
  },

  async upload(file: File) {
    requireOnline();
    return mailIngestUploadResponseSchema.parse(await mailIngestApi.upload(file));
  },

  async adminStatus() {
    requireOnline();
    return mailIngestAdminStatusResponseSchema.parse(await mailIngestApi.adminStatus());
  },

  async adminTest() {
    requireOnline();
    return mailIngestAdminTestResponseSchema.parse(await mailIngestApi.adminTest());
  },

  /** The admin's stored app settings (passwords masked), of which the mail form reads its own keys. */
  async adminSettings(): Promise<Record<string, unknown>> {
    requireOnline();
    const raw = await mailIngestApi.adminSettings();
    return raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  },

  async saveAdminSettings(patch: Record<string, string | boolean>) {
    requireOnline();
    await mailIngestApi.saveAdminSettings(patch);
  },
};
