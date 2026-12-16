/**
 * ระบบลงเวลาด้วยบัตร NFC — โรงเรียนบาลีสาธิตศึกษา มจร วิทยาเขตเชียงใหม่
 * Google Apps Script (ผูกกับ Google Sheet)
 *
 * ชีตที่ใช้:  บุคคล · บันทึกเวลา · ตั้งค่า · การลา · วันหยุด · สถานะเครื่อง · log · ยืมบัตร · สรุปประจำวัน
 *   (log/ยืมบัตร/สรุปประจำวัน/สถานะเครื่อง สร้างเองเมื่อใช้ครั้งแรก หรือกด Run setup)
 * กติกาเข้า-ออก: เข้า = แตะแรกของวัน · ออก = แตะสุดท้ายหลังเวลา OUT_CUTOFF ·
 *   แตะระหว่างวัน (หลังเข้า ก่อน OUT_CUTOFF) เก็บในแท็บ log แต่ไม่นับ · แตะซ้ำใน 60 วินาที เก็บใน log
 * สรุปประจำวัน: ฟังก์ชัน dailySummary() — กด Run installTriggers 1 ครั้ง ให้ทำงานเองทุกวัน 17:00
 * Endpoint (GET เท่านั้น เพื่อให้ ESP32 และ GitHub Pages เรียกได้ง่าย):
 *   ?action=ping
 *   ?action=people&key=DEVICE_KEY                       → TSV: uid \t ชื่อ \t ตำแหน่ง/ชั้น \t ประเภท
 *   ?action=tap&key=DEVICE_KEY&uid=XXXX&ts=EPOCH&dev=A  → TSV: OK|BOUND|UNKNOWN|DUP \t ...
 *   ?action=status&key=DEVICE_KEY&dev=A&fw=..&rssi=..&ip=..&q=..&up=..&rr=..&ppl=..&heap=..&ota=..&ssid=..&rtt=..  → OK
 *   ?action=event&key=DEVICE_KEY&dev=A&type=..&uid=..&detail=..&ms=..&ts=EPOCH  → OK  (เหตุการณ์ปัญหาจากเครื่อง → แท็บ log)
 *   ?action=day&date=YYYY-MM-DD&type=teacher|student[&pw=...]   → JSON
 *   ?action=month&month=YYYY-MM&type=teacher&pw=...              → JSON
 *   ?action=setLeave&date=YYYY-MM-DD&key=รหัส&ltype=ลาป่วย&part=เต็มวัน&note=..&by=..&pw=..   → JSON
 *   ?action=clearLeave&date=YYYY-MM-DD&key=รหัส&pw=..                                         → JSON
 *   ?action=holidays&from=YYYY-MM-DD&to=YYYY-MM-DD                                          → JSON
 *   ?action=setHoliday&from=YYYY-MM-DD&to=YYYY-MM-DD&name=..&by=..&pw=..                    → JSON
 *   ?action=clearHoliday&date=YYYY-MM-DD&pw=..                                              → JSON
 *   ?action=dashboard&from=YYYY-MM-DD&to=YYYY-MM-DD&pw=..                                   → JSON (แดชบอร์ด)
 *   ?action=info                                                                            → JSON (โหมด / ภาคเรียน)
 *   ?action=admin&op=info|mode|setpw&apw=ADMIN_PASSWORD&value=..&which=view|hr              → JSON (ผู้ดูแลระบบ)
 */

const TZ = 'Asia/Bangkok';
const SH_PEOPLE = 'บุคคล';
const SH_LOG = 'บันทึกเวลา';
const SH_SET = 'ตั้งค่า';
const SH_LEAVE = 'การลา';
const SH_HOL = 'วันหยุด';
const SH_DEV = 'สถานะเครื่อง';
const SH_EVT = 'log';
const EVT_HEADER = ['เวลา', 'วันที่', 'เครื่อง', 'ประเภทเหตุการณ์', 'UID', 'ชื่อ', 'รายละเอียด', 'เวลาตอบกลับ (ms)'];
const SH_LOAN = 'ยืมบัตร';
const LOAN_HEADER = ['วันที่', 'UID บัตรสำรอง', 'รหัสครูที่ยืม', 'ชื่อครูที่ยืม', 'คืนแล้ว', 'หมายเหตุ'];
const SH_SUM = 'สรุปประจำวัน';
const SUM_HEADER = ['วันที่', 'วันทำงาน', 'มา', 'ตรงเวลา', 'สาย', 'ยังไม่แตะ (ไม่มีลา)', 'ลา/ไปราชการ', 'แตะออก',
                    'เหตุการณ์ปัญหา', 'แยกประเภท', 'ช่วงเวลาที่มีปัญหา', 'สถานะเครื่อง', 'รายชื่อที่ยังไม่แตะ', 'สรุป', 'ทำเมื่อ'];
const DEV_HEADER = ['เครื่อง', 'อัปเดตล่าสุด', 'เวอร์ชัน', 'สัญญาณ (dBm)', 'ระดับสัญญาณ', 'WiFi', 'IP', 'รอส่ง', 'รายชื่อในเครื่อง',
                    'เปิดเครื่องมาแล้ว (นาที)', 'เปิดเครื่องล่าสุดเมื่อ', 'สาเหตุรีสตาร์ท', 'หน่วยความจำว่าง (KB)', 'อัปเดตผ่าน WiFi',
                    'เวลาตอบกลับเฉลี่ย (ms)', 'อ่านบัตรพลาด (ช่วงล่าสุด)'];

// คอลัมน์ชีตบุคคล (เริ่ม 0)
const P = { UID: 0, CODE: 1, NAME: 2, TYPE: 3, GROUP: 4, ACTIVE: 5, PAIR: 6 };
const PEOPLE_HEADER = ['UID บัตร', 'รหัส', 'ชื่อที่แสดง', 'ประเภท', 'ตำแหน่ง/ชั้น', 'ใช้งาน', 'รอผูกบัตร'];
const LEAVE_HEADER = ['วันที่', 'รหัส', 'ชื่อ', 'ประเภท', 'ช่วง', 'หมายเหตุ', 'บันทึกโดย', 'เวลาบันทึก'];
const HOL_HEADER = ['วันที่', 'ชื่อวันหยุด', 'บันทึกโดย', 'เวลาบันทึก'];
const LEAVE_TYPES = ['ลาป่วย', 'ลากิจ', 'ลาคลอด', 'ลาอื่นๆ', 'ไปราชการ'];   // ไปราชการ/อบรม ไม่นับเป็นลาและไม่นับเป็นขาด
const LEAVE_PARTS = ['เต็มวัน', 'ครึ่งเช้า', 'ครึ่งบ่าย'];
const LOG_HEADER = ['เวลาบันทึก', 'วันที่', 'เวลา', 'UID', 'ชื่อ', 'ประเภท', 'ตำแหน่ง/ชั้น', 'สถานะ', 'หมายเหตุ', 'เครื่อง'];

