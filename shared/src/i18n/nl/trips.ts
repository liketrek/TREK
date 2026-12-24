import type { TranslationStrings } from '../types';

const trips: TranslationStrings = {
  'trips.memberRemoved': '{username} verwijderd',
  'trips.memberRemoveError': 'Verwijderen mislukt',
  'trips.memberAdded': '{username} toegevoegd',
  'trips.memberAddError': 'Toevoegen mislukt',
  'trips.reminder': 'Herinnering',
  'trips.reminderNone': 'Geen',
  'trips.reminderDays': '{count} dagen',
  'trips.reminderDays.one': '{count} dag',
  'trips.reminderCustom': 'Aangepast',
  'trips.reminderDaysBefore': 'dagen voor vertrek',
  'trips.reminderDaysBefore.one': 'dag voor vertrek',
  'trips.reminderDisabledHint':
    'Reisherinneringen zijn uitgeschakeld. Schakel ze in via Admin > Meldingen > Reisherinneringen.',
  'trips.routeExcludedByDefault': 'Plaatsen standaard uit de route halen',
  'trips.routeExcludedByDefaultHint':
    'Een plaats die je vanaf nu aan een dag toevoegt, begint buiten de route; gebruik Weer aan de route toevoegen voor de plaatsen waar de rit langs gaat. Al geplande plaatsen houden hun instelling.',
};
export default trips;
