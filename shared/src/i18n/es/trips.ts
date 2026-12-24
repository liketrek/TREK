import type { TranslationStrings } from '../types';

const trips: TranslationStrings = {
  'trips.reminder': 'Recordatorio',
  'trips.reminderNone': 'Ninguno',
  'trips.reminderDays': '{count} días',
  'trips.reminderDays.one': '{count} día',
  'trips.reminderCustom': 'Personalizado',
  'trips.memberRemoved': '{username} eliminado',
  'trips.memberRemoveError': 'Error al eliminar',
  'trips.memberAdded': '{username} añadido',
  'trips.memberAddError': 'Error al añadir',
  'trips.reminderDaysBefore': 'días antes de la salida',
  'trips.reminderDaysBefore.one': 'día antes de la salida',
  'trips.reminderDisabledHint':
    'Los recordatorios de viaje están desactivados. Actívalos en Admin > Notificaciones > Recordatorios de viaje.',
  'trips.routeExcludedByDefault': 'Dejar los lugares fuera de la ruta por defecto',
  'trips.routeExcludedByDefaultHint':
    'A partir de ahora, un lugar añadido a un día empieza fuera de la ruta; usa Volver a añadir a la ruta en los lugares por los que pasa el trayecto. Los lugares ya planificados conservan su ajuste.',
};
export default trips;
