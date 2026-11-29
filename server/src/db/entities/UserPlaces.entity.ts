import { Collection, EntityRepositoryType, type Opt, type Ref, defineEntity, p } from '@mikro-orm/core';
import { UserPlacesRepository } from '../repositories/UserPlaces.repository';
import { DbTimestampType } from '../types';
import { Categories } from './Categories.entity';
import { PersonalPlaceTags } from './PersonalPlaceTags.entity';
import { UserPlaceLinks } from './UserPlaceLinks.entity';
import { UserPlaceMerges } from './UserPlaceMerges.entity';
import { Users } from './Users.entity';

export class UserPlaces {
  [EntityRepositoryType]?: UserPlacesRepository;
  id!: number & Opt;
  user!: Ref<Users>;
  user_id!: number;
  name!: string;
  lat?: number | null;
  lng?: number | null;
  address?: string | null;
  category?: Ref<Categories> | null;
  category_id?: number | null;
  google_place_id?: string | null;
  google_ftid?: string | null;
  osm_id?: string | null;
  mergedInto?: Ref<UserPlaces> | null;
  merged_into_id?: number | null;
  created_at?: string | null;
  updated_at?: string | null;
  personal_place_tags_collection = new Collection<PersonalPlaceTags>(this);
  user_place_links_collection = new Collection<UserPlaceLinks>(this);
  user_place_merges_collection = new Collection<UserPlaceMerges>(this);
  user_place_merges_collection1 = new Collection<UserPlaceMerges>(this);
  user_places_collection = new Collection<UserPlaces>(this);
}

export const UserPlacesSchema = defineEntity({
  class: UserPlaces,
  repository: () => UserPlacesRepository,
  properties: {
    id: p.integer().primary(),
    user: () => p.manyToOne(Users).ref().deleteRule('cascade').hidden().index('idx_user_places_user_id'),
    user_id: p.integer().persist(false).index('idx_user_places_user_id'),
    name: p.text(),
    lat: p.double().nullable(),
    lng: p.double().nullable(),
    address: p.text().nullable(),
    category: () => p.manyToOne(Categories).ref().nullable().hidden().index('idx_user_places_category_id'),
    category_id: p.integer().nullable().persist(false).index('idx_user_places_category_id'),
    google_place_id: p.text().nullable(),
    google_ftid: p.text().nullable(),
    osm_id: p.text().nullable(),
    mergedInto: () => p.manyToOne(UserPlaces).ref().nullable().hidden().index('idx_user_places_merged_into_id'),
    merged_into_id: p.integer().nullable().persist(false).index('idx_user_places_merged_into_id'),
    created_at: p.type(DbTimestampType).nullable().defaultRaw(`CURRENT_TIMESTAMP`),
    updated_at: p.type(DbTimestampType).nullable().defaultRaw(`CURRENT_TIMESTAMP`),
    personal_place_tags_collection: () => p.oneToMany(PersonalPlaceTags).mappedBy('userPlace').hidden(),
    user_place_links_collection: () => p.oneToMany(UserPlaceLinks).mappedBy('userPlace').hidden(),
    user_place_merges_collection: () => p.oneToMany(UserPlaceMerges).mappedBy('leading').hidden(),
    user_place_merges_collection1: () => p.oneToMany(UserPlaceMerges).mappedBy('merged').hidden(),
    user_places_collection: () => p.oneToMany(UserPlaces).mappedBy('mergedInto').hidden(),
  },
});
