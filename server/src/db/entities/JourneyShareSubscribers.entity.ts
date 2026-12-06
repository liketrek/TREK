import { EntityRepositoryType, type Opt, type Ref, defineEntity, p } from '@mikro-orm/core';
import { JourneyShareSubscribersRepository } from '../repositories/JourneyShareSubscribers.repository';
import { DbTimestampType } from '../types';
import { JourneyShareTokens } from './JourneyShareTokens.entity';

export class JourneyShareSubscribers {
  [EntityRepositoryType]?: JourneyShareSubscribersRepository;
  id!: number & Opt;
  shareToken!: Ref<JourneyShareTokens>;
  share_token_id!: number;
  email!: string;
  locale: string & Opt = 'en';
  confirm_token!: string;
  confirmed_at?: string | null;
  unsubscribe_token!: string;
  last_notified_at?: string | null;
  created_at?: string | null;
  pending_digest_entries?: string | null;
}

export const JourneyShareSubscribersSchema = defineEntity({
  class: JourneyShareSubscribers,
  repository: () => JourneyShareSubscribersRepository,
  uniques: [
    { properties: ['shareToken', 'email'] },
    { properties: ['unsubscribe_token'] },
    { properties: ['confirm_token'] },
  ],
  properties: {
    id: p.integer().primary(),
    shareToken: () => p.manyToOne(JourneyShareTokens).ref().deleteRule('cascade').hidden(),
    share_token_id: p.integer().persist(false),
    email: p.text(),
    locale: p.text().default('en'),
    confirm_token: p.text(),
    confirmed_at: p.type(DbTimestampType).nullable(),
    unsubscribe_token: p.text(),
    last_notified_at: p.type(DbTimestampType).nullable(),
    created_at: p.type(DbTimestampType).nullable().defaultRaw(`CURRENT_TIMESTAMP`),
    pending_digest_entries: p.text().nullable(),
  },
});