const DEFAULT_SETTINGS = [
  ['DEVICE_KEY', '', 'รหัสลับของเครื่องสแกน (ใส่ใน config.h ของ ESP32 ให้ตรงกัน)'],
  ['TEACHER_PASSWORD', '', 'รหัสผ่านดูหน้าสรุปของครู'],
  ['STAFF_ON_TIME', '08:30', 'ครู: แตะก่อนหรือเท่ากับเวลานี้ = ตรงเวลา'],
  ['STAFF_LATE_UNTIL', '12:00', 'ครู: หลังเวลาตรงเวลา ถึงเวลานี้ = สาย (หลังจากนี้ = มาหลังเที่ยง)'],
  ['STAFF_LEAVE', '16:30', 'ครู: แตะออกก่อนเวลานี้ = กลับก่อนเวลา'],
  ['STUDENT_ON_TIME', '08:30', 'นักเรียน: ตรงเวลา'],
  ['STUDENT_LATE_UNTIL', '12:00', 'นักเรียน: สาย'],
  ['STUDENT_LEAVE', '15:30', 'นักเรียน: กลับก่อนเวลา'],
  ['OUT_CUTOFF', '15:00', 'เวลาตัด: แตะหลังเวลานี้ = แตะออก (ใช้แตะสุดท้ายของวัน) · แตะหลังเข้าแต่ก่อนเวลานี้ = แตะระหว่างวัน (เก็บใน log ไม่นับ)'],
  ['OPEN_MODE', 'TRUE', 'ช่วงทดสอบ TRUE = ดูรายงานและติ๊กการลา/วันหยุดได้โดยไม่ต้องใช้รหัส · เปิดใช้จริงให้เปลี่ยนเป็น FALSE'],
  ['HR_PASSWORD', '', 'รหัสฝ่ายบุคคลและผู้บริหาร ใช้ติ๊กการลา/ไปราชการ/วันหยุด (มีผลเมื่อ OPEN_MODE = FALSE)'],
  ['TERM1_START', '', 'วันเปิดภาคเรียนที่ 1 รูปแบบ ค.ศ. YYYY-MM-DD เช่น 2026-05-18'],
  ['TERM1_END', '', 'วันปิดภาคเรียนที่ 1 (YYYY-MM-DD)'],
  ['TERM2_START', '', 'วันเปิดภาคเรียนที่ 2 (YYYY-MM-DD)'],
  ['TERM2_END', '', 'วันปิดภาคเรียนที่ 2 (YYYY-MM-DD)'],
  ['TEST_TIME', '', 'นาฬิกาทดสอบ HH:mm เช่น 08:25 · ใช้ได้เฉพาะโหมดทดสอบ · การแตะจะถูกบันทึกเป็นเวลานี้ของวันนั้น และช่อง "เครื่อง" มีคำว่า (ทดสอบ)'],
  ['ADMIN_PASSWORD', '', 'รหัสผู้ดูแลระบบ ใช้ปุ่ม "ผู้ดูแลระบบ" บนหน้าเว็บ (สลับโหมดทดสอบ/ใช้งานจริง และตั้งรหัส) · ตั้งในชีตนี้เท่านั้น'],
];

/* ========================= ติดตั้งครั้งแรก ========================= */
// เลือกฟังก์ชัน setup แล้วกด Run 1 ครั้ง
function setup() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  ss.setSpreadsheetTimeZone(TZ);

  let p = ss.getSheetByName(SH_PEOPLE) || ss.insertSheet(SH_PEOPLE);
  if (p.getLastRow() === 0) p.appendRow(PEOPLE_HEADER);
  p.getRange(1, 1, 1, PEOPLE_HEADER.length).setValues([PEOPLE_HEADER]).setFontWeight('bold').setBackground('#e2e8f0');
  p.setFrozenRows(1);
  p.getRange('A:A').setNumberFormat('@');
  const n = Math.max(p.getLastRow() - 1, 1);
  p.getRange(2, P.ACTIVE + 1, n, 1).insertCheckboxes();
  p.getRange(2, P.PAIR + 1, n, 1).insertCheckboxes();

  let l = ss.getSheetByName(SH_LOG) || ss.insertSheet(SH_LOG);
  if (l.getLastRow() === 0) l.appendRow(LOG_HEADER);
  l.getRange(1, 1, 1, LOG_HEADER.length).setValues([LOG_HEADER]).setFontWeight('bold').setBackground('#e2e8f0');
  l.setFrozenRows(1);
  l.getRange('B:D').setNumberFormat('@');

  let s = ss.getSheetByName(SH_SET) || ss.insertSheet(SH_SET);
  if (s.getLastRow() === 0) s.appendRow(['ค่า', 'ตั้งเป็น', 'คำอธิบาย']);
  const have = s.getRange(1, 1, s.getLastRow(), 1).getValues().map(r => String(r[0]));
  DEFAULT_SETTINGS.forEach(([k, v, d]) => {
    if (have.indexOf(k) >= 0) return;
    if (k === 'DEVICE_KEY') v = Utilities.getUuid().replace(/-/g, '').slice(0, 16);
    if (k === 'TEACHER_PASSWORD') v = String(Math.floor(100000 + Math.random() * 900000));
    s.appendRow([k, v, d]);
  });
  s.getRange('B:B').setNumberFormat('@');
  s.getRange(1, 1, 1, 3).setFontWeight('bold').setBackground('#e2e8f0');
  s.autoResizeColumns(1, 3);
  ensureSheet_(SH_LEAVE, LEAVE_HEADER, 'A:B');
  ensureSheet_(SH_HOL, HOL_HEADER, 'A:A');
  ensureSheet_(SH_EVT, EVT_HEADER, 'B:B');
  ensureLoanSheet_();
  ensureSheet_(SH_SUM, SUM_HEADER, 'A:A');
  SpreadsheetApp.getUi && Logger.log('ติดตั้งเสร็จ ดูค่า DEVICE_KEY และ TEACHER_PASSWORD ในชีต "ตั้งค่า"');
}

/* ========================= ตัวช่วย ========================= */
function settings_() {
  const s = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SH_SET);
  const out = {};
  s.getDataRange().getValues().slice(1).forEach(r => { if (r[0]) out[String(r[0]).trim()] = cellText_(r[1]); });
  return out;
}
// ค่าเวลาในชีตอาจถูกแปลงเป็น Date — แปลงกลับเป็นข้อความ HH:mm
function cellText_(v) {
  if (v instanceof Date) return Utilities.formatDate(v, TZ, 'HH:mm');
  return String(v).trim();
}
function toMin_(hhmm) { const [h, m] = String(hhmm).split(':').map(Number); return h * 60 + (m || 0); }
function text_(s) { return ContentService.createTextOutput(s).setMimeType(ContentService.MimeType.TEXT); }
function json_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }
function isTeacher_(type) { return String(type).trim() !== 'นักเรียน'; }
// วันที่/เวลาในชีตอาจถูกแปลงเป็น Date อัตโนมัติ — แปลงกลับเป็นข้อความเสมอ
function dstr_(v) { return v instanceof Date ? Utilities.formatDate(v, TZ, 'yyyy-MM-dd') : String(v); }
function tstr_(v) { return v instanceof Date ? Utilities.formatDate(v, TZ, 'HH:mm:ss') : String(v); }
function normUid_(u) { return String(u || '').toUpperCase().replace(/[^0-9A-F]/g, ''); }

