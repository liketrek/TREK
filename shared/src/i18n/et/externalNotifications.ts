import type { NotificationLocale } from '../externalNotifications/types';
import { pluralForm } from '../plural';
import reservations from './reservations';

const et: NotificationLocale = {
  email: {
    footer: 'Said selle kirja, sest oled TREKis teavitused lubanud.',
    manage: 'Halda eelistusi seadetes',
    madeWith: 'Loodud rakendusega',
    openTrek: 'Ava TREK',
  },
  events: {
    trip_invite: (p) => ({
      title: `Reisikutse: „${p.trip}”`,
      body: `${p.actor} kutsus ${p.invitee ? `kasutaja ${p.invitee}` : 'ühe liikme'} reisile „${p.trip}”.`,
    }),
    booking_change: (p) => ({
      title: `Uus broneering: ${p.booking}`,
      body: `${p.actor} lisas reisile „${p.trip}” uue broneeringu „${p.booking}” (tüüp: ${reservations[`reservations.type.${p.type}`] ?? (p.type === 'booking' ? 'broneering' : p.type)}).`,
    }),
    flight_departed: (p) => ({
      title: `${p.flight} tõusis õhku`,
      body: `Lend ${p.flight} lennujaamast ${p.from} lennujaama ${p.to} on õhus.`,
    }),
    flight_delayed: (p) => ({
      title: `${p.flight} hilineb`,
      body: `Lend ${p.flight} lennujaamast ${p.from} lennujaama ${p.to} hilineb umbes ${p.delay} minutit.`,
    }),
    flight_landed: (p) => ({
      title: `${p.flight} maandus`,
      body: `Lend ${p.flight} lennujaamast ${p.from} maandus lennujaamas ${p.to}.`,
    }),
    trip_reminder: (p) => ({
      title: `Reisi meeldetuletus: ${p.trip}`,
      body: `Sinu reis „${p.trip}” algab peagi!`,
    }),
    todo_due: (p) => ({
      title: `Ülesande tähtaeg: ${p.todo}`,
      body: `Reisi „${p.trip}” ülesande „${p.todo}” tähtaeg on ${p.due}.`,
    }),
    vacay_invite: (p) => ({
      title: 'Kutse puhkuseplaanide ühendamiseks',
      body: `${p.actor} kutsus sind puhkuseplaane ühendama. Nõustumiseks või keeldumiseks ava TREK.`,
    }),
    vacay_share: (p) => ({
      title: 'Puhkusekalender jagatud',
      body: `${p.actor} jagas sinuga oma puhkusekalendrit. Vaatamiseks ava TREK.`,
    }),
    collection_invite: (p) => ({
      title: 'Kogumiku kutse',
      body: `${p.actor} kutsus sind kogumikku jagama. Nõustumiseks või keeldumiseks ava TREK.`,
    }),
    journey_invite: (p) => ({
      title: `Reisiloo kutse: "${p.journey}"`,
      body: `${p.actor} lisas sind reisiloo "${p.journey}" juurde. Ava TREK, et seda vaadata.`,
    }),
    journey_comment: (p) => ({
      title: `Uus kommentaar: "${p.journey}"`,
      body: `${p.actor} kommenteeris kirjet "${p.entry}" reisiloos "${p.journey}".`,
    }),
    journey_entry_published: (p) => ({
      title: `Uut: "${p.journey}"`,
      body: `Reisiloos "${p.journey}" on midagi uut lugeda.`,
    }),
    photos_shared: (p) => ({
      title: pluralForm(p.count, 'et', { one: `Jagatud ${p.count} foto`, other: `Jagatud ${p.count} fotot` }),
      body: pluralForm(p.count, 'et', {
        one: `${p.actor} jagas reisil „${p.trip}” ${p.count} foto.`,
        other: `${p.actor} jagas reisil „${p.trip}” ${p.count} fotot.`,
      }),
    }),
    collab_message: (p) => ({
      title: `Uus sõnum reisil „${p.trip}”`,
      body: `${p.actor}: ${p.preview}`,
    }),
    packing_tagged: (p) => ({
      title: `Pakkimine: ${p.category}`,
      body: `${p.actor} määras sind reisil „${p.trip}” vastutama pakkimiskategooria „${p.category}” eest.`,
    }),
    version_available: (p) => ({
      title: 'TREKi uus versioon on saadaval',
      body: `TREK ${p.version} on nüüd saadaval. Uuendamiseks ava halduspaneel.`,
    }),
    replica_failure: (p) => ({
      title: 'Salvestuskoopia tõrge',
      body:
        `Koopia kirjutamine taustasüsteemi „${p.backend}” ebaõnnestus: toiming ${p.op}, võti ${p.key} — ${p.error}.` +
        (p.suppressed !== '0'
          ? pluralForm(p.suppressed, 'et', {
              one: ` Pärast viimast teavitust jäeti veel ${p.suppressed} tõrketeavitus saatmata.`,
              other: ` Pärast viimast teavitust jäeti veel ${p.suppressed} tõrketeavitust saatmata.`,
            })
          : ''),
    }),
    paddle_region_requested: (p) => ({
      title: 'Aerutamispiirkonda taotleti',
      body: `${p.actor} kavandab aerutamismatka piirkonnas ${p.region}. Laadi või lükka selle veeandmed tagasi halduses jaotises Lisad.`,
    }),
    synology_session_cleared: () => ({
      title: 'Synology seanss tühjendatud',
      body: 'Sinu Synology konto või URL muutus. Sind on Synology Photosist välja logitud.',
    }),
    wanderer_source_hint: (p) => ({
      title: `wanderer rada: ${p.tour}`,
      body:
        p.state === 'changed'
          ? `„${p.tour}“ reisil „${p.trip}“ muudeti wandereris. Ava matk ja kontrolli selle allikat, et näha kõiki muudatusi. Reisis ei muutu midagi iseenesest.`
          : p.state === 'unverifiable'
            ? `„${p.tour}“ reisil „${p.trip}“ ei saa wandereris enam kontrollida. Matk sinu reisis jääb samaks.`
            : `„${p.tour}“ reisil „${p.trip}“ võib olla wandereris muutunud. Ava matk ja kontrolli selle allikat. Reisis ei muutu midagi iseenesest.`,
    }),
    mail_booking_added: (p) => ({
      title: `Lisatud kirjast: ${p.booking}`,
      body:
        p.role === 'traveller'
          ? `${p.actor} lisas edastatud kirjast „${p.booking}“ reisile „${p.trip}“.`
          : `„${p.booking}“ sinu edastatud kirjast lisati reisile „${p.trip}“. Saad selle TREKis 7 päeva jooksul tagasi võtta.`,
    }),
    mail_booking_pending: (p) => ({
      title: 'Ülevaatamist ootavad edastatud broneeringud',
      body: `TREKis ootavad sind edastatud broneeringud: ${p.count}. Igaühe juures on kirjas, miks seda ise ei lisatud.`,
    }),
    mail_ingest_paused: () => ({
      title: 'Kirjade import on peatatud',
      body: 'TREK ei võta edastatud broneeringukirju praegu vastu, seega oota nende edastamisega. Sinu aadressid jäävad alles ja töötavad uuesti, kui import tagasi on, ning juba lisatud broneeringud jäävad sinu reisidesse.',
    }),
    plugin_notification: (p) => ({ title: p.title ?? '', body: p.body ?? '' }),
  },
  passwordReset: {
    subject: 'Lähtesta oma parool',
    greeting: 'Tere',
    body: 'Saime taotluse sinu TREKi konto parooli lähtestamiseks. Uue parooli määramiseks klõpsa alloleval nupul.',
    ctaIntro: 'Lähtesta parool',
    expiry: 'See link aegub 60 minuti pärast.',
    ignore: 'Kui sa seda ei taotlenud, võid kirja rahulikult eirata — sinu parool ei muutu.',
  },
  journeySubscription: {
    confirmSubject: 'Kinnita tellimus: "{journey}"',
    confirmBody:
      'Soovisid e-kirja, kui reisiloos "{journey}" ilmub midagi uut. Alustamiseks kinnita oma aadress. Kui see polnud sina, jäta see kiri tähelepanuta ja rohkem midagi ei saadeta.',
    confirmCta: 'Kinnita tellimus',
    digestSubject: 'Uut: "{journey}"',
    digestIntro: 'Reisiloos "{journey}" on midagi uut lugeda:',
    digestCta: 'Loe reisilugu',
    footer: 'Saad selle kirja, sest jälgid seda reisilugu.',
    unsubscribe: 'Loobu tellimusest',
  },
};

export default et;
