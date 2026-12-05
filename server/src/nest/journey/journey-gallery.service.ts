import { JourneyPhotos } from '../../db/entities/JourneyPhotos.entity';
import type { JourneyPhotosRepository } from '../../db/repositories/JourneyPhotos.repository';
import { StorageReleaseService } from '../storage/storage-release.service';
import { JourneyDomainService } from './journey-domain.service';
import { InjectRepository } from '@mikro-orm/nestjs';
import { Injectable } from '@nestjs/common';

/** What a deleted photo's row named: its file and, for a video, its poster. */
type DeletedPhotoFiles = { file_path?: string | null; thumbnail_path?: string | null };

/**
 * Photos taken out of a journey for good: from the gallery and from every
 * entry they sit on. The REST routes (DELETE `:id/gallery/:journeyPhotoId`,
 * the older DELETE `photos/:photoId`) and the MCP tool `delete_journey_photos`
 * all go through here, so each one checks the same edit right, keeps to the
 * journey it names, queues the files for release once the rows are gone
 * (#2924) and tells everyone on the journey, the asking tab left out.
 */
@Injectable()
export class JourneyGalleryService {
  constructor(
    private readonly journeys: JourneyDomainService,
    @InjectRepository(JourneyPhotos) private readonly photosRepo: JourneyPhotosRepository,
    private readonly release: StorageReleaseService,
  ) {}

  /**
   * Deletes these photos of the journey. Null, with nothing deleted, when the
   * user may not change the journey or any id is not one of its photos (a
   * photo of another journey reads as missing, so the path's journey id is
   * checked, not only the user's right on the photo). Answers the ids deleted.
   *
   * @txIndependent one transaction per photo of a batch: each delete (its gallery row and its orphaned trek_photos row) is complete on its own, and what went is released and announced once after all of them.
   */
  async deleteFromGallery(
    journeyId: number,
    journeyPhotoIds: readonly number[],
    userId: number,
    sid?: string,
  ): Promise<number[] | null> {
    const ids = [...new Set(journeyPhotoIds)];
    if (ids.length === 0 || !(await this.journeys.canEdit(journeyId, userId))) return null;
    const inJourney = await ids.reduce<Promise<boolean>>(
      async (previous, id) => (await previous) && (await this.photosRepo.findScopeById(id))?.journey_id === journeyId,
      Promise.resolve(true),
    );
    if (!inJourney) return null;
    const deleted: number[] = [];
    const files: DeletedPhotoFiles[] = [];
    // One after another: each delete reads the photo it frees before its row goes.
    await ids.reduce<Promise<void>>(async (previous, id) => {
      await previous;
      const photo = await this.journeys.deleteGalleryPhoto(id, userId);
      if (!photo) return;
      deleted.push(id);
      files.push(photo);
    }, Promise.resolve());
    await this.releaseFiles(files);
    if (deleted.length > 0) await this.journeys.broadcastJourneyEvent(journeyId, 'journey:updated', {}, sid);
    return deleted;
  }

  /**
   * The older route's delete of one gallery photo, by its id alone: the same
   * right, release and event as {@link deleteFromGallery}. False when the
   * photo is not there or not the user's to change.
   */
  async deletePhoto(journeyPhotoId: number, userId: number, sid?: string): Promise<boolean> {
    const photo = await this.journeys.deletePhoto(journeyPhotoId, userId);
    if (!photo) return false;
    await this.releaseFiles([photo]);
    await this.journeys.broadcastJourneyEvent(photo.journey_id, 'journey:updated', {}, sid);
    return true;
  }

  /**
   * After a photo's row went: its file and its poster are queued for release,
   * and go once no other row (another journey's photo, a journey cover) names
   * them (#2924). The thumbnail derived from the file is the nightly thumbnail
   * sweep's, which drops every thumb no photo row accounts for.
   */
  private async releaseFiles(files: readonly DeletedPhotoFiles[]): Promise<void> {
    const values = files.flatMap((photo) => [photo.file_path, photo.thumbnail_path]);
    if (values.length > 0) await this.release.releaseValues(values, { bare: 'journey' });
  }
}
