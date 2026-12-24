import type { TranslationStrings } from '../types';

const trips: TranslationStrings = {
  'trips.memberRemoved': '{username} удалён',
  'trips.memberRemoveError': 'Не удалось удалить',
  'trips.memberAdded': '{username} добавлен',
  'trips.memberAddError': 'Не удалось добавить',
  'trips.reminder': 'Напоминание',
  'trips.reminderNone': 'Нет',
  'trips.reminderDays': '{count} дня',
  'trips.reminderDays.one': '{count} день',
  'trips.reminderDays.few': '{count} дня',
  'trips.reminderDays.many': '{count} дней',
  'trips.reminderCustom': 'Другое',
  'trips.reminderDaysBefore': 'дня до отъезда',
  'trips.reminderDaysBefore.one': 'день до отъезда',
  'trips.reminderDaysBefore.few': 'дня до отъезда',
  'trips.reminderDaysBefore.many': 'дней до отъезда',
  'trips.reminderDisabledHint':
    'Напоминания о поездках отключены. Включите их в Админ > Уведомления > Напоминания о поездках.',
  'trips.routeExcludedByDefault': 'По умолчанию исключать места из маршрута',
  'trips.routeExcludedByDefaultHint':
    'Теперь место, добавленное в день, сразу оказывается вне маршрута; для мест, через которые проходит поездка, выберите «Вернуть в маршрут». Уже запланированные места сохраняют свою настройку.',
};
export default trips;
