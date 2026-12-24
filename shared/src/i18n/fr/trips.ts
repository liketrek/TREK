import type { TranslationStrings } from '../types';

const trips: TranslationStrings = {
  'trips.memberRemoved': '{username} supprimé',
  'trips.memberRemoveError': 'Échec de la suppression',
  'trips.memberAdded': '{username} ajouté',
  'trips.memberAddError': "Échec de l'ajout",
  'trips.reminder': 'Rappel',
  'trips.reminderNone': 'Aucun',
  'trips.reminderDays': '{count} jours',
  'trips.reminderDays.one': '{count} jour',
  'trips.reminderCustom': 'Personnalisé',
  'trips.reminderDaysBefore': 'jours avant le départ',
  'trips.reminderDaysBefore.one': 'jour avant le départ',
  'trips.reminderDisabledHint':
    'Les rappels de voyage sont désactivés. Activez-les dans Admin > Notifications > Rappels de voyage.',
};
export default trips;
