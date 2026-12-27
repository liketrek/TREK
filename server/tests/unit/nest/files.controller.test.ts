import type { AddonsService } from '../../../src/nest/addons/addons.service';
import { REQUIRE_ADDON } from '../../../src/nest/addons/require-addon.decorator';
import { TripAddonGuard } from '../../../src/nest/addons/trip-addon.guard';
import { RuntimeEnvService } from '../../../src/nest/app-config/runtime-env.service';
import type { MfaPolicyService } from '../../../src/nest/auth-core/mfa-policy.service';
import { isDemoEmail } from '../../../src/nest/common/demo';
import { DomainError } from '../../../src/nest/common/domain-error';
import { FilesDownloadController } from '../../../src/nest/files/files-download.controller';
import { FilesController } from '../../../src/nest/files/files.controller';
import type { FilesService } from '../../../src/nest/files/files.service';
import { TripAccessGuard } from '../../../src/nest/permissions/trip-access.guard';
import { PhotosController } from '../../../src/nest/photos/photos.controller';
import type { PhotosService } from '../../../src/nest/photos/photos.service';
import type { StorageService } from '../../../src/nest/storage/storage.service';
import type { User } from '../../../src/types';
import { HttpException } from '@nestjs/common';

import type { Request, Response } from 'express';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

vi.mock('../../../src/nest/common/demo', () => ({ isDemoEmail: vi.fn(() => false) }));

const user = { id: 1, username: 'u', role: 'user', email: 'u@example.test' } as User;

function fsvc(o: Partial<FilesService> = {}): FilesService {
  return {
    verifyTripAccess: vi.fn().mockReturnValue({ user_id: 1 }),
    can: vi.fn().mockReturnValue(true),
    findForeignLinkTarget: vi.fn().mockReturnValue(null),
    broadcast: vi.fn(),
    ...o,
  } as unknown as FilesService;
}

const storageStub = { put: vi.fn().mockResolvedValue(undefined) } as unknown as StorageService;

/** Whether Documents applies to the trip: on, unless a test switches it off for its trip. */
const noMfaPolicy = { setupPending: async () => false } as unknown as MfaPolicyService;
const addonsOn = { isEnabledForTrip: vi.fn(async () => true) } as unknown as AddonsService;
const addonsOff = { isEnabledForTrip: vi.fn(async () => false) } as unknown as AddonsService;

/** Construct the controller with the standard env + storage stubs. */
function fc(svc: FilesService, addons: AddonsService = addonsOn): FilesController {
  return new FilesController(svc, new RuntimeEnvService(), storageStub, addons);
}

function thrown(fn: () => unknown): { status: number; body: unknown } {
  try {
    fn();
  } catch (err) {
    expect(err).toBeInstanceOf(HttpException);
    const e = err as HttpException;
    return { status: e.getStatus(), body: e.getResponse() };
  }
  throw new Error('expected throw');
}

async function rejected(p: Promise<unknown>): Promise<{ status: number; body: unknown }> {
  try {
    await p;
  } catch (err) {
    expect(err).toBeInstanceOf(HttpException);
    const e = err as HttpException;
    return { status: e.getStatus(), body: e.getResponse() };
  }
  throw new Error('expected reject');
}

beforeEach(() => vi.clearAllMocks());
afterEach(() => {
  delete process.env.DEMO_MODE;
});

/** The trip row TripAccessGuard resolves and hands to every handler via @Trip(). */
const trip = { id: 5, user_id: 42 } as never;

