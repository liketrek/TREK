import type { TranslationStrings } from '../types';

const trips: TranslationStrings = {
  'trips.memberRemoved': '{username} を削除しました',
  'trips.memberRemoveError': '削除に失敗しました',
  'trips.memberAdded': '{username} を追加しました',
  'trips.memberAddError': '追加に失敗しました',
  'trips.reminder': 'リマインダー',
  'trips.reminderNone': 'なし',
  'trips.reminderDay': '日',
  'trips.reminderDays': '日',
  'trips.reminderCustom': 'カスタム',
  'trips.reminderDaysBefore': '出発前',
  'trips.reminderDisabledHint': '旅行のリマインダーは無効です。管理 > 通知 > 旅行リマインダーから有効にしてください。',
  'trips.routeExcludedByDefault': '既定で場所をルートから外す',
  'trips.routeExcludedByDefaultHint':
    'これから日に追加する場所は、最初からルート外になります。走行で通る場所には「ルートに戻す」を使ってください。すでに予定済みの場所は設定がそのまま残ります。',
};
export default trips;
