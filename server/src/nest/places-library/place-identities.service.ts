import { UserPlaceLinks, UserPlaceLinksLinkedBy } from '../../db/entities/UserPlaceLinks.entity';
import { UserPlaceMergeDismissals } from '../../db/entities/UserPlaceMergeDismissals.entity';
import { UserPlaceMerges } from '../../db/entities/UserPlaceMerges.entity';
import { UserPlaces } from '../../db/entities/UserPlaces.entity';
import { USER_PLACE_MERGE_MOVED_LINKS, type MergedLink, type UserPlaceMergeLog } from '../../db/json-columns';
import type {
  LinkedUse,
  UserPlaceLinksRepository,
  UserPlaceLinkUse,
} from '../../db/repositories/UserPlaceLinks.repository';
import type { UserPlaceMergeDismissalsRepository } from '../../db/repositories/UserPlaceMergeDismissals.repository';
import type { UserPlaceMergesRepository } from '../../db/repositories/UserPlaceMerges.repository';
import type { UserPlaceFacts, UserPlacesRepository } from '../../db/repositories/UserPlaces.repository';
import { decodeJson, encodeJson } from '../../utils/json-column';
import { badRequest, forbidden, notFound } from '../common/domain-error';
import { UnitOfWork } from '../database/unit-of-work';
import { pairKey } from './place-duplicates.helpers';
import {
  anchorOfIdentity,
  anchorOfKey,
  firstUseOf,
  fromListOf,
  identityOfAnchor,
  readInChunks,
  useKey,
  type EntryRows,
} from './places-library.helpers';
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
 * (the library's checks), else it is not found; only taking a use out works
 * on the user's own link alone, so a use out of reach can still leave.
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
    const reached = await this.library.reachedUses(reach, uses);
    const reachable = new Set(reached.map((use) => useKey(use.from_list, use.use_id)));
    if (uses.some((use) => !reachable.has(useKey(fromListOf(use.kind), use.id)))) throw placeNotFound();
    if (request.identity_id !== undefined) {
      const own = await this.identities.findOwn(user.id, request.identity_id);
      if (!own || own.merged_into_id !== null) throw placeNotFound();
    }
    const first = uses[0];
    if (!first) throw placeNotFound();
    const joining = request.identity_id;
    const identityId = await this.uow.transactional(async () => {
      const id =
        joining !== undefined ? joining : await this.identities.createOwn(user.id, await this.factsOfUse(reach, first));
      await this.attach(user.id, id, uses, UserPlaceLinksLinkedBy.USER);
      await this.identities.touch(user.id, id);
      await this.prune(user.id);
      return id;
    });
    return { entry: await this.library.entry(user, anchorOfIdentity(identityId)) };
  }

  /**
   * Takes one use out of the own place it is in; it is an entry of its own (or
   * of its source) again. The link is the user's own row, so it can be taken
   * out also once its trip or list is out of reach; the answer then holds no entry.
   */
  async unlink(user: LibraryUser, use: PlacesLibraryUse): Promise<PlacesLibraryEntryResponse> {
    const reach = await this.library.reach(user.id);
    const link = await this.links.findForUse(user.id, use);
    if (!link) {
      if ((await this.library.anchorOfUse(reach, use.kind, use.id)) === null) throw placeNotFound();
      throw notAssigned();
    }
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
   * open any more, since they could not see what they merge. The merge logs
   * what it moved and what it made, each link with the use it names, for its undo.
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
      const made = lead.identity ? [] : await this.links.linksOf(user.id, leadId);
      const restId = await this.materialize(user.id, rest);
      const moved = await this.links.linksOf(user.id, restId);
      await this.links.moveTo(
        user.id,
        moved.map((link) => link.link),
        leadId,
      );
      await this.identities.setMergedInto(user.id, restId, leadId);
      await this.identities.touch(user.id, leadId);
      const log: UserPlaceMergeLog = {
        moved: moved.map(loggedLink),
        made: made.map(loggedLink),
        merged_made: rest.identity === null,
      };
      const mergeId = await this.merges.record(user.id, leadId, restId, encodeJson(USER_PLACE_MERGE_MOVED_LINKS, log));
      return { mergeId, leadId };
    });
    return { merge_id: mergeId, entry: await this.library.entry(user, anchorOfIdentity(leadId)) };
  }

  /**
   * Takes a merge back to how the entries were before it: the moved links
   * return to the merged place, which stands on its own again, and what the
   * merge made only for itself (an own place for an entry that was none, with
   * its links) goes again. Only a link still in the leading place and still
   * naming the use it named then is touched; one changed since stays as it is.
   */
  async undoMerge(user: LibraryUser, mergeId: number): Promise<SuccessResponse> {
    const merge = await this.merges.findOwn(user.id, mergeId);
    if (!merge) throw mergeNotFound();
    const log = decodeJson(USER_PLACE_MERGE_MOVED_LINKS, merge.moved_link_ids, `user_place_merges ${merge.id}`);
    await this.uow.transactional(async () => {
      const unchanged = await this.unchangedLinks(merge.leading_id, [...log.moved, ...log.made]);
      const moved = log.moved.filter((link) => unchanged.has(link.link)).map((link) => link.link);
      const made = log.made.filter((link) => unchanged.has(link.link)).map((link) => link.link);
      if (log.merged_made) await this.links.deleteIds(user.id, moved);
      else await this.links.moveTo(user.id, moved, merge.merged_id);
      await this.links.deleteIds(user.id, made);
      await this.identities.setMergedInto(user.id, merge.merged_id, null);
      await this.identities.touch(user.id, merge.leading_id);
      await this.merges.deleteIds([merge.id]);
      await this.prune(user.id);
    });
    return { success: true };
  }

  /**
   * Turns a duplicate suggestion down, so it is not suggested again. The pair
   * is kept by one use of each side (an own place by its first link) rather
   * than by the entry keys, which change when an entry becomes an own place or
   * a merge is undone; the suggestion stays out while each side holds that use.
   */
  async dismiss(userId: number, a: string, b: string): Promise<SuccessResponse> {
    const anchorA = anchorOfKey(a);
    const anchorB = anchorOfKey(b);
    if (anchorA === null || anchorB === null) throw placeNotFound();
    if (a === b) throw badRequest('Pick two different places');
    const useA = await this.useKeyOf(userId, a, anchorA);
    const useB = await this.useKeyOf(userId, b, anchorB);
    if (useA === useB) throw badRequest('Pick two different places');
    const [keyA, keyB] = pairKey(useA, useB).split('|') as [string, string];
    await this.dismissals.dismiss(userId, { key_a: keyA, key_b: keyB });
    return { success: true };
  }

  /** The suggestions the user turned down, by the pair key of one use of each side. */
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

  /** The use an entry key is kept by: the key itself for a trip or saved place, an own place's first link. */
  private async useKeyOf(userId: number, key: string, anchor: number): Promise<string> {
    const identityId = identityOfAnchor(anchor);
    if (identityId === null) return key;
    const [first] = await this.links.linksOf(userId, identityId);
    if (!first) throw placeNotFound();
    return `${first.kind}:${first.id}`;
  }

  /** The logged links still in the own place `leadingId` that name the use they named then, by id. */
  private async unchangedLinks(leadingId: number, logged: readonly MergedLink[]): Promise<Set<number>> {
    const byId = await this.linksById(logged.map((link) => link.link));
    return new Set(
      logged.flatMap((link) => {
        const now = byId.get(link.link);
        return now && sameLink(now, link, leadingId) ? [link.link] : [];
      }),
    );
  }

  /** The links `ids` that still exist, by id. */
  private async linksById(ids: number[]): Promise<Map<number, UserPlaceLinkUse>> {
    const rows = await readInChunks([...new Set(ids)], (chunk) => this.links.byIds(chunk));
    return new Map(rows.map((row) => [row.link, row]));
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
    await this.attach(userId, id, usesOfRows(rows), UserPlaceLinksLinkedBy.MERGE);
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
   * Drops the merges none of whose moved links is left as the merge left it
   * (in the leading place, naming the same use), then the own places of the
   * user (of everyone when null) that hold no link and no merge names.
   * Runs inside the caller's transaction.
   */
  private async prune(userId: number | null): Promise<number> {
    const merges = (await this.merges.list(userId)).map((merge) => ({
      id: merge.id,
      leadingId: merge.leading_id,
      moved: decodeJson(USER_PLACE_MERGE_MOVED_LINKS, merge.moved_link_ids, `user_place_merges ${merge.id}`).moved,
    }));
    const byId = await this.linksById(merges.flatMap((merge) => merge.moved.map((link) => link.link)));
    const spent = merges.filter(
      (merge) =>
        !merge.moved.some((link) => {
          const now = byId.get(link.link);
          return now !== undefined && sameLink(now, link, merge.leadingId);
        }),
    );
    await this.merges.deleteIds(spent.map((merge) => merge.id));
    return this.identities.pruneEmpty(userId);
  }
}

/** A link as a merge logs it: its id with the use it names. */
function loggedLink(link: UserPlaceLinkUse): MergedLink {
  return { link: link.link, kind: link.kind, id: link.id };
}

/** Whether a link as it is now is the logged one, still in the own place `userPlaceId`. */
function sameLink(now: UserPlaceLinkUse, logged: MergedLink, userPlaceId: number): boolean {
  return now.user_place_id === userPlaceId && now.kind === logged.kind && now.id === logged.id;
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
