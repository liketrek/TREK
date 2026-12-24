import type { TranslationStrings } from '../types';

const trips: TranslationStrings = {
  'trips.memberRemoved': '{username} تمت إزالته',
  'trips.memberRemoveError': 'فشل في الإزالة',
  'trips.memberAdded': '{username} تمت إضافته',
  'trips.memberAddError': 'فشل في الإضافة',
  'trips.reminder': 'تذكير',
  'trips.reminderNone': 'بدون',
  'trips.reminderDays': '{count} يوم',
  'trips.reminderDays.zero': '{count} يوم',
  'trips.reminderDays.one': 'يوم واحد',
  'trips.reminderDays.two': 'يومان',
  'trips.reminderDays.few': '{count} أيام',
  'trips.reminderDays.many': '{count} يومًا',
  'trips.reminderCustom': 'مخصص',
  'trips.reminderDaysBefore': 'يوم قبل المغادرة',
  'trips.reminderDaysBefore.zero': 'أيام قبل المغادرة',
  'trips.reminderDaysBefore.one': 'يوم قبل المغادرة',
  'trips.reminderDaysBefore.two': 'يومان قبل المغادرة',
  'trips.reminderDaysBefore.few': 'أيام قبل المغادرة',
  'trips.reminderDaysBefore.many': 'يومًا قبل المغادرة',
  'trips.reminderDisabledHint': 'تذكيرات الرحلة معطلة. قم بتفعيلها من الإدارة > الإشعارات > تذكيرات الرحلات.',
  'trips.routeExcludedByDefault': 'استبعاد الأماكن من المسار افتراضيًا',
  'trips.routeExcludedByDefaultHint':
    'من الآن فصاعدًا يبدأ كل مكان يُضاف إلى يوم خارج المسار؛ استخدم «إعادة إلى المسار» للأماكن التي تمر بها الرحلة. الأماكن المخطط لها سابقًا تحتفظ بإعدادها.',
};
export default trips;
