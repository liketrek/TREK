import { PlaceActivityLinks } from '../../db/entities/PlaceActivityLinks.entity';
import type { PlaceActivityLinksRepository } from '../../db/repositories/PlaceActivityLinks.repository';
import { UnitOfWork } from '../database/unit-of-work';
import { InjectRepository } from '@mikro-orm/nestjs';
import { Injectable } from '@nestjs/common';

/** Old row id to the id of its copy. */
type CopyMap = ReadonlyMap<number, number>;

/** Carries a trip's place activity links onto a copy of the trip. */
@Injectable()
export class PlaceActivityCopyService {
  constructor(
    @InjectRepository(PlaceActivityLinks) private readonly links: PlaceActivityLinksRepository,
    private readonly uow: UnitOfWork,
  ) {}

  /**
   * Links each copied place to the copies of the bookings and tours its
   * original was linked to. A link whose booking or tour was not copied stays
   * behind.
   */
  async copyTripLinks(
    maps: { places: CopyMap; reservations: CopyMap; tours: CopyMap },
    linkedBy: number,
  ): Promise<void> {
    await this.uow.transactional(async () => {
      const copies = (await this.links.tripLinks([...maps.places.keys()])).flatMap((row) => {
        const place_id = maps.places.get(row.place_id);
        const reservation_id = row.reservation_id === null ? undefined : maps.reservations.get(row.reservation_id);
        const tour_place_id = row.tour_place_id === null ? undefined : maps.tours.get(row.tour_place_id);
        if (place_id === undefined) return [];
        if (reservation_id !== undefined) return [{ place_id, reservation_id, tour_place_id: null }];
        if (tour_place_id !== undefined) return [{ place_id, reservation_id: null, tour_place_id }];
        return [];
      });
      await this.links.linkTripMany(copies, linkedBy);
    });
  }
}