// The 404 "Trip not found" cases moved to trip-access.guard.test.ts with the check.
describe('FilesController (parity with the legacy /api/trips/:tripId/files route)', () => {
  it('only the file manager routes ask the Documents addon of the trip in a guard', () => {
    expect(Reflect.getMetadata(REQUIRE_ADDON, FilesController)).toEqual({ addonId: 'documents', label: 'Documents' });
    const proto = FilesController.prototype;
    for (const handler of [proto.star, proto.emptyTrash, proto.restore]) {
      expect(Reflect.getMetadata('__guards__', handler)).toEqual([TripAccessGuard, TripAddonGuard]);
    }
    for (const handler of [
      proto.list,
      proto.update,
      proto.remove,
      proto.permanent,
      proto.link,
      proto.unlink,
      proto.links,
    ]) {
      expect(Reflect.getMetadata('__guards__', handler)).toEqual([TripAccessGuard]);
    }
    // A guard on the multipart route would answer before multer read the body (ECONNRESET), so it checks inside.
    expect(Reflect.getMetadata('__guards__', FilesController.prototype.upload)).toBeUndefined();
  });

  it('GET / lists with the trash flag', async () => {
    const listFiles = vi.fn().mockReturnValue([{ id: 1 }]);
    expect(await fc(fsvc({ listFiles } as Partial<FilesService>)).list(user, trip, '5', 'true')).toEqual({
      files: [{ id: 1 }],
    });
    expect(listFiles).toHaveBeenCalledWith('5', true, false);
  });

  it('GET / with Documents off lists only attached files and refuses the trash', async () => {
    const listFiles = vi.fn().mockReturnValue([{ id: 1 }]);
    const controller = fc(fsvc({ listFiles } as Partial<FilesService>), addonsOff);
    expect(await controller.list(user, trip, '5')).toEqual({ files: [{ id: 1 }] });
    expect(listFiles).toHaveBeenCalledWith('5', false, true);
    expect(await rejected(controller.list(user, trip, '5', 'true'))).toEqual({
      status: 404,
      body: { error: 'Documents addon is not enabled' },
    });
  });

  it('a file only the file manager shows answers 404 on its routes while Documents is off, an attached one does not', async () => {
    const svc = fsvc({
      getFileById: vi.fn().mockReturnValue({ id: 9 }),
      isAttached: vi.fn().mockResolvedValue(false),
      updateFile: vi.fn(),
      linkFile: vi.fn(),
      unlinkFile: vi.fn(),
      getFileLinks: vi.fn(),
      restWriter: vi.fn(),
    } as Partial<FilesService>);
    const off = { error: 'Documents addon is not enabled' };
    expect(await rejected(fc(svc, addonsOff).update(user, trip, '5', '9', {}))).toEqual({ status: 404, body: off });
    expect(await rejected(fc(svc, addonsOff).link(user, trip, '5', '9', {}))).toEqual({ status: 404, body: off });
    expect(await rejected(fc(svc, addonsOff).unlink(user, trip, '5', '9', '3', {}))).toEqual({
      status: 404,
      body: off,
    });
    expect(await rejected(fc(svc, addonsOff).links(user, trip, '5', '9'))).toEqual({ status: 404, body: off });
    expect(svc.updateFile).not.toHaveBeenCalled();
    expect(svc.unlinkFile).not.toHaveBeenCalled();

    const attached = fsvc({
      getFileById: vi.fn().mockReturnValue({ id: 9 }),
      isAttached: vi.fn().mockResolvedValue(true),
      getFileLinks: vi.fn().mockReturnValue([{ id: 3 }]),
    } as Partial<FilesService>);
    expect(await fc(attached, addonsOff).links(user, trip, '5', '9')).toEqual({ links: [{ id: 3 }] });
  });

  it('while Documents is off, a write that attaches a loose file goes through', async () => {
    const svc = fsvc({
      getFileById: vi.fn().mockReturnValue({ id: 9 }),
      isAttached: vi.fn().mockResolvedValue(false),
      updateFile: vi.fn().mockReturnValue({ id: 9 }),
      linkFile: vi.fn().mockReturnValue([{ id: 3 }]),
      restWriter: vi.fn(),
    } as Partial<FilesService>);
    expect(await fc(svc, addonsOff).update(user, trip, '5', '9', { budget_item_id: 7 })).toEqual({ file: { id: 9 } });
    expect(await fc(svc, addonsOff).link(user, trip, '5', '9', { reservation_id: 4 })).toEqual({
      success: true,
      links: [{ id: 3 }],
    });
    expect(
      await rejected(fc(svc, addonsOff).update(user, trip, '5', '9', { description: 'x', place_id: null })),
    ).toEqual({ status: 404, body: { error: 'Documents addon is not enabled' } });
  });

  describe('POST / (upload)', () => {
    it('404 without trip access — upload keeps its own check so the body is read first', async () => {
      // The guard would answer before multer, and a response sent mid-upload destroys
      // the socket: the caller would see ECONNRESET rather than this 404.
      const svc = fsvc({ verifyTripAccess: vi.fn().mockReturnValue(undefined) });
      expect(await rejected(fc(svc).upload(user, '5', undefined, {}))).toEqual({
        status: 404,
        body: { error: 'Trip not found' },
      });
    });

    const file = { filename: 'a.pdf' } as Express.Multer.File;
    it('stores the upload while Documents is off for the trip, so bookings, places and receipts still attach', async () => {
      const createFile = vi.fn().mockReturnValue({ id: 9 });
      const svc = fsvc({ verifyTripAccess: vi.fn().mockReturnValue({ id: 5, user_id: 1 }), createFile });
      expect(await fc(svc, addonsOff).upload(user, '5', file, { reservation_id: '4' })).toEqual({ file: { id: 9 } });
      expect(storageStub.put).toHaveBeenCalled();
    });

    it('403 in demo mode for a demo email', async () => {
      process.env.DEMO_MODE = 'true';
      vi.mocked(isDemoEmail).mockReturnValue(true);
      expect(await rejected(fc(fsvc()).upload(user, '5', file, {}))).toEqual({
        status: 403,
        body: { error: 'Uploads are disabled in demo mode. Self-host TREK for full functionality.' },
      });
    });
    it('403 without file_upload, 400 without a file, else commits + creates + broadcasts', async () => {
      expect(await rejected(fc(fsvc({ can: vi.fn().mockReturnValue(false) })).upload(user, '5', file, {}))).toEqual({
        status: 403,
        body: { error: 'No permission to upload files' },
      });
      expect(await rejected(fc(fsvc()).upload(user, '5', undefined, {}))).toEqual({
        status: 400,
        body: { error: 'No file uploaded' },
      });
      const createFile = vi.fn().mockReturnValue({ id: 9 });
      const broadcast = vi.fn();
      const s = fsvc({ createFile, broadcast } as Partial<FilesService>);
      expect(await fc(s).upload(user, '5', file, { description: 'd' }, 'sock')).toEqual({ file: { id: 9 } });
      expect(storageStub.put).toHaveBeenCalledWith('files', 'a.pdf', { tmpPath: undefined });
      expect(createFile).toHaveBeenCalledWith('5', file, 1, {
        place_id: undefined,
        description: 'd',
        reservation_id: undefined,
      });
      expect(broadcast).toHaveBeenCalledWith('5', 'file:created', { file: { id: 9 } }, 'sock');
    });

    it('caps non-video by extension and accepts large video; cleans up on rejection (#823)', async () => {
      const big = {
        filename: 'big.pdf',
        originalname: 'big.pdf',
        size: 60 * 1024 * 1024,
        path: '',
      } as Express.Multer.File;
      expect(await rejected(fc(fsvc()).upload(user, '5', big, {}))).toEqual({
        status: 400,
        body: { error: 'File is too large' },
      });

      const createFile = vi.fn().mockReturnValue({ id: 9 });
      const vid = {
        filename: 'v.mp4',
        originalname: 'clip.mp4',
        size: 200 * 1024 * 1024,
        path: '',
      } as Express.Multer.File;
      expect(
        await fc(fsvc({ createFile, broadcast: vi.fn() } as Partial<FilesService>)).upload(user, '5', vid, {}),
      ).toEqual({ file: { id: 9 } });

      // A rejected upload with a real path triggers the unlink cleanup branch
      // (the file doesn't exist, so the inner best-effort catch swallows it).
      const withPath = { filename: 'a.pdf', path: '/nonexistent/zzz.pdf' } as Express.Multer.File;
      expect(await rejected(fc(fsvc({ can: vi.fn().mockReturnValue(false) })).upload(user, '5', withPath, {}))).toEqual(
        { status: 403, body: { error: 'No permission to upload files' } },
      );
    });

    it('passes budget_item_id to assertLinkTargets and createFile on upload, rejecting foreign targets', async () => {
      const file = { filename: 'a.pdf' } as Express.Multer.File;
      const rejectSvc = fsvc({ findForeignLinkTarget: vi.fn().mockReturnValue('budget_item_id') });
      expect(await rejected(fc(rejectSvc).upload(user, '5', file, { budget_item_id: '99' }))).toEqual({
        status: 400,
        body: { error: 'Linked item does not belong to this trip' },
      });

      const createFile = vi.fn().mockReturnValue({ id: 10 });
      const okSvc = fsvc({ createFile, broadcast: vi.fn() });
      await fc(okSvc).upload(user, '5', file, { budget_item_id: '12' });
      expect(createFile).toHaveBeenCalledWith('5', file, 1, {
        place_id: undefined,
        description: undefined,
        reservation_id: undefined,
        budget_item_id: '12',
      });
    });

    it('500 with cleanup when the storage commit fails', async () => {
      vi.mocked(storageStub.put).mockRejectedValueOnce(new Error('disk full'));
      const withPath = { filename: 'a.pdf', path: '/nonexistent/zzz.pdf' } as Express.Multer.File;
      await expect(fc(fsvc()).upload(user, '5', withPath, {})).rejects.toThrow('disk full');
    });
  });

  it('PUT /:id 403 without file_edit, 404 unknown, else updates + broadcasts', async () => {
    expect(await rejected(fc(fsvc({ can: vi.fn().mockReturnValue(false) })).update(user, trip, '5', '9', {}))).toEqual({
      status: 403,
      body: { error: 'No permission to edit files' },
    });
    expect(
      await rejected(
        fc(fsvc({ getFileById: vi.fn().mockReturnValue(undefined) } as Partial<FilesService>)).update(
          user,
          trip,
          '5',
          '9',
          {},
        ),
      ),
    ).toEqual({ status: 404, body: { error: 'File not found' } });
    const updateFile = vi.fn().mockReturnValue({ id: 9 });
    const s = fsvc({
      getFileById: vi.fn().mockReturnValue({ id: 9, description: 'x' }),
      updateFile,
      broadcast: vi.fn(),
    } as Partial<FilesService>);
    expect(await fc(s).update(user, trip, '5', '9', { description: 'new' })).toEqual({ file: { id: 9 } });
  });

  it('passes budget_item_id to assertLinkTargets and updateFile on update, rejecting foreign targets', async () => {
    const rejectSvc = fsvc({
      getFileById: vi.fn().mockReturnValue({ id: 9 }),
      findForeignLinkTarget: vi.fn().mockReturnValue('budget_item_id'),
    });
    expect(await rejected(fc(rejectSvc).update(user, trip, '5', '9', { budget_item_id: '99' }))).toEqual({
      status: 400,
      body: { error: 'Linked item does not belong to this trip' },
    });

    const updateFile = vi.fn().mockReturnValue({ id: 9 });
    const okSvc = fsvc({
      getFileById: vi.fn().mockReturnValue({ id: 9 }),
      updateFile,
      broadcast: vi.fn(),
    });
    await fc(okSvc).update(user, trip, '5', '9', { budget_item_id: '12' });
    expect(updateFile).toHaveBeenCalledWith(
      '9',
      { id: 9 },
      {
        description: undefined,
        place_id: undefined,
        reservation_id: undefined,
        budget_item_id: '12',
      },
    );
  });

  it('PATCH /:id/star 403/404, else toggles', async () => {
    expect(await rejected(fc(fsvc({ can: vi.fn().mockReturnValue(false) })).star(user, trip, '5', '9'))).toEqual({
      status: 403,
      body: { error: 'No permission' },
    });
    expect(
      await rejected(
        fc(fsvc({ getFileById: vi.fn().mockReturnValue(undefined) } as Partial<FilesService>)).star(
          user,
          trip,
          '5',
          '9',
        ),
      ),
    ).toEqual({ status: 404, body: { error: 'File not found' } });
    const toggleStarred = vi.fn().mockReturnValue({ id: 9, starred: 1 });
    const s = fsvc({
      getFileById: vi.fn().mockReturnValue({ id: 9, starred: 0 }),
      toggleStarred,
      broadcast: vi.fn(),
    } as Partial<FilesService>);
    expect(await fc(s).star(user, trip, '5', '9')).toEqual({ file: { id: 9, starred: 1 } });
    expect(toggleStarred).toHaveBeenCalledWith('9', 0);
  });

  it('DELETE /:id soft-delete 403/404, else success', async () => {
    expect(await rejected(fc(fsvc({ can: vi.fn().mockReturnValue(false) })).remove(user, trip, '5', '9'))).toEqual({
      status: 403,
      body: { error: 'No permission to delete files' },
    });
    expect(
      await rejected(
        fc(fsvc({ getFileById: vi.fn().mockReturnValue(undefined) } as Partial<FilesService>)).remove(
          user,
          trip,
          '5',
          '9',
        ),
      ),
    ).toEqual({ status: 404, body: { error: 'File not found' } });
    const softDeleteFile = vi.fn();
    const broadcast = vi.fn();
    const s = fsvc({
      getFileById: vi.fn().mockReturnValue({ id: 9 }),
      softDeleteFile,
      broadcast,
    } as Partial<FilesService>);
    expect(await fc(s).remove(user, trip, '5', '9', 'sock')).toEqual({ success: true });
    expect(broadcast).toHaveBeenCalledWith('5', 'file:deleted', { fileId: 9 }, 'sock');
  });

  it('POST /:id/restore 404 not in trash, else restores', async () => {
    expect(
      await rejected(
        fc(fsvc({ getDeletedFile: vi.fn().mockReturnValue(undefined) } as Partial<FilesService>)).restore(
          user,
          trip,
          '5',
          '9',
        ),
      ),
    ).toEqual({ status: 404, body: { error: 'File not found in trash' } });
    const restoreFile = vi.fn().mockReturnValue({ id: 9 });
    const s = fsvc({
      getDeletedFile: vi.fn().mockReturnValue({ id: 9 }),
      restoreFile,
      broadcast: vi.fn(),
    } as Partial<FilesService>);
    expect(await fc(s).restore(user, trip, '5', '9')).toEqual({ file: { id: 9 } });
  });

  it('DELETE /:id/permanent 404 not in trash, else deletes', async () => {
    await expect(
      fc(fsvc({ getDeletedFile: vi.fn().mockReturnValue(undefined) } as Partial<FilesService>)).permanent(
        user,
        trip,
        '5',
        '9',
      ),
    ).rejects.toBeInstanceOf(HttpException);
    const permanentDeleteFile = vi.fn().mockResolvedValue(undefined);
    const s = fsvc({
      getDeletedFile: vi.fn().mockReturnValue({ id: 9 }),
      permanentDeleteFile,
      broadcast: vi.fn(),
    } as Partial<FilesService>);
    expect(await fc(s).permanent(user, trip, '5', '9')).toEqual({ success: true });
  });

  it('DELETE /trash/empty 403, else returns the count', async () => {
    await expect(fc(fsvc({ can: vi.fn().mockReturnValue(false) })).emptyTrash(user, trip, '5')).rejects.toBeInstanceOf(
      HttpException,
    );
    const s = fsvc({ emptyTrash: vi.fn().mockResolvedValue(3) } as Partial<FilesService>);
    expect(await fc(s).emptyTrash(user, trip, '5')).toEqual({ success: true, deleted: 3 });
  });

  it('POST /:id/link 404 unknown file, else links', async () => {
    expect(
      await rejected(
        fc(fsvc({ getFileById: vi.fn().mockReturnValue(undefined) } as Partial<FilesService>)).link(
          user,
          trip,
          '5',
          '9',
          {},
        ),
      ),
    ).toEqual({ status: 404, body: { error: 'File not found' } });
    // Through the link use case, which sends the file with its links to the room minus the asking tab.
    const writer = { socketId: 'sock' };
    const restWriter = vi.fn().mockReturnValue(writer);
    const linkFile = vi.fn().mockReturnValue([{ id: 1 }]);
    const s = fsvc({
      getFileById: vi.fn().mockReturnValue({ id: 9 }),
      linkFile,
      restWriter,
    } as Partial<FilesService>);
    expect(await fc(s).link(user, trip, '5', '9', { reservation_id: 2 }, 'sock')).toEqual({
      success: true,
      links: [{ id: 1 }],
    });
    expect(restWriter).toHaveBeenCalledWith('5', user, 'sock');
    expect(linkFile).toHaveBeenCalledWith(
      '9',
      { reservation_id: 2, assignment_id: undefined, place_id: undefined, budget_item_id: undefined },
      writer,
    );
  });

  it('DELETE /:id/link/:linkId removes the link; GET /:id/links lists', async () => {
    const writer = { socketId: 'sock' };
    const unlinkFile = vi.fn();
    expect(
      await fc(
        fsvc({
          getFileById: vi.fn().mockReturnValue({ id: 9 }),
          unlinkFile,
          restWriter: vi.fn().mockReturnValue(writer),
        } as Partial<FilesService>),
      ).unlink(user, trip, '5', '9', '3', { target: 'place_id' }, 'sock'),
    ).toEqual({ success: true });
    expect(unlinkFile).toHaveBeenCalledWith('9', '3', writer, 'place_id');
    const s = fsvc({
      getFileById: vi.fn().mockReturnValue({ id: 9 }),
      getFileLinks: vi.fn().mockReturnValue([{ id: 1 }]),
    } as Partial<FilesService>);
    expect(await fc(s).links(user, trip, '5', '9')).toEqual({ links: [{ id: 1 }] });
  });

  it('the link routes resolve the file against :tripId, so a foreign file is 404', async () => {
    const foreign = () =>
      fsvc({
        getFileById: vi.fn().mockReturnValue(undefined),
        unlinkFile: vi.fn(),
        getFileLinks: vi.fn(),
      } as Partial<FilesService>);
    const unlinkSvc = foreign();
    expect(await rejected(fc(unlinkSvc).unlink(user, trip, '5', '9', '3', {}))).toEqual({
      status: 404,
      body: { error: 'File not found' },
    });
    expect(unlinkSvc.unlinkFile).not.toHaveBeenCalled();
    const listSvc = foreign();
    expect(await rejected(fc(listSvc).links(user, trip, '5', '9'))).toEqual({
      status: 404,
      body: { error: 'File not found' },
    });
    expect(listSvc.getFileLinks).not.toHaveBeenCalled();
  });

  it('the trash + link routes all reject without file_delete / file_edit', async () => {
    const denied = () => fsvc({ can: vi.fn().mockReturnValue(false) });
    await expect(fc(denied()).permanent(user, trip, '5', '9')).rejects.toMatchObject({ status: 403 });
    expect(await rejected(fc(denied()).restore(user, trip, '5', '9'))).toEqual({
      status: 403,
      body: { error: 'No permission' },
    });
    expect(await rejected(fc(denied()).link(user, trip, '5', '9', {}))).toEqual({
      status: 403,
      body: { error: 'No permission' },
    });
    expect(await rejected(fc(denied()).unlink(user, trip, '5', '9', '3', {}))).toEqual({
      status: 403,
      body: { error: 'No permission' },
    });
  });
});