function peopleRows_() {
  const sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SH_PEOPLE);
  return { sh, rows: sh.getDataRange().getValues().slice(1) };
}

// สร้างชีตพร้อมหัวตารางถ้ายังไม่มี (textCols = คอลัมน์ที่ต้องเก็บเป็นข้อความ)
function ensureSheet_(name, header, textCols) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sh = ss.getSheetByName(name);
  if (!sh) {
    sh = ss.insertSheet(name);
    sh.getRange(1, 1, 1, header.length).setValues([header]).setFontWeight('bold').setBackground('#e2e8f0');
    sh.setFrozenRows(1);
    if (textCols) sh.getRange(textCols).setNumberFormat('@');
  }
  return sh;
}
function isOpen_() { return String(settings_().OPEN_MODE || '').trim().toUpperCase() === 'TRUE'; }
function checkHr_(p) {
  if (isOpen_()) return;
  const set = settings_();
  if (!set.HR_PASSWORD || String(p.hpw || '') !== set.HR_PASSWORD) throw new Error('รหัสผ่านฝ่ายบุคคลไม่ถูกต้อง');
}
function isoDate_(s) { return /^\d{4}-\d{2}-\d{2}$/.test(s || '') ? s : ''; }
function nowText_() { return Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd HH:mm:ss'); }
// รหัสอ้างอิงบุคคลในชีตการลา: ใช้คอลัมน์ "รหัส" ถ้าไม่มีใช้ชื่อ
function personKey_(r) { return String(r[P.CODE] || '').trim() || String(r[P.NAME] || '').trim(); }

// การลา/ไปราชการ ในช่วงวันที่ → { 'YYYY-MM-DD|key': {type, part, note, by} }
function readLeave_(fromStr, toStr) {
  const sh = ensureSheet_(SH_LEAVE, LEAVE_HEADER, 'A:B');
  const out = {};
  if (sh.getLastRow() < 2) return out;
  sh.getRange(2, 1, sh.getLastRow() - 1, LEAVE_HEADER.length).getValues().forEach(r => {
    const d = dstr_(r[0]);
    if (d < fromStr || d > toStr || !r[1] || !r[3]) return;
    out[d + '|' + String(r[1]).trim()] = { type: String(r[3]), part: String(r[4] || 'เต็มวัน'), note: String(r[5] || ''), by: String(r[6] || '') };
  });
  return out;
}
// วันหยุดในช่วงวันที่ → { 'YYYY-MM-DD': ชื่อ }
function readHolidays_(fromStr, toStr) {
  const sh = ensureSheet_(SH_HOL, HOL_HEADER, 'A:A');
  const out = {};
  if (sh.getLastRow() < 2) return out;
  sh.getRange(2, 1, sh.getLastRow() - 1, 2).getValues().forEach(r => {
    const d = dstr_(r[0]);
    if (d >= fromStr && d <= toStr) out[d] = String(r[1] || 'วันหยุด');
  });
  return out;
}
function isWeekend_(iso) { const dow = new Date(iso + 'T12:00:00Z').getUTCDay(); return dow === 0 || dow === 6; }
function dow_(iso) { return new Date(iso + 'T12:00:00Z').getUTCDay(); }
const WORK_MARK = 'วันทำงาน';   // รายการในชีตวันหยุดที่ชื่อขึ้นต้นด้วยคำนี้ = บังคับเป็นวันทำงาน

/* วันทำงานหรือไม่ (ตามปฏิทินโรงเรียน)
 *  - อาทิตย์ หยุด · วันหยุด/วันพระในชีต หยุด
 *  - จันทร์–ศุกร์ ทำงาน
 *  - เสาร์ ทำงานเฉพาะสัปดาห์ที่มีวันพระตรงกับวันจันทร์–ศุกร์ (เรียนชดเชยวันพระ)
 *  - รายการ "วันทำงาน…" ในชีตวันหยุด บังคับให้เป็นวันทำงาน
 *  hol ต้องครอบคลุมตั้งแต่ 6 วันก่อน iso */
function dayInfo_(iso, hol) {
  const h = hol[iso] || '';
  if (h.indexOf(WORK_MARK) === 0) return { work: true, label: h };
  if (h) return { work: false, label: h };
  const w = dow_(iso);
  if (w === 0) return { work: false, label: 'วันอาทิตย์' };
  if (w >= 1 && w <= 5) return { work: true, label: '' };
  for (let i = 1; i <= 5; i++) {
    const x = hol[addDays_(iso, -i)] || '';
    if (x.indexOf('วันพระ') >= 0) return { work: true, label: 'วันเสาร์ · เรียนชดเชยวันพระ' };
  }
  return { work: false, label: 'วันเสาร์ (ไม่มีเรียนชดเชย)' };
}
function isHoliday_(name) { return !!name && name.indexOf(WORK_MARK) !== 0; }
function addDays_(iso, n) { const d = new Date(iso + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }
// ลบแถวในชีตที่ตรงเงื่อนไข (ไล่จากล่างขึ้นบน)
function deleteRows_(sh, match) {
  const last = sh.getLastRow();
  if (last < 2) return 0;
  const vals = sh.getRange(2, 1, last - 1, sh.getLastColumn()).getValues();
  let n = 0;
  for (let i = vals.length - 1; i >= 0; i--) if (match(vals[i])) { sh.deleteRow(i + 2); n++; }
  return n;
}

/* ========================= Router ========================= */
function doGet(e) {
  const p = (e && e.parameter) || {};
  try {
    switch (p.action) {
      case 'ping': return text_('PONG\t' + Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd HH:mm:ss'));
      case 'people': return people_(p);
      case 'tap': return tap_(p);
      case 'status': return status_(p);
      case 'event': return event_(p);
      case 'day': return json_(day_(p));
      case 'month': return json_(month_(p));
      case 'setLeave': return json_(setLeave_(p));
      case 'clearLeave': return json_(clearLeave_(p));
      case 'holidays': return json_(holidays_(p));
      case 'setHoliday': return json_(setHoliday_(p));
      case 'clearHoliday': return json_(clearHoliday_(p));
      case 'dashboard': return json_(dashboard_(p));
      case 'info': return json_(info_());
      case 'admin': return json_(admin_(p));
      default: return json_({ ok: false, error: 'unknown action' });
    }
  } catch (err) {
    return ['tap', 'people', 'status', 'event'].indexOf(p.action) >= 0 ? text_('ERR\t' + err.message) : json_({ ok: false, error: err.message });
  }
}

/* ========================= ESP32: รายชื่อ ========================= */
function people_(p) {
  const set = settings_();
  if (p.key !== set.DEVICE_KEY) return text_('ERR\tkey');
  const lines = peopleRows_().rows
    .filter(r => normUid_(r[P.UID]) && r[P.ACTIVE] !== false)
    .map(r => [normUid_(r[P.UID]), r[P.NAME], r[P.GROUP], r[P.TYPE]].map(x => String(x).replace(/[\t\n]/g, ' ')).join('\t'));
  return text_('PEOPLE\t' + lines.length + '\n' + lines.join('\n'));
}

/* ========================= ESP32: สถานะเครื่อง ========================= */
// 1 แถวต่อ 1 เครื่อง (เขียนทับแถวเดิม) — ใช้ดูว่าเครื่องยังออนไลน์ สัญญาณ WiFi ดีไหม มีรายการค้างส่งไหม
function status_(p) {
  const set = settings_();
  if (p.key !== set.DEVICE_KEY) return text_('ERR\tkey');
  const dev = String(p.dev || '-').slice(0, 20);
  const rssi = Number(p.rssi) || 0;
  const level = rssi >= -60 ? 'ดีมาก' : rssi >= -70 ? 'ใช้ได้' : rssi >= -80 ? 'อ่อน' : 'อ่อนมาก';
  const upMin = Number(p.up) || 0;
  const now = new Date();
  const row = [dev, now, String(p.fw || ''), rssi, level, String(p.ssid || ''), String(p.ip || ''), Number(p.q) || 0,
               Number(p.ppl) || 0, upMin, new Date(now.getTime() - upMin * 60000), String(p.rr || ''), Number(p.heap) || 0,
               p.ota === '1' ? 'เปิด' : 'ปิด', Number(p.rtt) || 0, Number(p.rf) || 0];
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const sh = ensureSheet_(SH_DEV, DEV_HEADER, 'A:A');
    sh.getRange(1, 1, 1, DEV_HEADER.length).setValues([DEV_HEADER]).setFontWeight('bold').setBackground('#e2e8f0');
    const n = sh.getLastRow() - 1;
    const names = n > 0 ? sh.getRange(2, 1, n, 1).getValues().map(r => String(r[0])) : [];
    const i = names.indexOf(dev);
    const r = i >= 0 ? i + 2 : sh.getLastRow() + 1;
    sh.getRange(r, 1, 1, row.length).setValues([row]);
    sh.getRange(r, 2).setNumberFormat('yyyy-mm-dd hh:mm');
    sh.getRange(r, 11).setNumberFormat('yyyy-mm-dd hh:mm');
  } finally { lock.releaseLock(); }
  return text_('OK');
}

/* ========================= เหตุการณ์ (แท็บ log) ========================= */
// เขียน 1 แถว — ผู้เรียกต้องถือ lock อยู่แล้ว (หรือไม่ซีเรียส)
function logEvent_(ts, dev, type, uid, name, detail, ms) {
  const sh = ensureSheet_(SH_EVT, EVT_HEADER, 'B:B');
  sh.appendRow([ts, Utilities.formatDate(ts, TZ, 'yyyy-MM-dd'), dev, type, uid || '', name || '', detail || '', ms === '' || ms == null ? '' : Number(ms)]);
}

function event_(p) {
  const set = settings_();
  if (p.key !== set.DEVICE_KEY) return text_('ERR\tkey');
  const ts = Number(p.ts) > 1700000000 ? new Date(Number(p.ts) * 1000) : new Date();
  const uid = normUid_(p.uid);
  let name = '';
  if (uid) { const r = peopleRows_().rows.find(r => normUid_(r[P.UID]) === uid); if (r) name = r[P.NAME]; }
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    logEvent_(ts, String(p.dev || '-').slice(0, 20), String(p.type || 'อื่นๆ').slice(0, 40), uid, name,
              String(p.detail || '').slice(0, 200), Number(p.ms) || '');
  } finally { lock.releaseLock(); }
  return text_('OK');
}

/* ========================= ยืมบัตร ========================= */
function ensureLoanSheet_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sh = ss.getSheetByName(SH_LOAN);
  if (!sh) {
    sh = ensureSheet_(SH_LOAN, LOAN_HEADER, 'A:C');
    sh.getRange(2, 5, 200, 1).insertCheckboxes();
    sh.getRange(1, 8).setValue('วิธีใช้: ใส่วันที่ (YYYY-MM-DD) · UID บัตรสำรอง · รหัสครู (เช่น T005) — ใช้ได้เฉพาะวันนั้น ไม่ต้องแก้บัตรเดิมของครู · คืนแล้วติ๊ก "คืนแล้ว"');
  }
  return sh;
}

