import type { TranslationStrings } from '../types';

const trips: TranslationStrings = {
  'trips.memberRemoved': '{username} usunięty',
  'trips.memberRemoveError': 'Nie udało się usunąć',
  'trips.memberAdded': '{username} dodany',
  'trips.memberAddError': 'Nie udało się dodać',
  'trips.reminder': 'Przypomnienie',
  'trips.reminderNone': 'Brak',
  'trips.reminderDay': 'dzień',
  'trips.reminderDays': 'dni',
  'trips.reminderCustom': 'Niestandardowe',
  'trips.reminderDaysBefore': 'dni przed wyjazdem',
  'trips.reminderDisabledHint':
    'Przypomnienia o podróżach są wyłączone. Włącz je w Administracja > Powiadomienia > Przypomnienia o podróżach.',
  'trips.routeExcludedByDefault': 'Domyślnie pomijaj miejsca w trasie',
  'trips.routeExcludedByDefaultHint':
    'Od teraz miejsce dodane do dnia zaczyna poza trasą; użyj Przywróć do trasy dla miejsc, przez które prowadzi przejazd. Już zaplanowane miejsca zachowują swoje ustawienie.',
};
export default trips;
