import type { TranslationStrings } from '../types';

const trips: TranslationStrings = {
  'trips.memberRemoved': '{username} ถูกลบออก',
  'trips.memberRemoveError': 'ลบไม่สำเร็จ',
  'trips.memberAdded': '{username} เพิ่มแล้ว',
  'trips.memberAddError': 'เพิ่มไม่สำเร็จ',
  'trips.reminder': 'คำเตือน',
  'trips.reminderNone': 'ไม่มี',
  'trips.reminderDay': 'วัน',
  'trips.reminderDays': 'วัน',
  'trips.reminderCustom': 'กำหนดเอง',
  'trips.reminderDaysBefore': 'วันก่อนออกเดินทาง',
  'trips.reminderDisabledHint': 'การแจ้งเตือนการเดินทางถูกปิดใช้งาน เปิดใช้งานได้ในผู้ดูแลระบบ > การแจ้งเตือน > การแจ้งเตือนการเดินทาง',
  'trips.routeExcludedByDefault': 'ไม่รวมสถานที่ในเส้นทางโดยค่าเริ่มต้น',
  'trips.routeExcludedByDefaultHint':
    'นับจากนี้ สถานที่ที่เพิ่มลงในวันจะเริ่มต้นนอกเส้นทาง ใช้ เพิ่มกลับเข้าเส้นทาง กับสถานที่ที่การขับรถผ่าน สถานที่ที่วางแผนไว้แล้วจะคงการตั้งค่าเดิม',
};
export default trips;
