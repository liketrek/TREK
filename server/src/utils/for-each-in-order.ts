/**
 * Run one operation at a time, in input order. Used for writes sharing a
 * transaction and external services that should not receive a burst.
 */
export function forEachInOrder<T>(
  values: readonly T[],
  visit: (value: T, index: number) => Promise<void>,
): Promise<void> {
  return values.reduce((pending, value, index) => pending.then(() => visit(value, index)), Promise.resolve());
}
