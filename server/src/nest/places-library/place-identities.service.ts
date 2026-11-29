import { UserPlaceLinks } from '../../db/entities/UserPlaceLinks.entity';
import { UserPlaceMergeDismissals } from '../../db/entities/UserPlaceMergeDismissals.entity';
import { UserPlaceMerges } from '../../db/entities/UserPlaceMerges.entity';
import { UserPlaces } from '../../db/entities/UserPlaces.entity';
import { USER_PLACE_MERGE_MOVED_LINKS } from '../../db/json-columns';
import type { LinkedUse, UserPlaceLinksRepository } from '../../db/repositories/UserPlaceLinks.repository';
import type { UserPlaceMergeDismissalsRepository } from '../../db/repositories/UserPlaceMergeDismissals.repository';
import type { UserPlaceMergesRepository } from '../../db/repositories/UserPlaceMerges.repository';
import type { UserPlaceFacts, UserPlacesRepository } from '../../db/repositories/UserPlaces.repository';
import { decodeJson, encodeJson } from '../../utils/json-column';
import { badRequest, forbidden, notFound } from '../common/domain-error';
import { UnitOfWork } from '../database/unit-of-work';
import { pairKey } from './place-duplicates.helpers';
import { anchorOfIdentity, anchorOfKey, firstUseOf, useKey, type EntryRows } from './places-library.helpers';
import { PlacesLibraryService, placeNotFound, type LibraryReach, type LibraryUser } from './places-library.service';
import { InjectRepository } from '@mikro-orm/nestjs';
import { Injectable } from '@nestjs/common';
import type {
  PlacesLibraryEntryResponse,
  PlacesLibraryLinkRequest,
  PlacesLibraryMergeResponse,
  PlacesLibraryUse,
  SuccessResponse,
} from '@trek/shared';

const notAssigned = () => notFound('This place is not part of one of your own places');
const mergeNotFound = () => notFound('Merge not found');

/** The uses of an entry, as the links name them. */
function usesOfRows(rows: EntryRows): LinkedUse[] {
  return [
    ...rows.trips.map((row) => ({ kind: 'trip' as const, id: row.id })),
    ...rows.saved.map((row) => ({ kind: 'list' as const, id: row.id })),
  ];
}

/**
 * D5/D6: the user's own places. Assigning uses to one, taking one out,
 * merging two entries and undoing a merge change only the user's own rows
 * (`user_places`, `user_place_links`, `user_place_merges`); no trip place and
 * no saved place is written, so nothing reaches anyone else and nothing needs
 * a realtime event. Every use named must be one the user reaches today
 * (the library's checks), else it is not found.
 *
 * An own place left without a link is removed in the same transaction as the
 * write that emptied it; one emptied by a deleted trip, place or list goes at
 * the user's next write here or with the nightly sweep
 * (`PlaceIdentitiesPruneJob`).
 *
 * Copies and restores make new rows, and a link names a row: a trip copy
 * (`TripsService` copy, `insertPlaceCopy`, also `copy_trip`) takes no link
 * along, so the copy's places start as entries of their own, and the planner's
 * undo of a deleted place (`placeRestorePayload` → `addPlace`) makes a new
 * place whose old link went with the deleted one (ON DELETE CASCADE). Neither
 * is linked again on its own; the user assigns it again. The lists a trip
 * draws on (`trip_collection_links`) are not copied with a trip either.
 */
@Injectable()
export class PlaceIdentitiesService {
  constructor(
    private readonly library: PlacesLibraryService,
    @InjectRepository(UserPlaces) private readonly identities: UserPlacesRepository,
    @InjectRepository(UserPlaceLinks) private readonly links: UserPlaceLinksRepository,
    @InjectRepository(UserPlaceMerges) private readonly merges: UserPlaceMergesRepository,
    @InjectRepository(UserPlaceMergeDismissals) private readonly dismissals: UserPlaceMergeDismissalsRepository,
    private readonly uow: UnitOfWork,
  ) {}

