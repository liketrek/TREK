import { ADDON_IDS } from '../../addons';
import { readEnv } from '../../app-config';
import { Users } from '../../db/entities/Users.entity';
import type { TripFileRow } from '../../db/repositories/TripFiles.repository';
import type { UsersRepository } from '../../db/repositories/Users.repository';
import { PluginGuards } from '../../nest-rpc/plugin-guards.service';
import { BadParams, ForbiddenResource } from '../../nest-rpc/rpc-errors';
import { PluginController, PluginMethod } from '../../nest-rpc/rpc-kit/decorators';
import type { PluginRpcContext } from '../../nest-rpc/rpc-kit/types';
import { asPayload, rowIdParam } from '../../nest-rpc/rpc-params';
import { AddonsService } from '../addons/addons.service';
import { isDemoEmail } from '../common/demo';
import { restTripWriter } from '../common/trip-writer';
import { RealtimeService } from '../realtime/realtime.service';
import { contentTypeFor } from '../storage/content-type';
import { StorageService } from '../storage/storage.service';
import { AllowedFileTypesService } from './allowed-file-types.service';
import { BLOCKED_EXTENSIONS, isUploadTypeAllowed } from './files.constants';
// The read cap is the same number on both byte paths, so the upload side of
// this surface reads it off the service that owns the read side.
import { FilesService, FileContentError, FILE_CONTENT_MAX as CONTENT_MAX, attachesFile } from './files.service';
import { InjectRepository } from '@mikro-orm/nestjs';

import { randomUUID } from 'node:crypto';
import pathMod from 'node:path';
import { Readable } from 'node:stream';

/** Files use three separate rights, one per operation, unlike every other domain. */
const UPLOAD_ACTION = 'file_upload';
const EDIT_ACTION = 'file_edit';
const DELETE_ACTION = 'file_delete';

type CreateInput = {
  name: string;
  content_base64: string;
  mimetype?: string;
  description?: string;
  place_id?: number;
  reservation_id?: number;
};

/**
 * The file surface a plugin may reach (#plugins).
 *
 * Two things here are unlike the rest of the plugin surface. Reading a file's BYTES
 * is a separate grant from reading its metadata, because a passport scan is more
 * sensitive than its filename. And the three write operations use three distinct
 * rights (file_upload / file_edit / file_delete) rather than one domain action.
 *
 * This surface holds no direct fs access: both byte-paths — read and write — go
 * through the storage layer, so `ctx.files` behaves identically whether the backend
 * is local disk, S3, or a mirrored pair. The extension blocklist, the admin's list of
 * allowed file types and the size cap run before the put, and a demo user is refused outright.
 *
 * Documents gates it the way it gates the REST routes: while the trip has it off,
 * the list leaves out the files only the file manager shows, and a call on such a
 * file is refused unless it attaches the file. An upload has to attach its file
 * then too, so a plugin never writes a file it cannot list. Deletes stay open.
 */
@PluginController()
export class FilesRpc {
  constructor(
    private readonly files: FilesService,
    private readonly realtime: RealtimeService,
    @InjectRepository(Users) private readonly users: UsersRepository,
    private readonly guards: PluginGuards,
    private readonly storage: StorageService,
    private readonly addons: AddonsService,
    private readonly allowedTypes: AllowedFileTypesService,
  ) {}

  private documentsOn(tripId: number): Promise<boolean> {
    return this.addons.isEnabledForTrip(tripId, ADDON_IDS.DOCUMENTS);
  }

  private async requireReachable(tripId: number, file: TripFileRow, targets: Parameters<typeof attachesFile>[0] = {}) {
    if (attachesFile(targets) || (await this.documentsOn(tripId)) || (await this.files.isAttached(file))) return;
    throw new ForbiddenResource('the documents addon is disabled');
  }

  @PluginMethod('files.list', { permission: 'db:read:files' })
  async list(params: Record<string, unknown>, ctx: PluginRpcContext): Promise<unknown> {
    // Trash excluded, the same view the files tab shows.
    return await this.guards.tripRead(params, ctx, async () => {
      const tripId = rowIdParam(params.tripId, 'tripId');
      return this.files.listFiles(tripId, false, !(await this.documentsOn(tripId)));
    });
  }

  @PluginMethod('files.getContent', { permission: 'db:read:files:content' })
  getContent(params: Record<string, unknown>, ctx: PluginRpcContext): unknown {
    return this.guards.tripRead(params, ctx, () =>
      this.readContent(rowIdParam(params.tripId, 'tripId'), rowIdParam(params.fileId, 'fileId')),
    );
  }

