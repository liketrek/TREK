import type { TranslationStrings } from '../types';

const trips: TranslationStrings = {
  'trips.memberRemoved': '{username} удалён',
  'trips.memberRemoveError': 'Не удалось удалить',
  'trips.memberAdded': '{username} добавлен',
  'trips.memberAddError': 'Не удалось добавить',
  'trips.reminder': 'Напоминание',
  'trips.reminderNone': 'Нет',
  'trips.reminderDay': 'день',
  'trips.reminderDays': 'дней',
  'trips.reminderCustom': 'Другое',
  'trips.reminderDaysBefore': 'дней до отъезда',
  'trips.reminderDisabledHint':
    'Напоминания о поездках отключены. Включите их в Админ > Уведомления > Напоминания о поездках.',
  'trips.routeExcludedByDefault': 'По умолчанию исключать места из маршрута',
  'trips.routeExcludedByDefaultHint':
    'Теперь место, добавленное в день, сразу оказывается вне маршрута; для мест, через которые проходит поездка, выберите «Вернуть в маршрут». Уже запланированные места сохраняют свою настройку.',
};
export default trips;
