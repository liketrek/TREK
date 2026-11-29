import { ADDON_IDS } from '../../addons';
import { PlacesLibraryRepository } from '../../db/repositories/PlacesLibrary.repository';
import { AddonsService } from '../addons/addons.service';
import { CollectionsService } from '../collections/collections.service';
import { inOrder } from '../common/in-order';
import {
  NO_FOLLOWED_COPIES,
  type CopiesPlan,
  type CopyOrigin,
  type FollowCopies,
  type FollowedCopies,
  type PlaceCopiesFollower,
} from '../common/place-copies.port';
import { UnitOfWork } from '../database/unit-of-work';
import { PlacesService } from '../places/places.service';
import { changesOf, copyTargetsOf, factsOf, ownChangesOf } from './place-copies.helpers';
import { fromListOf } from './places-library.helpers';
import { PlacesLibraryService } from './places-library.service';
import { Injectable, type OnModuleInit } from '@nestjs/common';

/**
 * The follower of place-copies.port.ts: an edit of the general facts of a
 * place on one copy is made on every other copy of it the editor may edit.
 * Which copies are one place is the grouping of All places
 * (PlacesLibraryService, the one the votes use); which ones the editor may
 * edit is the library's own reading of the checks: a list role but viewer for
 * a saved place, the trip's place_edit for a trip place. A copy outside that,
 * of a kind the edit may not reach (an MCP token's write scopes), or a saved
 * place while the Collections addon is off, is left as it is. Each copy is
 * written through its owner's service, with its history entry (PLC-14).
 *
 * The category needs no mapping: the trip places and the saved places name
 * the same categories (copying a saved place to a trip carries its
 * category_id as it is), so the id goes across unchanged.
 */
@Injectable()
export class PlaceCopiesService implements PlaceCopiesFollower, OnModuleInit {
  constructor(
    private readonly library: PlacesLibraryService,
    private readonly repo: PlacesLibraryRepository,
    private readonly collections: CollectionsService,
    private readonly places: PlacesService,
    private readonly addons: AddonsService,
    private readonly uow: UnitOfWork,
  ) {}

  onModuleInit(): void {
    this.collections.copies.register(this);
    this.places.copies.register(this);
  }

  /** The editor's other copies of the place, as they read before the edit; null when there are none. */
  async plan(follow: FollowCopies, origin: CopyOrigin): Promise<CopiesPlan | null> {
    const reach = await this.library.reach(follow.editor.id);
    const anchor = await this.library.anchorOfUse(reach, origin.kind, origin.id);
    if (anchor === null) return null;
    const rows = (await this.library.rows(reach, [anchor]))[0];
    if (!rows) return null;
    const self = (origin.kind === 'trip' ? rows.trips : rows.saved).find((row) => row.id === origin.id);
    if (!self) return null;
    const access = await this.library.access(follow.editor, rows.trips, rows.saved);
    const lists = (follow.reach?.lists ?? true) && (await this.addons.isAddonEnabled(ADDON_IDS.COLLECTIONS));
    const targets = copyTargetsOf(
      rows,
      { fromList: fromListOf(origin.kind), id: origin.id },
      {
        trips: follow.reach?.trips ?? true,
        lists,
        canEditTrip: access.canEditTrip,
        canEditList: access.canEditList,
      },
    );
    if (targets.length === 0) return null;
    return {
      origin,
      editorId: follow.editor.id,
      before: factsOf(self),
      targets,
      tripIds: reach.tripIds,
      collectionIds: reach.collectionIds,
    };
  }

  /**
   * After the edit wrote its own copy: what it changed there, onto each other
   * copy that does not hold it yet. Inside the edit's transaction (a savepoint
   * of it), so the copies change with the edit or not at all.
   */
  async apply(plan: CopiesPlan): Promise<FollowedCopies> {
    return this.uow.transactional(() => this.follow(plan));
  }

  private async follow(plan: CopiesPlan): Promise<FollowedCopies> {
    const after =
      plan.origin.kind === 'trip'
        ? (await this.repo.tripPlaces([plan.origin.id], plan.tripIds))[0]
        : (await this.repo.savedPlaces(plan.collectionIds, [plan.origin.id]))[0];
    if (!after) return NO_FOLLOWED_COPIES;
    const changes = changesOf(plan.before, factsOf(after));
    if (Object.keys(changes).length === 0) return NO_FOLLOWED_COPIES;
    const followed: FollowedCopies = { trips: [], lists: [], previousImages: [] };
    await inOrder(plan.targets, async (target) => {
      const own = ownChangesOf(changes, target.facts);
      if (Object.keys(own).length === 0) return;
      if (target.kind === 'trip') {
        const written = await this.places.writeCopy(target.containerId, target.placeId, own, plan.editorId);
        if (!written) return;
        followed.trips.push({ tripId: target.containerId, placeId: target.placeId });
        followed.previousImages.push(written.previousImage);
        return;
      }
      const written = await this.collections.writeCopy(target.placeId, own, plan.editorId);
      followed.lists.push({ collectionId: written.collectionId, placeId: target.placeId });
      followed.previousImages.push(written.previousImage);
    });
    return followed;
  }

  /** After the commit: each changed trip place to its trip's room, each touched list once to its members. */
  async announce(followed: FollowedCopies): Promise<void> {
    await inOrder(followed.trips, async ({ tripId, placeId }) => {
      const place = await this.places.get(String(tripId), String(placeId));
      if (!place) return;
      this.places.broadcast(String(tripId), 'place:updated', { place }, undefined);
      await this.places.onUpdated(placeId);
    });
    const lists = [...new Set(followed.lists.map((list) => list.collectionId))];
    await inOrder(lists, (collectionId) =>
      this.collections.notifyCollectionUsers(collectionId, undefined, 'collections:updated'),
    );
  }
}