  /** Puts the uses into one own place: `identity_id`'s, or a new one named after the first use. */
  async link(user: LibraryUser, request: PlacesLibraryLinkRequest): Promise<PlacesLibraryEntryResponse> {
    const uses = uniqueUses(request.uses);
    const reach = await this.library.reach(user.id);
    const reachable = new Set((await this.library.usesOf(reach, null)).map((use) => useKey(use.from_list, use.use_id)));
    if (uses.some((use) => !reachable.has(useKey(use.kind === 'trip' ? 0 : 1, use.id)))) throw placeNotFound();
    if (request.identity_id !== undefined) {
      const own = await this.identities.findOwn(user.id, request.identity_id);
      if (!own || own.merged_into_id !== null) throw placeNotFound();
    }
    const first = uses[0];
    if (!first) throw placeNotFound();
    const target =
      request.identity_id === undefined ? { facts: await this.factsOfUse(reach, first) } : { id: request.identity_id };
    const identityId = await this.uow.transactional(async () => {
      const id = 'id' in target ? target.id : await this.identities.createOwn(user.id, target.facts);
      await this.attach(user.id, id, uses, 'user');
      await this.identities.touch(user.id, id);
      await this.prune(user.id);
      return id;
    });
    return { entry: await this.library.entry(user, anchorOfIdentity(identityId)) };
  }

  /** Takes one use out of the own place it is in; it is an entry of its own (or of its source) again. */
  async unlink(user: LibraryUser, use: PlacesLibraryUse): Promise<PlacesLibraryEntryResponse> {
    const reach = await this.library.reach(user.id);
    if ((await this.library.anchorOfUse(reach, use.kind, use.id)) === null) throw placeNotFound();
    const link = await this.links.findForUse(user.id, use);
    if (!link) throw notAssigned();
    await this.uow.transactional(async () => {
      await this.links.deleteOwn(user.id, link.id);
      await this.identities.touch(user.id, link.user_place_id);
      await this.prune(user.id);
    });
    return { entry: await this.library.entry(user, await this.library.anchorOfUse(reach, use.kind, use.id)) };
  }

  /**
   * Merges `otherKey`'s entry into `leadingKey`'s: both become own places (an
   * entry that was none becomes one with all its uses), the other's links move
   * to the leading one, and the other is marked merged into it. The merged
   * place keeps the leading entry's name and position; neither is written into
   * a trip or a list. Refused while either side holds a use the user cannot
   * open any more, since they could not see what they merge.
   */
  async merge(user: LibraryUser, leadingKey: string, otherKey: string): Promise<PlacesLibraryMergeResponse> {
    const leading = anchorOfKey(leadingKey);
    const other = anchorOfKey(otherKey);
    if (leading === null || other === null) throw placeNotFound();
    if (leading === other) throw badRequest('Pick two different places to merge');
    const reach = await this.library.reach(user.id);
    const [lead, rest] = await this.library.rows(reach, [leading, other]);
    if (!lead || !rest) throw placeNotFound();
    if (!(await this.wholeIdentities(user.id, [lead, rest]))) {
      throw forbidden('One of these places holds a trip place or saved place you can no longer open');
    }
    const { mergeId, leadId } = await this.uow.transactional(async () => {
      const leadId = await this.materialize(user.id, lead);
      const restId = await this.materialize(user.id, rest);
      const moved = await this.links.idsOf(user.id, restId);
      await this.links.moveTo(user.id, moved, leadId);
      await this.identities.setMergedInto(user.id, restId, leadId);
      await this.identities.touch(user.id, leadId);
      const mergeId = await this.merges.record(
        user.id,
        leadId,
        restId,
        encodeJson(USER_PLACE_MERGE_MOVED_LINKS, moved),
      );
      return { mergeId, leadId };
    });
    return { merge_id: mergeId, entry: await this.library.entry(user, anchorOfIdentity(leadId)) };
  }

  /** Takes a merge back: the moved links return to the merged place, which stands on its own again. */
  async undoMerge(user: LibraryUser, mergeId: number): Promise<SuccessResponse> {
    const merge = await this.merges.findOwn(user.id, mergeId);
    if (!merge) throw mergeNotFound();
    const moved = decodeJson(USER_PLACE_MERGE_MOVED_LINKS, merge.moved_link_ids, `user_place_merges ${merge.id}`);
    await this.uow.transactional(async () => {
      await this.links.moveTo(user.id, moved, merge.merged_id);
      await this.identities.setMergedInto(user.id, merge.merged_id, null);
      await this.identities.touch(user.id, merge.leading_id);
      await this.merges.deleteIds([merge.id]);
      await this.prune(user.id);
    });
    return { success: true };
  }

