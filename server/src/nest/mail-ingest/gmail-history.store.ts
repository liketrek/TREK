import { DomainError } from '../common/domain-error';
import { Injectable } from '@nestjs/common';
import type { BookingImportPreviewItem, gmailHistoryDocumentSchema, gmailHistoryExpenseSchema } from '@trek/shared';

import type { z } from 'zod';

export interface HistoryDocument {
  messageId: string;
  digest: string;
  info: z.infer<typeof gmailHistoryDocumentSchema>;
}

export interface HistoryPreview {
  documents?: HistoryDocument[];
  matchedPlace?: boolean;
  target?: { id: number; title: string; currency: string; rates: Record<string, number> };
  userId: number;
  generation: string;
  expires: number;
  country: string;
  start_date: string;
  end_date: string;
  truncated: boolean;
  items: BookingImportPreviewItem[];
  expenses?: z.infer<typeof gmailHistoryExpenseSchema>[];
}

type Claim = { preview: HistoryPreview; tripId?: number; filesFailed?: number };

export abstract class GmailHistoryStore {
  abstract put(id: string, preview: HistoryPreview): Promise<void>;
  abstract claim(id: string, userId: number): Promise<Claim>;
  abstract release(id: string): Promise<void>;
  abstract complete(id: string, tripId: number, filesFailed?: number): Promise<void>;
}

@Injectable()
export class InMemoryGmailHistoryStore extends GmailHistoryStore {
  private readonly entries = new Map<string, Claim & { claimed: boolean }>();

  async put(id: string, preview: HistoryPreview): Promise<void> {
    for (const [key, entry] of this.entries) {
      if (entry.preview.expires <= Date.now() && !entry.claimed) this.entries.delete(key);
    }
    if (this.entries.size >= 100) throw new DomainError(429, 'Too many active trip previews. Try again later.');
    this.entries.set(id, { preview, claimed: false });
  }

  async claim(id: string, userId: number): Promise<Claim> {
    const entry = this.entries.get(id);
    if (!entry || entry.preview.userId !== userId || entry.preview.expires <= Date.now()) {
      throw new DomainError(410, 'Trip suggestion expired. Search again.');
    }
    if (entry.tripId !== undefined) return { preview: entry.preview, tripId: entry.tripId, filesFailed: entry.filesFailed };
    if ([...this.entries.values()].some((other) => other.preview.userId === userId && other.claimed)) {
      throw new DomainError(409, 'A trip is already being added. Try again when it finishes.');
    }
    entry.claimed = true;
    return { preview: entry.preview };
  }

  async release(id: string): Promise<void> {
    const entry = this.entries.get(id);
    if (entry) entry.claimed = false;
  }

  async complete(id: string, tripId: number, filesFailed?: number): Promise<void> {
    const entry = this.entries.get(id);
    if (entry) {
      entry.tripId = tripId;
      entry.filesFailed = filesFailed;
      entry.claimed = false;
    }
  }
}
