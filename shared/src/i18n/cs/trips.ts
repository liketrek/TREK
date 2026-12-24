import type { TranslationStrings } from '../types';

const trips: TranslationStrings = {
  'trips.memberRemoved': '{username} odebrán',
  'trips.memberRemoveError': 'Odebrání se nezdařilo',
  'trips.memberAdded': '{username} přidán',
  'trips.memberAddError': 'Přidání se nezdařilo',
  'trips.reminder': 'Připomínka',
  'trips.reminderNone': 'Žádná',
  'trips.reminderDays': '{count} dní',
  'trips.reminderDays.one': '{count} den',
  'trips.reminderDays.few': '{count} dny',
  'trips.reminderCustom': 'Vlastní',
  'trips.reminderDaysBefore': 'dní před odjezdem',
  'trips.reminderDaysBefore.one': 'den před odjezdem',
  'trips.reminderDaysBefore.few': 'dny před odjezdem',
  'trips.reminderDisabledHint': 'Připomínky výletů jsou zakázány. Povolte je v Správa > Oznámení > Připomínky výletů.',
  'trips.routeExcludedByDefault': 'Ve výchozím stavu vynechávat místa z trasy',
  'trips.routeExcludedByDefaultHint':
    'Místo přidané ke dni od teď začíná mimo trasu; u míst, kudy jízda vede, použijte Vrátit do trasy. Již naplánovaná místa si ponechají své nastavení.',
};
export default trips;
