import type { TranslationStrings } from '../types';

const trips: TranslationStrings = {
  'trips.reminder': 'Erinnerung',
  'trips.reminderNone': 'Keine',
  'trips.reminderDays': '{count} Tage',
  'trips.reminderDays.one': '{count} Tag',
  'trips.reminderCustom': 'Benutzerdefiniert',
  'trips.memberRemoved': '{username} entfernt',
  'trips.memberRemoveError': 'Entfernen fehlgeschlagen',
  'trips.memberAdded': '{username} hinzugefügt',
  'trips.memberAddError': 'Hinzufügen fehlgeschlagen',
  'trips.reminderDaysBefore': 'Tage vor Abreise',
  'trips.reminderDaysBefore.one': 'Tag vor Abreise',
  'trips.reminderDisabledHint':
    'Reiseerinnerungen sind deaktiviert. Aktivieren Sie sie unter Admin > Benachrichtigungen > Reiseerinnerungen.',
  'trips.routeExcludedByDefault': 'Orte standardmäßig aus der Route nehmen',
  'trips.routeExcludedByDefaultHint':
    'Ein Ort, der ab jetzt einem Tag hinzugefügt wird, ist zunächst nicht auf der Route; nimm die Orte, die du anfährst, mit „Wieder in die Route aufnehmen“ auf. Bereits geplante Orte behalten ihre Einstellung.',
};
export default trips;
