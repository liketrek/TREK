import type { NotificationLocale } from '../externalNotifications/types';
import { pluralForm } from '../plural';

const zh: NotificationLocale = {
  email: {
    footer: '您收到此邮件是因为您在 TREK 中启用了通知。',
    manage: '管理偏好设置',
    madeWith: 'Made with',
    openTrek: '打开 TREK',
  },
  events: {
    trip_invite: (p) => ({
      title: `邀请加入"${p.trip}"`,
      body: `${p.actor} 邀请了 ${p.invitee || '成员'} 加入旅行"${p.trip}"。`,
    }),
    booking_change: (p) => ({
      title: `新预订：${p.booking}`,
      body: `${p.actor} 在"${p.trip}"中添加了预订"${p.booking}"（${p.type}）。`,
    }),
    flight_departed: (p) => ({
      title: `${p.flight}已起飞`,
      body: `从${p.from}飞往${p.to}的${p.flight}已在空中。`,
    }),
    flight_delayed: (p) => ({
      title: `${p.flight}延误`,
      body: `从${p.from}飞往${p.to}的${p.flight}比计划晚约${p.delay}分钟。`,
    }),
    flight_landed: (p) => ({
      title: `${p.flight}已降落`,
      body: `从${p.from}出发的${p.flight}已降落在${p.to}。`,
    }),
    trip_reminder: (p) => ({
      title: `旅行提醒：${p.trip}`,
      body: `你的旅行"${p.trip}"即将开始！`,
    }),
    todo_due: (p) => ({
      title: `待办事项即将到期：${p.todo}`,
      body: `"${p.trip}" 中的"${p.todo}"将于 ${p.due} 到期。`,
    }),
    vacay_invite: (p) => ({
      title: '假期合并邀请',
      body: `${p.actor} 邀请你合并假期计划。打开 TREK 接受或拒绝。`,
    }),
    vacay_share: (p) => ({
      title: 'Vacay 日历共享',
      body: `${p.actor} 与你共享了假期日历。打开 TREK 查看。`,
    }),
    collection_invite: (p) => ({
      title: '收藏邀请',
      body: `${p.actor} 邀请你共享收藏。打开 TREK 接受或拒绝。`,
    }),
    journey_invite: (p) => ({
      title: `旅程邀请：“${p.journey}”`,
      body: `${p.actor} 将你添加到旅程“${p.journey}”。打开 TREK 查看。`,
    }),
    journey_comment: (p) => ({
      title: `“${p.journey}”有新评论`,
      body: `${p.actor} 评论了旅程“${p.journey}”中的“${p.entry}”。`,
    }),
    journey_entry_published: (p) => ({
      title: `“${p.journey}”有新内容`,
      body: `旅程“${p.journey}”有新内容可读。`,
    }),
    photos_shared: (p) => ({
      title: pluralForm(p.count, 'zh', { other: `${p.count} 张照片已分享` }),
      body: pluralForm(p.count, 'zh', { other: `${p.actor} 在"${p.trip}"中分享了 ${p.count} 张照片。` }),
    }),
    collab_message: (p) => ({
      title: `"${p.trip}"中的新消息`,
      body: `${p.actor}：${p.preview}`,
    }),
    packing_tagged: (p) => ({
      title: `行李清单：${p.category}`,
      body: `${p.actor} 将你分配到"${p.trip}"中的"${p.category}"类别。`,
    }),
    version_available: (p) => ({
      title: '新版 TREK 可用',
      body: `TREK ${p.version} 现已可用。请前往管理面板进行更新。`,
    }),
    replica_failure: (p) => ({
      title: '存储副本故障',
      body:
        `写入副本 '${p.backend}' 失败：${p.op} / ${p.key} — ${p.error}。` +
        (p.suppressed !== '0'
          ? pluralForm(p.suppressed, 'zh', { other: `自上次通知以来，另有 ${p.suppressed} 次失败未单独通知。` })
          : ''),
    }),
    paddle_region_requested: (p) => ({
      title: '划桨区域申请',
      body: `${p.actor} 正在 ${p.region} 规划划桨行程。请在管理后台的附加组件中加载或拒绝其水域数据。`,
    }),
    synology_session_cleared: () => ({
      title: 'Synology 会话已清除',
      body: '您的 Synology 账户或 URL 已更改，您已退出 Synology Photos。',
    }),
    wanderer_source_hint: (p) => ({
      title: `wanderer 路线: ${p.tour}`,
      body:
        p.state === 'changed'
          ? `“${p.trip}”中的“${p.tour}”已在 wanderer 中更改。打开行程并检查其来源即可查看所有变化。旅行中的内容不会自行改变。`
          : p.state === 'unverifiable'
            ? `“${p.trip}”中的“${p.tour}”已无法在 wanderer 中检查。你旅行中的行程保持不变。`
            : `“${p.trip}”中的“${p.tour}”可能已在 wanderer 中变化。请打开行程并检查其来源。旅行中的内容不会自行改变。`,
    }),
    mail_booking_added: (p) => ({
      title: `从邮件添加：${p.booking}`,
      body:
        p.role === 'traveller'
          ? `${p.actor} 从转发的邮件中将“${p.booking}”添加到“${p.trip}”。`
          : `你转发的邮件中的“${p.booking}”已添加到“${p.trip}”。7 天内可以在 TREK 中撤销。`,
    }),
    mail_booking_pending: (p) => ({
      title: '待查看的转发预订',
      body: `TREK 中共有 ${p.count} 条等待你处理的转发预订。每一条都说明了为什么没有自动添加。`,
    }),
    mail_ingest_paused: () => ({
      title: '邮件导入已暂停',
      body: 'TREK 暂时不接收转发的预订邮件，请先不要转发。你的地址会保留，导入恢复后即可再次使用，已添加的预订仍保留在你的行程中。',
    }),
    plugin_notification: (p) => ({ title: p.title ?? '', body: p.body ?? '' }),
  },
  passwordReset: {
    subject: '重置您的密码',
    greeting: '您好',
    body: '我们收到了重置您的 TREK 账户密码的请求。点击下方按钮设置新密码。',
    ctaIntro: '重置密码',
    expiry: '此链接将在 60 分钟后失效。',
    ignore: '如果这不是您本人的请求，可以忽略本邮件 — 您的密码不会改变。',
  },
  journeySubscription: {
    confirmSubject: '请确认订阅“{journey}”',
    confirmBody:
      '你请求在旅程“{journey}”有新内容时收到邮件。请确认你的邮箱地址以开始接收。如果这不是你本人的操作，请忽略此邮件，之后不会再发送任何内容。',
    confirmCta: '确认订阅',
    digestSubject: '“{journey}”有新内容',
    digestIntro: '“{journey}”有新内容可读：',
    digestCta: '阅读旅程',
    footer: '你收到此邮件是因为你关注了这段旅程。',
    unsubscribe: '退订',
  },
};

export default zh;
