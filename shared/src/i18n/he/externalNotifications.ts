import type { NotificationLocale } from '../externalNotifications/types';
import { pluralForm } from '../plural';

const he: NotificationLocale = {
  email: {
    footer: 'קיבלתם הודעה זו כי הפעלתם התראות ב-TREK.',
    manage: 'ניהול העדפות בהגדרות',
    madeWith: 'נוצר עם',
    openTrek: 'פתיחת TREK',
  },
  events: {
    trip_invite: (p) => ({
      title: `הזמנה לטיול: "${p.trip}"`,
      body: `${p.actor} הזמין/ה את ${p.invitee || 'חבר/ה'} לטיול "${p.trip}".`,
    }),
    booking_change: (p) => ({
      title: `הזמנה חדשה: ${p.booking}`,
      body: `${p.actor} הוסיף/ה ${p.type} חדש/ה "${p.booking}" אל "${p.trip}".`,
    }),
    flight_departed: (p) => ({
      title: `טיסה ${p.flight} המריאה`,
      body: `טיסה ${p.flight} מ-${p.from} ל-${p.to} באוויר.`,
    }),
    flight_delayed: (p) => ({
      title: `טיסה ${p.flight} מתעכבת`,
      body: `טיסה ${p.flight} מ-${p.from} ל-${p.to} מאחרת בכ-${p.delay} דקות.`,
    }),
    flight_landed: (p) => ({
      title: `טיסה ${p.flight} נחתה`,
      body: `טיסה ${p.flight} מ-${p.from} נחתה ב-${p.to}.`,
    }),
    trip_reminder: (p) => ({
      title: `תזכורת לטיול: ${p.trip}`,
      body: `הטיול "${p.trip}" מתקרב!`,
    }),
    todo_due: (p) => ({
      title: `משימה לביצוע: ${p.todo}`,
      body: `"${p.todo}" ב-"${p.trip}" צריכה להתבצע עד ${p.due}.`,
    }),
    vacay_invite: (p) => ({
      title: 'הזמנה לאיחוד חופשות',
      body: `${p.actor} הזמין/ה אתכם לאחד תוכניות חופשה. פתחו את TREK כדי לאשר או לדחות.`,
    }),
    vacay_share: (p) => ({
      title: 'לוח חופשות שותף',
      body: `${p.actor} שיתף/ה איתכם את לוח החופשות. פתחו את TREK כדי לצפות בו.`,
    }),
    collection_invite: (p) => ({
      title: 'הזמנה לאוסף',
      body: `${p.actor} הזמין/ה אתכם לשתף אוסף. פתחו את TREK כדי לאשר או לדחות.`,
    }),
    journey_invite: (p) => ({
      title: `הזמנה ליומן מסע: "${p.journey}"`,
      body: `${p.actor} הוסיף/ה אותך ליומן המסע "${p.journey}". פתח/י את TREK כדי לצפות בו.`,
    }),
    journey_comment: (p) => ({
      title: `תגובה חדשה ב"${p.journey}"`,
      body: `${p.actor} הגיב/ה על "${p.entry}" ביומן המסע "${p.journey}".`,
    }),
    journey_entry_published: (p) => ({
      title: `חדש ב"${p.journey}"`,
      body: `יש משהו חדש לקרוא ביומן המסע "${p.journey}".`,
    }),
    photos_shared: (p) => ({
      title: pluralForm(p.count, 'he', {
        one: 'תמונה אחת שותפה',
        two: 'שתי תמונות שותפו',
        other: `${p.count} תמונות שותפו`,
      }),
      body: pluralForm(p.count, 'he', {
        one: `${p.actor} שיתף/ה תמונה אחת ב-"${p.trip}".`,
        two: `${p.actor} שיתף/ה שתי תמונות ב-"${p.trip}".`,
        other: `${p.actor} שיתף/ה ${p.count} תמונות ב-"${p.trip}".`,
      }),
    }),
    collab_message: (p) => ({
      title: `הודעה חדשה ב-"${p.trip}"`,
      body: `${p.actor}: ${p.preview}`,
    }),
    packing_tagged: (p) => ({
      title: `אריזה: ${p.category}`,
      body: `${p.actor} שייך/ה אתכם לקטגוריית האריזה "${p.category}" ב-"${p.trip}".`,
    }),
    version_available: (p) => ({
      title: 'גרסה חדשה של TREK זמינה',
      body: `TREK ${p.version} זמין עכשיו. היכנסו ללוח הניהול כדי לעדכן.`,
    }),
    replica_failure: (p) => ({
      title: 'כשל בעותק אחסון',
      body:
        `כתיבה לעותק נכשלה ב-'${p.backend}': ${p.op} של ${p.key} — ${p.error}.` +
        (p.suppressed !== '0'
          ? pluralForm(p.suppressed, 'he', {
              one: ' כשל נוסף אחד הוסתר מאז ההתראה האחרונה.',
              two: ' שני כשלים נוספים הוסתרו מאז ההתראה האחרונה.',
              other: ` ${p.suppressed} כשלים נוספים הוסתרו מאז ההתראה האחרונה.`,
            })
          : ''),
    }),
    paddle_region_requested: (p) => ({
      title: 'התבקש אזור חתירה',
      body: `${p.actor} מתכנן/ת טיול חתירה ב-${p.region}. טענו או דחו את נתוני המים שלו באזור הניהול, תחת תוספים.`,
    }),
    synology_session_cleared: () => ({
      title: 'הפעלת Synology נוקתה',
      body: 'חשבון ה-Synology או הכתובת שלכם השתנו. התנתקתם מ-Synology Photos.',
    }),
    wanderer_source_hint: (p) => ({
      title: `מסלול wanderer: ${p.tour}`,
      body:
        p.state === 'changed'
          ? `"${p.tour}" ב-"${p.trip}" השתנה ב-wanderer. פתחו את המסלול ובדקו את המקור שלו כדי לראות כל מה שהשתנה. שום דבר בטיול לא משתנה מעצמו.`
          : p.state === 'unverifiable'
            ? `כבר אי אפשר לבדוק את "${p.tour}" ב-"${p.trip}" ב-wanderer. המסלול בטיול שלכם נשאר כמו שהוא.`
            : `ייתכן ש-"${p.tour}" ב-"${p.trip}" השתנה ב-wanderer. פתחו את המסלול ובדקו את המקור שלו כדי לראות אם כן. שום דבר בטיול לא משתנה מעצמו.`,
    }),
    mail_booking_added: (p) => ({
      title: `נוספה מדוא״ל: ${p.booking}`,
      body:
        p.role === 'traveller'
          ? `${p.actor} הוסיף/ה את "${p.booking}" אל "${p.trip}" מדוא״ל שהועבר.`
          : `"${p.booking}" מהדוא״ל שהעברתם נוספה אל "${p.trip}". אפשר לבטל זאת ב-TREK במשך 7 ימים.`,
    }),
    mail_booking_pending: (p) => ({
      title: 'הזמנות שהועברו לבדיקה',
      body: `הזמנות שהועברו וממתינות לכם ב-TREK: ${p.count}. ליד כל אחת כתוב מדוע לא נוספה אוטומטית.`,
    }),
    mail_ingest_paused: () => ({
      title: 'ייבוא הדואר מושהה',
      body: 'TREK אינו מקבל כרגע הודעות הזמנה שהועברו, לכן המתינו לפני שתעבירו אותן. הכתובות שלכם נשמרות ויעבדו שוב כשהייבוא יחזור, והזמנות שכבר נוספו נשארות בטיולים שלכם.',
    }),
    plugin_notification: (p) => ({ title: p.title ?? '', body: p.body ?? '' }),
  },
  passwordReset: {
    subject: 'איפוס הסיסמה שלכם',
    greeting: 'שלום',
    body: 'קיבלנו בקשה לאפס את הסיסמה של חשבון ה-TREK שלכם. לחצו על הכפתור למטה כדי להגדיר סיסמה חדשה.',
    ctaIntro: 'איפוס סיסמה',
    expiry: 'הקישור יפוג בעוד 60 דקות.',
    ignore: 'אם לא ביקשתם זאת, אפשר להתעלם מהאימייל — הסיסמה שלכם לא תשתנה.',
  },
  journeySubscription: {
    confirmSubject: 'אישור המינוי ל"{journey}"',
    confirmBody:
      'ביקשת לקבל אימייל כשמשהו חדש מופיע ביומן המסע "{journey}". אשר/י את הכתובת שלך כדי להתחיל. אם לא ביקשת זאת, התעלם/י מהאימייל הזה ולא יישלח דבר נוסף.',
    confirmCta: 'אישור המינוי',
    digestSubject: 'חדש ב"{journey}"',
    digestIntro: 'יש משהו חדש לקרוא ב"{journey}":',
    digestCta: 'לקריאת היומן',
    footer: 'קיבלת אימייל זה כי את/ה עוקב/ת אחרי יומן המסע הזה.',
    unsubscribe: 'ביטול המינוי',
  },
};

export default he;
