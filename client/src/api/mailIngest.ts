import type { gmailCallbackSchema, gmailHistoryConfirmSchema } from '@trek/shared';
import type { z } from 'zod';
import apiClient, { postMultipart } from './client';

/**
 * The booking mail import (server nest/mail-ingest): the person's settings and
 * forwarding address, the inbox of bookings read from forwarded mails, and the
 * actions on them. Answers come back unparsed; store/mailIngestStore.ts checks
 * them against the shared contracts. apiClient puts an idempotency key on every
 * write, so a request sent again on a flaky connection acts once.
 */
const data = (response: { data: unknown }) => response.data;

export type MailIngestAction = 'apply' | 'move' | 'file' | 'undo' | 'discard';

export const mailIngestApi = {
  gmailStatus: (): Promise<unknown> => apiClient.get('/mail-ingest/gmail/status').then(data),
  gmailConnect: (native = false): Promise<unknown> =>
    apiClient.post('/mail-ingest/gmail/connect', { native }).then(data),
  gmailComplete: (body: z.infer<typeof gmailCallbackSchema>): Promise<unknown> =>
    apiClient.post('/mail-ingest/gmail/complete', body).then(data),
  gmailScan: (): Promise<unknown> => apiClient.post('/mail-ingest/gmail/scan', {}).then(data),
  gmailDisconnect: (): Promise<unknown> => apiClient.post('/mail-ingest/gmail/disconnect', {}).then(data),
  gmailDiscover: async (onEvent?: (event: unknown) => void, signal?: AbortSignal, month?: string, mode?: 'full' | 'gaps' | 'background' | 'stop', discoveryId?: string): Promise<void> => {
    let offset = 0;
    let failure: unknown;
    const consume = (text: string) => {
      let newline = text.indexOf('\n', offset);
      while (newline >= 0) {
        const line = text.slice(offset, newline).trim();
        offset = newline + 1;
        if (line && !failure) {
          try { onEvent?.(JSON.parse(line)); } catch (error) { failure = error; }
        }
        newline = text.indexOf('\n', offset);
      }
    };
    const body = discoveryId ? { discovery_id: discoveryId, ...(mode === 'stop' && { stop: true }) } : mode ? { [mode]: true } : month ? { month } : {};
    const response = await apiClient.post<string>('/mail-ingest/gmail/history/discover/stream', body, {
      adapter: 'xhr',
      timeout: 600_000,
      signal,
      responseType: 'text',
      transformResponse: [(value: string) => value],
      onDownloadProgress: (progress) => {
        const request = progress.event?.target as XMLHttpRequest | undefined;
        if (request?.responseText) consume(request.responseText);
      },
    });
    consume(response.data);
    if (failure) throw failure;
  },
  gmailHistory: (country: string, month: string): Promise<unknown> =>
    apiClient.post('/mail-ingest/gmail/history/preview', { country, month }).then(data),
  gmailConfirm: (body: z.infer<typeof gmailHistoryConfirmSchema>): Promise<unknown> =>
    apiClient.post('/mail-ingest/gmail/history/confirm', body, { timeout: 180_000 }).then(data),
  // The admin's view: how the import runs, in counts only, and whether the transport reaches its mail now.
  adminStatus: (): Promise<unknown> => apiClient.get('/admin/mail-ingest/status').then(data),
  adminTest: (): Promise<unknown> => apiClient.post('/admin/mail-ingest/test', {}).then(data),
  /** The stored transport fields, passwords masked, from the admin's app settings. */
  adminSettings: (): Promise<unknown> => apiClient.get('/auth/app-settings').then(data),
  saveAdminSettings: (patch: Record<string, string | boolean>): Promise<unknown> =>
    apiClient.put('/auth/app-settings', patch).then(data),

  settings: (): Promise<unknown> => apiClient.get('/mail-ingest/settings').then(data),
  updateSettings: (body: { enabled?: boolean; ai_enabled?: boolean; auto_add?: boolean }): Promise<unknown> =>
    apiClient.patch('/mail-ingest/settings', body).then(data),
  renewAddress: (): Promise<unknown> => apiClient.post('/mail-ingest/address/renew', {}).then(data),

  tripAddress: (tripId: number): Promise<unknown> => apiClient.get(`/trips/${tripId}/mail-ingest/address`).then(data),
  createTripAddress: (tripId: number): Promise<unknown> =>
    apiClient.post(`/trips/${tripId}/mail-ingest/address`, {}).then(data),

  inbox: (params: { status?: 'open' | 'resolved'; before?: number; limit?: number }): Promise<unknown> =>
    apiClient.get('/mail-ingest/inbox', { params }).then(data),
  inboxCount: (): Promise<unknown> => apiClient.get('/mail-ingest/inbox/count').then(data),
  preview: (messageId: number): Promise<unknown> =>
    apiClient.get(`/mail-ingest/messages/${messageId}/preview`).then(data),
  prefill: (candidateId: number): Promise<unknown> =>
    apiClient.get(`/mail-ingest/candidates/${candidateId}/prefill`).then(data),

  act: (candidateId: number, action: MailIngestAction, body: Record<string, unknown> = {}): Promise<unknown> =>
    apiClient.post(`/mail-ingest/candidates/${candidateId}/${action}`, body).then(data),

  upload: (file: File): Promise<unknown> => {
    const form = new FormData();
    form.append('file', file);
    // As multipart: under the client's default JSON content type the form went as JSON, without the file.
    return postMultipart('/mail-ingest/upload', form);
  },
};
