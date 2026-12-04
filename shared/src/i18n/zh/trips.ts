import type { TranslationStrings } from '../types';

const trips: TranslationStrings = {
  'trips.memberRemoved': '{username} 已移除',
  'trips.memberRemoveError': '移除失败',
  'trips.memberAdded': '{username} 已添加',
  'trips.memberAddError': '添加失败',
  'trips.reminder': '提醒',
  'trips.reminderNone': '无',
  'trips.reminderDay': '天',
  'trips.reminderDays': '天',
  'trips.reminderCustom': '自定义',
  'trips.reminderDaysBefore': '天前提醒',
  'trips.reminderDisabledHint': '旅行提醒已禁用。请在管理 > 通知 > 行程提醒中启用。',
  'trips.routeExcludedByDefault': '默认将地点排除在路线之外',
  'trips.routeExcludedByDefaultHint':
    '从现在起，添加到某天的地点一开始不在路线内；对行程经过的地点使用“重新加入路线”。已安排的地点保留原有设置。',
};
export default trips;
