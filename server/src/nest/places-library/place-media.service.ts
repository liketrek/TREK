import { ADDON_IDS } from '../../addons';
import { PlaceVisitContextRepository } from '../../db/repositories/PlaceVisitContext.repository';
import { AddonsService } from '../addons/addons.service';
import { JourneyDomainService } from '../journey/journey-domain.service';
import { uniqueIds } from './place-visits.helpers';
import { PlacesLibraryService, placeNotFound, type LibrarySources, type LibraryUser } from './places-library.service';
import { Injectable } from '@nestjs/common';
import type {
  PlaceMediaFile,
  PlaceMediaImage,
  PlaceMediaJourneyPhoto,
  PlaceMediaResponse,
  PlacesLibraryKind,
} from '@trek/shared';

/**
 * PLC-19/PLC-20: what an entry of All places shows of its photos and files,
 * each with where it comes from, read with the rights of where it lives.
 *
 * - The general pictures are the ones its trip places and saved places carry
 *   (`image_url`), with the trip or list each comes from.
 * - The journey photos are those of journey entries made from one of its
 *   trip places, in journeys the user can open (the journey domain's own
 *   check, asked per journey), while the Journey addon is on; an entry the
 *   journey set aside (dismissed) or has not filled yet (skeleton) gives none.
 * - The files are the trip files not in the trash attached to one of its
 *   trip places, by a link or as the file's own place, with the trip they
 *   open in. A file is there exactly as the trip's file manager has it for a
 *   member: trip access (only trips the user opens contribute places) and
 *   the Documents addon on for the instance; a file attached to a place
 *   stays reachable while one trip turns Documents off, as in the trip.
 *
 * A list gives no photo and no file of its own beyond its pictures: being on
 * a list never opens a journey or a trip.
 */
@Injectable()
export class PlaceMediaService {
  constructor(
    private readonly library: PlacesLibraryService,
    private readonly context: PlaceVisitContextRepository,
    private readonly journeys: JourneyDomainService,
    private readonly addons: AddonsService,
  ) {}

  async media(
    user: LibraryUser,
    kind: PlacesLibraryKind,
    id: number,
    options: { sources?: LibrarySources; journey?: boolean; files?: boolean } = {},
  ): Promise<PlaceMediaResponse> {
    const reach = await this.library.reach(user.id, options.sources);
    const anchor = await this.library.anchorOfUse(reach, kind, id);
    if (anchor === null) throw placeNotFound();
    const [rows] = await this.library.rows(reach, [anchor]);
    if (!rows) throw placeNotFound();

    const images: PlaceMediaImage[] = [
      ...rows.trips.flatMap((row): PlaceMediaImage[] =>
        row.image_url
          ? [
              {
                kind: 'trip',
                image_url: row.image_url,
                trip_id: row.trip_id,
                trip_title: row.trip_title,
                place_id: row.id,
              },
            ]
          : [],
      ),
      ...rows.saved.flatMap((row): PlaceMediaImage[] =>
        row.image_url
          ? [
              {
                kind: 'list',
                image_url: row.image_url,
                collection_id: row.collection_id,
                collection_name: row.collection_name,
                collection_place_id: row.id,
              },
            ]
          : [],
      ),
    ];

    const placeIds = rows.trips.map((row) => row.id);
    const tripTitles = new Map(rows.trips.map((row) => [row.trip_id, row.trip_title]));

    const journeysOn =
      options.journey !== false && placeIds.length > 0 && (await this.addons.isAddonEnabled(ADDON_IDS.JOURNEY));
    const photos = journeysOn ? await this.context.journeyPhotosOfPlaces(placeIds) : [];
    const open = await this.openJourneyIds(
      user.id,
      photos.map((photo) => photo.journey_id),
    );
    const journeyPhotos = photos.flatMap((photo): PlaceMediaJourneyPhoto[] => {
      if (!open.has(photo.journey_id)) return [];
      return [
        {
          journey_id: photo.journey_id,
          journey_title: photo.journey_title,
          entry_id: photo.entry_id,
          entry_date: photo.entry_date,
          journey_photo_id: photo.journey_photo_id,
          photo_id: photo.photo_id,
          provider: photo.provider,
          asset_id: photo.asset_id,
          owner_id: photo.owner_id,
          file_path: photo.file_path,
          thumbnail_path: photo.thumbnail_path,
          width: photo.width,
          height: photo.height,
          media_type: photo.media_type,
          caption: photo.caption,
          taken_at: photo.taken_at,
        },
      ];
    });

    const documentsOn =
      options.files !== false && placeIds.length > 0 && (await this.addons.isAddonEnabled(ADDON_IDS.DOCUMENTS));
    const fileRows = documentsOn ? await this.context.filesOfPlaces(placeIds) : [];
    const files = fileRows.flatMap((file): PlaceMediaFile[] => {
      const tripTitle = tripTitles.get(file.trip_id);
      if (tripTitle === undefined) return [];
      return [
        {
          file_id: file.file_id,
          trip_id: file.trip_id,
          trip_title: tripTitle,
          place_id: file.place_id,
          original_name: file.original_name,
          mime_type: file.mime_type,
          file_size: file.file_size,
          created_at: file.created_at,
          url: `/api/trips/${file.trip_id}/files/${file.file_id}/download`,
        },
      ];
    });

    return { images, journey_photos: journeyPhotos, files };
  }

  /** Which of the journeys the user can open, asked of the journey domain for each. */
  private async openJourneyIds(userId: number, journeyIds: readonly number[]): Promise<Set<number>> {
    const ids = uniqueIds(journeyIds);
    const answers = await Promise.all(
      ids.map(async (id) => (await this.journeys.canAccessJourney(id, userId)) !== null),
    );
    return new Set(ids.filter((_, index) => answers[index]));
  }
}
