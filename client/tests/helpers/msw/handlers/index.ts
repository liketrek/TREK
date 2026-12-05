import { addonHandlers } from './addons';
import { adminHandlers } from './admin';
import { assignmentsHandlers } from './assignments';
import { authHandlers } from './auth';
import { budgetHandlers } from './budget';
import { countryDetailHandlers } from './countryDetail';
import { dayNotesHandlers } from './dayNotes';
import { externalHandlers } from './external';
import { filesHandlers } from './files';
import { notificationHandlers } from './notifications';
import { packingHandlers } from './packing';
import { placesHandlers } from './places';
import { pluginSearchHandlers } from './pluginSearch';
import { reservationsHandlers } from './reservations';
import { routingHandlers } from './routing';
import { settingsHandlers } from './settings';
import { sharedHandlers } from './shared';
import { tagsHandlers } from './tags';
import { todoHandlers } from './todo';
import { toursHandlers } from './tours';
import { tripsHandlers } from './trips';
import { vacayHandlers } from './vacay';

export const defaultHandlers = [
  ...authHandlers,
  ...settingsHandlers,
  ...addonHandlers,
  ...notificationHandlers,
  ...vacayHandlers,
  ...tripsHandlers,
  ...placesHandlers,
  ...pluginSearchHandlers,
  ...assignmentsHandlers,
  ...packingHandlers,
  ...todoHandlers,
  ...budgetHandlers,
  ...reservationsHandlers,
  ...filesHandlers,
  ...tagsHandlers,
  ...dayNotesHandlers,
  ...toursHandlers,
  ...adminHandlers,
  ...sharedHandlers,
  ...externalHandlers,
  ...routingHandlers,
  ...countryDetailHandlers,
];
