import { aiRefusal } from '../ai-connections/ai-connections.constants';
import { BookingImportService } from '../booking-import/booking-import.service';
import { DemoService } from '../common/demo.service';
import { McpToolGuardsService } from '../mcp-shared/mcp-tool-guards.service';
import { TripAccessService } from '../trip-membership/trip-access.service';
import type { AttachedFileReader, FileRead } from './assistant-attached-file';
import { AssistantKeepFileService } from './assistant-keep-file.service';
import { IMPORT_BOOKING_TOOL, MAX_WRITES_PER_STEP, READ_BOOKING_FILE_TOOL } from './assistant-tools.constants';
import type { ToolRun } from './assistant-tools.service';
import { Injectable } from '@nestjs/common';
import {
  bookingImportPreviewItemSchema,
  LLM_PHOTO_EXTENSIONS,
  type BookingImportPreviewItem,
  type BookingImportPreviewResponse,
} from '@trek/shared';

import { createHash } from 'node:crypto';
import { extname } from 'node:path';

const PHOTO_EXTENSIONS: ReadonlySet<string> = new Set(LLM_PHOTO_EXTENSIONS);

const NOT_ALLOWED = 'You are not allowed to add bookings to this trip.';
const NOT_ADDED = 'The booking could not be added.';
const ALREADY_THERE = 'This booking is already in the trip.';
const BROKEN = 'This booking can no longer be read.';

/**
 * Why a file held no booking: AI reading is not set up for imports (only the
 * extractor looked), the AI could not read it, it holds no text (a scan the
 * model cannot see), or nothing in it reads as a booking.
 */
export const BOOKING_READ_REASONS = ['ai_not_configured', 'ai_failed', 'no_text', 'nothing_found'] as const;
export type BookingReadReason = (typeof BOOKING_READ_REASONS)[number];

/** What reading a file found: at most a step's worth of bookings, and why there were none. */
interface BookingRead {
  items: BookingImportPreviewItem[];
  /** Null when the file held bookings. */
  reason: BookingReadReason | null;
}

/**
 * Why a preview of one file came back empty, from the outcome its file report
 * carries where the AI read it. The import dialog shows the warnings as text;
 * the chat names the reason in its answer instead. Every way the AI reading can
 * fail is one reason to the chat: the AI reader could not read it.
 */
export function emptyReason(preview: BookingImportPreviewResponse, aiAvailable: boolean): BookingReadReason {
  if (!aiAvailable) return 'ai_not_configured';
  const outcome = preview.files?.[0]?.outcome;
  if (outcome === undefined || outcome === 'ok' || outcome === 'empty') return 'nothing_found';
  return outcome === 'no_text' ? 'no_text' : 'ai_failed';
}

/**
 * The booking import as the assistant uses it: a file attached in the chat is
 * read into bookings with the same extractor (and AI fallback) the import
 * dialog runs, and a booking the user applies is created through the same
 * confirm path, with the checks an MCP write runs: the trip, the demo block
 * and the `reservation_edit` right, taken when it is applied.
 */
@Injectable()
export class AssistantBookingImportService implements AttachedFileReader {
  readonly readTool = READ_BOOKING_FILE_TOOL;
  /** Kept for the answers older builds wrote; this one acknowledges every file instead. */
  readonly emptyCode = 'no_bookings_found' as const;
  readonly acknowledges = true;

  constructor(
    private readonly bookingImport: BookingImportService,
    private readonly trips: TripAccessService,
    private readonly guards: McpToolGuardsService,
    private readonly demo: DemoService,
    private readonly files: AssistantKeepFileService,
  ) {}

