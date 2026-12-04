import type { TranslationStrings } from '../types';

const trips: TranslationStrings = {
  'trips.memberRemoved': '{username} 已移除',
  'trips.memberRemoveError': '移除失敗',
  'trips.memberAdded': '{username} 已新增',
  'trips.memberAddError': '新增失敗',
  'trips.reminder': '提醒',
  'trips.reminderNone': '無',
  'trips.reminderDay': '天',
  'trips.reminderDays': '天',
  'trips.reminderCustom': '自定義',
  'trips.reminderDaysBefore': '天前提醒',
  'trips.reminderDisabledHint': '旅行提醒已停用。請在管理 > 通知 > 行程提醒中啟用。',
  'trips.routeExcludedByDefault': '預設將地點排除在路線之外',
  'trips.routeExcludedByDefaultHint':
    '從現在起，加入某天的地點一開始不在路線內；對行程經過的地點使用「重新加入路線」。已安排的地點保留原有設定。',
};
export default trips;
