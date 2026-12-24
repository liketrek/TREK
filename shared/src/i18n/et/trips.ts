import type { TranslationStrings } from '../types';

const trips: TranslationStrings = {
  'trips.memberRemoved': '{username} eemaldatud',
  'trips.memberRemoveError': 'Eemaldamine ebaõnnestus',
  'trips.memberAdded': '{username} lisatud',
  'trips.memberAddError': 'Lisamine ebaõnnestus',
  'trips.reminder': 'Meeldetuletus',
  'trips.reminderNone': 'Puudub',
  'trips.reminderDays': '{count} päeva',
  'trips.reminderDays.one': '{count} päev',
  'trips.reminderCustom': 'Kohandatud',
  'trips.reminderDaysBefore': 'päeva enne väljumist',
  'trips.reminderDaysBefore.one': 'päev enne väljumist',
  'trips.reminderDisabledHint':
    'Reisimeeldetuletused on keelatud. Luba need jaotises Haldus > Teavitused > Reisi meeldetuletused.',
  'trips.routeExcludedByDefault': 'Jäta kohad vaikimisi marsruudist välja',
  'trips.routeExcludedByDefaultHint':
    'Nüüdsest algab päevale lisatud koht marsruudist väljas; kasuta valikut Lisa tagasi marsruuti kohtade jaoks, kust sõit läbi läheb. Juba planeeritud kohad säilitavad oma seade.',
};
export default trips;
