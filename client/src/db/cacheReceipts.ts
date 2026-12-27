import { withReceiptsOf } from '../utils/placeFiles';
import { offlineDb } from './offlineDb';

/** The cached files after an expense changed or went: the ones no longer among its receipts stop naming it. */
export async function cacheReceiptsOf(tripId: number, itemId: number, receipts: { id: number }[]): Promise<void> {
  const table = offlineDb.tripFiles;
  await offlineDb.transaction('rw', table, async () => {
    const cached = await table.where('trip_id').equals(tripId).toArray();
    const files = withReceiptsOf(cached, itemId, receipts);
    await table.bulkPut(files.filter((file, index) => file !== cached[index]));
  });
}
