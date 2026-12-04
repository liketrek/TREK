import type { TranslationStrings } from '../types';

const trips: TranslationStrings = {
  'trips.memberRemoved': '{username} eltávolítva',
  'trips.memberRemoveError': 'Eltávolítás sikertelen',
  'trips.memberAdded': '{username} hozzáadva',
  'trips.memberAddError': 'Hozzáadás sikertelen',
  'trips.reminder': 'Emlékeztető',
  'trips.reminderNone': 'Nincs',
  'trips.reminderDays': '{count} nap',
  'trips.reminderDays.one': '{count} nap',
  'trips.reminderCustom': 'Egyéni',
  'trips.reminderDaysBefore': 'nappal indulás előtt',
  'trips.reminderDaysBefore.one': 'nappal indulás előtt',
  'trips.reminderDisabledHint':
    'Az utazási emlékeztetők ki vannak kapcsolva. Kapcsold be az Admin > Értesítések > Utazási emlékeztetők menüben.',
  'trips.routeExcludedByDefault': 'Helyek alapértelmezett kihagyása az útvonalból',
  'trips.routeExcludedByDefaultHint':
    'Mostantól a naphoz adott hely az útvonalon kívül kezdődik; azoknál, amelyeken az út átvezet, használd a Visszavétel az útvonalba parancsot. A már megtervezett helyek megtartják a beállításukat.',
};
export default trips;
