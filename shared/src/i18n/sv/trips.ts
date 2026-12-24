import type { TranslationStrings } from '../types';

const trips: TranslationStrings = {
  'trips.memberRemoved': '{username} borttagen',
  'trips.memberRemoveError': 'Det gick inte att ta bort',
  'trips.memberAdded': '{username} tillagd',
  'trips.memberAddError': 'Det gick inte att lägga till',
  'trips.reminder': 'Påminnelse',
  'trips.reminderNone': 'Ingen',
  'trips.reminderDays': '{count} dagar',
  'trips.reminderDays.one': '{count} dag',
  'trips.reminderCustom': 'Anpassad',
  'trips.reminderDaysBefore': 'dagar innan avresa',
  'trips.reminderDaysBefore.one': 'dag innan avresa',
  'trips.reminderDisabledHint':
    'Resepåminnelser är inaktiverade. Aktivera dem under Admin > Meddelanden > Påminnelser inför resan.',
};
export default trips;
