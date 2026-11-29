import { EntityRepositoryType, type Opt, type Ref, defineEntity, p } from '@mikro-orm/core';
import { UserPlaceLinksRepository } from '../repositories/UserPlaceLinks.repository';
import { DbTimestampType } from '../types';
import { CollectionPlaces } from './CollectionPlaces.entity';
import { Places } from './Places.entity';
import { UserPlaces } from './UserPlaces.entity';
import { Users } from './Users.entity';

export class UserPlaceLinks {
  [EntityRepositoryType]?: UserPlaceLinksRepository;
  id!: number & Opt;
  userPlace!: Ref<UserPlaces>;
  user_place_id!: number;
  user!: Ref<Users>;
  user_id!: number;
  place?: Ref<Places> | null;
  place_id?: number | null;
  collectionPlace?: Ref<CollectionPlaces> | null;
  collection_place_id?: number | null;
  linked_by: TUserPlaceLinksLinkedBy & Opt = UserPlaceLinksLinkedBy.USER;
  created_at?: string | null;
}

export const UserPlaceLinksLinkedBy = {
  USER: 'user',
  MERGE: 'merge',
} as const;

export type TUserPlaceLinksLinkedBy = (typeof UserPlaceLinksLinkedBy)[keyof typeof UserPlaceLinksLinkedBy];

export const UserPlaceLinksSchema = defineEntity({
  class: UserPlaceLinks,
  repository: () => UserPlaceLinksRepository,
  uniques: [
    { properties: ['user', 'collectionPlace'] },
    { properties: ['user', 'place'] },
  ],
  checks: [
    {
      name: 'user_place_links_collection_place_id_check',
      expression: '(place_id IS NULL) <> (collection_place_id IS NULL)',
    },
  ],
  properties: {
    id: p.integer().primary(),
    userPlace: () => p.manyToOne(UserPlaces).ref().deleteRule('cascade').hidden().index('idx_user_place_links_user_place_id'),
    user_place_id: p.integer().persist(false).index('idx_user_place_links_user_place_id'),
    user: () => p.manyToOne(Users).ref().deleteRule('cascade').hidden(),
    user_id: p.integer().persist(false),
    place: () => p.manyToOne(Places).ref().deleteRule('cascade').nullable().hidden().index('idx_user_place_links_place_id'),
    place_id: p.integer().nullable().persist(false).index('idx_user_place_links_place_id'),
    collectionPlace: () => p.manyToOne(CollectionPlaces).ref().deleteRule('cascade').nullable().hidden().index('idx_user_place_links_collection_place_id'),
    collection_place_id: p.integer().nullable().persist(false).index('idx_user_place_links_collection_place_id'),
    linked_by: p.enum(() => UserPlaceLinksLinkedBy).default('user'),
    created_at: p.type(DbTimestampType).nullable().defaultRaw(`CURRENT_TIMESTAMP`),
  },
});
