import { Collection, EntityRepositoryType, type Opt, type Ref, defineEntity, p } from '@mikro-orm/core';
import { JourneyShareTokensRepository } from '../repositories/JourneyShareTokens.repository';
import { DbTimestampType } from '../types';
import { JourneyShareSubscribers } from './JourneyShareSubscribers.entity';
import { Journeys } from './Journeys.entity';
import { Users } from './Users.entity';

export class JourneyShareTokens {
  [EntityRepositoryType]?: JourneyShareTokensRepository;
  id!: number & Opt;
  journey!: Ref<Journeys>;
  journey_id!: number;
  token!: string;
  created_by!: number;
  share_timeline?: number | null = 1;
  share_gallery?: number | null = 1;
  share_map?: number | null = 1;
  created_at?: string | null;
  newest_first: number & Opt = 0;
  share_plan: number & Opt = 0;
  share_recordings: number & Opt = 0;
  password_hash?: string | null;
  password_version: number & Opt = 0;
  expires_at?: string | null;
  view_count: number & Opt = 0;
  last_viewed_at?: string | null;
  allow_comments: number & Opt = 0;
  allow_subscriptions: number & Opt = 0;
  createdByRef!: Ref<Users>;
  journey_share_subscribers_collection = new Collection<JourneyShareSubscribers>(this);
}

export const JourneyShareTokensSchema = defineEntity({
  class: JourneyShareTokens,
  repository: () => JourneyShareTokensRepository,
  uniques: [{ properties: ['token'] }],
  properties: {
    id: p.integer().primary(),
    journey: () => p.oneToOne(Journeys).ref().deleteRule('cascade').hidden().unique('idx_journey_share_journey'),
    journey_id: p.integer().persist(false).unique('idx_journey_share_journey'),
    token: p.text(),
    created_by: p.integer().persist(false).index('idx_journey_share_tokens_created_by'),
    share_timeline: p.integer().nullable(),
    share_gallery: p.integer().nullable(),
    share_map: p.integer().nullable(),
    created_at: p.type(DbTimestampType).nullable().defaultRaw(`CURRENT_TIMESTAMP`),
    newest_first: p.integer().default(0),
    share_plan: p.integer().default(0),
    share_recordings: p.integer().default(0),
    password_hash: p.text().nullable(),
    password_version: p.integer().default(0),
    expires_at: p.type(DbTimestampType).nullable(),
    view_count: p.integer().default(0),
    last_viewed_at: p.type(DbTimestampType).nullable(),
    allow_comments: p.integer().default(0),
    allow_subscriptions: p.integer().default(0),
    createdByRef: () => p.manyToOne(Users).ref().joinColumn('created_by').hidden().index('idx_journey_share_tokens_created_by'),
    journey_share_subscribers_collection: () => p.oneToMany(JourneyShareSubscribers).mappedBy('shareToken').hidden(),
  },
});