// บัตรนี้ถูกยืมไปในวันนี้หรือไม่ → คืนแถวของครูในชีตบุคคล (หรือ null)
function loanPerson_(uid, dateStr, rows) {
  const sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SH_LOAN);
  if (!sh || sh.getLastRow() < 2) return null;
  const vals = sh.getRange(2, 1, sh.getLastRow() - 1, 5).getValues();
  for (let i = vals.length - 1; i >= 0; i--) {
    const v = vals[i];
    if (dstr_(v[0]) !== dateStr || normUid_(v[1]) !== uid || v[4] === true) continue;
    const code = String(v[2] || '').trim(), name = String(v[3] || '').trim();
    const r = rows.find(r => (code && String(r[P.CODE]).trim() === code) || (!code && name && String(r[P.NAME]).trim() === name));
    if (r) return r;
  }
  return null;
}

/* ========================= ESP32: แตะบัตร ========================= */
function tap_(p) {
  const set = settings_();
  if (p.key !== set.DEVICE_KEY) return text_('ERR\tkey');
  const uid = normUid_(p.uid);
  if (!uid) return text_('ERR\tuid');

  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    let ts = Number(p.ts) > 1700000000 ? new Date(Number(p.ts) * 1000) : new Date();
    let dev = String(p.dev || '-').slice(0, 20);
    // นาฬิกาทดสอบ: เฉพาะโหมดทดสอบ — ใช้วันที่จริง แต่เวลาตาม TEST_TIME (วินาทีตามจริง)
    const tt = testTime_(set);
    if (tt && isOpen_()) {
      const d0 = Utilities.formatDate(ts, TZ, 'yyyy-MM-dd'), sec = Utilities.formatDate(ts, TZ, 'ss');
      ts = new Date(d0 + 'T' + tt + ':' + sec + '+07:00');
      dev += ' (ทดสอบ)';
    }
    const { sh, rows } = peopleRows_();

    const dateStr = Utilities.formatDate(ts, TZ, 'yyyy-MM-dd');
    const timeStr = Utilities.formatDate(ts, TZ, 'HH:mm:ss');
    const nowMin = toMin_(Utilities.formatDate(ts, TZ, 'HH:mm'));

    // ส่งถึงช้ากว่าเวลาแตะเกิน 2 นาที (เน็ตหลุด แล้วส่งย้อนหลัง) → บันทึกไว้ใน log
    const delayMin = Math.round((Date.now() - ts.getTime()) / 60000);
    if (Number(p.ts) > 1700000000 && delayMin >= 2) logEvent_(new Date(), dev, 'ส่งย้อนหลัง', uid, '', 'ถึงช้ากว่าเวลาแตะ ' + delayMin + ' นาที', '');

    let idx = rows.findIndex(r => normUid_(r[P.UID]) === uid);
    let person = idx >= 0 ? rows[idx] : null;
    let logUid = uid;

    // ไม่อยู่ในรายชื่อหลัก → ดูว่าเป็นบัตรสำรองที่ยืมไปวันนี้หรือไม่
    if (!person) {
      const lp = loanPerson_(uid, dateStr, rows);
      if (lp) {
        person = lp;
        logUid = normUid_(lp[P.UID]) || uid;       // บันทึกด้วยบัตรเดิมของครู รายงานจะได้นับถูกคน
        dev += ' (บัตรยืม ' + uid + ')';
        logEvent_(ts, dev, 'ใช้บัตรยืม', uid, lp[P.NAME], 'บัตรสำรองแทน ' + (logUid !== uid ? logUid : '(ไม่มีบัตรเดิม)'), '');
      }
    }

    // บัตรใหม่: ถ้ามีคนติ๊ก "รอผูกบัตร" ไว้ 1 คน → ผูกบัตรให้คนนั้นเลย
    if (!person) {
      const waiting = rows.map((r, i) => (r[P.PAIR] === true ? i : -1)).filter(i => i >= 0);
      if (waiting.length === 1) {
        const i = waiting[0];
        sh.getRange(i + 2, P.UID + 1).setValue(uid);
        sh.getRange(i + 2, P.PAIR + 1).setValue(false);
        logEvent_(ts, dev, 'ผูกบัตร', uid, rows[i][P.NAME], '', '');
        return text_(['BOUND', rows[i][P.NAME], rows[i][P.GROUP]].join('\t'));
      }
      const why = waiting.length > 1 ? 'ติ๊กรอผูกบัตรไว้เกิน 1 คน' : '';
      logEvent_(ts, dev, 'บัตรไม่รู้จัก', uid, '', why, '');
      return text_(['UNKNOWN', uid, why].join('\t'));
    }
    if (person[P.ACTIVE] === false) {
      logEvent_(ts, dev, 'บัตรไม่รู้จัก', uid, person[P.NAME], 'ปิดใช้งาน', '');
      return text_(['UNKNOWN', uid, 'ปิดใช้งาน'].join('\t'));
    }

    const teacher = isTeacher_(person[P.TYPE]);
    const onTime = toMin_(teacher ? set.STAFF_ON_TIME : set.STUDENT_ON_TIME);
    const lateUntil = toMin_(teacher ? set.STAFF_LATE_UNTIL : set.STUDENT_LATE_UNTIL);
    const leave = toMin_(teacher ? set.STAFF_LEAVE : set.STUDENT_LEAVE);
    const cutoff = toMin_(set.OUT_CUTOFF || '15:00');

    // หาการแตะของคนนี้วันนี้ (ไล่จากท้ายชีต พอเจอวันก่อนหน้าก็หยุด)
    const log = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SH_LOG);
    const last = log.getLastRow();
    let firstIn = null, lastTap = null;
    if (last > 1) {
      const start = Math.max(2, last - 3000);
      const vals = log.getRange(start, 1, last - start + 1, 8).getValues();
      for (let i = vals.length - 1; i >= 0; i--) {
        const d = dstr_(vals[i][1]);
        if (d < dateStr) break;
        if (d === dateStr && normUid_(vals[i][3]) === logUid) {
          if (!lastTap) lastTap = vals[i][0];
          if (vals[i][7] === 'มา') firstIn = vals[i][0];
        }
      }
    }

    let status, note;
    if (!firstIn) {
      status = 'มา';
      note = nowMin <= onTime ? 'ตรงเวลา' : nowMin <= lateUntil ? 'สาย' : 'มาหลังเที่ยง';
    } else {
      if (lastTap && Math.abs(ts - new Date(lastTap)) < 60000) {
        logEvent_(ts, dev, 'แตะซ้ำ', uid, person[P.NAME], 'ภายใน 60 วินาทีหลังแตะครั้งก่อน', '');
        return text_(['DUP', person[P.NAME], person[P.GROUP], 'ลงเวลาไว้แล้ว'].join('\t'));
      }
      if (nowMin < cutoff) {
        // แตะระหว่างวัน: เก็บใน log แต่ไม่นับเป็นเข้า/ออก
        logEvent_(ts, dev, 'แตะระหว่างวัน', uid, person[P.NAME], 'ก่อนเวลาตัด ' + (set.OUT_CUTOFF || '15:00') + ' — ไม่นับ', '');
        return text_(['OK', person[P.NAME], person[P.GROUP], 'ระหว่างวัน', 'ไม่นับ', timeStr.slice(0, 5)].join('\t'));
      }
      status = 'กลับ';
      note = nowMin < leave ? 'กลับก่อนเวลา' : 'ปกติ';
    }

    log.appendRow([ts, dateStr, timeStr, logUid, person[P.NAME], person[P.TYPE], person[P.GROUP], status, note, dev]);
    return text_(['OK', person[P.NAME], person[P.GROUP], status, note, timeStr.slice(0, 5)].join('\t'));
  } finally {
    lock.releaseLock();
  }
}

