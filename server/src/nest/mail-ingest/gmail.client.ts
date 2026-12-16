import { Injectable } from '@nestjs/common';

import { z } from 'zod';

export const GMAIL_SCOPE = 'https://www.googleapis.com/auth/gmail.readonly';
export const GMAIL_BOOKING_QUERY =
  'newer_than:1y -in:trash -in:spam {reservation booking itinerary "confirmation number" "booking reference" "e-ticket"}';
const MAX_RESPONSE_BYTES = 16 * 1024 * 1024;
const tokenSchema = z.object({
  access_token: z.string().min(1),
  refresh_token: z.string().min(1).optional(),
  scope: z.string().optional(),
});
const pageSchema = z.object({
  messages: z
    .array(z.object({ id: z.string().regex(/^[a-zA-Z0-9_-]+$/) }))
    .max(50)
    .optional(),
  nextPageToken: z.string().max(2048).optional(),
});
const rawSchema = z.object({
  raw: z
    .string()
    .max(MAX_RESPONSE_BYTES)
    .regex(/^[A-Za-z0-9_-]+={0,2}$/),
});

@Injectable()
export class GmailClient {
  async token(body: URLSearchParams) {
    return tokenSchema.parse(
      await this.request('https://oauth2.googleapis.com/token', {
        method: 'POST',
        body,
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      }),
    );
  }

  async profile(accessToken: string): Promise<string> {
    return z.object({ emailAddress: z.email() }).parse(await this.get('/profile', accessToken)).emailAddress;
  }

  async list(accessToken: string, pageToken?: string, search = GMAIL_BOOKING_QUERY) {
    const query = new URLSearchParams({ q: z.string().min(1).max(2048).parse(search), maxResults: '20' });
    if (pageToken) query.set('pageToken', pageToken);
    return pageSchema.parse(await this.get(`/messages?${query}`, accessToken));
  }

  async message(accessToken: string, id: string): Promise<Buffer> {
    const safeId = z
      .string()
      .regex(/^[a-zA-Z0-9_-]+$/)
      .parse(id);
    const mail = rawSchema.parse(await this.get(`/messages/${safeId}?format=raw`, accessToken));
    return Buffer.from(mail.raw, 'base64url');
  }

  private get(path: string, accessToken: string) {
    return this.request(`https://gmail.googleapis.com/gmail/v1/users/me${path}`, {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
  }

  private async request(url: string, init: RequestInit): Promise<unknown> {
    const response = await fetch(url, { ...init, redirect: 'error', signal: AbortSignal.timeout(30_000) });
    if (!response.ok) throw new Error(`Gmail request failed (${response.status})`);
    const reader = response.body?.getReader();
    if (!reader) throw new Error('Gmail returned an empty response');
    const chunks: Uint8Array[] = [];
    let size = 0;
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        size += value.byteLength;
        if (size > MAX_RESPONSE_BYTES) throw new Error('Gmail response exceeds the size limit');
        chunks.push(value);
      }
    } finally {
      await reader.cancel();
    }
    return JSON.parse(Buffer.concat(chunks).toString('utf8')) as unknown;
  }
}
