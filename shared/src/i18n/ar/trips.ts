import type { TranslationStrings } from '../types';

const trips: TranslationStrings = {
  'trips.memberRemoved': '{username} تمت إزالته',
  'trips.memberRemoveError': 'فشل في الإزالة',
  'trips.memberAdded': '{username} تمت إضافته',
  'trips.memberAddError': 'فشل في الإضافة',
  'trips.reminder': 'تذكير',
  'trips.reminderNone': 'بدون',
  'trips.reminderDay': 'يوم',
  'trips.reminderDays': 'أيام',
  'trips.reminderCustom': 'مخصص',
  'trips.reminderDaysBefore': 'أيام قبل المغادرة',
  'trips.reminderDisabledHint': 'تذكيرات الرحلة معطلة. قم بتفعيلها من الإدارة > الإشعارات > تذكيرات الرحلات.',
  'trips.routeExcludedByDefault': 'استبعاد الأماكن من المسار افتراضيًا',
  'trips.routeExcludedByDefaultHint':
    'من الآن فصاعدًا يبدأ كل مكان يُضاف إلى يوم خارج المسار؛ استخدم «إعادة إلى المسار» للأماكن التي تمر بها الرحلة. الأماكن المخطط لها سابقًا تحتفظ بإعدادها.',
};
export default trips;