/* ========================= สรุปประจำวัน (ตอนเย็น) ========================= */
// กด Run ฟังก์ชันนี้ 1 ครั้ง → ระบบจะเรียก dailySummary ทุกวันราว 17:00 เอง
function installTriggers() {
  ScriptApp.getProjectTriggers().filter(t => t.getHandlerFunction() === 'dailySummary').forEach(t => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('dailySummary').timeBased().everyDays(1).atHour(17).nearMinute(0).inTimezone(TZ).create();
  Logger.log('ตั้งสรุปประจำวัน 17:00 แล้ว');
}

// สรุปของวัน (ค่าเริ่มต้น = วันนี้) → เขียน/แทนที่ 1 แถวในแท็บ "สรุปประจำวัน"
function dailySummary(dateArg) {
  const date = typeof dateArg === 'string' && isoDate_(dateArg) ? dateArg : Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd');
  const hmap = readHolidays_(addDays_(date, -6), date);
  const di = dayInfo_(date, hmap);
  const d = day_({ type: 'teacher', date: date, pw: settings_().TEACHER_PASSWORD });
  const people = d.people;
  const came = people.filter(x => x.in);
  const onTime = came.filter(x => x.inNote === 'ตรงเวลา').length;
  const late = came.length - onTime;
  const onLeave = people.filter(x => !x.in && x.leave);
  const missing = people.filter(x => !x.in && !x.leave);
  const out = people.filter(x => x.out).length;

  // เหตุการณ์ของวันนี้จากแท็บ log
  const ev = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SH_EVT);
  const evRows = ev && ev.getLastRow() > 1 ? ev.getRange(2, 1, ev.getLastRow() - 1, 8).getValues().filter(r => dstr_(r[1]) === date) : [];
  const INFO = ['ผูกบัตร', 'เปิดเครื่อง', 'แตะระหว่างวัน', 'ใช้บัตรยืม', 'RC522 กลับมาใช้ได้'];   // ไม่นับเป็นปัญหา
  const prob = evRows.filter(r => INFO.indexOf(String(r[3])) < 0);
  const byType = {}, byHour = {};
  prob.forEach(r => {
    byType[r[3]] = (byType[r[3]] || 0) + 1;
    const h = r[0] instanceof Date ? Utilities.formatDate(r[0], TZ, 'HH') : '??';
    byHour[h] = (byHour[h] || 0) + 1;
  });
  const typeText = Object.keys(byType).sort((a, b) => byType[b] - byType[a]).map(k => k + ' ' + byType[k]).join(' · ');
  const hourText = Object.keys(byHour).sort().map(h => h + ':00 (' + byHour[h] + ')').join(' · ');
  const boots = evRows.filter(r => r[3] === 'เปิดเครื่อง').map(r => String(r[6]).split('สาเหตุ ')[1] || '').filter(x => x && x !== 'power-on');

  // สถานะเครื่องล่าสุด
  const ds = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SH_DEV);
  let devText = '';
  if (ds && ds.getLastRow() > 1) {
    devText = ds.getRange(2, 1, ds.getLastRow() - 1, 8).getValues().map(r => {
      const last = r[1] instanceof Date ? Utilities.formatDate(r[1], TZ, 'HH:mm') : '';
      const stale = r[1] instanceof Date && (Date.now() - r[1].getTime()) > 30 * 60000;
      return r[0] + ' ' + (stale ? 'ไม่ส่งสถานะตั้งแต่ ' + last : 'ออนไลน์') + ' · ' + r[3] + ' dBm · รอส่ง ' + r[7];
    }).join(' / ');
  }

  const summary = !di.work && came.length === 0 ? 'วันหยุด (' + (di.label || '') + ')' :
    'มา ' + came.length + '/' + people.length + ' คน (สาย ' + late + ') · ยังไม่แตะ ' + missing.length + ' · ลา/ราชการ ' + onLeave.length +
    ' · ปัญหา ' + prob.length + ' ครั้ง' + (typeText ? ' (' + typeText + ')' : '') +
    (boots.length ? ' · เครื่องรีสตาร์ทผิดปกติ: ' + boots.join(', ') : '');

  const row = [date, di.work ? 'ใช่' : 'ไม่ใช่', came.length, onTime, late, missing.length, onLeave.length, out,
               prob.length, typeText, hourText, devText, missing.map(x => x.name).join(', '), summary, new Date()];
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const sh = ensureSheet_(SH_SUM, SUM_HEADER, 'A:A');
    const n = sh.getLastRow() - 1;
    const dates = n > 0 ? sh.getRange(2, 1, n, 1).getValues().map(r => dstr_(r[0])) : [];
    const i = dates.indexOf(date);
    const r = i >= 0 ? i + 2 : sh.getLastRow() + 1;
    sh.getRange(r, 1, 1, row.length).setValues([row]);
    sh.getRange(r, 15).setNumberFormat('yyyy-mm-dd hh:mm');
  } finally { lock.releaseLock(); }
  Logger.log(summary);
  return summary;
}

