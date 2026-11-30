import type { NotificationLocale } from '../externalNotifications/types';
import { pluralForm } from '../plural';

const gr: NotificationLocale = {
  email: {
    footer: 'Λάβατε αυτό το μήνυμα επειδή έχετε ενεργοποιήσει τις ειδοποιήσεις στο TREK.',
    manage: 'Διαχείριση προτιμήσεων στις Ρυθμίσεις',
    madeWith: 'Δημιουργήθηκε με',
    openTrek: 'Άνοιγμα TREK',
  },
  events: {
    trip_invite: (p) => ({
      title: `Πρόσκληση ταξιδιού: "${p.trip}"`,
      body: `Ο/Η ${p.actor} προσκάλεσε ${p.invitee || 'ένα μέλος'} στο ταξίδι "${p.trip}".`,
    }),
    booking_change: (p) => ({
      title: `Νέα κράτηση: ${p.booking}`,
      body: `Ο/Η ${p.actor} πρόσθεσε μια νέα κράτηση "${p.booking}" (${p.type}) στο "${p.trip}".`,
    }),
    flight_departed: (p) => ({
      title: `Η πτήση ${p.flight} αναχώρησε`,
      body: `Η πτήση ${p.flight} από ${p.from} προς ${p.to} είναι στον αέρα.`,
    }),
    flight_delayed: (p) => ({
      title: `Η πτήση ${p.flight} έχει καθυστέρηση`,
      body: `Η πτήση ${p.flight} από ${p.from} προς ${p.to} έχει καθυστέρηση περίπου ${p.delay} λεπτών.`,
    }),
    flight_landed: (p) => ({
      title: `Η πτήση ${p.flight} προσγειώθηκε`,
      body: `Η πτήση ${p.flight} από ${p.from} προσγειώθηκε στο ${p.to}.`,
    }),
    trip_reminder: (p) => ({
      title: `Υπενθύμιση ταξιδιού: ${p.trip}`,
      body: `Το ταξίδι σας "${p.trip}" πλησιάζει!`,
    }),
    todo_due: (p) => ({
      title: `Εκκρεμότητα προς εκτέλεση: ${p.todo}`,
      body: `Η εκκρεμότητα "${p.todo}" στο "${p.trip}" λήγει στις ${p.due}.`,
    }),
    vacay_invite: (p) => ({
      title: 'Πρόσκληση συγχώνευσης διακοπών',
      body: `Ο/Η ${p.actor} σας προσκάλεσε να συγχωνεύσετε τα σχέδια διακοπών σας. Ανοίξτε το TREK για να αποδεχτείτε ή να απορρίψετε.`,
    }),
    vacay_share: (p) => ({
      title: 'Κοινοποίηση Ημερολογίου Vacay',
      body: `Ο/Η ${p.actor} κοινοποίησε το ημερολόγιο διακοπών του/της σε εσάς. Ανοίξτε το TREK για να το δείτε.`,
    }),
    collection_invite: (p) => ({
      title: 'Πρόσκληση σε συλλογή',
      body: `Ο/Η ${p.actor} σας προσκάλεσε να μοιραστείτε μια συλλογή. Ανοίξτε το TREK για να αποδεχτείτε ή να απορρίψετε.`,
    }),
    journey_invite: (p) => ({
      title: `Πρόσκληση σε ταξίδι: "${p.journey}"`,
      body: `Ο χρήστης ${p.actor} σας πρόσθεσε στο ταξίδι "${p.journey}". Ανοίξτε το TREK για να το δείτε.`,
    }),
    journey_comment: (p) => ({
      title: `Νέο σχόλιο στο "${p.journey}"`,
      body: `Ο χρήστης ${p.actor} σχολίασε το "${p.entry}" στο ταξίδι "${p.journey}".`,
    }),
    journey_entry_published: (p) => ({
      title: `Νέα στο "${p.journey}"`,
      body: `Υπάρχει κάτι νέο να διαβάσετε στο ταξίδι "${p.journey}".`,
    }),
    photos_shared: (p) => ({
      title: pluralForm(p.count, 'el', {
        one: `${p.count} φωτογραφία κοινοποιήθηκε`,
        other: `${p.count} φωτογραφίες κοινοποιήθηκαν`,
      }),
      body: pluralForm(p.count, 'el', {
        one: `Ο/Η ${p.actor} κοινοποίησε ${p.count} φωτογραφία στο "${p.trip}".`,
        other: `Ο/Η ${p.actor} κοινοποίησε ${p.count} φωτογραφίες στο "${p.trip}".`,
      }),
    }),
    collab_message: (p) => ({
      title: `Νέο μήνυμα στο "${p.trip}"`,
      body: `${p.actor}: ${p.preview}`,
    }),
    packing_tagged: (p) => ({
      title: `Λίστα συσκευασίας: ${p.category}`,
      body: `Ο/Η ${p.actor} σας ανέθεσε στην κατηγορία "${p.category}" της λίστας συσκευασίας στο "${p.trip}".`,
    }),
    version_available: (p) => ({
      title: 'Νέα έκδοση TREK διαθέσιμη',
      body: `Η έκδοση TREK ${p.version} είναι τώρα διαθέσιμη. Επισκεφθείτε τον πίνακα διαχείρισης για να ενημερώσετε.`,
    }),
    replica_failure: (p) => ({
      title: 'Αποτυχία αντιγράφου αποθήκευσης',
      body:
        `Η εγγραφή στο αντίγραφο '${p.backend}' απέτυχε: ${p.op} του ${p.key} — ${p.error}.` +
        (p.suppressed !== '0'
          ? pluralForm(p.suppressed, 'el', {
              one: ` ${p.suppressed} επιπλέον αποτυχία αποκρύφθηκε από την τελευταία ειδοποίηση και μετά.`,
              other: ` ${p.suppressed} επιπλέον αποτυχίες αποκρύφθηκαν από την τελευταία ειδοποίηση και μετά.`,
            })
          : ''),
    }),
    paddle_region_requested: (p) => ({
      title: 'Αίτημα περιοχής κανό',
      body: `${p.actor} σχεδιάζει διαδρομή κανό στην περιοχή ${p.region}. Φόρτωσε ή απόρριψε τα δεδομένα νερού στη διαχείριση, στα Πρόσθετα.`,
    }),
    synology_session_cleared: () => ({
      title: 'Η σύνδεση Synology τερματίστηκε',
      body: 'Ο λογαριασμός σας Synology ή το URL άλλαξε. Έχετε αποσυνδεθεί από το Synology Photos.',
    }),
    wanderer_source_hint: (p) => ({
      title: `Μονοπάτι wanderer: ${p.tour}`,
      body:
        p.state === 'changed'
          ? `«${p.tour}» στο «${p.trip}» άλλαξε στο wanderer. Άνοιξε τη διαδρομή και έλεγξε την πηγή της για να δεις όλες τις αλλαγές. Στο ταξίδι τίποτα δεν αλλάζει από μόνο του.`
          : p.state === 'unverifiable'
            ? `«${p.tour}» στο «${p.trip}» δεν ελέγχεται πια στο wanderer. Η διαδρομή στο ταξίδι σου μένει ως έχει.`
            : `«${p.tour}» στο «${p.trip}» ίσως άλλαξε στο wanderer. Άνοιξε τη διαδρομή και έλεγξε την πηγή της. Στο ταξίδι τίποτα δεν αλλάζει από μόνο του.`,
    }),
    mail_booking_added: (p) => ({
      title: `Προστέθηκε από email: ${p.booking}`,
      body:
        p.role === 'traveller'
          ? `Ο/Η ${p.actor} πρόσθεσε την κράτηση «${p.booking}» στο «${p.trip}» από προωθημένο email.`
          : `Η κράτηση «${p.booking}» από το προωθημένο email σας προστέθηκε στο «${p.trip}». Μπορείτε να την αναιρέσετε στο TREK για 7 ημέρες.`,
    }),
    mail_booking_pending: (p) => ({
      title: 'Προωθημένες κρατήσεις για έλεγχο',
      body: `Προωθημένες κρατήσεις σε αναμονή στο TREK: ${p.count}. Σε καθεμία αναφέρεται γιατί δεν προστέθηκε αυτόματα.`,
    }),
    mail_ingest_paused: () => ({
      title: 'Η εισαγωγή email σε παύση',
      body: 'Το TREK δεν δέχεται προς το παρόν προωθημένα email κρατήσεων, οπότε περίμενε πριν τα προωθήσεις. Οι διευθύνσεις σου μένουν και θα λειτουργήσουν ξανά όταν επιστρέψει η εισαγωγή, και οι κρατήσεις που έχουν ήδη προστεθεί μένουν στα ταξίδια σου.',
    }),
    plugin_notification: (p) => ({ title: p.title ?? '', body: p.body ?? '' }),
  },
  passwordReset: {
    subject: 'Επαναφορά κωδικού πρόσβασης',
    greeting: 'Γεια σας',
    body: 'Λάβαμε ένα αίτημα επαναφοράς του κωδικού πρόσβασης για τον λογαριασμό σας στο TREK. Κάντε κλικ στο παρακάτω κουμπί για να ορίσετε νέο κωδικό πρόσβασης.',
    ctaIntro: 'Επαναφορά κωδικού',
    expiry: 'Αυτός ο σύνδεσμος λήγει σε 60 λεπτά.',
    ignore: 'Εάν δεν ζητήσατε αυτή την αλλαγή, μπορείτε να αγνοήσετε αυτό το μήνυμα — ο κωδικός σας δεν θα αλλάξει.',
  },
  journeySubscription: {
    confirmSubject: 'Επιβεβαιώστε τη συνδρομή σας στο "{journey}"',
    confirmBody:
      'Ζητήσατε να λαμβάνετε email όταν εμφανίζεται κάτι νέο στο ταξίδι "{journey}". Επιβεβαιώστε τη διεύθυνσή σας για να ξεκινήσετε. Αν δεν ήσασταν εσείς, αγνοήστε αυτό το email και δεν θα σταλεί τίποτα άλλο.',
    confirmCta: 'Επιβεβαίωση συνδρομής',
    digestSubject: 'Νέα στο "{journey}"',
    digestIntro: 'Υπάρχει κάτι νέο να διαβάσετε στο "{journey}":',
    digestCta: 'Διαβάστε το ταξίδι',
    footer: 'Λαμβάνετε αυτό το email επειδή ακολουθείτε αυτό το ταξίδι.',
    unsubscribe: 'Διαγραφή συνδρομής',
  },
};

export default gr;
