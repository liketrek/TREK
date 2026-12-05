import type { NotificationLocale } from '../externalNotifications/types';
import { pluralForm } from '../plural';

const hu: NotificationLocale = {
  email: {
    footer: 'Ezt az értesítést azért kaptad, mert engedélyezted az értesítéseket a TREK-ben.',
    manage: 'Beállítások kezelése',
    madeWith: 'Made with',
    openTrek: 'TREK megnyitása',
  },
  events: {
    trip_invite: (p) => ({
      title: `Meghívó a(z) "${p.trip}" utazásra`,
      body: `${p.actor} meghívta ${p.invitee || 'egy tagot'} a(z) "${p.trip}" utazásra.`,
    }),
    booking_change: (p) => ({
      title: `Új foglalás: ${p.booking}`,
      body: `${p.actor} hozzáadott egy "${p.booking}" (${p.type}) foglalást a(z) "${p.trip}" utazáshoz.`,
    }),
    flight_departed: (p) => ({
      title: `A(z) ${p.flight} felszállt`,
      body: `A(z) ${p.flight} járat ${p.from} és ${p.to} között a levegőben van.`,
    }),
    flight_delayed: (p) => ({
      title: `A(z) ${p.flight} késik`,
      body: `A(z) ${p.flight} járat ${p.from} és ${p.to} között körülbelül ${p.delay} percet késik.`,
    }),
    flight_landed: (p) => ({
      title: `A(z) ${p.flight} leszállt`,
      body: `A(z) ${p.flight} járat ${p.from} felől leszállt itt: ${p.to}.`,
    }),
    trip_reminder: (p) => ({
      title: `Utazás emlékeztető: ${p.trip}`,
      body: `A(z) "${p.trip}" utazás hamarosan kezdődik!`,
    }),
    todo_due: (p) => ({
      title: `Teendő esedékes: ${p.todo}`,
      body: `"${p.todo}" (${p.trip}) határideje: ${p.due}.`,
    }),
    vacay_invite: (p) => ({
      title: 'Vacay Fusion meghívó',
      body: `${p.actor} meghívott a nyaralási tervek összevonásához. Nyissa meg a TREK-et az elfogadáshoz vagy elutasításhoz.`,
    }),
    vacay_share: (p) => ({
      title: 'Vacay naptár megosztva',
      body: `${p.actor} megosztotta veled a szabadságnaptárát. Nyissa meg a TREK-et a megtekintéshez.`,
    }),
    collection_invite: (p) => ({
      title: 'Gyűjtemény meghívó',
      body: `${p.actor} meghívott egy gyűjtemény megosztására. Nyissa meg a TREK-et az elfogadáshoz vagy elutasításhoz.`,
    }),
    journey_invite: (p) => ({
      title: `Útinapló meghívó: "${p.journey}"`,
      body: `${p.actor} hozzáadott a(z) "${p.journey}" útinaplóhoz. Nyisd meg a TREK-et a megtekintéshez.`,
    }),
    journey_comment: (p) => ({
      title: `Új hozzászólás: "${p.journey}"`,
      body: `${p.actor} hozzászólt ehhez: "${p.entry}" a(z) "${p.journey}" útinaplóban.`,
    }),
    journey_entry_published: (p) => ({
      title: `Újdonság: "${p.journey}"`,
      body: `A(z) "${p.journey}" útinaplóban újdonság olvasható.`,
    }),
    photos_shared: (p) => ({
      title: pluralForm(p.count, 'hu', { one: `${p.count} fotó megosztva`, other: `${p.count} fotó megosztva` }),
      body: pluralForm(p.count, 'hu', {
        one: `${p.actor} ${p.count} fotót osztott meg a(z) "${p.trip}" utazásban.`,
        other: `${p.actor} ${p.count} fotót osztott meg a(z) "${p.trip}" utazásban.`,
      }),
    }),
    collab_message: (p) => ({
      title: `Új üzenet a(z) "${p.trip}" utazásban`,
      body: `${p.actor}: ${p.preview}`,
    }),
    packing_tagged: (p) => ({
      title: `Csomagolás: ${p.category}`,
      body: `${p.actor} hozzárendelte Önt a "${p.category}" csomagolási kategóriához a(z) "${p.trip}" utazásban.`,
    }),
    version_available: (p) => ({
      title: 'Új TREK verzió érhető el',
      body: `A TREK ${p.version} elérhető. Látogasson el az adminisztrációs panelre a frissítéshez.`,
    }),
    replica_failure: (p) => ({
      title: 'Tárhely-replika hiba',
      body:
        `Sikertelen írás a(z) '${p.backend}' replikán: ${p.op} / ${p.key} — ${p.error}.` +
        (p.suppressed !== '0'
          ? pluralForm(p.suppressed, 'hu', {
              one: ` Az utolsó értesítés óta ${p.suppressed} további hiba lett elnyomva.`,
              other: ` Az utolsó értesítés óta ${p.suppressed} további hiba lett elnyomva.`,
            })
          : ''),
    }),
    paddle_region_requested: (p) => ({
      title: 'Evezős régiót kértek',
      body: `${p.actor} evezős túrát tervez itt: ${p.region}. Töltsd be vagy utasítsd el a vízadatait az adminfelületen a Bővítmények alatt.`,
    }),
    synology_session_cleared: () => ({
      title: 'Synology munkamenet törölve',
      body: 'A Synology fiókja vagy URL-je megváltozott. Kijelentkeztek a Synology Photos-ból.',
    }),
    wanderer_source_hint: (p) => ({
      title: `wanderer útvonal: ${p.tour}`,
      body:
        p.state === 'changed'
          ? `„${p.tour}” („${p.trip}”) megváltozott a wandererben. Nyisd meg a túrát, és ellenőrizd a forrását, hogy minden változást láss. Az utazásban semmi sem változik magától.`
          : p.state === 'unverifiable'
            ? `„${p.tour}” („${p.trip}”) már nem ellenőrizhető a wandererben. A túra az utazásodban változatlan marad.`
            : `„${p.tour}” („${p.trip}”) megváltozhatott a wandererben. Nyisd meg a túrát, és ellenőrizd a forrását. Az utazásban semmi sem változik magától.`,
    }),
    mail_booking_added: (p) => ({
      title: `Levélből hozzáadva: ${p.booking}`,
      body:
        p.role === 'traveller'
          ? `${p.actor} egy továbbított levélből hozzáadta a(z) „${p.booking}” foglalást ehhez: „${p.trip}”.`
          : `A továbbított leveledből származó „${p.booking}” foglalás bekerült ide: „${p.trip}”. A TREK-ben 7 napig visszavonhatod.`,
    }),
    mail_booking_pending: (p) => ({
      title: 'Ellenőrizendő továbbított foglalások',
      body: `Rád váró továbbított foglalások a TREK-ben: ${p.count}. Mindegyiknél ott áll, miért nem került be magától.`,
    }),
    mail_ingest_paused: () => ({
      title: 'E-mail-importálás szüneteltetve',
      body: 'A TREK egyelőre nem fogad továbbított foglalási e-maileket, ezért most ne továbbíts ilyet. A címeid megmaradnak, és újra működnek, amint az importálás visszatér, a már hozzáadott foglalások pedig az utazásaidban maradnak.',
    }),
    plugin_notification: (p) => ({ title: p.title ?? '', body: p.body ?? '' }),
  },
  passwordReset: {
    subject: 'Jelszó visszaállítása',
    greeting: 'Szia',
    body: 'Kérést kaptunk a TREK-fiókod jelszavának visszaállítására. Kattints az alábbi gombra az új jelszó beállításához.',
    ctaIntro: 'Jelszó visszaállítása',
    expiry: 'Ez a link 60 perc után lejár.',
    ignore: 'Ha nem te kérted ezt, nyugodtan hagyd figyelmen kívül ezt az e-mailt — a jelszavad változatlan marad.',
  },
  journeySubscription: {
    confirmSubject: 'Erősítsd meg a feliratkozást: "{journey}"',
    confirmBody:
      'E-mailt kértél arról, ha a(z) "{journey}" útinaplóban újdonság jelenik meg. Erősítsd meg a címed a kezdéshez. Ha nem te voltál, hagyd figyelmen kívül ezt az e-mailt, és többet nem kapsz.',
    confirmCta: 'Feliratkozás megerősítése',
    digestSubject: 'Újdonság: "{journey}"',
    digestIntro: 'Újdonság olvasható itt: "{journey}":',
    digestCta: 'Útinapló olvasása',
    footer: 'Azért kapod ezt az e-mailt, mert követed ezt az útinaplót.',
    unsubscribe: 'Leiratkozás',
  },
};

export default hu;
