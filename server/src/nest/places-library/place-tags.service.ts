import { PersonalPlaceTags } from '../../db/entities/PersonalPlaceTags.entity';
import type { PersonalPlaceTagsRepository } from '../../db/repositories/PersonalPlaceTags.repository';
import { badRequest, notFound } from '../common/domain-error';
import { UnitOfWork } from '../database/unit-of-work';
import { assignmentOf, tagTargetsOf, uniqueIds } from './place-tags.helpers';
import { anchorOfKey, type EntryRows } from './places-library.helpers';
import { PlacesLibraryService, placeNotFound, type LibraryReach, type LibraryUser } from './places-library.service';
import { InjectRepository } from '@mikro-orm/nestjs';
import { Injectable } from '@nestjs/common';
import type {
  PlacesLibraryBulkTagsRequest,
  PlacesLibraryBulkTagsResponse,
  PlacesLibraryEntryTagsRequest,
  PlacesLibraryEntryTagsResponse,
} from '@trek/shared';

const tagNotFound = () => notFound('Tag not found');

/**
 * PLC-21: the user's personal tags on the entries of "All places", one method
 * per use case for REST and MCP alike. The tags are the user's personal ones
 * (`tags` with no trip, managed under /api/tags); a tag of a trip or of
 * another person names no tag here and is not found.
 *
 * Every write changes only the user's own rows: no trip place and no saved
 * place is written, nobody else sees the tags, so nothing is broadcast. An
 * entry must be one the user reaches today (the library's checks), else it is
 * not found; the tags and the entries are read in the transaction that
 * writes, so a tag or a place deleted in between is not found either.
 *
 * A new tag goes on the entry itself: its own place, else the trip place or
 * saved place it stands for. Taking one off takes it off everything the entry
 * reads tags from (its own place, the ones merged into that, its uses), so it
 * is gone from the entry wherever it sat.
 */
@Injectable()
export class PlaceTagsService {
  constructor(
    private readonly library: PlacesLibraryService,
    @InjectRepository(PersonalPlaceTags) private readonly assignments: PersonalPlaceTagsRepository,
    private readonly uow: UnitOfWork,
  ) {}

  /** The entry `key` carries exactly `tag_ids` from now on. */
  async setForEntry(
    user: LibraryUser,
    request: PlacesLibraryEntryTagsRequest,
  ): Promise<PlacesLibraryEntryTagsResponse> {
    const anchor = anchorOfKey(request.key);
    if (anchor === null) throw placeNotFound();
    const tagIds = uniqueIds(request.tag_ids);
    const reach = await this.library.reach(user.id);
    await this.uow.transactional(async () => {
      await this.requireOwnTags(user.id, tagIds);
      const rows = await this.requireEntries(reach, [anchor]);
      await this.assignments.remove(user.id, tagTargetsOf(rows), null);
      await this.assignments.add(tagIds.map((tagId) => assignmentOf(anchor, tagId)));
    });
    return { entry: await this.library.entry(user, anchor) };
  }

  /** Puts `add` on every entry of `keys` and takes `remove` off them, in one transaction. */
  async bulk(user: LibraryUser, request: PlacesLibraryBulkTagsRequest): Promise<PlacesLibraryBulkTagsResponse> {
    const anchors = uniqueIds(
      request.keys.map((key) => {
        const anchor = anchorOfKey(key);
        if (anchor === null) throw placeNotFound();
        return anchor;
      }),
    );
    const add = uniqueIds(request.add ?? []);
    const remove = uniqueIds(request.remove ?? []);
    // The contract refuses both, but an MCP call is checked field by field.
    if (add.length + remove.length === 0) throw badRequest('Name tags to add or to remove');
    if (add.some((id) => remove.includes(id))) throw badRequest('A tag cannot be added and removed at once');
    const reach = await this.library.reach(user.id);
    await this.uow.transactional(async () => {
      await this.requireOwnTags(user.id, [...add, ...remove]);
      const rows = await this.requireEntries(reach, anchors);
      await this.assignments.remove(user.id, tagTargetsOf(rows), remove);
      await this.assignments.add(anchors.flatMap((anchor) => add.map((tagId) => assignmentOf(anchor, tagId))));
    });
    return { entries: await this.library.entries(user, reach, anchors) };
  }

  /** Refuses unless every id names a personal tag of the user. */
  private async requireOwnTags(userId: number, tagIds: readonly number[]): Promise<void> {
    const wanted = uniqueIds(tagIds);
    const own = await this.assignments.ownTags(userId, wanted);
    if (own.length !== wanted.length) throw tagNotFound();
  }

  /** The rows of every entry, refusing when one of them is out of the user's reach. */
  private async requireEntries(reach: LibraryReach, anchors: number[]): Promise<EntryRows[]> {
    const rows = await this.library.rows(reach, anchors);
    if (rows.length !== anchors.length) throw placeNotFound();
    return rows;
  }
}
