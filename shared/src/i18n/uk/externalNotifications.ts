import type { NotificationLocale } from '../externalNotifications/types';
import { pluralForm } from '../plural';

const uk: NotificationLocale = {
  email: {
    footer: 'Ви отримали це, оскільки увімкнули сповіщення в TREK.',
    manage: 'Керувати налаштуваннями у Налаштуваннях',
    madeWith: 'Made with',
    openTrek: 'Відкрити TREK',
  },
  events: {
    trip_invite: (p) => ({
      title: `Запрошення до "${p.trip}"`,
      body: `${p.actor} запросив ${p.invitee || 'учасника'} до подорожі "${p.trip}".`,
    }),
    booking_change: (p) => ({
      title: `Нове бронювання: ${p.booking}`,
      body: `${p.actor} додав бронювання "${p.booking}" (${p.type}) до "${p.trip}".`,
    }),
    flight_departed: (p) => ({
      title: `${p.flight} вилетів`,
      body: `${p.flight} з ${p.from} до ${p.to} у повітрі.`,
    }),
    flight_delayed: (p) => ({
      title: `${p.flight} затримується`,
      body: `${p.flight} з ${p.from} до ${p.to} відстає від розкладу приблизно на ${p.delay} хв.`,
    }),
    flight_landed: (p) => ({
      title: `${p.flight} приземлився`,
      body: `${p.flight} з ${p.from} приземлився в ${p.to}.`,
    }),
    trip_reminder: (p) => ({
      title: `Нагадування про подорож: ${p.trip}`,
      body: `Ваша подорож "${p.trip}" наближається!`,
    }),
    todo_due: (p) => ({
      title: `Завдання з терміном: ${p.todo}`,
      body: `"${p.todo}" у "${p.trip}" — термін ${p.due}.`,
    }),
    vacay_invite: (p) => ({
      title: 'Запрошення Vacay Fusion',
      body: `${p.actor} запрошує вас об'єднати плани відпустки. Відкрийте TREK, щоб прийняти або відхилити.`,
    }),
    vacay_share: (p) => ({
      title: 'Календар Vacay надано',
      body: `${p.actor} поділився з вами своїм календарем відпусток. Відкрийте TREK, щоб переглянути.`,
    }),
    collection_invite: (p) => ({
      title: 'Запрошення до колекції',
      body: `${p.actor} запрошує вас поділитися колекцією. Відкрийте TREK, щоб прийняти або відхилити.`,
    }),
    journey_invite: (p) => ({
      title: `Запрошення до щоденника: «${p.journey}»`,
      body: `${p.actor} додав(ла) вас до щоденника подорожей «${p.journey}». Відкрийте TREK, щоб переглянути.`,
    }),
    journey_comment: (p) => ({
      title: `Новий коментар у «${p.journey}»`,
      body: `${p.actor} прокоментував(ла) «${p.entry}» у щоденнику подорожей «${p.journey}».`,
    }),
    journey_entry_published: (p) => ({
      title: `Новинка в «${p.journey}»`,
      body: `У щоденнику подорожей «${p.journey}» є щось нове для читання.`,
    }),
    photos_shared: (p) => ({
      title: pluralForm(p.count, 'uk', {
        one: `${p.count} нове фото`,
        few: `${p.count} нові фото`,
        many: `${p.count} нових фото`,
        other: `${p.count} нового фото`,
      }),
      body: `${p.actor} поділився ${p.count} фото у "${p.trip}".`,
    }),
    collab_message: (p) => ({
      title: `Нове повідомлення у "${p.trip}"`,
      body: `${p.actor}: ${p.preview}`,
    }),
    packing_tagged: (p) => ({
      title: `Пакування: ${p.category}`,
      body: `${p.actor} призначив вас до категорії "${p.category}" у "${p.trip}".`,
    }),
    version_available: (p) => ({
      title: 'Доступна нова версія TREK',
      body: `TREK ${p.version} тепер доступний. Перейдіть до панелі адміністратора для оновлення.`,
    }),
    replica_failure: (p) => ({
      title: 'Збій репліки сховища',
      body:
        `Помилка запису в репліку '${p.backend}': ${p.op} для ${p.key} — ${p.error}.` +
        (p.suppressed !== '0'
          ? pluralForm(p.suppressed, 'uk', {
              one: ` Із моменту останнього сповіщення приховано ще ${p.suppressed} помилку.`,
              few: ` Із моменту останнього сповіщення приховано ще ${p.suppressed} помилки.`,
              many: ` Із моменту останнього сповіщення приховано ще ${p.suppressed} помилок.`,
              other: ` Із моменту останнього сповіщення приховано ще ${p.suppressed} помилки.`,
            })
          : ''),
    }),
    paddle_region_requested: (p) => ({
      title: 'Запитано регіон для сплаву',
      body: `${p.actor} планує сплав у регіоні ${p.region}. Завантажте або відхиліть його дані про воду в адмініструванні в розділі «Доповнення».`,
    }),
    synology_session_cleared: () => ({
      title: 'Сеанс Synology скинуто',
      body: 'Ваш обліковий запис або URL Synology змінився. Ви вийшли з Synology Photos.',
    }),
    wanderer_source_hint: (p) => ({
      title: `Маршрут wanderer: ${p.tour}`,
      body:
        p.state === 'changed'
          ? `«${p.tour}» у «${p.trip}» змінено в wanderer. Відкрийте тур і перевірте його джерело, щоб побачити всі зміни. У подорожі нічого не змінюється само.`
          : p.state === 'unverifiable'
            ? `«${p.tour}» у «${p.trip}» більше не можна перевірити в wanderer. Тур у вашій подорожі залишається як є.`
            : `«${p.tour}» у «${p.trip}», можливо, змінено в wanderer. Відкрийте тур і перевірте його джерело. У подорожі нічого не змінюється само.`,
    }),
    mail_booking_added: (p) => ({
      title: `Додано з листа: ${p.booking}`,
      body:
        p.role === 'traveller'
          ? `${p.actor} додав(ла) «${p.booking}» до «${p.trip}» з пересланого листа.`
          : `«${p.booking}» з вашого пересланого листа додано до «${p.trip}». У TREK це можна скасувати протягом 7 днів.`,
    }),
    mail_booking_pending: (p) => ({
      title: 'Переслані бронювання для перевірки',
      body: `Пересланих бронювань чекає на вас у TREK: ${p.count}. Біля кожного вказано, чому його не додано автоматично.`,
    }),
    mail_ingest_paused: () => ({
      title: 'Імпорт листів призупинено',
      body: 'TREK поки що не приймає переслані листи з бронюваннями, тож поки не пересилайте їх. Ваші адреси зберігаються й знову працюватимуть, коли імпорт повернеться, а вже додані бронювання залишаються у ваших подорожах.',
    }),
    plugin_notification: (p) => ({ title: p.title ?? '', body: p.body ?? '' }),
  },
  passwordReset: {
    subject: 'Скидання пароля',
    greeting: 'Привіт',
    body: 'Ми отримали запит на скидання пароля вашого облікового запису TREK. Натисніть кнопку нижче, щоб встановити новий пароль.',
    ctaIntro: 'Скинути пароль',
    expiry: 'Це посилання дійсне протягом 60 хвилин.',
    ignore: 'Якщо ви не надсилали цей запит, просто проігноруйте цей лист — ваш пароль залишиться незмінним.',
  },
  journeySubscription: {
    confirmSubject: 'Підтвердьте підписку на «{journey}»',
    confirmBody:
      'Ви попросили надсилати лист, коли у щоденнику подорожей «{journey}» з’являється щось нове. Підтвердьте адресу, щоб почати. Якщо це були не ви, проігноруйте цей лист, і більше нічого не надійде.',
    confirmCta: 'Підтвердити підписку',
    digestSubject: 'Новинка в «{journey}»',
    digestIntro: 'У «{journey}» є щось нове:',
    digestCta: 'Читати щоденник',
    footer: 'Ви отримуєте цей лист, бо стежите за цим щоденником.',
    unsubscribe: 'Відписатися',
  },
};

export default uk;
