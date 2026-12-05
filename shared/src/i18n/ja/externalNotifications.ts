import type { NotificationLocale } from '../externalNotifications/types';

const ja: NotificationLocale = {
  email: {
    footer: 'TREKで通知を有効にしているため、このメールが届きました。',
    manage: '設定で通知設定を管理',
    madeWith: 'Made with',
    openTrek: 'TREKを開く',
  },
  events: {
    trip_invite: (p) => ({
      title: `「${p.trip}」への旅行招待`,
      body: `${p.actor}が${p.invitee || 'メンバー'}を「${p.trip}」の旅行に招待しました。`,
    }),
    booking_change: (p) => ({
      title: `新しい予約：${p.booking}`,
      body: `${p.actor}が「${p.trip}」に「${p.booking}」（${p.type}）を追加しました。`,
    }),
    flight_departed: (p) => ({
      title: `${p.flight}が出発しました`,
      body: `${p.from}発${p.to}行きの${p.flight}は飛行中です。`,
    }),
    flight_delayed: (p) => ({
      title: `${p.flight}に遅れ`,
      body: `${p.from}発${p.to}行きの${p.flight}は予定より約${p.delay}分遅れています。`,
    }),
    flight_landed: (p) => ({
      title: `${p.flight}が着陸しました`,
      body: `${p.from}発の${p.flight}が${p.to}に着陸しました。`,
    }),
    trip_reminder: (p) => ({
      title: `旅行リマインダー：${p.trip}`,
      body: `「${p.trip}」の旅行が近づいています！`,
    }),
    todo_due: (p) => ({
      title: `期限のタスク：${p.todo}`,
      body: `「${p.trip}」の「${p.todo}」は${p.due}が期限です。`,
    }),
    vacay_invite: (p) => ({
      title: 'Vacay Fusion招待',
      body: `${p.actor}が休暇プランの統合に招待しています。TREKを開いて承認または拒否してください。`,
    }),
    vacay_share: (p) => ({
      title: 'Vacayカレンダーが共有されました',
      body: `${p.actor}が休暇カレンダーを共有しました。TREKを開いて確認してください。`,
    }),
    collection_invite: (p) => ({
      title: 'コレクション招待',
      body: `${p.actor}がコレクションの共有に招待しています。TREKを開いて承認または拒否してください。`,
    }),
    journey_invite: (p) => ({
      title: `日記への招待:「${p.journey}」`,
      body: `${p.actor}さんがあなたを日記「${p.journey}」に追加しました。TREKを開いてご覧ください。`,
    }),
    journey_comment: (p) => ({
      title: `「${p.journey}」に新しいコメント`,
      body: `${p.actor}さんが日記「${p.journey}」の「${p.entry}」にコメントしました。`,
    }),
    journey_entry_published: (p) => ({
      title: `「${p.journey}」の新着`,
      body: `日記「${p.journey}」に新しく読める内容があります。`,
    }),
    photos_shared: (p) => ({
      title: `${p.count}枚の写真が共有されました`,
      body: `${p.actor}が「${p.trip}」で${p.count}枚の写真を共有しました。`,
    }),
    collab_message: (p) => ({
      title: `「${p.trip}」の新しいメッセージ`,
      body: `${p.actor}：${p.preview}`,
    }),
    packing_tagged: (p) => ({
      title: `パッキング：${p.category}`,
      body: `${p.actor}が「${p.trip}」の「${p.category}」カテゴリにあなたを割り当てました。`,
    }),
    version_available: (p) => ({
      title: '新しいTREKバージョンが利用可能',
      body: `TREK ${p.version}が利用可能になりました。管理パネルからアップデートしてください。`,
    }),
    replica_failure: (p) => ({
      title: 'ストレージレプリカの障害',
      body:
        `レプリカ '${p.backend}' への書き込みに失敗しました：${p.op} / ${p.key} — ${p.error}。` +
        (p.suppressed !== '0' ? `前回の通知以降、${p.suppressed}件の追加の失敗が抑制されました。` : ''),
    }),
    paddle_region_requested: (p) => ({
      title: 'パドル地域のリクエスト',
      body: `${p.actor}が${p.region}でパドルツアーを計画しています。管理画面のアドオンで水域データを読み込むか却下してください。`,
    }),
    synology_session_cleared: () => ({
      title: 'Synologyセッションがクリアされました',
      body: 'SynologyアカウントまたはURLが変更されました。Synology Photosからログアウトされました。',
    }),
    wanderer_source_hint: (p) => ({
      title: `wanderer のトレイル: ${p.tour}`,
      body:
        p.state === 'changed'
          ? `「${p.trip}」の「${p.tour}」が wanderer で変更されました。ツアーを開いてソースを確認すると、すべての変更を確認できます。旅行の内容が勝手に変わることはありません。`
          : p.state === 'unverifiable'
            ? `「${p.trip}」の「${p.tour}」は wanderer で確認できなくなりました。旅行内のツアーはそのまま残ります。`
            : `「${p.trip}」の「${p.tour}」が wanderer で変更された可能性があります。ツアーを開いてソースを確認してください。旅行の内容が勝手に変わることはありません。`,
    }),
    mail_booking_added: (p) => ({
      title: `メールから追加: ${p.booking}`,
      body:
        p.role === 'traveller'
          ? `${p.actor} が転送メールから「${p.booking}」を「${p.trip}」に追加しました。`
          : `転送したメールの「${p.booking}」を「${p.trip}」に追加しました。TREK で 7 日間は元に戻せます。`,
    }),
    mail_booking_pending: (p) => ({
      title: '確認待ちの転送予約',
      body: `TREK に確認待ちの転送予約があります: ${p.count} 件。それぞれに自動で追加されなかった理由が表示されます。`,
    }),
    mail_ingest_paused: () => ({
      title: 'メール取り込みを一時停止中',
      body: 'TREK は現在、転送された予約メールを受け付けていないため、転送はしばらくお待ちください。アドレスはそのまま残り、取り込みが再開されると再び使えます。すでに追加された予約は旅行に残ります。',
    }),
    plugin_notification: (p) => ({ title: p.title ?? '', body: p.body ?? '' }),
  },
  passwordReset: {
    subject: 'パスワードをリセット',
    greeting: 'こんにちは',
    body: 'TREKアカウントのパスワードリセットリクエストを受け付けました。以下のボタンをクリックして新しいパスワードを設定してください。',
    ctaIntro: 'パスワードをリセット',
    expiry: 'このリンクは60分後に期限切れになります。',
    ignore: 'このリクエストをご自身でしていない場合は、このメールを無視してください — パスワードは変更されません。',
  },
  journeySubscription: {
    confirmSubject: '「{journey}」の購読を確認してください',
    confirmBody:
      '日記「{journey}」に新しい内容が追加されたときにメールを受け取るよう依頼されました。開始するにはアドレスを確認してください。心当たりがない場合はこのメールを無視してください。これ以上何も送信されません。',
    confirmCta: '購読を確認',
    digestSubject: '「{journey}」の新着',
    digestIntro: '「{journey}」に新しく読める内容があります:',
    digestCta: '日記を読む',
    footer: 'この日記をフォローしているため、このメールをお送りしています。',
    unsubscribe: '購読を解除',
  },
};

export default ja;
