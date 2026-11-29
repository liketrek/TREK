import { EntityRepositoryType, type Opt, type Ref, defineEntity, p } from '@mikro-orm/core';
import { UserPlaceMergeDismissalsRepository } from '../repositories/UserPlaceMergeDismissals.repository';
import { DbTimestampType } from '../types';
import { Users } from './Users.entity';

export class UserPlaceMergeDismissals {
  [EntityRepositoryType]?: UserPlaceMergeDismissalsRepository;
  id!: number & Opt;
  user!: Ref<Users>;
  user_id!: number;
  key_a!: string;
  key_b!: string;
  created_at?: string | null;
}

export const UserPlaceMergeDismissalsSchema = defineEntity({
  class: UserPlaceMergeDismissals,
  repository: () => UserPlaceMergeDismissalsRepository,
  uniques: [{ properties: ['user', 'key_a', 'key_b'] }],
  properties: {
    id: p.integer().primary(),
    user: () => p.manyToOne(Users).ref().deleteRule('cascade').hidden(),
    user_id: p.integer().persist(false),
    key_a: p.text(),
    key_b: p.text(),
    created_at: p.type(DbTimestampType).nullable().defaultRaw(`CURRENT_TIMESTAMP`),
  },
});
