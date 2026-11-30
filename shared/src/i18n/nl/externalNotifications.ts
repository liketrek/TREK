import type { NotificationLocale } from '../externalNotifications/types';
import { pluralForm } from '../plural';

const nl: NotificationLocale = {
  email: {
    footer: 'Je ontvangt dit omdat je meldingen hebt ingeschakeld in TREK.',
    manage: 'Voorkeuren beheren',
    madeWith: 'Made with',
    openTrek: 'TREK openen',
  },
  events: {
    trip_invite: (p) => ({
      title: `Uitnodiging voor "${p.trip}"`,
      body: `${p.actor} heeft ${p.invitee || 'een lid'} uitgenodigd voor de reis "${p.trip}".`,
    }),
    booking_change: (p) => ({
      title: `Nieuwe boeking: ${p.booking}`,
      body: `${p.actor} heeft een boeking "${p.booking}" (${p.type}) toegevoegd aan "${p.trip}".`,
    }),
    flight_departed: (p) => ({
      title: `${p.flight} is vertrokken`,
      body: `${p.flight} van ${p.from} naar ${p.to} is in de lucht.`,
    }),
    flight_delayed: (p) => ({
      title: `${p.flight} heeft vertraging`,
      body: `${p.flight} van ${p.from} naar ${p.to} loopt ongeveer ${p.delay} minuten achter op schema.`,
    }),
    flight_landed: (p) => ({
      title: `${p.flight} is geland`,
      body: `${p.flight} uit ${p.from} is geland in ${p.to}.`,
    }),
    trip_reminder: (p) => ({
      title: `Reisherinnering: ${p.trip}`,
      body: `Je reis "${p.trip}" komt eraan!`,
    }),
    todo_due: (p) => ({
      title: `Taak verloopt: ${p.todo}`,
      body: `"${p.todo}" in "${p.trip}" verloopt op ${p.due}.`,
    }),
    vacay_invite: (p) => ({
      title: 'Vacay Fusion uitnodiging',
      body: `${p.actor} nodigt je uit om vakantieplannen te fuseren. Open TREK om te accepteren of af te wijzen.`,
    }),
    vacay_share: (p) => ({
      title: 'Vacay-kalender gedeeld',
      body: `${p.actor} heeft zijn/haar vakantiekalender met je gedeeld. Open TREK om deze te bekijken.`,
    }),
    collection_invite: (p) => ({
      title: 'Collectie-uitnodiging',
      body: `${p.actor} nodigt je uit om een collectie te delen. Open TREK om te accepteren of af te wijzen.`,
    }),
    journey_invite: (p) => ({
      title: `Uitnodiging voor reisverslag: "${p.journey}"`,
      body: `${p.actor} heeft je toegevoegd aan het reisverslag "${p.journey}". Open TREK om mee te lezen.`,
    }),
    journey_comment: (p) => ({
      title: `Nieuwe reactie in "${p.journey}"`,
      body: `${p.actor} reageerde op "${p.entry}" in het reisverslag "${p.journey}".`,
    }),
    journey_entry_published: (p) => ({
      title: `Nieuw in "${p.journey}"`,
      body: `Er is iets nieuws te lezen in het reisverslag "${p.journey}".`,
    }),
    photos_shared: (p) => ({
      title: pluralForm(p.count, 'nl', { one: `${p.count} foto gedeeld`, other: `${p.count} foto's gedeeld` }),
      body: pluralForm(p.count, 'nl', {
        one: `${p.actor} heeft ${p.count} foto gedeeld in "${p.trip}".`,
        other: `${p.actor} heeft ${p.count} foto's gedeeld in "${p.trip}".`,
      }),
    }),
    collab_message: (p) => ({
      title: `Nieuw bericht in "${p.trip}"`,
      body: `${p.actor}: ${p.preview}`,
    }),
    packing_tagged: (p) => ({
      title: `Paklijst: ${p.category}`,
      body: `${p.actor} heeft je toegewezen aan de categorie "${p.category}" in "${p.trip}".`,
    }),
    version_available: (p) => ({
      title: 'Nieuwe TREK-versie beschikbaar',
      body: `TREK ${p.version} is nu beschikbaar. Bezoek het beheerderspaneel om bij te werken.`,
    }),
    replica_failure: (p) => ({
      title: 'Opslagreplica mislukt',
      body:
        `Schrijven naar replica '${p.backend}' is mislukt: ${p.op} van ${p.key} — ${p.error}.` +
        (p.suppressed !== '0'
          ? pluralForm(p.suppressed, 'nl', {
              one: ` ${p.suppressed} extra fout is onderdrukt sinds de laatste melding.`,
              other: ` ${p.suppressed} extra fouten zijn onderdrukt sinds de laatste melding.`,
            })
          : ''),
    }),
    paddle_region_requested: (p) => ({
      title: 'Peddelregio aangevraagd',
      body: `${p.actor} plant een peddeltocht in ${p.region}. Laad of wijs de watergegevens af in het beheer onder Add-ons.`,
    }),
    synology_session_cleared: () => ({
      title: 'Synology-sessie gewist',
      body: 'Je Synology-account of URL is gewijzigd. Je bent uitgelogd bij Synology Photos.',
    }),
    wanderer_source_hint: (p) => ({
      title: `wanderer-trail: ${p.tour}`,
      body:
        p.state === 'changed'
          ? `‘${p.tour}’ in ‘${p.trip}’ is gewijzigd in wanderer. Open de tocht en controleer de bron om alle wijzigingen te zien. In de reis verandert niets vanzelf.`
          : p.state === 'unverifiable'
            ? `‘${p.tour}’ in ‘${p.trip}’ kan niet meer worden gecontroleerd in wanderer. De tocht in je reis blijft zoals hij is.`
            : `‘${p.tour}’ in ‘${p.trip}’ is mogelijk gewijzigd in wanderer. Open de tocht en controleer de bron om het te zien. In de reis verandert niets vanzelf.`,
    }),
    mail_booking_added: (p) => ({
      title: `Toegevoegd uit een mail: ${p.booking}`,
      body:
        p.role === 'traveller'
          ? `${p.actor} heeft "${p.booking}" uit een doorgestuurde mail aan "${p.trip}" toegevoegd.`
          : `"${p.booking}" uit je doorgestuurde mail is toegevoegd aan "${p.trip}". Je kunt dit 7 dagen lang in TREK ongedaan maken.`,
    }),
    mail_booking_pending: (p) => ({
      title: 'Doorgestuurde boekingen om te controleren',
      body: `In TREK wachten doorgestuurde boekingen op je: ${p.count}. Bij elke staat waarom hij niet vanzelf is toegevoegd.`,
    }),
    mail_ingest_paused: () => ({
      title: 'Mailimport gepauzeerd',
      body: 'TREK neemt doorgestuurde boekingsmails voorlopig niet aan, stuur er dus even geen door. Je adressen blijven en werken weer zodra de import terug is, en boekingen die al zijn toegevoegd blijven in je reizen.',
    }),
    plugin_notification: (p) => ({ title: p.title ?? '', body: p.body ?? '' }),
  },
  passwordReset: {
    subject: 'Reset je wachtwoord',
    greeting: 'Hallo',
    body: 'We hebben een verzoek ontvangen om het wachtwoord voor je TREK-account te resetten. Klik op de knop hieronder om een nieuw wachtwoord in te stellen.',
    ctaIntro: 'Wachtwoord resetten',
    expiry: 'Deze link verloopt over 60 minuten.',
    ignore: 'Als jij dit niet hebt aangevraagd, kun je deze e-mail negeren — je wachtwoord blijft ongewijzigd.',
  },
  journeySubscription: {
    confirmSubject: 'Bevestig je abonnement op "{journey}"',
    confirmBody:
      'Je wilde een e-mail krijgen als er iets nieuws verschijnt in het reisverslag "{journey}". Bevestig je adres om te beginnen. Was jij dit niet, negeer deze e-mail dan; er volgt niets meer.',
    confirmCta: 'Abonnement bevestigen',
    digestSubject: 'Nieuw in "{journey}"',
    digestIntro: 'Er is iets nieuws te lezen in "{journey}":',
    digestCta: 'Reisverslag lezen',
    footer: 'Je krijgt deze e-mail omdat je dit reisverslag volgt.',
    unsubscribe: 'Afmelden',
  },
};

export default nl;
