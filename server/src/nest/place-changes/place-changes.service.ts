import { PlaceChangeLog } from '../../db/entities/PlaceChangeLog.entity';
import type {
  PlaceChangeClear,
  PlaceChangeLogRepository,
  PlaceChangeRow,
  PlaceChangeWrite,
} from '../../db/repositories/PlaceChangeLog.repository';
import { UnitOfWork } from '../database/unit-of-work';
import {
  changeRowsOf,
  diffDetails,
  savedPlaceSnapshot,
  targetKey,
  tripPlaceSnapshot,
  type DetailsSnapshot,
} from './place-changes.helpers';
import type { ChangeEditor, ChangeTarget } from './place-changes.types';
import { InjectRepository } from '@mikro-orm/nestjs';
import { Injectable } from '@nestjs/common';

// The writers name their targets and editors in the same import as the service.
export { AUTOMATIC_CHANGE, savedPlaceTarget, tripPlaceTarget, type ChangeEditor } from './place-changes.types';

/** The places a write may change, or how to find them inside its transaction. */
type ChangeTargets = ChangeTarget | readonly ChangeTarget[] | (() => Promise<readonly ChangeTarget[]>);

/**
 * PLC-14: the history of the details of trip places and saved places, kept by
 * every path that writes them (REST, MCP, the plugin RPC, the assistant, the
 * imports and TREK's own fills) through {@link track}, in the same transaction
 * as the write: the details before, the write, the details after, and a row
 * for every field that went from one value to another. A field the write
 * cleared drops the rows it had instead, so a value deleted on purpose does
 * not live on here; a field the write left alone, or set to what it held,
 * records nothing. Who may read which history is the reader's question
 * (`PlaceHistoryService` in places-library), never this service's.
 */
@Injectable()
export class PlaceChangesService {
  constructor(
    @InjectRepository(PlaceChangeLog) private readonly log: PlaceChangeLogRepository,
    private readonly uow: UnitOfWork,
  ) {}

  /** Runs `write` and records what it changed in the details of `targets`; a write that throws records nothing. */
  async track<T>(targets: ChangeTargets, editor: ChangeEditor, write: () => Promise<T>): Promise<T> {
    return this.uow.transactional(async () => {
      const list = await targetsOf(targets);
      if (list.length === 0) return write();
      const before = await this.snapshots(list);
      const result = await write();
      await this.record(list, before, await this.snapshots(list), editor);
      return result;
    });
  }

  /** The changes of these places, newest first, before the change `beforeId` when given. */
  async page(
    tripPlaceIds: readonly number[],
    savedPlaceIds: readonly number[],
    beforeId: number | null,
    limit: number,
  ): Promise<PlaceChangeRow[]> {
    return this.log.page(tripPlaceIds, savedPlaceIds, beforeId, limit);
  }

  /** The trip places with this Google id and no picture: the ones the photo cache's fill reaches. */
  async tripPlacesWithoutImage(googlePlaceId: string): Promise<number[]> {
    return this.log.tripPlaceIdsWithoutImage(googlePlaceId);
  }

  private async snapshots(targets: readonly ChangeTarget[]): Promise<Map<string, DetailsSnapshot>> {
    const ids = (kind: ChangeTarget['kind']) => targets.filter((target) => target.kind === kind).map((t) => t.id);
    const tripIds = ids('trip');
    const savedIds = ids('list');
    const tripRows = tripIds.length > 0 ? await this.log.tripPlaceDetails(tripIds) : [];
    const savedRows = savedIds.length > 0 ? await this.log.savedPlaceDetails(savedIds) : [];
    return new Map<string, DetailsSnapshot>([
      ...tripRows.map((row) => [targetKey({ kind: 'trip', id: row.id }), tripPlaceSnapshot(row)] as const),
      ...savedRows.map((row) => [targetKey({ kind: 'list', id: row.id }), savedPlaceSnapshot(row)] as const),
    ]);
  }

  /** Runs inside {@link track}'s transaction: the cleared fields' rows go, the new values come in. */
  private async record(
    targets: readonly ChangeTarget[],
    before: Map<string, DetailsSnapshot>,
    after: Map<string, DetailsSnapshot>,
    editor: ChangeEditor,
  ): Promise<void> {
    const writes: PlaceChangeWrite[] = [];
    const clears: PlaceChangeClear[] = [];
    for (const target of uniqueTargets(targets)) {
      const was = before.get(targetKey(target));
      const now = after.get(targetKey(target));
      // A place the write deleted (or one that never was) keeps no history.
      if (!was || !now) continue;
      const rows = changeRowsOf(target, diffDetails(was, now), editor);
      writes.push(...rows.writes);
      clears.push(rows.clear);
    }
    await this.log.deleteCleared(clears);
    await this.log.insertChanges(writes);
  }
}

function targetsOf(targets: ChangeTargets): Promise<readonly ChangeTarget[]> {
  if (typeof targets === 'function') return targets();
  return Promise.resolve(isTargetList(targets) ? targets : [targets]);
}

function isTargetList(targets: ChangeTarget | readonly ChangeTarget[]): targets is readonly ChangeTarget[] {
  return Array.isArray(targets);
}

function uniqueTargets(targets: readonly ChangeTarget[]): ChangeTarget[] {
  const seen = new Map<string, ChangeTarget>();
  for (const target of targets) seen.set(targetKey(target), target);
  return [...seen.values()];
}