describe('FilesDownloadController', () => {
  function dsvc(o: Partial<FilesService> = {}): FilesService {
    return {
      authenticateDownload: vi.fn().mockReturnValue({ userId: 1 }),
      verifyTripAccess: vi.fn().mockReturnValue({ user_id: 1 }),
      getFileById: vi.fn().mockReturnValue({ filename: 'x.pdf', original_name: 'x.pdf' }),
      ...o,
    } as unknown as FilesService;
  }
  function dstor(o: Record<string, unknown> = {}): StorageService {
    return {
      exists: vi.fn().mockResolvedValue(true),
      sendToResponse: vi.fn().mockResolvedValue(undefined),
      ...o,
    } as unknown as StorageService;
  }
  const req = { headers: {}, query: {} } as Request;
  const res = {} as Response;

  it('maps the auth error from authenticateDownload', async () => {
    const s = dsvc({
      authenticateDownload: vi.fn().mockRejectedValue(new DomainError(401, 'Authentication required')),
    });
    expect(
      await rejected(new FilesDownloadController(s, dstor(), addonsOn, noMfaPolicy).download(req, res, '5', '9')),
    ).toEqual({
      status: 401,
      body: { error: 'Authentication required' },
    });
  });

  it('refuses an account the require_mfa policy still holds back, before looking at the trip', async () => {
    const s = dsvc();
    const pending = { setupPending: vi.fn(async () => true) } as unknown as MfaPolicyService;
    expect(
      await rejected(new FilesDownloadController(s, dstor(), addonsOn, pending).download(req, res, '5', '9')),
    ).toEqual({
      status: 403,
      body: {
        error: 'Two-factor authentication is required. Complete setup in Settings.',
        code: 'MFA_REQUIRED',
      },
    });
    expect(s.verifyTripAccess).not.toHaveBeenCalled();
  });

  it('404 without trip access and 404 for an unknown file', async () => {
    expect(
      await rejected(
        new FilesDownloadController(
          dsvc({ verifyTripAccess: vi.fn().mockReturnValue(undefined) }),
          dstor(),
          addonsOn,
          noMfaPolicy,
        ).download(req, res, '5', '9'),
      ),
    ).toEqual({ status: 404, body: { error: 'Trip not found' } });
    expect(
      await rejected(
        new FilesDownloadController(
          dsvc({ getFileById: vi.fn().mockReturnValue(undefined) }),
          dstor(),
          addonsOn,
          noMfaPolicy,
        ).download(req, res, '5', '9'),
      ),
    ).toEqual({ status: 404, body: { error: 'File not found' } });
  });

  it('while Documents is off for the trip, serves an attached file and 404s one only the file manager shows', async () => {
    const loose = dsvc({
      verifyTripAccess: vi.fn().mockReturnValue({ id: 5, user_id: 1 }),
      isAttached: vi.fn().mockResolvedValue(false),
    } as Partial<FilesService>);
    const storage = dstor();
    expect(
      await rejected(new FilesDownloadController(loose, storage, addonsOff, noMfaPolicy).download(req, res, '5', '9')),
    ).toEqual({
      status: 404,
      body: { error: 'Documents addon is not enabled' },
    });
    expect(storage.sendToResponse).not.toHaveBeenCalled();

    const attached = dsvc({
      verifyTripAccess: vi.fn().mockReturnValue({ id: 5, user_id: 1 }),
      isAttached: vi.fn().mockResolvedValue(true),
    } as Partial<FilesService>);
    await new FilesDownloadController(attached, storage, addonsOff, noMfaPolicy).download(req, res, '5', '9');
    expect(storage.sendToResponse).toHaveBeenCalled();
  });

  it('404 when the object is gone from storage', async () => {
    const storage = dstor({ exists: vi.fn().mockResolvedValue(false) });
    expect(
      await rejected(new FilesDownloadController(dsvc(), storage, addonsOn, noMfaPolicy).download(req, res, '5', '9')),
    ).toEqual({
      status: 404,
      body: { error: 'File not found' },
    });
  });

  it('404 when the stored name is an invalid key (exists rejects)', async () => {
    const storage = dstor({ exists: vi.fn().mockRejectedValue(new Error('invalid storage key')) });
    expect(
      await rejected(new FilesDownloadController(dsvc(), storage, addonsOn, noMfaPolicy).download(req, res, '5', '9')),
    ).toEqual({
      status: 404,
      body: { error: 'File not found' },
    });
  });

  it('streams a regular file through storage with no wallet headers', async () => {
    const storage = dstor();
    await new FilesDownloadController(dsvc(), storage, addonsOn, noMfaPolicy).download(req, res, '5', '9');
    expect(storage.exists).toHaveBeenCalledWith('files', 'x.pdf');
    expect(storage.sendToResponse).toHaveBeenCalledWith('files', 'x.pdf', res, undefined);
  });

  it('tolerates a stray prefixed row via basename(), same as the download controller', async () => {
    const storage = dstor();
    const s = dsvc({ getFileById: vi.fn().mockReturnValue({ filename: 'files/x.pdf', original_name: 'x.pdf' }) });
    await new FilesDownloadController(s, storage, addonsOn, noMfaPolicy).download(req, res, '5', '9');
    expect(storage.sendToResponse).toHaveBeenCalledWith('files', 'x.pdf', res, undefined);
  });

  it('serves a .pkpass inline with the Wallet MIME type and the original name', async () => {
    const storage = dstor();
    const s = dsvc({
      getFileById: vi.fn().mockReturnValue({ filename: 'pass.pkpass', original_name: 'BoardingPass.pkpass' }),
    });
    await new FilesDownloadController(s, storage, addonsOn, noMfaPolicy).download(req, res, '5', '9');
    expect(storage.sendToResponse).toHaveBeenCalledWith('files', 'pass.pkpass', res, {
      contentType: 'application/vnd.apple.pkpass',
      disposition: 'inline; filename="BoardingPass.pkpass"',
    });
  });

  it('serves a .pkpasses bundle inline with its own Wallet MIME type', async () => {
    const storage = dstor();
    const s = dsvc({
      getFileById: vi.fn().mockReturnValue({ filename: 'passes.pkpasses', original_name: 'BoardingPasses.pkpasses' }),
    });
    await new FilesDownloadController(s, storage, addonsOn, noMfaPolicy).download(req, res, '5', '9');
    expect(storage.sendToResponse).toHaveBeenCalledWith('files', 'passes.pkpasses', res, {
      contentType: 'application/vnd.apple.pkpasses',
      disposition: 'inline; filename="BoardingPasses.pkpasses"',
    });
  });

  it('hands a saved mail (.eml) over as a download, never inline (#3349)', async () => {
    const storage = dstor();
    const s = dsvc({ getFileById: vi.fn().mockReturnValue({ filename: 'mail.eml', original_name: 'Booking.eml' }) });
    await new FilesDownloadController(s, storage, addonsOn, noMfaPolicy).download(req, res, '5', '9');
    expect(storage.sendToResponse).toHaveBeenCalledWith('files', 'mail.eml', res, {
      contentType: 'message/rfc822',
      disposition: 'attachment; filename="Booking.eml"',
    });
  });

  it('falls back to the stored basename when a .pkpass has no original name', async () => {
    const storage = dstor();
    const s = dsvc({ getFileById: vi.fn().mockReturnValue({ filename: 'pass.pkpass', original_name: null }) });
    await new FilesDownloadController(s, storage, addonsOn, noMfaPolicy).download(req, res, '5', '9');
    expect(storage.sendToResponse).toHaveBeenCalledWith('files', 'pass.pkpass', res, {
      contentType: 'application/vnd.apple.pkpass',
      disposition: 'inline; filename="pass.pkpass"',
    });
  });

  // Uploads store original_name raw, so a Japanese boarding pass used to hand
  // setHeader a value it throws on (#2165) — storage.service.ts documents the
  // throw as reachable; now the header is ASCII with the real name in filename*.
  it('folds a non-ASCII original name to ASCII + filename* instead of crashing setHeader (#2165)', async () => {
    const storage = dstor();
    const s = dsvc({
      getFileById: vi.fn().mockReturnValue({ filename: 'pass.pkpass', original_name: '搭乗券.pkpass' }),
    });
    await new FilesDownloadController(s, storage, addonsOn, noMfaPolicy).download(req, res, '5', '9');
    expect(storage.sendToResponse).toHaveBeenCalledWith('files', 'pass.pkpass', res, {
      contentType: 'application/vnd.apple.pkpass',
      disposition: 'inline; filename="download.pkpass"; filename*=UTF-8\'\'%E6%90%AD%E4%B9%97%E5%88%B8.pkpass',
    });
  });
});