/* ========================= หน้าเว็บสรุป ========================= */
function readLog_(fromStr, toStr) {
  const log = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SH_LOG);
  const last = log.getLastRow();
  if (last < 2) return [];
  return log.getRange(2, 1, last - 1, 10).getValues()
    .filter(r => { const d = dstr_(r[1]); return d >= fromStr && d <= toStr; });
}

function checkType_(p) {
  const type = p.type === 'student' ? 'student' : 'teacher';
  if (type === 'teacher' && !isOpen_() && String(p.pw || '') !== settings_().TEACHER_PASSWORD) throw new Error('รหัสผ่านไม่ถูกต้อง');
  return type;
}

function day_(p) {
  const type = checkType_(p);
  const date = isoDate_(p.date) || Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd');
  const wantTeacher = type === 'teacher';
  const people = peopleRows_().rows
    .filter(r => r[P.NAME] && r[P.ACTIVE] !== false && isTeacher_(r[P.TYPE]) === wantTeacher);
  const map = new Map();   // Map รักษาลำดับตามชีต
  const leave = wantTeacher ? readLeave_(date, date) : {};
  people.forEach((r, i) => {
    const uid = normUid_(r[P.UID]) || ('_row' + i);
    const key = personKey_(r);
    map.set(uid, { key, name: r[P.NAME], group: r[P.GROUP], code: String(r[P.CODE]), in: '', inNote: '', out: '', outNote: '',
                   leave: leave[date + '|' + key] || null });
  });
  readLog_(date, date).forEach(r => {
    const m = map.get(normUid_(r[3]));
    if (!m) return;
    if (r[7] === 'มา' && !m.in) { m.in = tstr_(r[2]).slice(0, 5); m.inNote = r[8]; }
    if (r[7] === 'กลับ') { m.out = tstr_(r[2]).slice(0, 5); m.outNote = r[8]; }   // ใช้ครั้งสุดท้าย
  });
  const hmap = readHolidays_(addDays_(date, -6), date);
  const di = dayInfo_(date, hmap);
  const hol = isHoliday_(hmap[date]) ? hmap[date] : '';
  return { ok: true, type, date, open: isOpen_(), holiday: hol, workday: di.work, dayLabel: di.label,
           forcedWork: (hmap[date] || '').indexOf(WORK_MARK) === 0, weekend: !di.work && !hol,
           leaveTypes: LEAVE_TYPES, leaveParts: LEAVE_PARTS,
           updated: Utilities.formatDate(new Date(), TZ, 'HH:mm'), people: Array.from(map.values()) };
}

