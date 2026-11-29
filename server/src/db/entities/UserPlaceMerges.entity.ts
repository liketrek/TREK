import { EntityRepositoryType, type Opt, type Ref, defineEntity, p } from '@mikro-orm/core';
import { UserPlaceMergesRepository } from '../repositories/UserPlaceMerges.repository';
import { DbTimestampType } from '../types';
import { UserPlaces } from './UserPlaces.entity';
import { Users } from './Users.entity';

export class UserPlaceMerges {
  [EntityRepositoryType]?: UserPlaceMergesRepository;
  id!: number & Opt;
  user!: Ref<Users>;
  user_id!: number;
  leading!: Ref<UserPlaces>;
  leading_id!: number;
  merged!: Ref<UserPlaces>;
  merged_id!: number;
  moved_link_ids!: string;
  created_at?: string | null;
}

export const UserPlaceMergesSchema = defineEntity({
  class: UserPlaceMerges,
  repository: () => UserPlaceMergesRepository,
  properties: {
    id: p.integer().primary(),
    user: () => p.manyToOne(Users).ref().deleteRule('cascade').hidden().index('idx_user_place_merges_user_id'),
    user_id: p.integer().persist(false).index('idx_user_place_merges_user_id'),
    leading: () => p.manyToOne(UserPlaces).ref().deleteRule('cascade').hidden().index('idx_user_place_merges_leading_id'),
    leading_id: p.integer().persist(false).index('idx_user_place_merges_leading_id'),
    merged: () => p.manyToOne(UserPlaces).ref().deleteRule('cascade').hidden().index('idx_user_place_merges_merged_id'),
    merged_id: p.integer().persist(false).index('idx_user_place_merges_merged_id'),
    moved_link_ids: p.text(),
    created_at: p.type(DbTimestampType).nullable().defaultRaw(`CURRENT_TIMESTAMP`),
  },
});
