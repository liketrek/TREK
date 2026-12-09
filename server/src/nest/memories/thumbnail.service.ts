import { ADDON_IDS } from '../../addons';
import { TrekPhotos } from '../../db/entities/TrekPhotos.entity';
import type { TrekPhotosRepository } from '../../db/repositories/TrekPhotos.repository';
import { AddonsService } from '../addons/addons.service';
import { boundedJpegOptions, readBoundedRasterFile, THUMBNAIL_RASTER_BUDGET } from '../common/bounded-raster';
import { StorageService } from '../storage/storage.service';
import { InjectRepository } from '@mikro-orm/nestjs';
import { Injectable } from '@nestjs/common';

import { Jimp } from 'jimp';
import crypto from 'node:crypto';
import path from 'node:path';

const THUMB_MAX = 800;
const THUMB_QUALITY = 80;

const readThumbnailSource = (file: string) => readBoundedRasterFile(file, THUMBNAIL_RASTER_BUDGET);

/**
 * Storage name (category 'journey') of the derived thumbnail for an
 * uploads-relative journey photo path ('journey/<file>'). The hash input is
 * deliberately the uploads-relative path — the scheme predates the storage
 * layer, and changing it would orphan every existing thumbnail.
 */
export function journeyThumbName(originalRelPath: string): string {
  const hash = crypto.createHash('sha1').update(originalRelPath).digest('hex').slice(0, 16);
  return `thumbs/${hash}.jpg`;
}

/**
 * Downscaled JPEGs for locally uploaded journey photos. Gated on the journey
 * addon, because that is the only surface that uploads them. Category-addressed
 * since storage slice 4: originals and thumbs are ('journey', <name>) objects.
 */
@Injectable()
export class ThumbnailService {
  constructor(
    private readonly addons: AddonsService,
    private readonly storage: StorageService,
    @InjectRepository(TrekPhotos) private readonly trekPhotos: TrekPhotosRepository,
  ) {}

  async ensureLocalThumbnail(
    originalRelPath: string,
  ): Promise<{ thumbnailRelPath: string; width: number; height: number } | null> {
    if (!(await this.addons.isAddonEnabled(ADDON_IDS.JOURNEY))) return null;

    // The DB stores uploads-relative paths ('journey/<file>'); anything else
    // is not a local journey photo and has no thumbnail to derive.
    const origName = originalRelPath.startsWith('journey/') ? originalRelPath.slice('journey/'.length) : null;
    if (!origName) return null;

    // Deterministic name so concurrent requests don't race on the same photo.
    const thumbName = journeyThumbName(originalRelPath);
    const thumbRel = `journey/${thumbName}`;

    try {
      const [srcStat, dstStat] = await Promise.all([
        this.storage.stat('journey', origName),
        this.storage.stat('journey', thumbName),
      ]);
      if (!srcStat) return null;
      if (dstStat && dstStat.mtimeMs >= srcStat.mtimeMs) {
        // The size is in the header; no need to decode the thumbnail for it.
        const thumb = await this.storage.withLocalFile('journey', thumbName, readThumbnailSource);
        if (!thumb) return null;
        return { thumbnailRelPath: thumbRel, width: thumb.width, height: thumb.height };
      }

      // The original is user content and a public share asks for its thumbnail
      // too, so it is decoded only within the thumbnail budget. Anything larger
      // gets no thumbnail; one past the byte cap is not even downloaded from a
      // remote backend.
      if (srcStat.size > THUMBNAIL_RASTER_BUDGET.maxFileBytes) return null;
      const source = await this.storage.withLocalFile('journey', origName, readThumbnailSource);
      if (!source) return null;
      // Jimp auto-applies EXIF orientation on read, matching sharp's .rotate() behavior.
      const img = await Jimp.read(source.bytes, boundedJpegOptions(THUMBNAIL_RASTER_BUDGET));
      const { width: w, height: h } = img.bitmap;
      if (w > THUMB_MAX || h > THUMB_MAX) {
        img.scaleToFit({ w: THUMB_MAX, h: THUMB_MAX });
      }
      // Jimp writes straight to a path, so spool on the category's volume and
      // commit through storage for the atomic rename.
      const spool = path.join(this.storage.spoolDirFor('journey'), `thumb-${crypto.randomUUID()}.jpg`);
      await img.write(spool as `${string}.jpg`, { quality: THUMB_QUALITY });
      await this.storage.put('journey', thumbName, { tmpPath: spool });

      return { thumbnailRelPath: thumbRel, width: img.bitmap.width, height: img.bitmap.height };
    } catch {
      // Unsupported format, corrupt file, etc. — fall back to original in caller.
      return null;
    }
  }

  /**
   * Reclaim journey/thumbs/ objects no live trek_photos row can account for
   * (spec In-scope fix #2). The live set is every hash derivable from a
   * journey file_path plus every recorded thumbnail_path under thumbs/ —
   * video posters live in journey/ proper and are reclaimed at the delete
   * sites, not here. Gated on the Journey addon like the generator, inside
   * the method so an admin toggle takes effect without a restart
   * (airtrail-sync.job.ts precedent).
   */
  async sweepOrphanThumbs(): Promise<number> {
    if (!(await this.addons.isAddonEnabled(ADDON_IDS.JOURNEY))) return 0;

    const live = new Set<string>();
    // TH1
    for (const filePath of await this.trekPhotos.listByFilePathPrefix('journey/')) {
      live.add(journeyThumbName(filePath));
    }
    // TH2
    for (const thumbnailPath of await this.trekPhotos.listByThumbnailPathPrefix('journey/thumbs/')) {
      live.add(thumbnailPath.slice('journey/'.length));
    }

    let removed = 0;
    for await (const stat of this.storage.list('journey', 'thumbs/')) {
      if (!stat.key.endsWith('.jpg') || live.has(stat.key)) continue;
      // A demo instance keeps it (StorageService.keepsOnDelete): not reclaimed, so not counted.
      if (this.storage.keepsOnDelete('journey', stat.key)) continue;
      try {
        await this.storage.delete('journey', stat.key);
        removed++;
      } catch {
        /* race */
      }
    }
    return removed;
  }
}
