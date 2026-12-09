import { DomainError } from '../common/domain-error';

/** The privacy fields of a packing item that decide who may see it (#858). */
type ItemPrivacy = { is_private?: number; owner_id?: number | null };

/**
 * True when an update handed a restricted item from its owner to someone else
 * and left it restricted (#3321). Who may see it changed with the owner, so a
 * plain update would keep it on the old owner's screen and never reach the new
 * one. An unowned legacy item that is claimed has nobody to take it from.
 */
export function handedOver(before: ItemPrivacy | undefined, item: ItemPrivacy): boolean {
  return !!before?.is_private && before.owner_id != null && !!item.is_private && before.owner_id !== item.owner_id;
}

const privateForSomeoneElse = () =>
  new DomainError(403, 'A private item can only be created on your own list', {
    mcpMessage:
      'A private item can only be created on your own list. Create it as a common item to name another bringer.',
  });

/**
 * The members other than the writer that new items name as their bringer, for
 * the caller to check against the trip roster (#3321). Who sees a restricted item
 * is its owner's call, the rule an update holds when it hands one over, so a new
 * private item is always the writer's own: naming someone else on it would plant
 * it on their list, out of the writer's sight, without them having a say.
 */
export function foreignBringers(
  items: { owner_id?: number | null; is_private?: unknown }[],
  actingUserId: number | undefined,
): number[] {
  const others = items.flatMap((i) => (i.owner_id != null && i.owner_id !== actingUserId ? [i] : []));
  if (others.some((i) => !!i.is_private)) throw privateForSomeoneElse();
  return [...new Set(others.flatMap((i) => (i.owner_id != null ? [i.owner_id] : [])))];
}

/**
 * Refuses an update that hands a restricted item to someone else, or hands an item
 * over while making it restricted, unless the writer owns it (#3321). An unowned
 * legacy item has nobody to take it from, so the writer may claim and pass it on.
 */
export function refuseForeignHandover(
  item: ItemPrivacy,
  makesPrivate: boolean | undefined,
  newOwner: number | null,
  actingUserId: number | undefined,
): void {
  if (newOwner == null || item.owner_id == null || item.owner_id === actingUserId) return;
  if (item.is_private || makesPrivate) throw new DomainError(403, 'Only the owner can hand over a private item');
}
