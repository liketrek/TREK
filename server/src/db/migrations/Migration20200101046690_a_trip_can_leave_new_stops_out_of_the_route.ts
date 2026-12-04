import { addColumnIfMissing } from '../migration-utils';
import { Migration } from '@mikro-orm/migrations';

/**
 * A trip can start every place added to one of its days out of that day's route, as if
 * "Leave out of route" were chosen for it (`day_assignments.route_excluded`). 0 routes
 * a new stop, as every trip did before.
 */
export class Migration20200101046690_a_trip_can_leave_new_stops_out_of_the_route extends Migration {
  override name = 'Migration20200101046690_a_trip_can_leave_new_stops_out_of_the_route';

  override async up(): Promise<void> {
    await addColumnIfMissing(this, 'trips', 'route_excluded_by_default', {
      sqlite: 'route_excluded_by_default INTEGER NOT NULL DEFAULT 0',
      postgres: '"route_excluded_by_default" bigint not null default 0',
    });
  }
}