function month_(p) {
  const type = checkType_(p);
  const month = /^\d{4}-\d{2}$/.test(p.month || '') ? p.month : Utilities.formatDate(new Date(), TZ, 'yyyy-MM');
  const wantTeacher = type === 'teacher';
  const todayStr = Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd');
  const from = month + '-01';
  let to = addDays_(addDays_(from, 32).slice(0, 8) + '01', -1);    // วันสุดท้ายของเดือน
  if (to > todayStr) to = todayStr;

  // วันเริ่มใช้ระบบ = วันแรกที่มีการแตะบัตรในชีต (ก่อนหน้านั้นไม่นับขาด)
  const log = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SH_LOG);
  const firstDay = log.getLastRow() >= 2 ? dstr_(log.getRange(2, 2).getValue()) : todayStr;

  const hmap = readHolidays_(addDays_(from, -6), to);
  const holidays = {};
  const workdays = [];
  for (let d = from; d <= to; d = addDays_(d, 1)) {
    if (isHoliday_(hmap[d]) && dow_(d) !== 0) holidays[d] = hmap[d];
    if (d >= firstDay && dayInfo_(d, hmap).work) workdays.push(d);
  }

  const people = peopleRows_().rows.filter(r => r[P.NAME] && r[P.ACTIVE] !== false && isTeacher_(r[P.TYPE]) === wantTeacher);
  const map = new Map();
  people.forEach((r, i) => {
    const key = normUid_(r[P.UID]) || ('_row' + i);
    map.set(key, { key: personKey_(r), name: r[P.NAME], group: r[P.GROUP], days: {}, late: 0, afterNoon: 0, early: {} });
  });
  readLog_(from, to).forEach(r => {
    const m = map.get(normUid_(r[3]));
    const d = dstr_(r[1]);
    if (!m) return;
    if (r[7] === 'มา' && !m.days[d]) {
      m.days[d] = true;
      if (r[8] === 'สาย') m.late++;
      if (r[8] === 'มาหลังเที่ยง') m.afterNoon++;
    }
    if (r[7] === 'กลับ') m.early[d] = r[8] === 'กลับก่อนเวลา';   // นับจากการแตะครั้งสุดท้ายของวัน
  });
  const leave = wantTeacher ? readLeave_(from, to) : {};

  const list = Array.from(map.values()).map(m => {
    const lv = { 'ลาป่วย': 0, 'ลากิจ': 0, 'ลาคลอด': 0, 'ลาอื่นๆ': 0, 'ไปราชการ': 0 };
    let absent = 0;
    workdays.forEach(d => {
      const l = leave[d + '|' + m.key];
      const part = l ? (l.part === 'เต็มวัน' ? 1 : 0.5) : 0;
      if (l && lv[l.type] !== undefined) lv[l.type] += part;
      if (!m.days[d]) absent += Math.max(0, 1 - part);      // ไม่ได้แตะเข้า และไม่มีลา/ไปราชการครอบคลุม
    });
    return { name: m.name, group: m.group, present: Object.keys(m.days).length, late: m.late, afterNoon: m.afterNoon,
             early: Object.keys(m.early).filter(d => m.early[d]).length,
             sick: lv['ลาป่วย'], personal: lv['ลากิจ'], maternity: lv['ลาคลอด'], otherLeave: lv['ลาอื่นๆ'], duty: lv['ไปราชการ'],
             absent };
  });
  return { ok: true, type, month, open: isOpen_(), workdays: workdays.length, holidays: Object.keys(holidays).length,
           schoolDays: workdays.length, people: list };
}

/* ========================= ฝ่ายบุคคล: การลา / ไปราชการ ========================= */
function setLeave_(p) {
  checkHr_(p);
  const date = isoDate_(p.date);
  const key = String(p.key || '').trim();
  const ltype = String(p.ltype || '');
  const part = LEAVE_PARTS.indexOf(p.part) >= 0 ? p.part : 'เต็มวัน';
  if (!date || !key) throw new Error('ข้อมูลไม่ครบ');
  if (LEAVE_TYPES.indexOf(ltype) < 0) throw new Error('ประเภทการลาไม่ถูกต้อง');
  const person = peopleRows_().rows.find(r => personKey_(r) === key);
  if (!person) throw new Error('ไม่พบรายชื่อ');
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const sh = ensureSheet_(SH_LEAVE, LEAVE_HEADER, 'A:B');
    deleteRows_(sh, r => dstr_(r[0]) === date && String(r[1]).trim() === key);     // 1 คน 1 รายการต่อวัน
    sh.appendRow([date, key, person[P.NAME], ltype, part, String(p.note || '').slice(0, 200), String(p.by || '').slice(0, 60), nowText_()]);
  } finally { lock.releaseLock(); }
  return { ok: true };
}

function clearLeave_(p) {
  checkHr_(p);
  const date = isoDate_(p.date);
  const key = String(p.key || '').trim();
  if (!date || !key) throw new Error('ข้อมูลไม่ครบ');
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    deleteRows_(ensureSheet_(SH_LEAVE, LEAVE_HEADER, 'A:B'), r => dstr_(r[0]) === date && String(r[1]).trim() === key);
  } finally { lock.releaseLock(); }
  return { ok: true };
}

/* ========================= วันหยุด ========================= */
function holidays_(p) {
  const y = Utilities.formatDate(new Date(), TZ, 'yyyy');
  const from = isoDate_(p.from) || (Number(y) - 1) + '-01-01';
  const to = isoDate_(p.to) || (Number(y) + 1) + '-12-31';
  const h = readHolidays_(from, to);
  const list = Object.keys(h).sort().map(d => ({ date: d, name: h[d] }));
  return { ok: true, open: isOpen_(), holidays: list };
}

function setHoliday_(p) {
  checkHr_(p);
  const from = isoDate_(p.from || p.date);
  const to = isoDate_(p.to) || from;
  const name = String(p.name || 'วันหยุด').slice(0, 100);
  if (!from || to < from) throw new Error('วันที่ไม่ถูกต้อง');
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  let n = 0;
  try {
    const sh = ensureSheet_(SH_HOL, HOL_HEADER, 'A:A');
    deleteRows_(sh, r => { const d = dstr_(r[0]); return d >= from && d <= to; });
    const rows = [];
    for (let d = from; d <= to && n < 120; d = addDays_(d, 1)) {
      if (dow_(d) === 0 && name.indexOf(WORK_MARK) !== 0) continue;   // วันอาทิตย์หยุดอยู่แล้ว
      rows.push([d, name, String(p.by || '').slice(0, 60), nowText_()]); n++;
    }
    if (rows.length) sh.getRange(sh.getLastRow() + 1, 1, rows.length, HOL_HEADER.length).setValues(rows);
  } finally { lock.releaseLock(); }
  return { ok: true, added: n };
}

function clearHoliday_(p) {
  checkHr_(p);
  const date = isoDate_(p.date);
  if (!date) throw new Error('วันที่ไม่ถูกต้อง');
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try { deleteRows_(ensureSheet_(SH_HOL, HOL_HEADER, 'A:A'), r => dstr_(r[0]) === date); }
  finally { lock.releaseLock(); }
  return { ok: true };
}

/* ========================= แดชบอร์ด ========================= */
function terms_(set) {
  const t = {};
  ['TERM1_START', 'TERM1_END', 'TERM2_START', 'TERM2_END'].forEach(k => {
    const v = set[k];
    t[k] = v instanceof Date ? Utilities.formatDate(v, TZ, 'yyyy-MM-dd') : isoDate_(String(v || '').trim());
  });
  return t;
}
function testTime_(set) {
  const v = set.TEST_TIME;
  const t = v instanceof Date ? Utilities.formatDate(v, TZ, 'HH:mm') : String(v || '').trim();
  const m = /^(\d{1,2}):(\d{2})$/.exec(t);
  return m && +m[1] < 24 && +m[2] < 60 ? ('0' + m[1]).slice(-2) + ':' + m[2] : '';
}
function countTest_() {
  const log = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SH_LOG);
  if (log.getLastRow() < 2) return 0;
  return log.getRange(2, 10, log.getLastRow() - 1, 1).getValues().filter(r => String(r[0]).indexOf('(ทดสอบ)') >= 0).length;
}
function info_() {
  const set = settings_();
  const open = isOpen_();
  return { ok: true, open, testTime: open ? testTime_(set) : '', terms: terms_(set), onTime: cellText_(set.STAFF_ON_TIME || '08:30') };
}

