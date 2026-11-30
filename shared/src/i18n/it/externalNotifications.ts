import type { NotificationLocale } from '../externalNotifications/types';
import { pluralForm } from '../plural';

const it: NotificationLocale = {
  email: {
    footer: 'Hai ricevuto questa email perché hai le notifiche abilitate in TREK.',
    manage: 'Gestisci le preferenze nelle impostazioni',
    madeWith: 'Made with',
    openTrek: 'Apri TREK',
  },
  events: {
    trip_invite: (p) => ({
      title: `Invito a "${p.trip}"`,
      body: `${p.actor} ha invitato ${p.invitee || 'un membro'} al viaggio "${p.trip}".`,
    }),
    booking_change: (p) => ({
      title: `Nuova prenotazione: ${p.booking}`,
      body: `${p.actor} ha aggiunto una prenotazione "${p.booking}" (${p.type}) a "${p.trip}".`,
    }),
    flight_departed: (p) => ({
      title: `${p.flight} è decollato`,
      body: `${p.flight} da ${p.from} a ${p.to} è in volo.`,
    }),
    flight_delayed: (p) => ({
      title: `${p.flight} è in ritardo`,
      body: `${p.flight} da ${p.from} a ${p.to} ha circa ${p.delay} minuti di ritardo.`,
    }),
    flight_landed: (p) => ({
      title: `${p.flight} è atterrato`,
      body: `${p.flight} da ${p.from} è atterrato a ${p.to}.`,
    }),
    trip_reminder: (p) => ({
      title: `Promemoria viaggio: ${p.trip}`,
      body: `Il tuo viaggio "${p.trip}" si avvicina!`,
    }),
    todo_due: (p) => ({
      title: `Attività in scadenza: ${p.todo}`,
      body: `"${p.todo}" in "${p.trip}" scade il ${p.due}.`,
    }),
    vacay_invite: (p) => ({
      title: 'Invito Vacay Fusion',
      body: `${p.actor} ti ha invitato a fondere i piani vacanza. Apri TREK per accettare o rifiutare.`,
    }),
    vacay_share: (p) => ({
      title: 'Calendario Vacay condiviso',
      body: `${p.actor} ha condiviso con te il suo calendario ferie. Apri TREK per vederlo.`,
    }),
    collection_invite: (p) => ({
      title: 'Invito a una raccolta',
      body: `${p.actor} ti ha invitato a condividere una raccolta. Apri TREK per accettare o rifiutare.`,
    }),
    journey_invite: (p) => ({
      title: `Invito a un diario di viaggio: "${p.journey}"`,
      body: `${p.actor} ti ha aggiunto al diario di viaggio "${p.journey}". Apri TREK per leggerlo.`,
    }),
    journey_comment: (p) => ({
      title: `Nuovo commento in "${p.journey}"`,
      body: `${p.actor} ha commentato "${p.entry}" nel diario di viaggio "${p.journey}".`,
    }),
    journey_entry_published: (p) => ({
      title: `Novità in "${p.journey}"`,
      body: `C’è qualcosa di nuovo da leggere nel diario di viaggio "${p.journey}".`,
    }),
    photos_shared: (p) => ({
      title: pluralForm(p.count, 'it', { one: `${p.count} foto condivisa`, other: `${p.count} foto condivise` }),
      body: `${p.actor} ha condiviso ${p.count} foto in "${p.trip}".`,
    }),
    collab_message: (p) => ({
      title: `Nuovo messaggio in "${p.trip}"`,
      body: `${p.actor}: ${p.preview}`,
    }),
    packing_tagged: (p) => ({
      title: `Bagagli: ${p.category}`,
      body: `${p.actor} ti ha assegnato alla categoria "${p.category}" in "${p.trip}".`,
    }),
    version_available: (p) => ({
      title: 'Nuova versione TREK disponibile',
      body: `TREK ${p.version} è ora disponibile. Visita il pannello di amministrazione per aggiornare.`,
    }),
    replica_failure: (p) => ({
      title: "Errore di replica dell'archiviazione",
      body:
        `Scrittura sulla replica non riuscita su '${p.backend}': ${p.op} di ${p.key} — ${p.error}.` +
        (p.suppressed !== '0'
          ? pluralForm(p.suppressed, 'it', {
              one: " Dall'ultima notifica è stato soppresso un altro errore.",
              other: ` Dall'ultima notifica sono stati soppressi altri ${p.suppressed} errori.`,
            })
          : ''),
    }),
    paddle_region_requested: (p) => ({
      title: 'Regione canoa richiesta',
      body: `${p.actor} sta pianificando un giro in canoa in ${p.region}. Carica o rifiuta i suoi dati sull'acqua nell'area amministrazione, sotto Componenti.`,
    }),
    synology_session_cleared: () => ({
      title: 'Sessione Synology rimossa',
      body: 'Il tuo account o URL Synology è cambiato. Sei stato disconnesso da Synology Photos.',
    }),
    wanderer_source_hint: (p) => ({
      title: `Sentiero wanderer: ${p.tour}`,
      body:
        p.state === 'changed'
          ? `«${p.tour}» in «${p.trip}» è stato modificato in wanderer. Apri il percorso e controlla la sua fonte per vedere tutte le modifiche. Nel viaggio non cambia nulla da solo.`
          : p.state === 'unverifiable'
            ? `«${p.tour}» in «${p.trip}» non si può più controllare in wanderer. Il percorso nel tuo viaggio resta com'è.`
            : `«${p.tour}» in «${p.trip}» potrebbe essere cambiato in wanderer. Apri il percorso e controlla la sua fonte per saperlo. Nel viaggio non cambia nulla da solo.`,
    }),
    mail_booking_added: (p) => ({
      title: `Aggiunta da un’email: ${p.booking}`,
      body:
        p.role === 'traveller'
          ? `${p.actor} ha aggiunto «${p.booking}» a «${p.trip}» da un’email inoltrata.`
          : `«${p.booking}» dalla tua email inoltrata è stata aggiunta a «${p.trip}». Puoi annullarla in TREK per 7 giorni.`,
    }),
    mail_booking_pending: (p) => ({
      title: 'Prenotazioni inoltrate da controllare',
      body: `Prenotazioni inoltrate in attesa in TREK: ${p.count}. Ognuna indica perché non è stata aggiunta da sola.`,
    }),
    mail_ingest_paused: () => ({
      title: 'Importazione email in pausa',
      body: 'Per ora TREK non accetta le email di prenotazione inoltrate, quindi aspetta prima di inoltrarle. I tuoi indirizzi restano e funzioneranno di nuovo quando l’importazione tornerà, e le prenotazioni già aggiunte restano nei tuoi viaggi.',
    }),
    plugin_notification: (p) => ({ title: p.title ?? '', body: p.body ?? '' }),
  },
  passwordReset: {
    subject: 'Reimposta la tua password',
    greeting: 'Ciao',
    body: 'Abbiamo ricevuto una richiesta di reimpostazione della password per il tuo account TREK. Clicca il pulsante qui sotto per impostare una nuova password.',
    ctaIntro: 'Reimposta password',
    expiry: 'Questo link scade tra 60 minuti.',
    ignore: 'Se non hai richiesto questa operazione, ignora questa email — la tua password non cambierà.',
  },
  journeySubscription: {
    confirmSubject: 'Conferma l’iscrizione a "{journey}"',
    confirmBody:
      'Hai chiesto di ricevere un’email quando c’è qualcosa di nuovo nel diario di viaggio "{journey}". Conferma il tuo indirizzo per iniziare. Se non sei stato tu, ignora questa email e non riceverai altro.',
    confirmCta: 'Conferma iscrizione',
    digestSubject: 'Novità in "{journey}"',
    digestIntro: 'C’è qualcosa di nuovo da leggere in "{journey}":',
    digestCta: 'Leggi il diario',
    footer: 'Ricevi questa email perché segui questo diario di viaggio.',
    unsubscribe: 'Annulla iscrizione',
  },
};

export default it;
