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
  'trips.routeExcludedByDefault': 'Uteslut platser från rutten som standard',
  'trips.routeExcludedByDefaultHint':
    'En plats som läggs till en dag från och med nu börjar utanför rutten; använd Lägg tillbaka i rutten för platserna som körningen går förbi. Redan planerade platser behåller sin inställning.',
};
export default trips;
