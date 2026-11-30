import type { NotificationLocale } from '../externalNotifications/types';
import { pluralForm } from '../plural';

const en: NotificationLocale = {
  email: {
    footer: 'Du har fått detta eftersom du har aktiverat aviseringar i TREK.',
    manage: 'Hantera egenskaper under Inställningar',
    madeWith: 'Gjorde med',
    openTrek: 'Öppna TREK',
  },
  events: {
    trip_invite: (p) => ({
      title: `Reseinbjudan: "${p.trip}"`,
      body: `${p.actor} bjöd in ${p.invitee || 'en medlem'} till resan "${p.trip}".`,
    }),
    booking_change: (p) => ({
      title: `Ny bokning: ${p.booking}`,
      body: `${p.actor} la till en ny ${p.type} "${p.booking}" till "${p.trip}".`,
    }),
    flight_departed: (p) => ({
      title: `${p.flight} har lyft`,
      body: `${p.flight} från ${p.from} till ${p.to} är i luften.`,
    }),
    flight_delayed: (p) => ({
      title: `${p.flight} är försenat`,
      body: `${p.flight} från ${p.from} till ${p.to} ligger cirka ${p.delay} minuter efter tidtabellen.`,
    }),
    flight_landed: (p) => ({
      title: `${p.flight} har landat`,
      body: `${p.flight} från ${p.from} har landat i ${p.to}.`,
    }),
    trip_reminder: (p) => ({
      title: `Resepåminnelse: ${p.trip}`,
      body: `Din resa "${p.trip}" kommer snart!`,
    }),
    todo_due: (p) => ({
      title: `Uppgift förfaller: ${p.todo}`,
      body: `"${p.todo}" i "${p.trip}" förfaller den ${p.due}.`,
    }),
    vacay_invite: (p) => ({
      title: 'Vacay sammanslagnings inbjudan',
      body: `${p.actor} bjöd in dig att slå samman semesterplaner. Öppna TREK för att acceptera eller avvisa.`,
    }),
    vacay_share: (p) => ({
      title: 'Vacay kalender delad',
      body: `${p.actor} delade sin semesterkalender med dig. Öppna TREK för att se den.`,
    }),
    collection_invite: (p) => ({
      title: 'Inbjudan till samling',
      body: `${p.actor} bjöd in dig att dela en samling. Öppna TREK för att acceptera eller avvisa.`,
    }),
    journey_invite: (p) => ({
      title: `Journey-inbjudan: "${p.journey}"`,
      body: `${p.actor} har lagt till dig i Journey "${p.journey}". Öppna TREK för att läsa.`,
    }),
    journey_comment: (p) => ({
      title: `Ny kommentar i "${p.journey}"`,
      body: `${p.actor} kommenterade "${p.entry}" i resedagboken "${p.journey}".`,
    }),
    journey_entry_published: (p) => ({
      title: `Nytt i "${p.journey}"`,
      body: `Det finns något nytt att läsa i resedagboken "${p.journey}".`,
    }),
    photos_shared: (p) => ({
      title: pluralForm(p.count, 'sv', { one: `${p.count} foto delat`, other: `${p.count} foton delade` }),
      body: pluralForm(p.count, 'sv', {
        one: `${p.actor} delade ${p.count} foto i "${p.trip}".`,
        other: `${p.actor} delade ${p.count} foton i "${p.trip}".`,
      }),
    }),
    collab_message: (p) => ({
      title: `Nytt meddelande i "${p.trip}"`,
      body: `${p.actor}: ${p.preview}`,
    }),
    packing_tagged: (p) => ({
      title: `Packning: ${p.category}`,
      body: `${p.actor} tilldelade dig till "${p.category}" packning kategori i "${p.trip}".`,
    }),
    version_available: (p) => ({
      title: 'Ny TREK version tillgänglig',
      body: `TREK ${p.version} är nu tillgänglig. Gå till adminpanelen för att uppdatera.`,
    }),
    replica_failure: (p) => ({
      title: 'Fel i lagringsreplik',
      body:
        `Skrivning till replik '${p.backend}' misslyckades: ${p.op} för ${p.key} — ${p.error}.` +
        (p.suppressed !== '0'
          ? pluralForm(p.suppressed, 'sv', {
              one: ' Ytterligare ett fel har undertryckts sedan senaste aviseringen.',
              other: ` Ytterligare ${p.suppressed} fel har undertryckts sedan senaste aviseringen.`,
            })
          : ''),
    }),
    paddle_region_requested: (p) => ({
      title: 'Paddelregion efterfrågad',
      body: `${p.actor} planerar en paddeltur i ${p.region}. Läs in eller avböj dess vattendata i administrationen under Tillägg.`,
    }),
    synology_session_cleared: () => ({
      title: 'Synology session rensad',
      body: 'Ditt Synology-konto eller din webbadress har ändrats. Du har loggats ut från Synology Photos.',
    }),
    wanderer_source_hint: (p) => ({
      title: `wanderer-led: ${p.tour}`,
      body:
        p.state === 'changed'
          ? `”${p.tour}” i ”${p.trip}” har ändrats i wanderer. Öppna turen och kontrollera dess källa för att se alla ändringar. Inget i resan ändras av sig självt.`
          : p.state === 'unverifiable'
            ? `”${p.tour}” i ”${p.trip}” kan inte längre kontrolleras i wanderer. Turen i din resa förblir som den är.`
            : `”${p.tour}” i ”${p.trip}” kan ha ändrats i wanderer. Öppna turen och kontrollera dess källa. Inget i resan ändras av sig självt.`,
    }),
    mail_booking_added: (p) => ({
      title: `Tillagd från ett mejl: ${p.booking}`,
      body:
        p.role === 'traveller'
          ? `${p.actor} lade till "${p.booking}" i "${p.trip}" från ett vidarebefordrat mejl.`
          : `"${p.booking}" från ditt vidarebefordrade mejl lades till i "${p.trip}". Du kan ångra det i TREK i 7 dagar.`,
    }),
    mail_booking_pending: (p) => ({
      title: 'Vidarebefordrade bokningar att granska',
      body: `Vidarebefordrade bokningar som väntar på dig i TREK: ${p.count}. Vid varje står varför den inte lades till av sig själv.`,
    }),
    mail_ingest_paused: () => ({
      title: 'Mejlimport pausad',
      body: 'TREK tar inte emot vidarebefordrade bokningsmejl just nu, så vänta med att vidarebefordra dem. Dina adresser finns kvar och fungerar igen när importen är tillbaka, och bokningar som redan lagts till finns kvar i dina resor.',
    }),
    plugin_notification: (p) => ({ title: p.title ?? '', body: p.body ?? '' }),
  },
  passwordReset: {
    subject: 'Återställ ditt lösenord',
    greeting: 'Hej',
    body: 'Vi har fått en begäran om att återställa lösenordet till ditt TREK konto. Klicka på knappen nedan för att ange ett nytt lösenord.',
    ctaIntro: 'Återställ lösenord',
    expiry: 'Den här länken upphör att gälla om 60 minuter.',
    ignore:
      'Om du inte har begärt detta kan du lugnt strunta i det här e-postmeddelandet – ditt lösenord kommer inte att ändras.',
  },
  journeySubscription: {
    confirmSubject: 'Bekräfta din prenumeration på "{journey}"',
    confirmBody:
      'Du bad om ett mejl när något nytt dyker upp i resedagboken "{journey}". Bekräfta din adress för att börja. Om det inte var du kan du ignorera mejlet, så skickas inget mer.',
    confirmCta: 'Bekräfta prenumeration',
    digestSubject: 'Nytt i "{journey}"',
    digestIntro: 'Det finns något nytt att läsa i "{journey}":',
    digestCta: 'Läs resedagboken',
    footer: 'Du får det här mejlet eftersom du följer den här resedagboken.',
    unsubscribe: 'Avsluta prenumeration',
  },
};

export default en;
