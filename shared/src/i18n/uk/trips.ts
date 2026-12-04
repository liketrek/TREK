import type { TranslationStrings } from '../types';

const trips: TranslationStrings = {
  'trips.memberRemoved': '{username} видалений',
  'trips.memberRemoveError': 'Не вдалося видалити',
  'trips.memberAdded': '{username} доданий',
  'trips.memberAddError': 'Не вдалося додати',
  'trips.reminder': 'Нагадування',
  'trips.reminderNone': 'Немає',
  'trips.reminderDay': 'день',
  'trips.reminderDays': 'днів',
  'trips.reminderCustom': 'Інше',
  'trips.reminderDaysBefore': "днів до від'їзду",
  'trips.reminderDisabledHint':
    'Нагадування про поїздки вимкнено. Увімкніть їх в Адмін > Сповіщення > Нагадування про поїздки.',
  'trips.routeExcludedByDefault': 'Типово не включати місця в маршрут',
  'trips.routeExcludedByDefaultHint':
    'Відтепер місце, додане до дня, спершу поза маршрутом; для місць, через які пролягає поїздка, оберіть «Повернути в маршрут». Уже заплановані місця зберігають своє налаштування.',
};
export default trips;
