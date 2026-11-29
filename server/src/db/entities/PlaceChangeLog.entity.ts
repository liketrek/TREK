import { EntityRepositoryType, type Opt, type Ref, defineEntity, p } from '@mikro-orm/core';
import { PlaceChangeLogRepository } from '../repositories/PlaceChangeLog.repository';
import { DbTimestampType } from '../types';
import { CollectionPlaces } from './CollectionPlaces.entity';
import { Collections } from './Collections.entity';
import { Places } from './Places.entity';
import { Users } from './Users.entity';

export class PlaceChangeLog {
  [EntityRepositoryType]?: PlaceChangeLogRepository;
  id!: number & Opt;
  place?: Ref<Places> | null;
  place_id?: number | null;
  collectionPlace?: Ref<CollectionPlaces> | null;
  collection_place_id?: number | null;
  collection?: Ref<Collections> | null;
  collection_id?: number | null;
  field!: string;
  old_value?: string | null;
  new_value?: string | null;
  user?: Ref<Users> | null;
  user_id?: number | null;
  automatic: number & Opt = 0;
  created_at?: string | null;
}

export const PlaceChangeLogSchema = defineEntity({
  class: PlaceChangeLog,
  repository: () => PlaceChangeLogRepository,
  checks: [
    {
      name: 'place_change_log_collection_id_check',
      expression: '(place_id IS NULL) <> (collection_place_id IS NULL) AND (collection_id IS NULL) = (collection_place_id IS NULL)',
    },
  ],
  properties: {
    id: p.integer().primary(),
    place: () => p.manyToOne(Places).ref().deleteRule('cascade').nullable().hidden().index('idx_place_change_log_place_id'),
    place_id: p.integer().nullable().persist(false).index('idx_place_change_log_place_id'),
    collectionPlace: () => p.manyToOne(CollectionPlaces).ref().deleteRule('cascade').nullable().hidden().index('idx_place_change_log_collection_place_id'),
    collection_place_id: p.integer().nullable().persist(false).index('idx_place_change_log_collection_place_id'),
    collection: () => p.manyToOne(Collections).ref().deleteRule('cascade').nullable().hidden().index('idx_place_change_log_collection_id'),
    collection_id: p.integer().nullable().persist(false).index('idx_place_change_log_collection_id'),
    field: p.text(),
    old_value: p.text().nullable(),
    new_value: p.text().nullable(),
    user: () => p.manyToOne(Users).ref().nullable().hidden().index('idx_place_change_log_user_id'),
    user_id: p.integer().nullable().persist(false).index('idx_place_change_log_user_id'),
    automatic: p.integer().default(0),
    created_at: p.type(DbTimestampType).nullable().defaultRaw(`CURRENT_TIMESTAMP`),
  },
});
