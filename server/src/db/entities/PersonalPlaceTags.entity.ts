import { EntityRepositoryType, type Opt, type Ref, defineEntity, p } from '@mikro-orm/core';
import { PersonalPlaceTagsRepository } from '../repositories/PersonalPlaceTags.repository';
import { DbTimestampType } from '../types';
import { CollectionPlaces } from './CollectionPlaces.entity';
import { Places } from './Places.entity';
import { Tags } from './Tags.entity';
import { UserPlaces } from './UserPlaces.entity';

export class PersonalPlaceTags {
  [EntityRepositoryType]?: PersonalPlaceTagsRepository;
  id!: number & Opt;
  tag!: Ref<Tags>;
  tag_id!: number;
  userPlace?: Ref<UserPlaces> | null;
  user_place_id?: number | null;
  place?: Ref<Places> | null;
  place_id?: number | null;
  collectionPlace?: Ref<CollectionPlaces> | null;
  collection_place_id?: number | null;
  created_at?: string | null;
}

export const PersonalPlaceTagsSchema = defineEntity({
  class: PersonalPlaceTags,
  repository: () => PersonalPlaceTagsRepository,
  uniques: [
    { properties: ['tag', 'collectionPlace'] },
    { properties: ['tag', 'place'] },
    { properties: ['tag', 'userPlace'] },
  ],
  checks: [
    {
      name: 'personal_place_tags_collection_place_id_check',
      expression: '(user_place_id IS NOT NULL AND place_id IS NULL AND collection_place_id IS NULL) OR (user_place_id IS NULL AND place_id IS NOT NULL AND collection_place_id IS NULL) OR (user_place_id IS NULL AND place_id IS NULL AND collection_place_id IS NOT NULL)',
    },
  ],
  properties: {
    id: p.integer().primary(),
    tag: () => p.manyToOne(Tags).ref().deleteRule('cascade').hidden(),
    tag_id: p.integer().persist(false),
    userPlace: () => p.manyToOne(UserPlaces).ref().deleteRule('cascade').nullable().hidden().index('idx_personal_place_tags_user_place_id'),
    user_place_id: p.integer().nullable().persist(false).index('idx_personal_place_tags_user_place_id'),
    place: () => p.manyToOne(Places).ref().deleteRule('cascade').nullable().hidden().index('idx_personal_place_tags_place_id'),
    place_id: p.integer().nullable().persist(false).index('idx_personal_place_tags_place_id'),
    collectionPlace: () => p.manyToOne(CollectionPlaces).ref().deleteRule('cascade').nullable().hidden().index('idx_personal_place_tags_collection_place_id'),
    collection_place_id: p.integer().nullable().persist(false).index('idx_personal_place_tags_collection_place_id'),
    created_at: p.type(DbTimestampType).nullable().defaultRaw(`CURRENT_TIMESTAMP`),
  },
});
