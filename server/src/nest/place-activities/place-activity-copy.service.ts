import { PlaceActivityLinks } from '../../db/entities/PlaceActivityLinks.entity';
import type { PlaceActivityLinksRepository } from '../../db/repositories/PlaceActivityLinks.repository';
import type { TripCopyFollower, TripCopyMaps } from '../common/trip-copy.port';
import { UnitOfWork } from '../database/unit-of-work';
import { TripsService } from '../trips/trips.service';
import { InjectRepository } from '@mikro-orm/nestjs';
import { Injectable, type OnModuleInit } from '@nestjs/common';

/** A trip place's link to a booking or a tour, as it is written onto the copy. */
type TripLink = { place_id: number; reservation_id: number | null; tour_place_id: number | null };

/** Carries a trip's place activity links onto a copy of the trip (trip-copy.port.ts). */
@Injectable()
export class PlaceActivityCopyService implements TripCopyFollower, OnModuleInit {
  constructor(
    @InjectRepository(PlaceActivityLinks) private readonly links: PlaceActivityLinksRepository,
    private readonly uow: UnitOfWork,
    private readonly trips: TripsService,
  ) {}

  onModuleInit(): void {
    this.trips.copies.register(this);
  }

  /**
   * Links each copied place to the copies of the bookings and tours its
   * original was linked to. A link whose booking or tour was not copied stays
   * behind.
   */
  async copyTripLinks(maps: TripCopyMaps, linkedBy: number): Promise<void> {
    await this.uow.transactional(async () => {
      const copies: TripLink[] = [];
      for (const row of await this.links.tripLinks([...maps.places.keys()])) {
        const place_id = maps.places.get(row.place_id);
        const reservation_id = row.reservation_id === null ? undefined : maps.reservations.get(row.reservation_id);
        const tour_place_id = row.tour_place_id === null ? undefined : maps.tours.get(row.tour_place_id);
        if (place_id === undefined) continue;
        if (reservation_id !== undefined) copies.push({ place_id, reservation_id, tour_place_id: null });
        else if (tour_place_id !== undefined) copies.push({ place_id, reservation_id: null, tour_place_id });
      }
      await this.links.linkTripMany(copies, linkedBy);
    });
  }
}