describe('PhotosController', () => {
  const user2 = { id: 1 } as User;
  function psvc(o: Partial<PhotosService> = {}): PhotosService {
    return {
      canAccess: vi.fn().mockReturnValue(true),
      stream: vi.fn().mockResolvedValue(undefined),
      info: vi.fn(),
      ...o,
    } as unknown as PhotosService;
  }
  const res = { status: vi.fn().mockReturnThis(), json: vi.fn() } as unknown as Response;

  it('400 on a non-finite id, 403 without access', async () => {
    await expect(new PhotosController(psvc()).thumbnail(user2, 'abc', res)).rejects.toMatchObject({ status: 400 });
    await expect(
      new PhotosController(psvc({ canAccess: vi.fn().mockReturnValue(false) })).original(user2, '5', res),
    ).rejects.toMatchObject({ status: 403 });
  });

  it('streams thumbnail/original', async () => {
    const stream = vi.fn().mockResolvedValue(undefined);
    const c = new PhotosController(psvc({ stream }));
    await c.thumbnail(user2, '5', res);
    expect(stream).toHaveBeenCalledWith(res, 1, 5, 'thumbnail');
    await c.original(user2, '5', res);
    expect(stream).toHaveBeenCalledWith(res, 1, 5, 'original', undefined);
  });

  it('streams the preview a large tile asks for, behind the same id and access checks (#2874)', async () => {
    const stream = vi.fn().mockResolvedValue(undefined);
    await new PhotosController(psvc({ stream })).preview(user2, '5', res);
    expect(stream).toHaveBeenCalledWith(res, 1, 5, 'preview');
    await expect(new PhotosController(psvc()).preview(user2, '0x5', res)).rejects.toMatchObject({ status: 400 });
    const denied = new PhotosController(psvc({ canAccess: vi.fn().mockReturnValue(false) }));
    await expect(denied.preview(user2, '5', res)).rejects.toMatchObject({ status: 403 });
  });

  it('info writes the data, maps a service error', async () => {
    const okRes = { status: vi.fn().mockReturnThis(), json: vi.fn() } as unknown as Response;
    await new PhotosController(psvc({ info: vi.fn().mockResolvedValue({ data: { id: '5' } }) })).info(
      user2,
      '5',
      okRes,
    );
    expect(okRes.json).toHaveBeenCalledWith({ id: '5' });
    const errRes = { status: vi.fn().mockReturnThis(), json: vi.fn() } as unknown as Response;
    await new PhotosController(
      psvc({ info: vi.fn().mockResolvedValue({ error: { status: 404, message: 'Photo not found' } }) }),
    ).info(user2, '5', errRes);
    expect(errRes.status).toHaveBeenCalledWith(404);
    expect(errRes.json).toHaveBeenCalledWith({ error: 'Photo not found' });
  });
});
