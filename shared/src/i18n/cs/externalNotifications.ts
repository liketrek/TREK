import type { NotificationLocale } from '../externalNotifications/types';
import { pluralForm } from '../plural';

const cs: NotificationLocale = {
  email: {
    footer: 'Toto jsi obdržel/a, protože máš povoleny upozornění v TREK.',
    manage: 'Spravovat předvolby v nastavení',
    madeWith: 'Made with',
    openTrek: 'Otevřít TREK',
  },
  events: {
    trip_invite: (p) => ({
      title: `Pozvánka do "${p.trip}"`,
      body: `${p.actor} pozval ${p.invitee || 'člena'} na výlet "${p.trip}".`,
    }),
    booking_change: (p) => ({
      title: `Nová rezervace: ${p.booking}`,
      body: `${p.actor} přidal rezervaci "${p.booking}" (${p.type}) k "${p.trip}".`,
    }),
    flight_departed: (p) => ({
      title: `${p.flight} odletěl`,
      body: `${p.flight} z ${p.from} do ${p.to} je ve vzduchu.`,
    }),
    flight_delayed: (p) => ({
      title: `${p.flight} má zpoždění`,
      body: `${p.flight} z ${p.from} do ${p.to} má zhruba ${p.delay} minut zpoždění.`,
    }),
    flight_landed: (p) => ({
      title: `${p.flight} přistál`,
      body: `${p.flight} z ${p.from} přistál v ${p.to}.`,
    }),
    trip_reminder: (p) => ({
      title: `Připomínka výletu: ${p.trip}`,
      body: `Váš výlet "${p.trip}" se blíží!`,
    }),
    todo_due: (p) => ({
      title: `Úkol se blíží: ${p.todo}`,
      body: `"${p.todo}" ve výletě "${p.trip}" má termín ${p.due}.`,
    }),
    vacay_invite: (p) => ({
      title: 'Pozvánka Vacay Fusion',
      body: `${p.actor} vás pozval ke spojení dovolenkových plánů. Otevřete TREK pro přijetí nebo odmítnutí.`,
    }),
    vacay_share: (p) => ({
      title: 'Kalendář Vacay sdílen',
      body: `${p.actor} s vámi sdílel svůj kalendář dovolených. Otevřete TREK pro zobrazení.`,
    }),
    collection_invite: (p) => ({
      title: 'Pozvánka do sbírky',
      body: `${p.actor} vás pozval ke sdílení sbírky. Otevřete TREK pro přijetí nebo odmítnutí.`,
    }),
    journey_invite: (p) => ({
      title: `Pozvánka do deníku: "${p.journey}"`,
      body: `${p.actor} vás přidal(a) do cestovního deníku "${p.journey}". Otevřete TREK a podívejte se.`,
    }),
    journey_comment: (p) => ({
      title: `Nový komentář v deníku "${p.journey}"`,
      body: `${p.actor} okomentoval(a) "${p.entry}" v cestovním deníku "${p.journey}".`,
    }),
    journey_entry_published: (p) => ({
      title: `Novinka v deníku "${p.journey}"`,
      body: `V cestovním deníku "${p.journey}" je něco nového ke čtení.`,
    }),
    photos_shared: (p) => ({
      title: pluralForm(p.count, 'cs', {
        one: `${p.count} sdílená fotka`,
        few: `${p.count} sdílené fotky`,
        other: `${p.count} sdílených fotek`,
      }),
      body: pluralForm(p.count, 'cs', {
        one: `${p.actor} sdílel ${p.count} fotku v "${p.trip}".`,
        few: `${p.actor} sdílel ${p.count} fotky v "${p.trip}".`,
        other: `${p.actor} sdílel ${p.count} fotek v "${p.trip}".`,
      }),
    }),
    collab_message: (p) => ({
      title: `Nová zpráva v "${p.trip}"`,
      body: `${p.actor}: ${p.preview}`,
    }),
    packing_tagged: (p) => ({
      title: `Balení: ${p.category}`,
      body: `${p.actor} vás přiřadil do kategorie "${p.category}" v "${p.trip}".`,
    }),
    version_available: (p) => ({
      title: 'Nová verze TREK dostupná',
      body: `TREK ${p.version} je nyní dostupný. Navštivte administrátorský panel pro aktualizaci.`,
    }),
    replica_failure: (p) => ({
      title: 'Selhání repliky úložiště',
      body:
        `Zápis do repliky '${p.backend}' selhal: ${p.op} u ${p.key} — ${p.error}.` +
        (p.suppressed !== '0'
          ? pluralForm(p.suppressed, 'cs', {
              one: ` Od poslední notifikace bylo potlačeno ${p.suppressed} další selhání.`,
              few: ` Od poslední notifikace byla potlačena ${p.suppressed} další selhání.`,
              other: ` Od poslední notifikace bylo potlačeno ${p.suppressed} dalších selhání.`,
            })
          : ''),
    }),
    paddle_region_requested: (p) => ({
      title: 'Vyžádán vodácký region',
      body: `${p.actor} plánuje vodáckou trasu v regionu ${p.region}. Načti nebo zamítni jeho vodní data v administraci v části Doplňky.`,
    }),
    synology_session_cleared: () => ({
      title: 'Relace Synology byla zrušena',
      body: 'Váš účet nebo URL Synology se změnil. Byli jste odhlášeni ze Synology Photos.',
    }),
    wanderer_source_hint: (p) => ({
      title: `Trasa wanderer: ${p.tour}`,
      body:
        p.state === 'changed'
          ? `„${p.tour}“ v „${p.trip}“ byla ve wanderer změněna. Otevřete túru a zkontrolujte její zdroj, abyste viděli všechny změny. V cestě se nic nezmění samo.`
          : p.state === 'unverifiable'
            ? `„${p.tour}“ v „${p.trip}“ už nelze ve wanderer ověřit. Túra ve vaší cestě zůstává, jak je.`
            : `„${p.tour}“ v „${p.trip}“ se ve wanderer možná změnila. Otevřete túru a zkontrolujte její zdroj. V cestě se nic nezmění samo.`,
    }),
    mail_booking_added: (p) => ({
      title: `Přidáno z e-mailu: ${p.booking}`,
      body:
        p.role === 'traveller'
          ? `${p.actor} přidal(a) „${p.booking}“ do „${p.trip}“ z přeposlaného e-mailu.`
          : `„${p.booking}“ z vašeho přeposlaného e-mailu byla přidána do „${p.trip}“. V TREK to můžete 7 dní vrátit zpět.`,
    }),
    mail_booking_pending: (p) => ({
      title: 'Přeposlané rezervace ke kontrole',
      body: `Přeposlané rezervace čekající na vás v TREK: ${p.count}. U každé je uvedeno, proč nebyla přidána sama.`,
    }),
    mail_ingest_paused: () => ({
      title: 'Import e-mailů pozastaven',
      body: 'TREK zatím nepřijímá přeposlané e-maily s rezervacemi, proto je zatím nepřeposílejte. Vaše adresy zůstávají a znovu budou fungovat, až se import vrátí, a již přidané rezervace zůstávají ve vašich cestách.',
    }),
    plugin_notification: (p) => ({ title: p.title ?? '', body: p.body ?? '' }),
  },
  passwordReset: {
    subject: 'Obnovení hesla',
    greeting: 'Ahoj',
    body: 'Obdrželi jsme žádost o obnovení hesla k tvému účtu TREK. Klikni na tlačítko níže a nastav nové heslo.',
    ctaIntro: 'Obnovit heslo',
    expiry: 'Odkaz vyprší za 60 minut.',
    ignore: 'Pokud jsi o obnovení nežádal/a, tento e-mail ignoruj — heslo zůstane beze změny.',
  },
  journeySubscription: {
    confirmSubject: 'Potvrďte odběr deníku "{journey}"',
    confirmBody:
      'Požádali jste o e-mail, když se v cestovním deníku "{journey}" objeví něco nového. Potvrďte svou adresu a začněte. Pokud jste to nebyli vy, tento e-mail ignorujte a nic dalšího nepřijde.',
    confirmCta: 'Potvrdit odběr',
    digestSubject: 'Novinka v deníku "{journey}"',
    digestIntro: 'V deníku "{journey}" je něco nového ke čtení:',
    digestCta: 'Číst deník',
    footer: 'Tento e-mail dostáváte, protože sledujete tento deník.',
    unsubscribe: 'Odhlásit odběr',
  },
};

export default cs;
