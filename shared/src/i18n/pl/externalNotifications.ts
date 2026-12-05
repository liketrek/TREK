import type { NotificationLocale } from '../externalNotifications/types';
import { pluralForm } from '../plural';

const pl: NotificationLocale = {
  email: {
    footer: 'Otrzymałeś/aś tę wiadomość, ponieważ masz włączone powiadomienia w TREK.',
    manage: 'Zarządzaj preferencjami w ustawieniach',
    madeWith: 'Made with',
    openTrek: 'Otwórz TREK',
  },
  events: {
    trip_invite: (p) => ({
      title: `Zaproszenie do "${p.trip}"`,
      body: `${p.actor} zaprosił ${p.invitee || 'członka'} do podróży "${p.trip}".`,
    }),
    booking_change: (p) => ({
      title: `Nowa rezerwacja: ${p.booking}`,
      body: `${p.actor} dodał rezerwację "${p.booking}" (${p.type}) do "${p.trip}".`,
    }),
    flight_departed: (p) => ({
      title: `${p.flight} wystartował`,
      body: `${p.flight} z ${p.from} do ${p.to} jest w powietrzu.`,
    }),
    flight_delayed: (p) => ({
      title: `${p.flight} jest opóźniony`,
      body: `${p.flight} z ${p.from} do ${p.to} ma około ${p.delay} minut opóźnienia.`,
    }),
    flight_landed: (p) => ({
      title: `${p.flight} wylądował`,
      body: `${p.flight} z ${p.from} wylądował w ${p.to}.`,
    }),
    trip_reminder: (p) => ({
      title: `Przypomnienie o podróży: ${p.trip}`,
      body: `Twoja podróż "${p.trip}" zbliża się!`,
    }),
    todo_due: (p) => ({
      title: `Zadanie z terminem: ${p.todo}`,
      body: `"${p.todo}" w "${p.trip}" — termin ${p.due}.`,
    }),
    vacay_invite: (p) => ({
      title: 'Zaproszenie Vacay Fusion',
      body: `${p.actor} zaprosił Cię do połączenia planów urlopowych. Otwórz TREK, aby zaakceptować lub odrzucić.`,
    }),
    vacay_share: (p) => ({
      title: 'Kalendarz Vacay udostępniony',
      body: `${p.actor} udostępnił Ci swój kalendarz urlopów. Otwórz TREK, aby go zobaczyć.`,
    }),
    collection_invite: (p) => ({
      title: 'Zaproszenie do kolekcji',
      body: `${p.actor} zaprosił Cię do udostępnienia kolekcji. Otwórz TREK, aby zaakceptować lub odrzucić.`,
    }),
    journey_invite: (p) => ({
      title: `Zaproszenie do dziennika podróży: "${p.journey}"`,
      body: `${p.actor} dodał(a) Cię do dziennika podróży "${p.journey}". Otwórz TREK, aby go zobaczyć.`,
    }),
    journey_comment: (p) => ({
      title: `Nowy komentarz w dzienniku "${p.journey}"`,
      body: `${p.actor} skomentował(a) "${p.entry}" w dzienniku podróży "${p.journey}".`,
    }),
    journey_entry_published: (p) => ({
      title: `Nowość w dzienniku "${p.journey}"`,
      body: `W dzienniku podróży "${p.journey}" jest coś nowego do przeczytania.`,
    }),
    photos_shared: (p) => ({
      title: pluralForm(p.count, 'pl', {
        one: `Udostępniono ${p.count} zdjęcie`,
        few: `Udostępniono ${p.count} zdjęcia`,
        many: `Udostępniono ${p.count} zdjęć`,
        other: `Udostępniono ${p.count} zdjęcia`,
      }),
      body: pluralForm(p.count, 'pl', {
        one: `${p.actor} udostępnił ${p.count} zdjęcie w "${p.trip}".`,
        few: `${p.actor} udostępnił ${p.count} zdjęcia w "${p.trip}".`,
        many: `${p.actor} udostępnił ${p.count} zdjęć w "${p.trip}".`,
        other: `${p.actor} udostępnił ${p.count} zdjęcia w "${p.trip}".`,
      }),
    }),
    collab_message: (p) => ({
      title: `Nowa wiadomość w "${p.trip}"`,
      body: `${p.actor}: ${p.preview}`,
    }),
    packing_tagged: (p) => ({
      title: `Pakowanie: ${p.category}`,
      body: `${p.actor} przypisał Cię do kategorii "${p.category}" w "${p.trip}".`,
    }),
    version_available: (p) => ({
      title: 'Nowa wersja TREK dostępna',
      body: `TREK ${p.version} jest teraz dostępny. Odwiedź panel administracyjny, aby zaktualizować.`,
    }),
    replica_failure: (p) => ({
      title: 'Awaria repliki magazynu',
      body:
        `Zapis do repliki '${p.backend}' nie powiódł się: ${p.op} dla ${p.key} — ${p.error}.` +
        (p.suppressed !== '0'
          ? pluralForm(p.suppressed, 'pl', {
              one: ` Od ostatniego powiadomienia ukryto ${p.suppressed} kolejny błąd.`,
              few: ` Od ostatniego powiadomienia ukryto ${p.suppressed} kolejne błędy.`,
              many: ` Od ostatniego powiadomienia ukryto ${p.suppressed} kolejnych błędów.`,
              other: ` Od ostatniego powiadomienia ukryto ${p.suppressed} kolejnego błędu.`,
            })
          : ''),
    }),
    paddle_region_requested: (p) => ({
      title: 'Prośba o region wodny',
      body: `${p.actor} planuje spływ w regionie ${p.region}. Wczytaj lub odrzuć jego dane wodne w panelu administratora w sekcji Dodatki.`,
    }),
    synology_session_cleared: () => ({
      title: 'Sesja Synology wyczyszczona',
      body: 'Twoje konto lub URL Synology uległo zmianie. Zostałeś wylogowany z Synology Photos.',
    }),
    wanderer_source_hint: (p) => ({
      title: `Szlak wanderer: ${p.tour}`,
      body:
        p.state === 'changed'
          ? `„${p.tour}” w „${p.trip}” został zmieniony w wanderer. Otwórz trasę i sprawdź jej źródło, aby zobaczyć wszystkie zmiany. W podróży nic nie zmienia się samo.`
          : p.state === 'unverifiable'
            ? `„${p.tour}” w „${p.trip}” nie da się już sprawdzić w wanderer. Trasa w twojej podróży pozostaje bez zmian.`
            : `„${p.tour}” w „${p.trip}” mógł się zmienić w wanderer. Otwórz trasę i sprawdź jej źródło. W podróży nic nie zmienia się samo.`,
    }),
    mail_booking_added: (p) => ({
      title: `Dodano z wiadomości: ${p.booking}`,
      body:
        p.role === 'traveller'
          ? `${p.actor} dodał(a) „${p.booking}” do „${p.trip}” z przekazanej wiadomości.`
          : `„${p.booking}” z Twojej przekazanej wiadomości dodano do „${p.trip}”. Możesz to cofnąć w TREK przez 7 dni.`,
    }),
    mail_booking_pending: (p) => ({
      title: 'Przekazane rezerwacje do sprawdzenia',
      body: `Przekazane rezerwacje czekające na Ciebie w TREK: ${p.count}. Przy każdej podano, dlaczego nie została dodana automatycznie.`,
    }),
    mail_ingest_paused: () => ({
      title: 'Import e-maili wstrzymany',
      body: 'TREK na razie nie przyjmuje przekazanych e-maili z rezerwacjami, więc wstrzymaj się z ich przekazywaniem. Twoje adresy zostają i znów zadziałają, gdy import wróci, a dodane już rezerwacje zostają w Twoich podróżach.',
    }),
    plugin_notification: (p) => ({ title: p.title ?? '', body: p.body ?? '' }),
  },
  passwordReset: {
    subject: 'Zresetuj hasło',
    greeting: 'Cześć',
    body: 'Otrzymaliśmy prośbę o zresetowanie hasła do Twojego konta TREK. Kliknij przycisk poniżej, aby ustawić nowe hasło.',
    ctaIntro: 'Zresetuj hasło',
    expiry: 'Link wygaśnie za 60 minut.',
    ignore: 'Jeśli to nie Ty, zignoruj tę wiadomość — Twoje hasło pozostanie bez zmian.',
  },
  journeySubscription: {
    confirmSubject: 'Potwierdź subskrypcję dziennika "{journey}"',
    confirmBody:
      'Poprosiłeś(-aś) o e-mail, gdy w dzienniku podróży "{journey}" pojawi się coś nowego. Potwierdź swój adres, aby zacząć. Jeśli to nie Ty, zignoruj tę wiadomość, a nic więcej nie zostanie wysłane.',
    confirmCta: 'Potwierdź subskrypcję',
    digestSubject: 'Nowość w dzienniku "{journey}"',
    digestIntro: 'W dzienniku "{journey}" jest coś nowego do przeczytania:',
    digestCta: 'Czytaj dziennik',
    footer: 'Otrzymujesz tę wiadomość, bo obserwujesz ten dziennik podróży.',
    unsubscribe: 'Wypisz się',
  },
};

export default pl;
