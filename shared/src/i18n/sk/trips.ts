import type { TranslationStrings } from '../types';

const trips: TranslationStrings = {
  'trips.memberRemoved': '{username} odobraný',
  'trips.memberRemoveError': 'Odobranie zlyhalo',
  'trips.memberAdded': '{username} pridaný',
  'trips.memberAddError': 'Pridanie zlyhalo',
  'trips.reminder': 'Pripomienka',
  'trips.reminderNone': 'Žiadna',
  'trips.reminderDays': '{count} dní',
  'trips.reminderDays.one': '{count} deň',
  'trips.reminderDays.few': '{count} dni',
  'trips.reminderCustom': 'Vlastná',
  'trips.reminderDaysBefore': 'dní pred odchodom',
  'trips.reminderDaysBefore.one': 'deň pred odchodom',
  'trips.reminderDaysBefore.few': 'dni pred odchodom',
  'trips.reminderDisabledHint':
    'Pripomienky výletov sú vypnuté. Zapnite ich v Administrácia > Oznámenia > Pripomienky ciest.',
  'trips.routeExcludedByDefault': 'Predvolene vynechávať miesta z trasy',
  'trips.routeExcludedByDefaultHint':
    'Miesto pridané ku dňu odteraz začína mimo trasy; pri miestach, cez ktoré jazda vedie, použite Vrátiť do trasy. Už naplánované miesta si ponechajú svoje nastavenie.',
};
export default trips;
