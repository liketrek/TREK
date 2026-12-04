import type { TranslationStrings } from '../types';

const trips: TranslationStrings = {
  'trips.reminder': 'Recordatori',
  'trips.reminderNone': 'Cap',
  'trips.reminderDays': '{count} dies',
  'trips.reminderDays.one': '{count} dia',
  'trips.reminderCustom': 'Personalitzat',
  'trips.memberRemoved': '{username} eliminat',
  'trips.memberRemoveError': 'Error en eliminar',
  'trips.memberAdded': '{username} afegit',
  'trips.memberAddError': 'Error en afegir',
  'trips.reminderDaysBefore': 'dies abans de la sortida',
  'trips.reminderDaysBefore.one': 'dia abans de la sortida',
  'trips.reminderDisabledHint':
    "Els recordatoris de viatge estan desactivats. Activa'ls a Admin > Notificacions > Recordatoris de viatge.",
  'trips.routeExcludedByDefault': 'Deixa els llocs fora de la ruta per defecte',
  'trips.routeExcludedByDefaultHint':
    'A partir d’ara, un lloc afegit a un dia comença fora de la ruta; fes servir Torna a afegir a la ruta per als llocs per on passa el trajecte. Els llocs ja planificats conserven el seu ajust.',
};
export default trips;