  /**
   * Refuses a file nobody here can read: no extractor and no AI parsing, or a
   * photo while the AI model reads no images (the extractor never reads one).
   */
  async ensureReadable(userId: number, _tripId: number, file: Express.Multer.File): Promise<void> {
    const ai = await this.bookingImport.aiAvailable(userId);
    if (!ai && !this.bookingImport.isAvailable()) {
      throw aiRefusal('import_unavailable', 'Reading booking files is not available on this server');
    }
    const photo = PHOTO_EXTENSIONS.has(extname(file.originalname).toLowerCase());
    if (photo && !(ai && (await this.bookingImport.readsImages(userId)))) {
      throw aiRefusal('import_unavailable', 'The configured AI model does not read photos');
    }
  }

  /**
   * The bookings in the file, at most a step's worth, and why there were
   * none; the AI is asked only where the extractor found none. Persists
   * nothing.
   */
  async read(userId: number, file: Express.Multer.File): Promise<BookingRead> {
    const ai = await this.bookingImport.aiAvailable(userId);
    const preview = await this.bookingImport.preview([file], ai ? 'fallback-on-empty' : 'no-ai', userId);
    // One file proposes no more bookings than one step may hold changes; the rest are left out.
    const items = preview.items.slice(0, MAX_WRITES_PER_STEP);
    return { items, reason: items.length > 0 ? null : emptyReason(preview, ai) };
  }

  /**
   * The bookings of the file as the changes the chat holds, one
   * import_booking each; a file without any says why in its read step.
   */
  async propose(userId: number, _tripId: number, file: Express.Multer.File): Promise<FileRead> {
    const { items, reason } = await this.read(userId, file);
    const digest = createHash('sha256').update(file.buffer).digest('hex');
    return {
      found: { bookings: items.map((item) => item.title), ...(reason ? { reason } : {}) },
      proposals: items.map((item, index) => ({
        toolName: IMPORT_BOOKING_TOOL,
        args: { ...item, receiptKey: `assistant-file:${digest}:${index}` },
        shownArgs: item as Record<string, unknown>,
      })),
    };
  }

  /**
   * Creates the booking the user applied, from the arguments the server stored
   * when it proposed it. The answer is shaped like a tool's: the created
   * reservation, or the reason it was not created.
   *
   * @txIndependent the booking commits before the optional receipt is copied
   * from storage. Receipt permissions and copy failures leave the booking saved
   * and are reported separately in the result.
   */
  async apply(userId: number, tripId: number, args: Record<string, unknown>, threadId?: number): Promise<ToolRun> {
    const parsed = bookingImportPreviewItemSchema.safeParse(args);
    if (!parsed.success) return { ok: false, value: BROKEN };
    if (await this.demo.isDemoUserId(userId)) return { ok: false, value: NOT_ALLOWED };
    if (!(await this.trips.findAccessible(tripId, userId))) return { ok: false, value: NOT_ALLOWED };
    if (!(await this.guards.hasTripPermission('reservation_edit', tripId, userId))) {
      return { ok: false, value: NOT_ALLOWED };
    }
    // No socket to spare from the echo: the user's own planner learns of the
    // booking like every other member's.
    const { created, failed } = await this.bookingImport.confirm(String(tripId), userId, [parsed.data], undefined, {
      unassignedHotel: true,
      ...(typeof args.receiptKey === 'string' ? { fallbackId: args.receiptKey } : {}),
    });
    const reservation = created[0];
    if (!reservation) return { ok: false, value: failed[0]?.reason === 'duplicate' ? ALREADY_THERE : NOT_ADDED };
    const receipt =
      threadId !== undefined && typeof args.attachmentId === 'string'
        ? await this.files
            .keep({ userId, tripId, threadId }, { attachmentId: args.attachmentId, reservation_id: reservation.id })
            .catch(() => ({ ok: false, value: 'The booking was saved but the receipt could not be attached.' }))
        : null;
    return {
      ok: true,
      value: {
        ...(receipt ? { receipt: receipt.ok ? receipt.value : { error: receipt.value } } : {}),
        reservation: {
          id: reservation.id,
          title: reservation.title,
          type: reservation.type,
          day_id: reservation.day_id ?? null,
        },
      },
    };
  }
}
