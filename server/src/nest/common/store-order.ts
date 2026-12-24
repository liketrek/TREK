/**
 * Stores a new list order, one position per item. A client may name fewer items
 * than the list holds (packing hides other members' private items, and an offline
 * queue replays an order from before somebody added one), so the rest follow in
 * the order they have now. Unknown ids and repeats are dropped. Call it inside
 * the transaction that read `current`.
 */
export async function storeOrder(
  orderedIds: readonly number[],
  current: readonly { id: number }[],
  setPosition: (id: number, position: number) => Promise<void>,
): Promise<void> {
  const currentIds = new Set(current.map((item) => item.id));
  const order = new Set([...orderedIds.filter((id) => currentIds.has(id)), ...currentIds]);
  for (const [position, id] of [...order].entries()) {
    await setPosition(id, position);
  }
}
