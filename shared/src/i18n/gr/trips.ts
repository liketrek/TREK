import type { TranslationStrings } from '../types';

const trips: TranslationStrings = {
  'trips.memberRemoved': '{username} διαγράφηκε',
  'trips.memberRemoveError': 'Αποτυχία διαγραφής',
  'trips.memberAdded': '{username} προστέθηκε',
  'trips.memberAddError': 'Αποτυχία προσθήκης',
  'trips.reminder': 'Ειδοποίηση',
  'trips.reminderNone': 'Κανένα',
  'trips.reminderDays': '{count} ημέρες',
  'trips.reminderDays.one': '{count} ημέρα',
  'trips.reminderCustom': 'Προσαρμοσμένη',
  'trips.reminderDaysBefore': 'ημέρες πριν από την αναχώση',
  'trips.reminderDaysBefore.one': 'ημέρα πριν από την αναχώση',
  'trips.reminderDisabledHint':
    'Η ειδοποίηση για τις υπενθυμήσεις είναι απενεργοποιημένη. Ενεργοποιήστε την στο Διαχείριση > Ειδοποιήσεις > Υπενθυμίσεις Ταξιδιού.',
  'trips.routeExcludedByDefault': 'Εξαίρεση των τοποθεσιών από τη διαδρομή από προεπιλογή',
  'trips.routeExcludedByDefaultHint':
    'Από τώρα και στο εξής, μια τοποθεσία που προστίθεται σε μια ημέρα ξεκινά εκτός διαδρομής· χρησιμοποιήστε την «Επαναφορά στη διαδρομή» για όσες περνά η διαδρομή. Οι τοποθεσίες που έχουν ήδη προγραμματιστεί κρατούν τη ρύθμισή τους.',
};
export default trips;