  /**
   * The cap, the storage read and the off-thread buffering live on FilesService,
   * because the MCP read tool has to obey exactly the same rules and a second
   * copy of them would drift. What stays here is the IPC wire shape and the two
   * error types the plugin boundary knows how to encode: a refusal the caller
   * caused (too large) is BAD_PARAMS, everything else RESOURCE_FORBIDDEN.
   */
  private async readContent(tripId: number, fileId: number): Promise<unknown> {
    const file = await this.files.getFileById(fileId, tripId);
    if (file) await this.requireReachable(tripId, file);
    try {
      const { name, mimetype, bytes } = await this.files.readContent(tripId, fileId);
      return { name, mimetype, size: bytes.length, content_base64: bytes.toString('base64') };
    } catch (err) {
      if (err instanceof FileContentError) {
        throw err.reason === 'too-large' ? new BadParams(err.message) : new ForbiddenResource(err.message);
      }
      throw err;
    }
  }

  @PluginMethod('files.create', { permission: 'db:write:files' })
  async create(params: Record<string, unknown>, ctx: PluginRpcContext): Promise<unknown> {
    const tripId = rowIdParam(params.tripId, 'tripId');
    const actor = this.guards.requireActor(ctx, 'file');
    const input = asPayload(params.input);
    if (typeof input.name !== 'string' || input.name.trim() === '' || input.name.length > 255) {
      throw new BadParams('file name is required (max 255 chars)');
    }
    if (typeof input.content_base64 !== 'string' || input.content_base64 === '') {
      throw new BadParams('content_base64 is required');
    }
    // Bound the ENCODED length first: 14MB of base64 is roughly the 10MB cap, and
    // rejecting here avoids decoding an oversized payload just to measure it.
    if (input.content_base64.length > 14 * 1024 * 1024) {
      throw new BadParams('file exceeds the 10MB plugin upload cap');
    }
    await this.guards.requireTripEdit(tripId, actor, UPLOAD_ACTION);
    const fields = input as unknown as CreateInput;
    if (!attachesFile(fields) && !(await this.documentsOn(tripId))) {
      throw new ForbiddenResource(
        'the documents addon is disabled: pass reservation_id or place_id to attach the uploaded file',
      );
    }
    return this.writeFile(tripId, fields, actor);
  }

  private async writeFile(tripId: number, input: CreateInput, actingUserId: number): Promise<unknown> {
    // Mirrors the REST upload guard: a demo user must not write bytes to the shared
    // demo instance, not even through a plugin's db:write:files. The email is only
    // resolved when demo mode is actually on, so self-hosted installs pay nothing.
    if (readEnv().demo.enabled) {
      // FL28 — `SELECT email FROM users WHERE id = ?`, now `UsersRepository.getEmail`.
      const email = await this.users.getEmail(actingUserId);
      if (isDemoEmail(email)) throw new ForbiddenResource('Uploads are disabled in demo mode.');
    }
    const original = pathMod.basename(input.name);
    const ext = pathMod.extname(original).toLowerCase();
    if (!ext || BLOCKED_EXTENSIONS.includes(ext)) {
      throw new BadParams(`file extension '${ext || '(none)'}' is not allowed`);
    }
    // The type comes from the name, as in the MCP upload tool: what the plugin
    // calls its bytes is not what they are stored and served as.
    const mimetype = contentTypeFor(original);
    if (!isUploadTypeAllowed(original, mimetype, await this.allowedTypes.get())) {
      throw new BadParams(`file extension '${ext}' is not among the file types this TREK instance allows`);
    }
    const buf = Buffer.from(input.content_base64, 'base64');
    if (buf.length === 0) throw new BadParams('file content is empty');
    if (buf.length > CONTENT_MAX) throw new BadParams('file exceeds the 10MB plugin upload cap');
    const foreign = await this.files.findForeignLinkTarget(tripId, {
      reservation_id: input.reservation_id ?? null,
      place_id: input.place_id ?? null,
    });
    if (foreign) throw new ForbiddenResource(`${foreign} does not belong to trip ${tripId}`);
    const filename = `${randomUUID()}${ext}`;
    // Same order as the REST upload (files.controller.ts): the object is
    // committed to storage before anything references it — a put failure can
    // orphan a blob at worst, never create a row pointing at missing bytes.
    await this.storage.put('files', filename, Readable.from(buf), {
      contentType: mimetype,
    });
    const file = await this.files.createFile(
      tripId,
      { filename, originalname: original, size: buf.length, mimetype },
      actingUserId,
      {
        place_id: input.place_id != null ? String(input.place_id) : null,
        reservation_id: input.reservation_id != null ? String(input.reservation_id) : null,
        description: input.description ?? null,
      },
    );
    this.realtime.broadcast(tripId, 'file:created', { file }, undefined);
    return file;
  }

