import type { TranslationStrings } from '../types';

const trips: TranslationStrings = {
  'trips.memberRemoved': '{username} 제거됨',
  'trips.memberRemoveError': '제거 실패',
  'trips.memberAdded': '{username} 추가됨',
  'trips.memberAddError': '추가 실패',
  'trips.reminder': '리마인더',
  'trips.reminderNone': '없음',
  'trips.reminderDay': '일',
  'trips.reminderDays': '일',
  'trips.reminderCustom': '직접 설정',
  'trips.reminderDaysBefore': '일 전 출발',
  'trips.reminderDisabledHint':
    '여행 리마인더가 비활성화되어 있습니다. 관리자 > 알림 > 여행 리마인더에서 활성화하세요.',
  'trips.routeExcludedByDefault': '기본적으로 장소를 경로에서 제외',
  'trips.routeExcludedByDefaultHint':
    '이제부터 하루에 추가한 장소는 경로에서 제외된 상태로 시작합니다. 지나가는 장소에는 ‘경로에 다시 추가’를 사용하세요. 이미 계획된 장소는 설정이 그대로 유지됩니다.',
};
export default trips;
