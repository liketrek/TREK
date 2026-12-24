import type { TranslationStrings } from '../types';

const trips: TranslationStrings = {
  'trips.memberRemoved': '{username} removed',
  'trips.memberRemoveError': 'Failed to remove',
  'trips.memberAdded': '{username} added',
  'trips.memberAddError': 'Failed to add',
  'trips.reminder': 'Reminder',
  'trips.reminderNone': 'None',
  'trips.reminderDays': '{count} days',
  'trips.reminderDays.one': '{count} day',
  'trips.reminderCustom': 'Custom',
  'trips.reminderDaysBefore': 'days before departure',
  'trips.reminderDaysBefore.one': 'day before departure',
  'trips.reminderDisabledHint': 'Trip reminders are disabled. Enable them in Admin > Notifications > Trip Reminders.',
  'trips.routeExcludedByDefault': 'Leave places out of route by default',
  'trips.routeExcludedByDefaultHint':
    'From now on a place added to a day starts out of the route; use Add back to route for the places the drive goes to. Places already planned keep their setting.',
};
export default trips;