  @PluginMethod('files.createLink', { permission: 'db:write:files' })
  async createLink(params: Record<string, unknown>, ctx: PluginRpcContext): Promise<unknown> {
    const tripId = rowIdParam(params.tripId, 'tripId');
    const fileId = rowIdParam(params.fileId, 'fileId');
    const actor = this.guards.requireActor(ctx, 'file link');
    await this.guards.requireTripEdit(tripId, actor, EDIT_ACTION);
    const file = await this.files.getFileById(fileId, tripId);
    if (!file) throw new ForbiddenResource(`no file ${fileId} on trip ${tripId}`);
    const opts = asPayload(params.opts) as { reservation_id?: number; assignment_id?: number; place_id?: number };
    await this.requireReachable(tripId, file, {
      reservation_id: opts.reservation_id,
      assignment_id: opts.assignment_id,
      place_id: opts.place_id,
    });
    // A link target on another trip would otherwise attach this trip's file to it.
    const foreign = await this.files.findForeignLinkTarget(tripId, opts);
    if (foreign) throw new ForbiddenResource(`${foreign} does not belong to trip ${tripId}`);
    const role = (await this.users.getRole(actor)) ?? 'user';
    return await this.files.linkFile(
      fileId,
      {
        reservation_id: opts.reservation_id != null ? String(opts.reservation_id) : null,
        assignment_id: opts.assignment_id != null ? String(opts.assignment_id) : null,
        place_id: opts.place_id != null ? String(opts.place_id) : null,
      },
      restTripWriter(this.realtime, tripId, { id: actor, role }, undefined),
    );
  }

  @PluginMethod('files.update', { permission: 'db:write:files' })
  async update(params: Record<string, unknown>, ctx: PluginRpcContext): Promise<unknown> {
    const tripId = rowIdParam(params.tripId, 'tripId');
    const fileId = rowIdParam(params.fileId, 'fileId');
    const actor = this.guards.requireActor(ctx, 'file');
    await this.guards.requireTripEdit(tripId, actor, EDIT_ACTION);
    const current = await this.files.getFileById(fileId, tripId);
    if (!current) throw new ForbiddenResource(`no file ${fileId} on trip ${tripId}`);
    const input = asPayload(params.input) as {
      description?: string;
      place_id?: number | null;
      reservation_id?: number | null;
    };
    await this.requireReachable(tripId, current, { place_id: input.place_id, reservation_id: input.reservation_id });
    const foreign = await this.files.findForeignLinkTarget(tripId, {
      reservation_id: input.reservation_id ?? null,
      place_id: input.place_id ?? null,
    });
    if (foreign) throw new ForbiddenResource(`${foreign} does not belong to trip ${tripId}`);
    const file = await this.files.updateFile(fileId, current, {
      description: input.description,
      // null clears the link, undefined leaves it alone: the two are distinct here.
      place_id: input.place_id != null ? String(input.place_id) : input.place_id === null ? null : undefined,
      reservation_id:
        input.reservation_id != null ? String(input.reservation_id) : input.reservation_id === null ? null : undefined,
    });
    this.realtime.broadcast(tripId, 'file:updated', { file }, undefined);
    return file;
  }

  @PluginMethod('files.softDelete', { permission: 'db:write:files' })
  async softDelete(params: Record<string, unknown>, ctx: PluginRpcContext): Promise<unknown> {
    const tripId = rowIdParam(params.tripId, 'tripId');
    const fileId = rowIdParam(params.fileId, 'fileId');
    const actor = this.guards.requireActor(ctx, 'file');
    await this.guards.requireTripEdit(tripId, actor, DELETE_ACTION);
    if (!(await this.files.getFileById(fileId, tripId)))
      throw new ForbiddenResource(`no file ${fileId} on trip ${tripId}`);
    await this.files.softDeleteFile(fileId);
    this.realtime.broadcast(tripId, 'file:deleted', { fileId }, undefined);
    return { deleted: true };
  }
}
