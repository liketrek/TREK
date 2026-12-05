import type { NotificationLocale } from '../externalNotifications/types';

const th: NotificationLocale = {
  email: {
    footer: 'คุณได้รับข้อความนี้เนื่องจากเปิดใช้การแจ้งเตือนใน TREK',
    manage: 'จัดการการตั้งค่าในหน้าการตั้งค่า',
    madeWith: 'สร้างด้วย',
    openTrek: 'เปิด TREK',
  },
  events: {
    trip_invite: (p) => ({
      title: `คำเชิญเข้าร่วมทริป: "${p.trip}"`,
      body: `${p.actor} เชิญ ${p.invitee || 'สมาชิก'} ให้เข้าร่วมทริป "${p.trip}"`,
    }),
    booking_change: (p) => ({
      title: `การจองใหม่: ${p.booking}`,
      body: `${p.actor} เพิ่ม${p.type}ใหม่ "${p.booking}" ลงใน "${p.trip}"`,
    }),
    flight_departed: (p) => ({
      title: `เที่ยวบิน ${p.flight} ออกเดินทางแล้ว`,
      body: `เที่ยวบิน ${p.flight} จาก ${p.from} ไป ${p.to} อยู่บนอากาศแล้ว`,
    }),
    flight_delayed: (p) => ({
      title: `เที่ยวบิน ${p.flight} ล่าช้า`,
      body: `เที่ยวบิน ${p.flight} จาก ${p.from} ไป ${p.to} ล่าช้ากว่ากำหนดประมาณ ${p.delay} นาที`,
    }),
    flight_landed: (p) => ({
      title: `เที่ยวบิน ${p.flight} ลงจอดแล้ว`,
      body: `เที่ยวบิน ${p.flight} จาก ${p.from} ลงจอดที่ ${p.to} แล้ว`,
    }),
    trip_reminder: (p) => ({
      title: `แจ้งเตือนทริป: ${p.trip}`,
      body: `ทริป "${p.trip}" ของคุณกำลังจะมาถึงเร็ว ๆ นี้!`,
    }),
    todo_due: (p) => ({
      title: `งานที่ถึงกำหนด: ${p.todo}`,
      body: `"${p.todo}" ใน "${p.trip}" ครบกำหนดวันที่ ${p.due}`,
    }),
    vacay_invite: (p) => ({
      title: 'คำเชิญรวมปฏิทินวันลา',
      body: `${p.actor} เชิญคุณให้รวมแผนวันลา เปิด TREK เพื่อยอมรับหรือปฏิเสธ`,
    }),
    vacay_share: (p) => ({
      title: 'แชร์ปฏิทินวันลาแล้ว',
      body: `${p.actor} แชร์ปฏิทินวันลาของตนกับคุณ เปิด TREK เพื่อดู`,
    }),
    collection_invite: (p) => ({
      title: 'คำเชิญให้แชร์คอลเลกชัน',
      body: `${p.actor} เชิญคุณให้แชร์คอลเลกชัน เปิด TREK เพื่อยอมรับหรือปฏิเสธ`,
    }),
    journey_invite: (p) => ({
      title: `คำเชิญเข้าร่วมการเดินทาง: "${p.journey}"`,
      body: `${p.actor} เพิ่มคุณในการเดินทาง "${p.journey}" แล้ว เปิด TREK เพื่อดู`,
    }),
    journey_comment: (p) => ({
      title: `ความคิดเห็นใหม่ใน "${p.journey}"`,
      body: `${p.actor} แสดงความคิดเห็นใน "${p.entry}" ของการเดินทาง "${p.journey}"`,
    }),
    journey_entry_published: (p) => ({
      title: `มีสิ่งใหม่ใน "${p.journey}"`,
      body: `มีสิ่งใหม่ให้อ่านในการเดินทาง "${p.journey}"`,
    }),
    photos_shared: (p) => ({
      title: `แชร์รูปภาพ ${p.count} รูปแล้ว`,
      body: `${p.actor} แชร์รูปภาพ ${p.count} รูปใน "${p.trip}"`,
    }),
    collab_message: (p) => ({
      title: `ข้อความใหม่ใน "${p.trip}"`,
      body: `${p.actor}: ${p.preview}`,
    }),
    packing_tagged: (p) => ({
      title: `รายการจัดกระเป๋า: ${p.category}`,
      body: `${p.actor} มอบหมายหมวดหมู่รายการจัดกระเป๋า "${p.category}" ให้คุณใน "${p.trip}"`,
    }),
    version_available: (p) => ({
      title: 'มี TREK เวอร์ชันใหม่',
      body: `TREK ${p.version} พร้อมใช้งานแล้ว ไปที่แผงผู้ดูแลระบบเพื่ออัปเดต`,
    }),
    replica_failure: (p) => ({
      title: 'การจำลองที่เก็บข้อมูลล้มเหลว',
      body:
        `การเขียนไปยังแบบจำลอง '${p.backend}' ล้มเหลว: ${p.op} ของ ${p.key} — ${p.error}.` +
        (p.suppressed !== '0' ? ` ตั้งแต่การแจ้งเตือนครั้งก่อน ยังมีความล้มเหลวอีก ${p.suppressed} ครั้งที่ไม่ได้แจ้งเตือนแยก` : ''),
    }),
    paddle_region_requested: (p) => ({
      title: 'มีคำขอภูมิภาคพายเรือ',
      body: `${p.actor} กำลังวางแผนทริปพายเรือใน ${p.region} โหลดหรือปฏิเสธข้อมูลแหล่งน้ำได้ในส่วนผู้ดูแลที่ส่วนเสริม`,
    }),
    synology_session_cleared: () => ({
      title: 'ล้างเซสชัน Synology แล้ว',
      body: 'บัญชีหรือ URL ของ Synology เปลี่ยนแปลง คุณจึงออกจากระบบ Synology Photos แล้ว',
    }),
    wanderer_source_hint: (p) => ({
      title: `เส้นทาง wanderer: ${p.tour}`,
      body:
        p.state === 'changed'
          ? `"${p.tour}" ใน "${p.trip}" ถูกเปลี่ยนใน wanderer เปิดทัวร์และตรวจแหล่งที่มาเพื่อดูการเปลี่ยนแปลงทั้งหมด ไม่มีสิ่งใดในทริปเปลี่ยนเอง`
          : p.state === 'unverifiable'
            ? `"${p.tour}" ใน "${p.trip}" ตรวจใน wanderer ไม่ได้อีกต่อไป ทัวร์ในทริปของคุณยังคงเหมือนเดิม`
            : `"${p.tour}" ใน "${p.trip}" อาจเปลี่ยนแปลงใน wanderer เปิดทัวร์และตรวจแหล่งที่มา ไม่มีสิ่งใดในทริปเปลี่ยนเอง`,
    }),
    mail_booking_added: (p) => ({
      title: `เพิ่มจากอีเมล: ${p.booking}`,
      body:
        p.role === 'traveller'
          ? `${p.actor} เพิ่ม "${p.booking}" ลงใน "${p.trip}" จากอีเมลที่ส่งต่อ`
          : `เพิ่ม "${p.booking}" จากอีเมลที่คุณส่งต่อลงใน "${p.trip}" แล้ว คุณเลิกทำได้ใน TREK ภายใน 7 วัน`,
    }),
    mail_booking_pending: (p) => ({
      title: 'การจองที่ส่งต่อซึ่งรอตรวจสอบ',
      body: `การจองที่ส่งต่อซึ่งรอคุณอยู่ใน TREK: ${p.count} แต่ละรายการบอกเหตุผลที่ไม่ได้เพิ่มเองโดยอัตโนมัติ`,
    }),
    mail_ingest_paused: () => ({
      title: 'หยุดการนำเข้าอีเมลชั่วคราว',
      body: 'ขณะนี้ TREK ยังไม่รับอีเมลการจองที่ส่งต่อมา โปรดรอก่อนส่งต่อ ที่อยู่ของคุณยังคงอยู่และจะใช้งานได้อีกครั้งเมื่อการนำเข้ากลับมา และการจองที่เพิ่มแล้วยังคงอยู่ในทริปของคุณ',
    }),
    plugin_notification: (p) => ({ title: p.title ?? '', body: p.body ?? '' }),
  },
  passwordReset: {
    subject: 'รีเซ็ตรหัสผ่านของคุณ',
    greeting: 'สวัสดี',
    body: 'เราได้รับคำขอรีเซ็ตรหัสผ่านสำหรับบัญชี TREK ของคุณ คลิกปุ่มด้านล่างเพื่อตั้งรหัสผ่านใหม่',
    ctaIntro: 'รีเซ็ตรหัสผ่าน',
    expiry: 'ลิงก์นี้จะหมดอายุใน 60 นาที',
    ignore: 'หากคุณไม่ได้ส่งคำขอนี้ คุณสามารถละเว้นอีเมลนี้ได้อย่างปลอดภัย — รหัสผ่านของคุณจะไม่เปลี่ยนแปลง',
  },
  journeySubscription: {
    confirmSubject: 'ยืนยันการติดตาม "{journey}"',
    confirmBody:
      'คุณขอรับอีเมลเมื่อมีสิ่งใหม่ในการเดินทาง "{journey}" ยืนยันที่อยู่อีเมลของคุณเพื่อเริ่มต้น หากไม่ใช่คุณ โปรดเพิกเฉยต่ออีเมลนี้ แล้วจะไม่มีการส่งอะไรอีก',
    confirmCta: 'ยืนยันการติดตาม',
    digestSubject: 'มีสิ่งใหม่ใน "{journey}"',
    digestIntro: 'มีสิ่งใหม่ให้อ่านใน "{journey}":',
    digestCta: 'อ่านการเดินทาง',
    footer: 'คุณได้รับอีเมลนี้เพราะคุณติดตามการเดินทางนี้',
    unsubscribe: 'เลิกติดตาม',
  },
};

export default th;
