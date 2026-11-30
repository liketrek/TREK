import { EntityRepositoryType, type Opt, type Ref, defineEntity, p } from '@mikro-orm/core';
import { JourneyEntryCommentsRepository } from '../repositories/JourneyEntryComments.repository';
import { DbTimestampType } from '../types';
import { JourneyEntries } from './JourneyEntries.entity';
import { Journeys } from './Journeys.entity';
import { Users } from './Users.entity';

export class JourneyEntryComments {
  [EntityRepositoryType]?: JourneyEntryCommentsRepository;
  id!: number & Opt;
  entry!: Ref<JourneyEntries>;
  entry_id!: number;
  journey!: Ref<Journeys>;
  journey_id!: number;
  user?: Ref<Users> | null;
  user_id?: number | null;
  guest_name?: string | null;
  body!: string;
  hidden: number & Opt = 0;
  created_at?: string | null;
}

export const JourneyEntryCommentsSchema = defineEntity({
  class: JourneyEntryComments,
  repository: () => JourneyEntryCommentsRepository,
  properties: {
    id: p.integer().primary(),
    entry: () => p.manyToOne(JourneyEntries).ref().deleteRule('cascade').hidden().index('idx_journey_entry_comments_entry_id'),
    entry_id: p.integer().persist(false).index('idx_journey_entry_comments_entry_id'),
    journey: () => p.manyToOne(Journeys).ref().deleteRule('cascade').hidden().index('idx_journey_entry_comments_journey_id'),
    journey_id: p.integer().persist(false).index('idx_journey_entry_comments_journey_id'),
    user: () => p.manyToOne(Users).ref().nullable().hidden().index('idx_journey_entry_comments_user_id'),
    user_id: p.integer().nullable().persist(false).index('idx_journey_entry_comments_user_id'),
    guest_name: p.text().nullable(),
    body: p.text(),
    hidden: p.integer().default(0),
    created_at: p.type(DbTimestampType).nullable().defaultRaw(`CURRENT_TIMESTAMP`),
  },
});