  /** Turns a duplicate suggestion down, so it is not suggested again. */
  async dismiss(userId: number, a: string, b: string): Promise<SuccessResponse> {
    if (anchorOfKey(a) === null || anchorOfKey(b) === null) throw placeNotFound();
    if (a === b) throw badRequest('Pick two different places');
    const [keyA, keyB] = pairKey(a, b).split('|') as [string, string];
    await this.dismissals.dismiss(userId, { key_a: keyA, key_b: keyB });
    return { success: true };
  }

  /** The suggestions the user turned down, by pair key. */
  async dismissedPairs(userId: number): Promise<Set<string>> {
    return new Set((await this.dismissals.listForUser(userId)).map((row) => pairKey(row.key_a, row.key_b)));
  }

  /**
   * Whether every own place among `rows` holds only uses the user reaches
   * today, so merging moves nothing they cannot see. Answers per entry.
   */
  async wholeIdentitiesOf(userId: number, rows: readonly EntryRows[]): Promise<boolean[]> {
    const ids = rows.flatMap((row) => (row.identity ? [row.identity.id] : []));
    const counts = new Map((await this.identities.linkCounts(userId, ids)).map((row) => [row.id, row.links]));
    return rows.map((row) => !row.identity || (counts.get(row.identity.id) ?? 0) <= row.linked.size);
  }

  /** Removes every own place, of every user, nothing holds any more: the nightly sweep. */
  async pruneAll(): Promise<number> {
    return this.uow.transactional(async () => this.prune(null));
  }

  private async wholeIdentities(userId: number, rows: readonly EntryRows[]): Promise<boolean> {
    return (await this.wholeIdentitiesOf(userId, rows)).every(Boolean);
  }

  /** Moves the uses into the own place `id`, out of any other of the user's. Runs inside the caller's transaction. */
  private async attach(
    userId: number,
    id: number,
    uses: readonly LinkedUse[],
    linkedBy: 'user' | 'merge',
  ): Promise<void> {
    await this.links.detach(userId, uses);
    await this.links.insertUses(userId, id, uses, linkedBy);
  }

  /** The entry's own place, made from its first use when it has none yet. Runs inside the caller's transaction. */
  private async materialize(userId: number, rows: EntryRows): Promise<number> {
    if (rows.identity) return rows.identity.id;
    const first = firstUseOf(rows);
    const id = await this.identities.createOwn(userId, {
      name: first.name,
      lat: first.lat,
      lng: first.lng,
      address: first.address,
      category_id: first.category_id,
      google_place_id: first.google_place_id,
      google_ftid: first.google_ftid,
      osm_id: first.osm_id,
    });
    await this.attach(userId, id, usesOfRows(rows), 'merge');
    return id;
  }

  /** The facts a new own place takes from the use it is named after. */
  private async factsOfUse(reach: LibraryReach, use: LinkedUse): Promise<UserPlaceFacts> {
    const anchor = await this.library.anchorOfUse(reach, use.kind, use.id);
    const rows = anchor === null ? [] : await this.library.rows(reach, [anchor]);
    const row =
      use.kind === 'trip'
        ? rows[0]?.trips.find((trip) => trip.id === use.id)
        : rows[0]?.saved.find((saved) => saved.id === use.id);
    if (!row) throw placeNotFound();
    return {
      name: row.name,
      lat: row.lat,
      lng: row.lng,
      address: row.address,
      category_id: row.category_id,
      google_place_id: row.google_place_id,
      google_ftid: row.google_ftid,
      osm_id: row.osm_id,
    };
  }

  /**
   * Drops the merges none of whose moved links is left, then the own places of
   * the user (of everyone when null) that hold no link and no merge names.
   * Runs inside the caller's transaction.
   */
  private async prune(userId: number | null): Promise<number> {
    const merges = await this.merges.list(userId);
    const moved = new Map(
      merges.map((merge) => [
        merge.id,
        decodeJson(USER_PLACE_MERGE_MOVED_LINKS, merge.moved_link_ids, `user_place_merges ${merge.id}`),
      ]),
    );
    const alive = new Set(await this.links.existing([...new Set([...moved.values()].flat())]));
    const spent = merges.filter((merge) => !(moved.get(merge.id) ?? []).some((id) => alive.has(id)));
    await this.merges.deleteIds(spent.map((merge) => merge.id));
    return this.identities.pruneEmpty(userId);
  }
}

/** The uses once each, in the order given. */
function uniqueUses(uses: readonly PlacesLibraryUse[]): LinkedUse[] {
  const seen = new Set<string>();
  return uses.filter((use) => {
    const key = `${use.kind}:${use.id}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}