// สถานะรายวันของทุกคนในช่วง from..to
// รหัส: o ตรงเวลา · l สาย · a มาหลังเที่ยง · v ลา · d ไปราชการ · x ขาด
function grid_(from, to) {
  const todayStr = Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd');
  if (to > todayStr) to = todayStr;
  const log = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SH_LOG);
  const firstDay = log.getLastRow() >= 2 ? dstr_(log.getRange(2, 2).getValue()) : todayStr;
  const hmap = readHolidays_(addDays_(from, -6), to);
  const holidays = {};
  const workdays = [];
  for (let d = from; d <= to; d = addDays_(d, 1)) {
    if (isHoliday_(hmap[d]) && dow_(d) !== 0) holidays[d] = hmap[d];
    if (d >= firstDay && dayInfo_(d, hmap).work) workdays.push(d);
  }
  const isWork = {}; workdays.forEach(d => isWork[d] = true);

  const people = peopleRows_().rows.filter(r => r[P.NAME] && r[P.ACTIVE] !== false && isTeacher_(r[P.TYPE]));
  const byUid = {};
  const list = people.map(r => {
    const o = { key: personKey_(r), name: String(r[P.NAME]), group: String(r[P.GROUP] || ''), s: {}, t: {} };
    const u = normUid_(r[P.UID]); if (u) byUid[u] = o;
    return o;
  });
  const arrivals = [];
  readLog_(from, to).forEach(r => {
    const o = byUid[normUid_(r[3])]; const d = dstr_(r[1]);
    if (!o || !isWork[d] || r[7] !== 'มา' || o.s[d]) return;
    o.s[d] = r[8] === 'ตรงเวลา' ? 'o' : r[8] === 'สาย' ? 'l' : 'a';
    const hm = tstr_(r[2]).slice(0, 5); o.t[d] = hm; arrivals.push(toMin_(hm));
  });
  const leave = readLeave_(from, to);
  const sum = { personDays: 0, arrivals: 0, onTime: 0, late: 0, afterNoon: 0, leave: 0, duty: 0, absent: 0 };
  list.forEach(o => workdays.forEach(d => {
    sum.personDays++;
    const l = leave[d + '|' + o.key];
    const part = l ? (l.part === 'เต็มวัน' ? 1 : 0.5) : 0;
    if (l) { if (l.type === 'ไปราชการ') sum.duty += part; else sum.leave += part; }
    if (o.s[d]) {
      sum.arrivals++;
      if (o.s[d] === 'o') sum.onTime++; else if (o.s[d] === 'l') sum.late++; else sum.afterNoon++;
    } else if (l) {
      o.s[d] = l.type === 'ไปราชการ' ? 'd' : 'v';
      sum.absent += Math.max(0, 1 - part);
    } else { o.s[d] = 'x'; sum.absent++; }
  }));
  return { from, to, workdays, holidays, people: list, arrivals, sum };
}

function dashboard_(p) {
  checkType_({ type: 'teacher', pw: p.pw });
  const todayStr = Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd');
  const to = isoDate_(p.to) || todayStr;
  const from = isoDate_(p.from) || addDays_(to, -29);
  if (from > to) throw new Error('ช่วงวันที่ไม่ถูกต้อง');
  const cur = grid_(from, to);
  const span = Math.round((new Date(to + 'T12:00:00Z') - new Date(from + 'T12:00:00Z')) / 864e5) + 1;
  const prevTo = addDays_(from, -1), prevFrom = addDays_(prevTo, -(span - 1));
  const prev = grid_(prevFrom, prevTo);
  const info = info_();
  return { ok: true, open: info.open, terms: info.terms, onTime: info.onTime, from, to: cur.to,
           workdays: cur.workdays, holidays: Object.keys(cur.holidays).length, people: cur.people,
           arrivals: cur.arrivals, sum: cur.sum, prev: { sum: prev.sum, workdays: prev.workdays.length } };
}

/* ========================= ผู้ดูแลระบบ ========================= */
function setSetting_(key, value) {
  const sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SH_SET);
  const keys = sh.getRange(1, 1, sh.getLastRow(), 1).getValues().map(r => String(r[0]).trim());
  const i = keys.indexOf(key);
  if (i >= 0) sh.getRange(i + 1, 2).setNumberFormat('@').setValue(value);
  else sh.appendRow([key, value, '']);
}
function admin_(p) {
  const set = settings_();
  if (!set.ADMIN_PASSWORD) throw new Error('ยังไม่ได้ตั้ง ADMIN_PASSWORD ในชีต "ตั้งค่า"');
  if (String(p.apw || '') !== set.ADMIN_PASSWORD) throw new Error('รหัสผู้ดูแลระบบไม่ถูกต้อง');
  const op = String(p.op || 'info');
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    if (op === 'mode') {
      const live = p.value === 'live';
      if (live && (!set.TEACHER_PASSWORD || !set.HR_PASSWORD)) throw new Error('ตั้งรหัสดูรายงานและรหัสฝ่ายบุคคลให้ครบก่อนเปิดใช้งานจริง');
      setSetting_('OPEN_MODE', live ? 'FALSE' : 'TRUE');
      if (live) setSetting_('TEST_TIME', '');                 // เปิดใช้จริง → ปิดนาฬิกาทดสอบ
    } else if (op === 'testtime') {
      const v = String(p.value || '').trim();
      if (v && !testTime_({ TEST_TIME: v })) throw new Error('รูปแบบเวลาต้องเป็น HH:mm เช่น 08:25');
      if (v && String(set.OPEN_MODE).toUpperCase() !== 'TRUE') throw new Error('ใช้นาฬิกาทดสอบได้เฉพาะโหมดทดสอบ');
      setSetting_('TEST_TIME', v ? testTime_({ TEST_TIME: v }) : '');
    } else if (op === 'cleartest') {
      deleteRows_(SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SH_LOG), r => String(r[9]).indexOf('(ทดสอบ)') >= 0);
    } else if (op === 'setpw') {
      const v = String(p.value || '').trim();
      if (v.length < 4) throw new Error('รหัสต้องยาวอย่างน้อย 4 ตัวอักษร');
      if (p.which === 'view') setSetting_('TEACHER_PASSWORD', v);
      else if (p.which === 'hr') setSetting_('HR_PASSWORD', v);
      else throw new Error('ไม่รู้จักรหัสที่ต้องการตั้ง');
    }
  } finally { lock.releaseLock(); }
  const s2 = settings_();
  return { ok: true, open: String(s2.OPEN_MODE).toUpperCase() === 'TRUE', hasView: !!s2.TEACHER_PASSWORD, hasHr: !!s2.HR_PASSWORD,
           testTime: testTime_(s2), testCount: countTest_() };
}
