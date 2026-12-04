import type { TranslationStrings } from '../types';

const trips: TranslationStrings = {
  'trips.memberRemoved': '{username} kaldırıldı',
  'trips.memberRemoveError': 'Kaldırılamadı',
  'trips.memberAdded': '{username} eklendi',
  'trips.memberAddError': 'Eklenemedi',
  'trips.reminder': 'Hatırlatıcı',
  'trips.reminderNone': 'Yok',
  'trips.reminderDays': '{count} gün',
  'trips.reminderDays.one': '{count} gün',
  'trips.reminderCustom': 'Özel',
  'trips.reminderDaysBefore': 'hareketten önce gün',
  'trips.reminderDaysBefore.one': 'hareketten önce gün',
  'trips.reminderDisabledHint':
    'Seyahat hatırlatıcıları kapalı. Yönetici > Bildirimler > Seyahat Hatırlatıcıları bölümünden açın.',
  'trips.routeExcludedByDefault': 'Yerleri varsayılan olarak rotanın dışında bırak',
  'trips.routeExcludedByDefaultHint':
    'Bundan sonra bir güne eklenen yer rotanın dışında başlar; yolculuğun geçtiği yerler için Rotaya geri ekle’yi kullan. Önceden planlanmış yerler ayarlarını korur.',
};
export default trips;
