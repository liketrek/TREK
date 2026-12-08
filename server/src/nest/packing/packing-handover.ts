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
