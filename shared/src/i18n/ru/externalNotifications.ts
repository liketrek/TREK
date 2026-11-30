import type { NotificationLocale } from '../externalNotifications/types';
import { pluralForm } from '../plural';

const ru: NotificationLocale = {
  email: {
    footer: 'Вы получили это, потому что у вас включены уведомления в TREK.',
    manage: 'Управление настройками',
    madeWith: 'Made with',
    openTrek: 'Открыть TREK',
  },
  events: {
    trip_invite: (p) => ({
      title: `Приглашение в "${p.trip}"`,
      body: `${p.actor} пригласил ${p.invitee || 'участника'} в поездку "${p.trip}".`,
    }),
    booking_change: (p) => ({
      title: `Новое бронирование: ${p.booking}`,
      body: `${p.actor} добавил бронирование "${p.booking}" (${p.type}) в "${p.trip}".`,
    }),
    flight_departed: (p) => ({
      title: `${p.flight} вылетел`,
      body: `${p.flight} из ${p.from} в ${p.to} в воздухе.`,
    }),
    flight_delayed: (p) => ({
      title: `${p.flight} задерживается`,
      body: `${p.flight} из ${p.from} в ${p.to} отстаёт от расписания примерно на ${p.delay} мин.`,
    }),
    flight_landed: (p) => ({
      title: `${p.flight} приземлился`,
      body: `${p.flight} из ${p.from} приземлился в ${p.to}.`,
    }),
    trip_reminder: (p) => ({
      title: `Напоминание: ${p.trip}`,
      body: `Ваша поездка "${p.trip}" скоро начнётся!`,
    }),
    todo_due: (p) => ({
      title: `Задача к сроку: ${p.todo}`,
      body: `"${p.todo}" в поездке "${p.trip}" — срок ${p.due}.`,
    }),
    vacay_invite: (p) => ({
      title: 'Приглашение Vacay Fusion',
      body: `${p.actor} приглашает вас объединить планы отпуска. Откройте TREK для подтверждения.`,
    }),
    vacay_share: (p) => ({
      title: 'Календарь Vacay предоставлен',
      body: `${p.actor} поделился с вами своим календарём отпусков. Откройте TREK, чтобы посмотреть.`,
    }),
    collection_invite: (p) => ({
      title: 'Приглашение в коллекцию',
      body: `${p.actor} приглашает вас поделиться коллекцией. Откройте TREK для подтверждения.`,
    }),
    journey_invite: (p) => ({
      title: `Приглашение в путешествие: «${p.journey}»`,
      body: `${p.actor} добавил(а) вас в путешествие «${p.journey}». Откройте TREK, чтобы посмотреть.`,
    }),
    journey_comment: (p) => ({
      title: `Новый комментарий в «${p.journey}»`,
      body: `${p.actor} прокомментировал(а) «${p.entry}» в путешествии «${p.journey}».`,
    }),
    journey_entry_published: (p) => ({
      title: `Новое в «${p.journey}»`,
      body: `В путешествии «${p.journey}» есть что-то новое для чтения.`,
    }),
    photos_shared: (p) => ({
      title: pluralForm(p.count, 'ru', {
        one: `${p.count} фото опубликовано`,
        few: `${p.count} фото опубликованы`,
        many: `${p.count} фото опубликовано`,
        other: `${p.count} фото опубликовано`,
      }),
      body: `${p.actor} поделился ${p.count} фото в "${p.trip}".`,
    }),
    collab_message: (p) => ({
      title: `Новое сообщение в "${p.trip}"`,
      body: `${p.actor}: ${p.preview}`,
    }),
    packing_tagged: (p) => ({
      title: `Список вещей: ${p.category}`,
      body: `${p.actor} назначил вас в категорию "${p.category}" в "${p.trip}".`,
    }),
    version_available: (p) => ({
      title: 'Доступна новая версия TREK',
      body: `TREK ${p.version} теперь доступен. Перейдите в панель администратора для обновления.`,
    }),
    replica_failure: (p) => ({
      title: 'Сбой реплики хранилища',
      body:
        `Ошибка записи в реплику '${p.backend}': ${p.op} для ${p.key} — ${p.error}.` +
        (p.suppressed !== '0'
          ? pluralForm(p.suppressed, 'ru', {
              one: ` С момента последнего уведомления подавлена ещё ${p.suppressed} ошибка.`,
              few: ` С момента последнего уведомления подавлено ещё ${p.suppressed} ошибки.`,
              many: ` С момента последнего уведомления подавлено ещё ${p.suppressed} ошибок.`,
              other: ` С момента последнего уведомления подавлено ещё ${p.suppressed} ошибки.`,
            })
          : ''),
    }),
    paddle_region_requested: (p) => ({
      title: 'Запрошен регион для сплава',
      body: `${p.actor} планирует сплав в регионе ${p.region}. Загрузите или отклоните его данные о воде в администрировании в разделе «Дополнения».`,
    }),
    synology_session_cleared: () => ({
      title: 'Сессия Synology сброшена',
      body: 'Ваш аккаунт или URL Synology изменился. Вы вышли из Synology Photos.',
    }),
    wanderer_source_hint: (p) => ({
      title: `Маршрут wanderer: ${p.tour}`,
      body:
        p.state === 'changed'
          ? `«${p.tour}» в «${p.trip}» изменён в wanderer. Откройте тур и проверьте его источник, чтобы увидеть все изменения. В поездке ничего не меняется само.`
          : p.state === 'unverifiable'
            ? `«${p.tour}» в «${p.trip}» больше нельзя проверить в wanderer. Тур в вашей поездке остаётся как есть.`
            : `«${p.tour}» в «${p.trip}», возможно, изменён в wanderer. Откройте тур и проверьте его источник. В поездке ничего не меняется само.`,
    }),
    mail_booking_added: (p) => ({
      title: `Добавлено из письма: ${p.booking}`,
      body:
        p.role === 'traveller'
          ? `${p.actor} добавил(а) «${p.booking}» в «${p.trip}» из пересланного письма.`
          : `«${p.booking}» из вашего пересланного письма добавлено в «${p.trip}». В TREK это можно отменить в течение 7 дней.`,
    }),
    mail_booking_pending: (p) => ({
      title: 'Пересланные бронирования для проверки',
      body: `Пересланных бронирований ждёт вас в TREK: ${p.count}. У каждого указано, почему оно не добавлено автоматически.`,
    }),
    mail_ingest_paused: () => ({
      title: 'Импорт писем приостановлен',
      body: 'TREK пока не принимает пересланные письма с бронированиями, поэтому пока не пересылайте их. Ваши адреса сохраняются и снова заработают, когда импорт вернётся, а уже добавленные бронирования остаются в ваших поездках.',
    }),
    plugin_notification: (p) => ({ title: p.title ?? '', body: p.body ?? '' }),
  },
  passwordReset: {
    subject: 'Сброс пароля',
    greeting: 'Здравствуйте',
    body: 'Мы получили запрос на сброс пароля вашего аккаунта TREK. Нажмите кнопку ниже, чтобы установить новый пароль.',
    ctaIntro: 'Сбросить пароль',
    expiry: 'Ссылка действительна 60 минут.',
    ignore: 'Если вы не запрашивали сброс — просто проигнорируйте это письмо, пароль останется прежним.',
  },
  journeySubscription: {
    confirmSubject: 'Подтвердите подписку на «{journey}»',
    confirmBody:
      'Вы попросили присылать письмо, когда в путешествии «{journey}» появляется что-то новое. Подтвердите адрес, чтобы начать. Если это были не вы, просто проигнорируйте письмо, и больше ничего не придёт.',
    confirmCta: 'Подтвердить подписку',
    digestSubject: 'Новое в «{journey}»',
    digestIntro: 'В «{journey}» есть что-то новое:',
    digestCta: 'Читать путешествие',
    footer: 'Вы получаете это письмо, потому что подписаны на это путешествие.',
    unsubscribe: 'Отписаться',
  },
};

export default ru;
