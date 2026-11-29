import { Collection, EntityRepositoryType, type Opt, type Ref, defineEntity, p } from '@mikro-orm/core';
import { TagsRepository } from '../repositories/Tags.repository';
import { DbTimestampType } from '../types';
import { CollectionPlaces } from './CollectionPlaces.entity';
import { PersonalPlaceTags } from './PersonalPlaceTags.entity';
import { Places } from './Places.entity';
import { Trips } from './Trips.entity';
import { Users } from './Users.entity';

export class Tags {
  [EntityRepositoryType]?: TagsRepository;
  id!: number & Opt;
  user!: Ref<Users>;
  user_id!: number;
  name!: string;
  color?: string | null = '#10b981';
  created_at?: string | null;
  trip?: Ref<Trips> | null;
  trip_id?: number | null;
  collection_place_tags_inverse = new Collection<CollectionPlaces>(this);
  personal_place_tags_collection = new Collection<PersonalPlaceTags>(this);
  place_tags_inverse = new Collection<Places>(this);
}

export const TagsSchema = defineEntity({
  class: Tags,
  repository: () => TagsRepository,
  properties: {
    id: p.integer().primary(),
    user: () => p.manyToOne(Users).ref().deleteRule('cascade').hidden().index('idx_tags_user_id'),
    user_id: p.integer().persist(false).index('idx_tags_user_id'),
    name: p.text(),
    color: p.text().nullable(),
    created_at: p.type(DbTimestampType).nullable().defaultRaw(`CURRENT_TIMESTAMP`),
    trip: () => p.manyToOne(Trips).ref().deleteRule('cascade').nullable().hidden().index('idx_tags_trip_id'),
    trip_id: p.integer().nullable().persist(false).index('idx_tags_trip_id'),
    collection_place_tags_inverse: () => p.manyToMany(CollectionPlaces).mappedBy('collection_place_tags').hidden(),
    personal_place_tags_collection: () => p.oneToMany(PersonalPlaceTags).mappedBy('tag').hidden(),
    place_tags_inverse: () => p.manyToMany(Places).mappedBy('place_tags').hidden(),
  },
});
