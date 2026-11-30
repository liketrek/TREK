import { JourneyEntryComments } from '../../../src/db/entities/JourneyEntryComments.entity';
import { JourneyShareSubscribers } from '../../../src/db/entities/JourneyShareSubscribers.entity';
import { JourneyShareTokens } from '../../../src/db/entities/JourneyShareTokens.entity';
import { nextSeq, type FactoryOrm } from './context';
import { createRow } from './rows';
import type { EntityData, EntityDTO } from '@mikro-orm/core';

export type JourneyShareLinkRow = EntityDTO<JourneyShareTokens>;
export type JourneyCommentRow = EntityDTO<JourneyEntryComments>;
export type JourneyShareSubscriberRow = EntityDTO<JourneyShareSubscribers>;

/** A share link on the journey, made by `userId`, timeline/gallery/map on unless told otherwise. */
export function makeJourneyShareLink(
  orm: FactoryOrm,
  journeyId: number,
  userId: number,
  overrides: EntityData<JourneyShareTokens> = {},
): Promise<JourneyShareLinkRow> {
  return createRow(
    orm,
    JourneyShareTokens,
    {
      journey: journeyId,
      createdByRef: userId,
      token: `share-token-${nextSeq('journey-share')}-0123456789abcdef`,
      share_timeline: 1,
      share_gallery: 1,
      share_map: 1,
    },
    overrides,
  );
}

/** A comment under the entry, by the account `userId` (null with a `guest_name` for a reader without one). */
export function makeJourneyComment(
  orm: FactoryOrm,
  entry: { id: number; journey_id: number },
  userId: number | null,
  overrides: EntityData<JourneyEntryComments> = {},
): Promise<JourneyCommentRow> {
  return createRow(
    orm,
    JourneyEntryComments,
    {
      entry: entry.id,
      journey: entry.journey_id,
      user: userId,
      guest_name: userId === null ? 'Guest' : null,
      body: `Comment ${nextSeq('journey-comment')}`,
    },
    overrides,
  );
}

/** An address following the link, waiting for its confirmation unless `confirmed_at` is given. */
export function makeJourneySubscriber(
  orm: FactoryOrm,
  shareTokenId: number,
  overrides: EntityData<JourneyShareSubscribers> = {},
): Promise<JourneyShareSubscriberRow> {
  const n = nextSeq('journey-subscriber');
  return createRow(
    orm,
    JourneyShareSubscribers,
    {
      shareToken: shareTokenId,
      email: `reader${n}@example.com`,
      confirm_token: `confirm-${n}-0123456789abcdefghij`,
      unsubscribe_token: `unsubscribe-${n}-0123456789abcdefghij`,
    },
    overrides,
  );
}
