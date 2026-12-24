import type { TranslationStrings } from '../types';

const trips: TranslationStrings = {
  'trips.memberRemoved': '{username} çıxarıldı',
  'trips.memberRemoveError': 'Üzvü çıxarmaq mümkün olmadı',
  'trips.memberAdded': '{username} əlavə edildi',
  'trips.memberAddError': 'Üzvü əlavə etmək mümkün olmadı',
  'trips.reminder': 'Xatırlatma',
  'trips.reminderNone': 'Heç biri',
  'trips.reminderDays': '{count} gün',
  'trips.reminderDays.one': '{count} gün',
  'trips.reminderCustom': 'Fərdi',
  'trips.reminderDaysBefore': 'gün əvvəl xatırlat',
  'trips.reminderDaysBefore.one': 'gün əvvəl xatırlat',
  'trips.reminderDisabledHint':
    'Səyahət xatırlatmaları deaktiv edilib. Onları Admin > Bildirişlər > Səyahət xatırlatmaları bölməsində aktivləşdirin.',
  'trips.routeExcludedByDefault': 'Yerləri standart olaraq marşruta daxil etmə',
  'trips.routeExcludedByDefaultHint':
    'Bundan sonra günə əlavə edilən hər yer marşrutdan kənar başlayır; sürüşün keçdiyi yerlər üçün «Yenidən marşruta əlavə et» seçin. Artıq planlaşdırılmış yerlər öz ayarını saxlayır.',
};
export default trips;
