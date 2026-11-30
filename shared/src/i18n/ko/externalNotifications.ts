import type { NotificationLocale } from '../externalNotifications/types';

const ko: NotificationLocale = {
  email: {
    footer: 'TREK에서 알림을 활성화했기 때문에 이 이메일을 받으셨습니다.',
    manage: '설정에서 환경설정 관리',
    madeWith: 'Made with',
    openTrek: 'TREK 열기',
  },
  events: {
    trip_invite: (p) => ({
      title: `"${p.trip}" 여행 초대`,
      body: `${p.actor}이(가) ${p.invitee || '멤버'}를 "${p.trip}" 여행에 초대했습니다.`,
    }),
    booking_change: (p) => ({
      title: `새 예약: ${p.booking}`,
      body: `${p.actor}이(가) "${p.trip}"에 "${p.booking}" (${p.type}) 예약을 추가했습니다.`,
    }),
    flight_departed: (p) => ({
      title: `${p.flight} 출발`,
      body: `${p.from}발 ${p.to}행 ${p.flight}편이 비행 중입니다.`,
    }),
    flight_delayed: (p) => ({
      title: `${p.flight} 지연`,
      body: `${p.from}발 ${p.to}행 ${p.flight}편이 예정보다 약 ${p.delay}분 늦어지고 있습니다.`,
    }),
    flight_landed: (p) => ({
      title: `${p.flight} 착륙`,
      body: `${p.from}발 ${p.flight}편이 ${p.to}에 착륙했습니다.`,
    }),
    trip_reminder: (p) => ({
      title: `여행 알림: ${p.trip}`,
      body: `"${p.trip}" 여행이 곧 시작됩니다!`,
    }),
    todo_due: (p) => ({
      title: `할 일 마감: ${p.todo}`,
      body: `"${p.trip}"의 "${p.todo}"은(는) ${p.due}에 마감됩니다.`,
    }),
    vacay_invite: (p) => ({
      title: 'Vacay Fusion 초대',
      body: `${p.actor}이(가) 휴가 계획을 합치도록 초대했습니다. TREK을 열어 수락하거나 거절하세요.`,
    }),
    vacay_share: (p) => ({
      title: 'Vacay 캘린더 공유됨',
      body: `${p.actor}이(가) 휴가 캘린더를 공유했습니다. TREK을 열어 확인하세요.`,
    }),
    collection_invite: (p) => ({
      title: '컬렉션 초대',
      body: `${p.actor}이(가) 컬렉션 공유에 초대했습니다. TREK을 열어 수락하거나 거절하세요.`,
    }),
    journey_invite: (p) => ({
      title: `여정 초대: "${p.journey}"`,
      body: `${p.actor}님이 회원님을 여정 "${p.journey}"에 추가했습니다. TREK을 열어 확인하세요.`,
    }),
    journey_comment: (p) => ({
      title: `"${p.journey}"에 새 댓글`,
      body: `${p.actor}님이 여정 "${p.journey}"의 "${p.entry}"에 댓글을 남겼습니다.`,
    }),
    journey_entry_published: (p) => ({
      title: `"${p.journey}"의 새 소식`,
      body: `여정 "${p.journey}"에 새로 읽을 내용이 있습니다.`,
    }),
    photos_shared: (p) => ({
      title: `사진 ${p.count}장이 공유되었습니다`,
      body: `${p.actor}이(가) "${p.trip}"에서 사진 ${p.count}장을 공유했습니다.`,
    }),
    collab_message: (p) => ({
      title: `"${p.trip}"의 새 메시지`,
      body: `${p.actor}: ${p.preview}`,
    }),
    packing_tagged: (p) => ({
      title: `짐 꾸리기: ${p.category}`,
      body: `${p.actor}이(가) "${p.trip}"의 "${p.category}" 카테고리에 당신을 할당했습니다.`,
    }),
    version_available: (p) => ({
      title: '새 TREK 버전 사용 가능',
      body: `TREK ${p.version}을 사용할 수 있습니다. 관리자 패널에서 업데이트하세요.`,
    }),
    replica_failure: (p) => ({
      title: '스토리지 복제본 오류',
      body:
        `복제본 '${p.backend}'에 쓰기가 실패했습니다: ${p.op} / ${p.key} — ${p.error}.` +
        (p.suppressed !== '0' ? ` 마지막 알림 이후 실패가 ${p.suppressed}건 더 있었지만 따로 알리지 않았습니다.` : ''),
    }),
    paddle_region_requested: (p) => ({
      title: '패들 지역 요청',
      body: `${p.actor}님이 ${p.region}에서 패들 투어를 계획하고 있습니다. 관리 화면의 애드온에서 수역 데이터를 불러오거나 거절하세요.`,
    }),
    synology_session_cleared: () => ({
      title: 'Synology 세션이 초기화되었습니다',
      body: 'Synology 계정 또는 URL이 변경되었습니다. Synology Photos에서 로그아웃되었습니다.',
    }),
    wanderer_source_hint: (p) => ({
      title: `wanderer 트레일: ${p.tour}`,
      body:
        p.state === 'changed'
          ? `"${p.trip}"의 "${p.tour}"이(가) wanderer에서 변경되었습니다. 투어를 열고 소스를 확인하면 모든 변경을 볼 수 있습니다. 여행의 내용은 저절로 바뀌지 않습니다.`
          : p.state === 'unverifiable'
            ? `"${p.trip}"의 "${p.tour}"은(는) 더 이상 wanderer에서 확인할 수 없습니다. 여행의 투어는 그대로 유지됩니다.`
            : `"${p.trip}"의 "${p.tour}"이(가) wanderer에서 바뀌었을 수 있습니다. 투어를 열고 소스를 확인하세요. 여행의 내용은 저절로 바뀌지 않습니다.`,
    }),
    mail_booking_added: (p) => ({
      title: `메일에서 추가됨: ${p.booking}`,
      body:
        p.role === 'traveller'
          ? `${p.actor} 님이 전달된 메일에서 "${p.booking}"을(를) "${p.trip}"에 추가했습니다.`
          : `전달한 메일의 "${p.booking}"이(가) "${p.trip}"에 추가되었습니다. TREK에서 7일 동안 실행 취소할 수 있습니다.`,
    }),
    mail_booking_pending: (p) => ({
      title: '검토할 전달된 예약',
      body: `TREK에서 검토를 기다리는 전달된 예약: ${p.count}개. 각 예약에 자동으로 추가되지 않은 이유가 표시됩니다.`,
    }),
    mail_ingest_paused: () => ({
      title: '메일 가져오기 일시 중지됨',
      body: 'TREK은 당분간 전달된 예약 메일을 받지 않으니 전달을 잠시 미뤄 주세요. 주소는 그대로 유지되며 가져오기가 다시 시작되면 다시 작동하고, 이미 추가된 예약은 여행에 그대로 남습니다.',
    }),
    plugin_notification: (p) => ({ title: p.title ?? '', body: p.body ?? '' }),
  },
  passwordReset: {
    subject: '비밀번호 재설정',
    greeting: '안녕하세요',
    body: 'TREK 계정 비밀번호 재설정 요청을 받았습니다. 아래 버튼을 클릭하여 새 비밀번호를 설정하세요.',
    ctaIntro: '비밀번호 재설정',
    expiry: '이 링크는 60분 후에 만료됩니다.',
    ignore: '본인이 요청하지 않으셨다면 이 이메일을 무시하셔도 됩니다 — 비밀번호는 변경되지 않습니다.',
  },
  journeySubscription: {
    confirmSubject: '"{journey}" 구독을 확인하세요',
    confirmBody:
      '여정 "{journey}"에 새 소식이 올라오면 이메일을 받도록 요청하셨습니다. 시작하려면 주소를 확인하세요. 본인이 요청하지 않았다면 이 이메일을 무시하세요. 더 이상 아무것도 보내지 않습니다.',
    confirmCta: '구독 확인',
    digestSubject: '"{journey}"의 새 소식',
    digestIntro: '"{journey}"에 새로 읽을 내용이 있습니다:',
    digestCta: '여정 읽기',
    footer: '이 여정을 팔로우하고 있어 이 이메일을 받았습니다.',
    unsubscribe: '구독 취소',
  },
};

export default ko;
