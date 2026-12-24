import type { TranslationStrings } from '../types';

const trips: TranslationStrings = {
  'trips.memberRemoved': '{username} rimosso',
  'trips.memberRemoveError': 'Rimozione non riuscita',
  'trips.memberAdded': '{username} aggiunto',
  'trips.memberAddError': 'Aggiunta non riuscita',
  'trips.reminder': 'Promemoria',
  'trips.reminderNone': 'Nessuno',
  'trips.reminderDays': '{count} giorni',
  'trips.reminderDays.one': '{count} giorno',
  'trips.reminderCustom': 'Personalizzato',
  'trips.reminderDaysBefore': 'giorni prima della partenza',
  'trips.reminderDaysBefore.one': 'giorno prima della partenza',
  'trips.reminderDisabledHint':
    'I promemoria dei viaggi sono disabilitati. Abilitali in Admin > Notifiche > Promemoria viaggio.',
  'trips.routeExcludedByDefault': 'Escludi i luoghi dal percorso per impostazione predefinita',
  'trips.routeExcludedByDefaultHint':
    'D’ora in poi un luogo aggiunto a un giorno parte fuori percorso; usa Riaggiungi al percorso per quelli da cui passa il tragitto. I luoghi già pianificati mantengono la loro impostazione.',
};
export default trips;
