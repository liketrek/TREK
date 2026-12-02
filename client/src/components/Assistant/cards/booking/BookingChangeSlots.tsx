import { withoutRepeatedBookingReference, type TrekCardOf } from '@trek/shared';

import { useTranslation } from '../../../../i18n';
import AssistantChangeFields from '../../AssistantChangeFields';
import type { ChangeItem } from '../../assistantParts';
import { verbLookOf } from '../cardLooks';
import { BookingList } from './BookingBlock';
import BookingCard from './BookingCard';
import { isSingleBookingDraft } from './bookingCardModel';

/**
 * The booking card inside a change row. The row keeps its choice, its tile
 * and the verb line ("Add accommodation"); the card under it names the
 * booking, so the row's bold subject gives way. An update keeps the before
 * and after pills of its fields on the faint line; a create or a removal shows
 * them in the card alone.
 */

interface SlotProps {
  card: TrekCardOf<'booking'>;
  item: ChangeItem;
}

/** New single bookings carry their action in the card head. */
export function BookingChangeBody({ card, item }: SlotProps) {
  const { t } = useTranslation();
  const booking = card.items[0];
  if (booking && isSingleBookingDraft(card)) {
    const preview = item.preview;
    const reference = preview?.rows.find((row) => row.labelKey === 'confirmation')?.after.trim() || undefined;
    const notes = preview?.rows.find((row) => row.labelKey === 'notes')?.after ?? '';
    return (
      <BookingCard
        item={booking}
        card={card}
        actions={false}
        proposal={{
          label: t(verbLookOf(preview?.verbKey ?? 'addReservation').labelKey),
          notes: withoutRepeatedBookingReference(notes, reference),
          reference,
          receipt: preview?.rows.find((row) => row.labelKey === 'attachedTo')?.after,
        }}
      />
    );
  }
  return <BookingList items={card.items} more={card.more} card={card} actions={false} />;
}

/** The faint line's pills: an update's old and new values, nothing beside a card that shows them all. */
export function BookingChangeFacts({ card, item }: SlotProps) {
  if (card.change !== 'update' || !item.preview) return null;
  return <AssistantChangeFields rows={item.preview.rows} />;
}
