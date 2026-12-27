import { ADDON_IDS } from '../../addons';
import { addonOffMessage } from '../addons/addons.constants';
import { AddonsService } from '../addons/addons.service';
import { MFA_REQUIRED_BODY, MfaPolicyService } from '../auth-core/mfa-policy.service';
import { Public } from '../auth-core/public.decorator';
import { contentDisposition } from '../common/content-disposition';
import { StorageService } from '../storage/storage.service';
import { FilesService } from './files.service';
import { Controller, Get, HttpException, Param, Req, Res } from '@nestjs/common';

import type { Request, Response } from 'express';
import path from 'path';

/**
 * GET /api/trips/:tripId/files/:id/download — authenticated file download.
 *
 * Deliberately NOT behind the JwtAuthGuard: it accepts a cookie, a Bearer header
 * OR a one-shot `?token=` query param (so links can be opened directly), all via
 * the legacy authenticateDownload helper. Byte-identical to the legacy route:
 * 401 token, 404 trip/file, .pkpass served inline for Wallet. Bytes come from
 * storage.sendToResponse, whose local branch is the root-relative res.sendFile
 * form this route needs under the ExpressAdapter. A trip that has Documents off
 * still serves the files of its bookings, places, expenses, notes and messages,
 * and answers 404 "Documents addon is not enabled" for the rest.
 */
@Public('authenticates itself: the download link carries a short-lived ?token the client mints')
@Controller('api/trips/:tripId/files')
export class FilesDownloadController {
  constructor(
    private readonly files: FilesService,
    private readonly storage: StorageService,
    private readonly addons: AddonsService,
    private readonly mfaPolicy: MfaPolicyService,
  ) {}

  // response-contract-exempt: streams the file through @Res(), there is no JSON body to check.
  @Get(':id/download')
  async download(
    @Req() req: Request,
    @Res() res: Response,
    @Param('tripId') tripId: string,
    @Param('id') id: string,
  ): Promise<void> {
    const auth = await this.files.authenticateDownload(req);
    if (await this.mfaPolicy.setupPending(auth.userId)) throw new HttpException(MFA_REQUIRED_BODY, 403);

    const trip = await this.files.verifyTripAccess(tripId, auth.userId);
    if (!trip) {
      throw new HttpException({ error: 'Trip not found' }, 404);
    }

    const file = await this.files.getFileById(id, tripId);
    if (!file) {
      throw new HttpException({ error: 'File not found' }, 404);
    }
    if (!(await this.addons.isEnabledForTrip(trip.id, ADDON_IDS.DOCUMENTS)) && !(await this.files.isAttached(file))) {
      throw new HttpException({ error: addonOffMessage(ADDON_IDS.DOCUMENTS) }, 404);
    }

    // basename() tolerates a stray prefixed row (legacy rows sometimes stored
    // a relative path); the storage layer's key validation refuses the rest.
    const name = path.basename(file.filename);
    if (!(await this.storage.exists('files', name).catch(() => false))) {
      throw new HttpException({ error: 'File not found' }, 404);
    }

    // Serve Apple Wallet passes inline with the canonical MIME type so Safari
    // (iOS/macOS) hands them to Wallet instead of downloading as a blob. A
    // `.pkpasses` bundle (a ZIP of multiple passes) is a distinct type with its
    // own plural MIME type — without it Wallet won't offer to add the passes.
    const ext = path.extname(name).toLowerCase();
    const walletMime =
      ext === '.pkpass'
        ? 'application/vnd.apple.pkpass'
        : ext === '.pkpasses'
          ? 'application/vnd.apple.pkpasses'
          : null;
    const originalName = path.basename(file.original_name || name);
    // A saved mail (.eml, attached by the booking import) carries the sender's
    // HTML, so it is always handed over as a download and never shown inline.
    const opts = walletMime
      ? { contentType: walletMime, disposition: contentDisposition(originalName, 'inline') }
      : ext === '.eml'
        ? { contentType: 'message/rfc822', disposition: contentDisposition(originalName, 'attachment') }
        : undefined;
    await this.storage.sendToResponse('files', name, res, opts);
  }
}
