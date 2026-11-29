import { EntityRepositoryType, type Opt, type Ref, defineEntity, p } from '@mikro-orm/core';
import { TripCollectionLinksRepository } from '../repositories/TripCollectionLinks.repository';
import { DbTimestampType } from '../types';
import { Collections } from './Collections.entity';
import { Trips } from './Trips.entity';
import { Users } from './Users.entity';

export class TripCollectionLinks {
  [EntityRepositoryType]?: TripCollectionLinksRepository;
  id!: number & Opt;
  trip!: Ref<Trips>;
  trip_id!: number;
  collection!: Ref<Collections>;
  collection_id!: number;
  linked_by?: number | null;
  created_at?: string | null;
  linkedByRef?: Ref<Users> | null;
}

export const TripCollectionLinksSchema = defineEntity({
  class: TripCollectionLinks,
  repository: () => TripCollectionLinksRepository,
  uniques: [{ properties: ['trip', 'collection'] }],
  properties: {
    id: p.integer().primary(),
    trip: () => p.manyToOne(Trips).ref().deleteRule('cascade').hidden(),
    trip_id: p.integer().persist(false),
    collection: () => p.manyToOne(Collections).ref().deleteRule('cascade').hidden().index('idx_trip_collection_links_collection_id'),
    collection_id: p.integer().persist(false).index('idx_trip_collection_links_collection_id'),
    linked_by: p.integer().nullable().persist(false).index('idx_trip_collection_links_linked_by'),
    created_at: p.type(DbTimestampType).nullable().defaultRaw(`CURRENT_TIMESTAMP`),
    linkedByRef: () => p.manyToOne(Users).ref().joinColumn('linked_by').nullable().hidden().index('idx_trip_collection_links_linked_by'),
  },
});
