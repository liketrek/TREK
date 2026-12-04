import type { TranslationStrings } from '../types';

const trips: TranslationStrings = {
  'trips.memberRemoved': '{username} dihapus',
  'trips.memberRemoveError': 'Gagal menghapus',
  'trips.memberAdded': '{username} ditambahkan',
  'trips.memberAddError': 'Gagal menambahkan',
  'trips.reminder': 'Pengingat',
  'trips.reminderNone': 'Tidak ada',
  'trips.reminderDay': 'hari',
  'trips.reminderDays': 'hari',
  'trips.reminderCustom': 'Kustom',
  'trips.reminderDaysBefore': 'hari sebelum keberangkatan',
  'trips.reminderDisabledHint':
    'Pengingat perjalanan dinonaktifkan. Aktifkan di Admin > Notifikasi > Pengingat Perjalanan.',
  'trips.routeExcludedByDefault': 'Keluarkan tempat dari rute secara default',
  'trips.routeExcludedByDefaultHint':
    'Mulai sekarang, tempat yang ditambahkan ke suatu hari dimulai di luar rute; gunakan Masukkan kembali ke rute untuk tempat yang dilewati perjalanan. Tempat yang sudah direncanakan mempertahankan pengaturannya.',
};
export default trips;
