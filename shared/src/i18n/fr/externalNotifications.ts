import type { NotificationLocale } from '../externalNotifications/types';
import { pluralForm } from '../plural';

const fr: NotificationLocale = {
  email: {
    footer: 'Vous recevez cet e-mail car les notifications sont activées dans TREK.',
    manage: 'Gérer les préférences',
    madeWith: 'Made with',
    openTrek: 'Ouvrir TREK',
  },
  events: {
    trip_invite: (p) => ({
      title: `Invitation à "${p.trip}"`,
      body: `${p.actor} a invité ${p.invitee || 'un membre'} au voyage "${p.trip}".`,
    }),
    booking_change: (p) => ({
      title: `Nouvelle réservation : ${p.booking}`,
      body: `${p.actor} a ajouté une réservation "${p.booking}" (${p.type}) à "${p.trip}".`,
    }),
    flight_departed: (p) => ({
      title: `${p.flight} a décollé`,
      body: `${p.flight} de ${p.from} à ${p.to} est en vol.`,
    }),
    flight_delayed: (p) => ({
      title: `${p.flight} est en retard`,
      body: `${p.flight} de ${p.from} à ${p.to} a environ ${p.delay} minutes de retard.`,
    }),
    flight_landed: (p) => ({
      title: `${p.flight} a atterri`,
      body: `${p.flight} en provenance de ${p.from} a atterri à ${p.to}.`,
    }),
    trip_reminder: (p) => ({
      title: `Rappel de voyage : ${p.trip}`,
      body: `Votre voyage "${p.trip}" approche !`,
    }),
    todo_due: (p) => ({
      title: `Tâche à échéance : ${p.todo}`,
      body: `"${p.todo}" dans "${p.trip}" est due le ${p.due}.`,
    }),
    vacay_invite: (p) => ({
      title: 'Invitation Vacay Fusion',
      body: `${p.actor} vous invite à fusionner les plans de vacances. Ouvrez TREK pour accepter ou refuser.`,
    }),
    vacay_share: (p) => ({
      title: 'Calendrier Vacay partagé',
      body: `${p.actor} a partagé son calendrier de vacances avec vous. Ouvrez TREK pour le consulter.`,
    }),
    collection_invite: (p) => ({
      title: 'Invitation à une collection',
      body: `${p.actor} vous invite à partager une collection. Ouvrez TREK pour accepter ou refuser.`,
    }),
    journey_invite: (p) => ({
      title: `Invitation à un journal de voyage : "${p.journey}"`,
      body: `${p.actor} vous a ajouté au journal de voyage "${p.journey}". Ouvrez TREK pour le découvrir.`,
    }),
    journey_comment: (p) => ({
      title: `Nouveau commentaire dans "${p.journey}"`,
      body: `${p.actor} a commenté "${p.entry}" dans le journal de voyage "${p.journey}".`,
    }),
    journey_entry_published: (p) => ({
      title: `Du nouveau dans "${p.journey}"`,
      body: `Il y a du nouveau à lire dans le journal de voyage "${p.journey}".`,
    }),
    photos_shared: (p) => ({
      title: pluralForm(p.count, 'fr', { one: `${p.count} photo partagée`, other: `${p.count} photos partagées` }),
      body: pluralForm(p.count, 'fr', {
        one: `${p.actor} a partagé ${p.count} photo dans "${p.trip}".`,
        other: `${p.actor} a partagé ${p.count} photos dans "${p.trip}".`,
      }),
    }),
    collab_message: (p) => ({
      title: `Nouveau message dans "${p.trip}"`,
      body: `${p.actor} : ${p.preview}`,
    }),
    packing_tagged: (p) => ({
      title: `Bagages : ${p.category}`,
      body: `${p.actor} vous a assigné à la catégorie "${p.category}" dans "${p.trip}".`,
    }),
    version_available: (p) => ({
      title: 'Nouvelle version TREK disponible',
      body: `TREK ${p.version} est maintenant disponible. Rendez-vous dans le panneau d'administration pour mettre à jour.`,
    }),
    replica_failure: (p) => ({
      title: 'Échec de réplique de stockage',
      body:
        `Échec de l'écriture sur la réplique '${p.backend}' : ${p.op} de ${p.key} — ${p.error}.` +
        (p.suppressed !== '0'
          ? pluralForm(p.suppressed, 'fr', {
              one: ` ${p.suppressed} autre échec n'a pas été signalé depuis la dernière notification.`,
              other: ` ${p.suppressed} autres échecs n'ont pas été signalés depuis la dernière notification.`,
            })
          : ''),
    }),
    paddle_region_requested: (p) => ({
      title: 'Région de pagaie demandée',
      body: `${p.actor} planifie une sortie en canoë dans ${p.region}. Charge ou refuse ses données d'eau dans l'administration, sous Modules.`,
    }),
    synology_session_cleared: () => ({
      title: 'Session Synology effacée',
      body: 'Votre compte ou URL Synology a changé. Vous avez été déconnecté de Synology Photos.',
    }),
    wanderer_source_hint: (p) => ({
      title: `Sentier wanderer: ${p.tour}`,
      body:
        p.state === 'changed'
          ? `« ${p.tour} » dans « ${p.trip} » a été modifié dans wanderer. Ouvrez le parcours et vérifiez sa source pour voir tous les changements. Rien ne change de lui-même dans le voyage.`
          : p.state === 'unverifiable'
            ? `« ${p.tour} » dans « ${p.trip} » ne peut plus être vérifié dans wanderer. Le parcours de votre voyage reste tel quel.`
            : `« ${p.tour} » dans « ${p.trip} » a peut-être changé dans wanderer. Ouvrez le parcours et vérifiez sa source pour le savoir. Rien ne change de lui-même dans le voyage.`,
    }),
    mail_booking_added: (p) => ({
      title: `Ajouté depuis un e-mail : ${p.booking}`,
      body:
        p.role === 'traveller'
          ? `${p.actor} a ajouté « ${p.booking} » à « ${p.trip} » depuis un e-mail transféré.`
          : `« ${p.booking} » de votre e-mail transféré a été ajouté à « ${p.trip} ». Vous pouvez l’annuler dans TREK pendant 7 jours.`,
    }),
    mail_booking_pending: (p) => ({
      title: 'Réservations transférées à vérifier',
      body: `Réservations transférées en attente dans TREK : ${p.count}. Chacune indique pourquoi elle n’a pas été ajoutée automatiquement.`,
    }),
    mail_ingest_paused: () => ({
      title: 'Import des e-mails en pause',
      body: 'TREK n’accepte pas les e-mails de réservation transférés pour le moment, attendez donc avant d’en transférer. Vos adresses restent et fonctionneront de nouveau au retour de l’import, et les réservations déjà ajoutées restent dans vos voyages.',
    }),
    plugin_notification: (p) => ({ title: p.title ?? '', body: p.body ?? '' }),
  },
  passwordReset: {
    subject: 'Réinitialisez votre mot de passe',
    greeting: 'Bonjour',
    body: 'Nous avons reçu une demande de réinitialisation du mot de passe de votre compte TREK. Cliquez sur le bouton ci-dessous pour définir un nouveau mot de passe.',
    ctaIntro: 'Réinitialiser le mot de passe',
    expiry: 'Ce lien expire dans 60 minutes.',
    ignore: "Si vous n'êtes pas à l'origine de cette demande, ignorez cet e-mail — votre mot de passe ne changera pas.",
  },
  journeySubscription: {
    confirmSubject: 'Confirmez votre abonnement à "{journey}"',
    confirmBody:
      'Vous avez demandé à recevoir un e-mail quand il y a du nouveau dans le journal de voyage "{journey}". Confirmez votre adresse pour commencer. Si ce n\'était pas vous, ignorez cet e-mail et vous ne recevrez plus rien.',
    confirmCta: "Confirmer l'abonnement",
    digestSubject: 'Du nouveau dans "{journey}"',
    digestIntro: 'Il y a du nouveau à lire dans "{journey}" :',
    digestCta: 'Lire le journal',
    footer: 'Vous recevez cet e-mail parce que vous suivez ce journal de voyage.',
    unsubscribe: 'Se désabonner',
  },
};

export default fr;
