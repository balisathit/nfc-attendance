/**
 * ระบบลงเวลาด้วยบัตร NFC — โรงเรียนบาลีสาธิตศึกษา มจร วิทยาเขตเชียงใหม่
 * Google Apps Script (ผูกกับ Google Sheet)
 *
 * เวอร์ชัน 2.4
 *   2.4: บัตรที่ 2 (UID 2) · เวลางานรายวัน (แท็บเวลางาน) · เวลาเข้างาน/เลิกงานเฉพาะคน · ยกเว้นลงเวลาเติมเวลาออกด้วย
 *        ไม่นับเวลา (ฝ่ายบุคคล) · ตรงเวลา/สาย/กลับก่อน คำนวณใหม่ทุกครั้งตามเวลางานของวันนั้น (แก้ย้อนหลังได้)
 * ชีตที่ใช้:  บุคคล · บันทึกเวลา · ตั้งค่า · การลา · วันหยุด · สถานะเครื่อง · log · ยืมบัตร · สรุปประจำวัน · ปรับปรุงเวลา
 *   (แท็บที่ยังไม่มีจะสร้างเองเมื่อใช้ครั้งแรก หรือกด Run setup)
 * กติกาเข้า-ออก (2.3):
 *   - แตะแรกของวัน = เข้างาน (ตรงเวลา / สาย / มาหลังเที่ยง)
 *   - หลังเข้างาน: แตะครั้งแรกที่ "หลัง OUT_CUTOFF (12:00)" และห่างจากเวลาเข้าอย่างน้อย 10 นาที = ออกงาน (นับครั้งแรก)
 *   - แตะอื่นๆ (ซ้ำตอนเช้า / หลังออกแล้ว / ซ้ำใน 60 วินาที) เก็บในแท็บ log ไม่นับ
 *   - แตะผิด → ฝ่ายบุคคล/แอดมินแก้ในหน้าเว็บ (แท็บ "ปรับปรุงเวลา") ข้อมูลการแตะจริงไม่ถูกลบ
 * บัตรสำรอง: แถวในแท็บบุคคลที่ประเภท = "บัตรสำรอง" · ให้ยืมผ่านหน้าเว็บ ใช้ได้เฉพาะวันนั้น
 * ยกเว้นลงเวลา: ติ๊กคอลัมน์ "ยกเว้นลงเวลา" ในแท็บบุคคล (หรือในหน้าเว็บ) → วันทำงานขึ้น "มา · ตรงเวลา" เสมอ (ลา/ไปราชการ ทับได้)
 * สรุปประจำวัน: ฟังก์ชัน dailySummary() — กด Run installTriggers 1 ครั้ง ให้ทำงานเองทุกวัน 17:00
 * Endpoint (GET เท่านั้น เพื่อให้ ESP32 และ GitHub Pages เรียกได้ง่าย):
 *   ?action=ping
 *   ?action=people&key=DEVICE_KEY  → บรรทัดแรก: PEOPLE \t จำนวน \t เวลาตรงเวลา \t เวลาเลิกงาน \t เวลาตัด \t วันที่
 *                                    ต่อไป: uid \t ชื่อ \t ตำแหน่ง/ชั้น \t ประเภท \t เข้าวันนี้ HH:MM \t ออกวันนี้ HH:MM
 *   ?action=cards | setPair | cancelPair | unbind | setExempt | setLoan | returnLoan | addSpare   (หน้าเว็บ: บัตร)
 *   ?action=setAdjust&date=..&key=..&tin=HH:MM&tout=HH:MM&note=..&by=..  · ?action=clearAdjust&date=..&key=..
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
const LOAN_HEADER = ['วันที่', 'UID บัตรสำรอง', 'รหัสครูที่ยืม', 'ชื่อครูที่ยืม', 'คืนแล้ว', 'หมายเหตุ', 'เวลาคืน'];
const SH_SUM = 'สรุปประจำวัน';
const SUM_HEADER = ['วันที่', 'วันทำงาน', 'มา', 'ตรงเวลา', 'สาย', 'ยังไม่แตะ (ไม่มีลา)', 'ลา/ไปราชการ', 'แตะออก',
                    'เหตุการณ์ปัญหา', 'แยกประเภท', 'ช่วงเวลาที่มีปัญหา', 'สถานะเครื่อง', 'รายชื่อที่ยังไม่แตะ', 'สรุป', 'ทำเมื่อ'];
const DEV_HEADER = ['เครื่อง', 'อัปเดตล่าสุด', 'เวอร์ชัน', 'สัญญาณ (dBm)', 'ระดับสัญญาณ', 'WiFi', 'IP', 'รอส่ง', 'รายชื่อในเครื่อง',
                    'เปิดเครื่องมาแล้ว (นาที)', 'เปิดเครื่องล่าสุดเมื่อ', 'สาเหตุรีสตาร์ท', 'หน่วยความจำว่าง (KB)', 'อัปเดตผ่าน WiFi',
                    'เวลาตอบกลับเฉลี่ย (ms)', 'อ่านบัตรพลาด (ช่วงล่าสุด)'];

// คอลัมน์ชีตบุคคล (เริ่ม 0)
const P = { UID: 0, UID2: 1, CODE: 2, NAME: 3, TYPE: 4, GROUP: 5, ACTIVE: 6, PAIR: 7, EXEMPT: 8, ON: 9, LEAVE: 10, PHONE: 11, HIDE: 12, NICK: 13, GRP: 14, SCHED: 15 };
const PEOPLE_HEADER = ['UID บัตร', 'UID 2', 'รหัส', 'ชื่อที่แสดง', 'ประเภท', 'ตำแหน่ง/ชั้น', 'ใช้งาน', 'รอผูกบัตร', 'ยกเว้นลงเวลา', 'เข้างานเฉพาะคน', 'เลิกงานเฉพาะคน', 'เลขบัตร ปชช. 4 ตัวท้าย (ลบเองหลังล็อกอิน)', 'เห็นเฉพาะฝ่ายบุคคล', 'ชื่อเล่น (คั่นด้วย ,)', 'กลุ่ม (1 ประจำ · 2 ไม่อยู่ในบัญชี · 3 มีชื่อแต่ไม่ได้ปฏิบัติงานที่นี่)', 'วันมาทำงาน (ว่าง = ทุกวัน · เช่น จ.08:30-12:00 พฤ.)'];
const SH_WT = 'เวลางาน';                  // เวลางานรายวัน (ทับเวลาปกติในแท็บตั้งค่า เฉพาะวันนั้น)
const WT_HEADER = ['วันที่', 'ตรงเวลาถึง', 'เลิกงาน', 'หมายเหตุ', 'บันทึกโดย', 'เวลาบันทึก'];
const FORGOT_LIMIT = 3;                   // ลืมบัตรเกินกี่ครั้งต่อเดือน → แจ้งในสรุปตอนเย็น
const SPARE = 'บัตรสำรอง';                 // ประเภทของบัตรสำรอง (ให้ยืม)
const SH_ADJ = 'ปรับปรุงเวลา';
const ADJ_HEADER = ['วันที่', 'รหัส', 'ชื่อ', 'เวลาเข้า', 'เวลาออก', 'หมายเหตุ', 'บันทึกโดย', 'เวลาบันทึก'];
const IN_GAP_MIN = 10;                     // แตะออกได้เมื่อห่างจากเวลาเข้าอย่างน้อยเท่านี้ (นาที)
const PAIR_MIN = 10;                       // "รอผูกบัตร" ที่ตั้งจากหน้าเว็บ หมดอายุใน 10 นาที
const LEAVE_HEADER = ['วันที่', 'รหัส', 'ชื่อ', 'ประเภท', 'ช่วง', 'หมายเหตุ', 'บันทึกโดย', 'เวลาบันทึก', 'ช่องทาง', 'ลงเอง', 'คำเตือน', 'สถานะ', 'เลขที่คำขอ', 'พิจารณาโดย', 'พิจารณาเมื่อ', 'เลขคำสั่ง', 'ลิงก์ไฟล์คำสั่ง', 'เรื่องคำสั่ง'];
const LEAVE_PENDING = 'รออนุมัติ';   // ครูลงเอง → รออนุมัติ (นับเป็นลาไปก่อน ไม่ขึ้นขาด) · ฝ่ายบุคคล/ผู้บริหาร/แอดมินลง → อนุมัติเลย · ไม่อนุมัติ = ลบออก
const HOL_HEADER = ['วันที่', 'ชื่อวันหยุด', 'บันทึกโดย', 'เวลาบันทึก'];
const LEAVE_TYPES = ['ลาป่วย', 'ลากิจ', 'ลากิจพิเศษ', 'ลาคลอด', 'ไปราชการ'];   // ไปราชการ/อบรม ไม่นับเป็นลาและไม่นับเป็นขาด
const LEAVE_OLD = { 'ลาอื่นๆ': 'ลากิจพิเศษ' };             // ชื่อเดิมในชีต → ชื่อตามระเบียบ 2561
const LEAVE_SELF = ['ลาป่วย', 'ลากิจ', 'ลากิจพิเศษ', 'ลาคลอด'];  // ครูลงเองได้ (ไปราชการ ฝ่ายบุคคลลงคนเดียว)
const LEAVE_BACK = 3;                      // ครูลงย้อนหลังได้ไม่เกินกี่วันทำการ
const LEAVE_MAX = { 'ลากิจ': 2, 'ลากิจพิเศษ': 5 };   // วันทำการต่อครั้ง (ระเบียบ ข้อ 8(5)(6))
const LEAVE_QUOTA = { biz: 45, sick: 120 };          // วันทำการต่อปีการศึกษา (ข้อ 8(7), 9(2))
const SH_AY = 'ปีการศึกษา';
const AY_HEADER = ['ปีการศึกษา', 'ประเภท', 'เริ่ม', 'สิ้นสุด', 'หมายเหตุ', 'บันทึกโดย', 'เวลาบันทึก'];
const AY_TYPES = ['นับวันลา', 'ปิดภาค'];
const LEAVE_PARTS = ['เต็มวัน', 'ครึ่งเช้า', 'ครึ่งบ่าย'];
const LOG_HEADER = ['เวลาบันทึก', 'วันที่', 'เวลา', 'UID', 'ชื่อ', 'ประเภท', 'ตำแหน่ง/ชั้น', 'สถานะ', 'หมายเหตุ', 'เครื่อง', 'รหัส'];
const LOGC = 11;                           // จำนวนคอลัมน์ที่อ่านจากแท็บบันทึกเวลา

const SARABUN_ID = '1uzlq43yF37Ro8M6THcOd9sjmXAXIkBW4rPZUPS9AY7Y';   // ทะเบียนสารบรรณ (อ่านอย่างเดียว)
const DEFAULT_SETTINGS = [
  ['DEVICE_KEY', '', 'รหัสลับของเครื่องสแกน (ใส่ใน config.h ของ ESP32 ให้ตรงกัน)'],
  ['TEACHER_PASSWORD', '', 'รหัสผ่านดูหน้าสรุปของครู'],
  ['STAFF_ON_TIME', '08:30', 'ครู: แตะก่อนหรือเท่ากับเวลานี้ = ตรงเวลา'],
  ['STAFF_LATE_UNTIL', '12:00', 'ครู: หลังเวลาตรงเวลา ถึงเวลานี้ = สาย (หลังจากนี้ = มาหลังเที่ยง)'],
  ['STAFF_LEAVE', '16:30', 'ครู: แตะออกก่อนเวลานี้ = กลับก่อนเวลา'],
  ['STUDENT_ON_TIME', '08:30', 'นักเรียน: ตรงเวลา'],
  ['STUDENT_LATE_UNTIL', '12:00', 'นักเรียน: สาย'],
  ['STUDENT_LEAVE', '15:30', 'นักเรียน: กลับก่อนเวลา'],
  ['OUT_CUTOFF', '12:00', 'เวลาตัด: แตะแรกของวัน = เข้างาน · หลังเข้างานแล้ว แตะครั้งแรกที่หลังเวลานี้ = ออกงาน (นับครั้งแรก) · แตะอื่นๆ เก็บใน log ไม่นับ'],
  ['OPEN_MODE', 'TRUE', 'ช่วงทดสอบ TRUE = ดูรายงานและติ๊กการลา/วันหยุดได้โดยไม่ต้องใช้รหัส · เปิดใช้จริงให้เปลี่ยนเป็น FALSE'],
  ['HR_PASSWORD', '', 'รหัสฝ่ายบุคคลและผู้บริหาร ใช้ติ๊กการลา/ไปราชการ/วันหยุด (มีผลเมื่อ OPEN_MODE = FALSE)'],
  ['TERM1_START', '', 'วันเปิดภาคเรียนที่ 1 รูปแบบ ค.ศ. YYYY-MM-DD เช่น 2026-05-18'],
  ['TERM1_END', '', 'วันปิดภาคเรียนที่ 1 (YYYY-MM-DD)'],
  ['TERM2_START', '', 'วันเปิดภาคเรียนที่ 2 (YYYY-MM-DD)'],
  ['TERM2_END', '', 'วันปิดภาคเรียนที่ 2 (YYYY-MM-DD)'],
  ['TEST_TIME', '', 'นาฬิกาทดสอบ HH:mm เช่น 08:25 · ใช้ได้เฉพาะโหมดทดสอบ · การแตะจะถูกบันทึกเป็นเวลานี้ของวันนั้น และช่อง "เครื่อง" มีคำว่า (ทดสอบ)'],
  ['SUANDOK_SHEET_ID', '1G5WzCqBNI-D4l1aJl0-3jmPv3LMYqokQ80_hN66QPW8', 'หน้า "สอนสวนดอก": ID ของชีตห้องเรียนออนไลน์ (แท็บ วันเรียน / ตารางเรียน / สลับสอน)'],
  ['SUANDOK_IN', '09:00', 'สอนสวนดอก: แตะเข้าไม่เกินเวลานี้ = ตรงเวลา (ใช้ทุกคนทุกวัน)'],
  ['SUANDOK_OUT', '15:30', 'สอนสวนดอก: แตะออกก่อนเวลานี้ = กลับก่อนเวลา'],
  ['SARABUN_API', '', 'บอทถามข้อมูลหนังสือจากระบบสารบรรณ: ลิงก์ /exec ของระบบสารบรรณ (เว้นว่าง = ใช้ค่าเดิมในโค้ด)'],
  ['SARABUN_SHEET_ID', SARABUN_ID, 'ไปราชการตามคำสั่ง: ID ของชีตทะเบียนสารบรรณ (แท็บ Database) · ระบบอ่านอย่างเดียว'],
  ['LINE_CHANNEL_ID', '', 'ล็อกอิน LINE: Channel ID ของช่อง LINE Login (ไม่ใช่รหัสลับ)'],
  ['LIFF_ID', '', 'ล็อกอิน LINE: LIFF ID ของแอปที่ชี้มาหน้าเว็บรายงาน · ว่าง = ยังไม่เปิดล็อกอิน LINE'],
  ['ADMIN_LINE_IDS', '', 'LINE userId ของแอดมินคนแรก (คั่นด้วย ,) · ล็อกอินครั้งแรกได้บทบาทแอดมินทันที ไม่ต้องใส่เลขยืนยัน'],
  ['MONDAY_GROUP', 'FALSE', 'บอท MONDAY: ใช้ในกลุ่มไลน์ได้ (TRUE/FALSE) · ในกลุ่มตอบเฉพาะคนที่ล็อกอินเว็บแล้ว ตามบทบาทของคนที่พิมพ์'],
  ['MONDAY_PUSH_MORNING', 'TRUE', 'บอท MONDAY: ส่งสรุปตอนเช้า (รายชื่อยังไม่มา/มาสาย/ลา) ให้ฝ่ายบุคคล ผู้บริหาร แอดมิน คนละ 1 ข้อความ (TRUE/FALSE)'],
  ['MORNING_TIME', '09:00', 'บอท MONDAY: เวลาส่งสรุปตอนเช้า (HH:mm) · เฉพาะวันทำงาน'],
  ['MONDAY_PUSH_SUMMARY', 'FALSE', 'บอท MONDAY: ส่งสรุปตอนเย็นให้ฝ่ายบุคคล ผู้บริหาร แอดมิน (TRUE/FALSE)'],
  ['MONDAY_PUSH_REQ', 'FALSE', 'บอท MONDAY: แจ้งฝ่ายบุคคลเมื่อมีคำขอแก้เวลาใหม่ (TRUE/FALSE)'],
  ['MONDAY_PUSH_DECISION', 'FALSE', 'บอท MONDAY: แจ้งครูเมื่อคำขอแก้เวลาได้รับการพิจารณา (TRUE/FALSE)'],
  ['GIFT_ON', 'FALSE', 'บอท MONDAY: คำสั่งของขวัญปีใหม่ (ส่ง/ออก/เหลือ) TRUE = เปิด · สลับได้ที่หน้าแอดมิน'],
  ['GIFT_SHEET_ID', '', 'บอท MONDAY: ID ของชีตทะเบียนของขวัญปีใหม่ (แท็บ ทะเบียน + ของขวัญครู) · เปลี่ยนทุกปี'],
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
  p.getRange('A:B').setNumberFormat('@');
  const n = Math.max(p.getLastRow() - 1, 1);
  p.getRange(2, P.ACTIVE + 1, n, 1).insertCheckboxes();
  p.getRange(2, P.PAIR + 1, n, 1).insertCheckboxes();
  p.getRange(2, P.EXEMPT + 1, n, 1).insertCheckboxes();
  p.getRange(2, P.HIDE + 1, n, 1).insertCheckboxes();
  p.getRange(1, P.ON + 1, n + 1, 3).setNumberFormat('@');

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
  leaveSheet_();
  ensureSheet_(SH_HOL, HOL_HEADER, 'A:A');
  ensureSheet_(SH_EVT, EVT_HEADER, 'B:B');
  ensureLoanSheet_();
  ensureSheet_(SH_SUM, SUM_HEADER, 'A:A');
  ensureSheet_(SH_ADJ, ADJ_HEADER, 'A:E');
  ensureSheet_(SH_WT, WT_HEADER, 'A:C');
  SpreadsheetApp.getUi && Logger.log('ติดตั้งเสร็จ ดูค่า DEVICE_KEY และ TEACHER_PASSWORD ในชีต "ตั้งค่า"');
}

/* ========================= ตัวช่วย ========================= */
let SET_ = null;                          // อ่านชีตตั้งค่าครั้งเดียวต่อ 1 คำขอ (เร็วขึ้น)
function settings_() {
  if (SET_) return SET_;
  const s = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SH_SET);
  const out = {};
  s.getDataRange().getValues().slice(1).forEach(r => { if (r[0]) out[String(r[0]).trim()] = cellText_(r[1]); });
  SET_ = out;
  return out;
}

/* ---------- แคช (ให้หน้าเว็บเร็วขึ้น) ----------
 * ผลของ day / month / dashboard / holidays / cards เก็บไว้ 60 วินาที
 * ทุกครั้งที่มีการเขียน (แตะบัตร ลา แก้เวลา วันหยุด บัตร) จะเปลี่ยนเลขเวอร์ชัน → แคชเก่าใช้ไม่ได้ทันที
 * แก้ในชีตด้วยมือ: หน้าเว็บเห็นภายใน 1 นาที หรือกด "รีเฟรช" (ส่ง fresh=1 ข้ามแคช) */
// แคชผลลัพธ์ 5 นาที — ทุกการแตะบัตร/บันทึกจากเว็บ/บอท ล้างแคชทันที (bump_) · แก้ในชีตโดยตรง → กดรีเฟรชบนเว็บ
const CACHE_SEC = 300;
const cacheKey_ = p => 'r' + cacheVer_() + '|' + ['action', 'date', 'month', 'from', 'to', 'type'].map(x => p[x] || '').join('|');
// รายงานรายวัน (ข้อมูลเต็ม) จากแคชเดียวกับหน้าเว็บ/ตัวอุ่นเครื่อง — บอทใช้แทนการคำนวณใหม่ทุกข้อความ
function dayCached_(date) {
  const p = { action: 'day', type: 'teacher', date }, c = CacheService.getScriptCache(), k = cacheKey_(p);
  let s = null; try { s = c.get(k); } catch (e) {}
  if (s) return JSON.parse(s);
  const o = day_(p);
  try { const j = JSON.stringify(o); if (j.length < 95000) c.put(k, j, CACHE_SEC); } catch (e) {}
  return o;
}
function cacheVer_() { return CacheService.getScriptCache().get('ver') || '0'; }
function bump_() { try { CacheService.getScriptCache().put('ver', Date.now() + '-' + Math.floor(Math.random() * 1e6), 21600); } catch (e) {} }
function cached_(p, fn) {
  const c = CacheService.getScriptCache();
  const k = cacheKey_(p);
  let s = p.fresh !== '1' ? c.get(k) : null;
  if (!s) { s = JSON.stringify(fn(p)); try { if (s.length < 95000) c.put(k, s, CACHE_SEC); } catch (e) {} }
  if (p.action === 'day' || p.action === 'month' || p.action === 'dashboard') {
    const v = viewer_(p);
    if (!seesLeave_(v)) {
      // ครู/คนที่ไม่ได้ล็อกอิน: ไม่เห็นคนที่ติ๊ก "เห็นเฉพาะฝ่ายบุคคล" (เช่น ผู้จัดการ นักวิชาการศาสนา) และเห็นการลาคนอื่นแค่ "ลา"
      const o = JSON.parse(s);
      if (o.people) o.people = o.people.filter(x => !x.hide);
      // หน้าสรุป: ครูเห็นปฏิทินเฉพาะของตัวเอง (ภาพรวมโรงเรียน sum/arrivals ไม่มีชื่อ ยังเห็นได้) — ผอ./ผู้ใช้ตัดสิน 26 ธ.ค. 2569
      if (p.action === 'dashboard' && o.people) { o.people = o.people.filter(x => v && v.key && x.key === v.key); o.mine = true; }
      s = JSON.stringify(maskLeave_(o, p));
    }
  }
  return ContentService.createTextOutput(s).setMimeType(ContentService.MimeType.JSON);
}
// ค่าเวลาในชีตอาจถูกแปลงเป็น Date — แปลงกลับเป็นข้อความ HH:mm
function cellText_(v) {
  if (v instanceof Date) return Utilities.formatDate(v, TZ, 'HH:mm');
  return String(v).trim();
}
function toMin_(hhmm) { const [h, m] = String(hhmm).split(':').map(Number); return h * 60 + (m || 0); }
function text_(s) { return ContentService.createTextOutput(s).setMimeType(ContentService.MimeType.TEXT); }
function json_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }
// กลุ่มบุคลากร: 1 ประจำ (มีชื่อในบัญชีโรงเรียน) · 2 ทำงานที่นี่แต่ไม่อยู่ในบัญชี (ครูพิเศษ นศ.) · 3 มีชื่อในบัญชีแต่ไม่ได้ปฏิบัติงานที่นี่
// กลุ่ม 3 = ยกเว้นลงเวลา + เห็นเฉพาะฝ่ายบุคคล อัตโนมัติ · สรุปพิมพ์ส่งต้นสังกัด = กลุ่ม 1 + 3
function grp_(r) { const g = Number(String(r[P.GRP] || '').replace(/\D/g, '')); return g === 2 || g === 3 ? g : 1; }
function isExempt_(r) { return r[P.EXEMPT] === true || grp_(r) === 3; }
function isHide_(r) { return r[P.HIDE] === true || grp_(r) === 3; }
function isSpare_(type) { return String(type).trim() === SPARE; }
function isTeacher_(type) { const t = String(type).trim(); return t !== 'นักเรียน' && t !== SPARE; }
function hm_(v) { const s = v instanceof Date ? Utilities.formatDate(v, TZ, 'HH:mm') : String(v || '').trim(); const m = /^(\d{1,2}):(\d{2})/.exec(s); return m ? ('0' + m[1]).slice(-2) + ':' + m[2] : ''; }
function uids_(r) { return [normUid_(r[P.UID]), normUid_(r[P.UID2])].filter(x => x); }
function hasUid_(r, uid) { return normUid_(r[P.UID]) === uid || normUid_(r[P.UID2]) === uid; }

// เวลางานรายวัน → { 'YYYY-MM-DD': {on, leave, note, by} } (ช่องว่าง = ใช้เวลาปกติ)
function readWT_(fromStr, toStr) {
  const sh = ensureSheet_(SH_WT, WT_HEADER, 'A:C');
  const out = {};
  if (sh.getLastRow() < 2) return out;
  sh.getRange(2, 1, sh.getLastRow() - 1, WT_HEADER.length).getValues().forEach(r => {
    const d = dstr_(r[0]);
    if (d >= fromStr && d <= toStr) out[d] = { on: hm_(r[1]), leave: hm_(r[2]), note: String(r[3] || ''), by: String(r[4] || ''), at: r[5] instanceof Date ? Utilities.formatDate(r[5], TZ, 'yyyy-MM-dd HH:mm') : String(r[5] || '').slice(0, 16) };
  });
  return out;
}
/* เวลางานจริงของคนหนึ่งในวันหนึ่ง (HH:MM)
 *   ปกติ (แท็บตั้งค่า) → ทับด้วยเวลางานรายวัน → แล้วรวมกับเวลาเฉพาะคน
 *   ตรงเวลาถึง = เอาเวลาที่ช้ากว่า (ใจดีกว่า) · เลิกงาน = เอาเวลาที่เร็วกว่า (ใจดีกว่า) */
function timesFor_(r, date, wt, set) {
  set = set || settings_();
  const teacher = !r || isTeacher_(r[P.TYPE]);
  let on = hm_(teacher ? set.STAFF_ON_TIME : set.STUDENT_ON_TIME) || '08:30';
  let leave = hm_(teacher ? set.STAFF_LEAVE : set.STUDENT_LEAVE) || '16:30';
  const late = hm_(teacher ? set.STAFF_LATE_UNTIL : set.STUDENT_LATE_UNTIL) || '12:00';
  const d = wt && wt[date];
  if (teacher && d) { if (d.on) on = d.on; if (d.leave) leave = d.leave; }
  if (r) {
    const sc = parseSched_(r[P.SCHED]), dd = sc && sc[dow_(date)];
    const pOn = (dd && dd.on) || hm_(r[P.ON]), pLeave = (dd && dd.leave) || hm_(r[P.LEAVE]);
    if (dd && dd.on) on = dd.on; else if (pOn && pOn > on) on = pOn;
    if (dd && dd.leave) leave = dd.leave; else if (pLeave && pLeave < leave) leave = pLeave;
  }
  return { on, leave, late: late > on ? late : on };
}
// แตะตอนเครื่องไม่มีนาฬิกา (ไฟดับ/รีเซ็ต + เน็ตล่ม) → รู้แค่ว่าแตะก่อนเวลาที่ชีตได้รับ จึงไม่ตัดสินว่าสาย รอฝ่ายบุคคลใส่เวลา
const UNSURE = 'รอตรวจสอบเวลา';
function noteIn_(hhmm, t) { return hhmm <= t.on ? 'ตรงเวลา' : hhmm <= t.late ? 'สาย' : 'มาหลังเที่ยง'; }
function noteOut_(hhmm, t) { return hhmm < t.leave ? 'กลับก่อนเวลา' : 'ปกติ'; }

function inNote_(hhmm, set) { const t = toMin_(hhmm); return t <= toMin_(set.STAFF_ON_TIME || '08:30') ? 'ตรงเวลา' : t <= toMin_(set.STAFF_LATE_UNTIL || '12:00') ? 'สาย' : 'มาหลังเที่ยง'; }
function outNote_(hhmm, set) { return toMin_(hhmm) < toMin_(set.STAFF_LEAVE || '16:30') ? 'กลับก่อนเวลา' : 'ปกติ'; }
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
// แท็บการลา: มีหัวตารางครบทุกคอลัมน์เสมอ (รุ่นเก่ามี 15 คอลัมน์ → เติมคอลัมน์คำสั่งให้เอง)
let LEAVE_OK_ = false;
function leaveSheet_() {
  const sh = ensureSheet_(SH_LEAVE, LEAVE_HEADER, 'A:B');
  if (!LEAVE_OK_) {
    const n = LEAVE_HEADER.length, max = sh.getMaxColumns();
    if (max < n) sh.insertColumnsAfter(max, n - max);
    if (String(sh.getRange(1, n).getValue()) !== LEAVE_HEADER[n - 1]) sh.getRange(1, 1, 1, n).setValues([LEAVE_HEADER]).setFontWeight('bold').setBackground('#e2e8f0');
    LEAVE_OK_ = true;
  }
  return sh;
}
function isOpen_() { return String(settings_().OPEN_MODE || '').trim().toUpperCase() === 'TRUE'; }

function isoDate_(s) { return /^\d{4}-\d{2}-\d{2}$/.test(s || '') ? s : ''; }
function nowText_() { return Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd HH:mm:ss'); }
// บันทึกว่าใครแก้ข้อมูลบุคคล: จดลงแท็บ log ทุกครั้ง + จำ "ล่าสุด" ไว้แสดงบนหน้าเว็บ (Script Properties 'aud:<รหัส>:<เรื่อง>')
function audit_(p, what, r, detail) {
  const by = String(p.by || '').slice(0, 60) || (p.__internal ? 'ระบบ' : 'ไม่ระบุ');
  const key = personKey_(r);
  try { logEvent_(new Date(), 'หน้าเว็บ', what, '', String(r[P.NAME] || key), String(detail || '') + ' · โดย ' + by, ''); } catch (e) {}
  try { PropertiesService.getScriptProperties().setProperty('aud:' + key + ':' + what, by + '|' + Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd HH:mm')); } catch (e) {}
}
function audits_() {
  const out = {};
  try { const all = PropertiesService.getScriptProperties().getProperties();
    Object.keys(all).forEach(k => { if (k.indexOf('aud:') !== 0) return; const [, key, what] = k.split(':'); const [by, at] = String(all[k]).split('|');
      (out[key] = out[key] || {})[what] = { by, at }; }); } catch (e) {}
  return out;
}
// รหัสอ้างอิงบุคคลในชีตการลา: ใช้คอลัมน์ "รหัส" ถ้าไม่มีใช้ชื่อ
function personKey_(r) { return String(r[P.CODE] || '').trim() || String(r[P.NAME] || '').trim(); }

// การลา/ไปราชการ ในช่วงวันที่ → { 'YYYY-MM-DD|key': {type, part, note, by} }
function readLeave_(fromStr, toStr) {
  const sh = leaveSheet_();
  const out = {};
  if (sh.getLastRow() < 2) return out;
  sh.getRange(2, 1, sh.getLastRow() - 1, LEAVE_HEADER.length).getValues().forEach(r => {
    const d = dstr_(r[0]);
    if (d < fromStr || d > toStr || !r[1] || !r[3]) return;
    const ty = LEAVE_OLD[String(r[3]).trim()] || String(r[3]).trim();
    out[d + '|' + String(r[1]).trim()] = { type: ty, part: String(r[4] || 'เต็มวัน'), note: String(r[5] || ''), by: String(r[6] || ''),
      at: r[7] instanceof Date ? Utilities.formatDate(r[7], TZ, 'yyyy-MM-dd HH:mm') : String(r[7] || '').slice(0, 16),
      via: String(r[8] || ''), self: r[9] === true || String(r[9]).toUpperCase() === 'TRUE', warn: String(r[10] || ''),
      status: String(r[11] || '').trim() || 'อนุมัติ', req: String(r[12] || ''), decidedBy: String(r[13] || ''),
      decidedAt: r[14] instanceof Date ? Utilities.formatDate(r[14], TZ, 'yyyy-MM-dd HH:mm') : String(r[14] || '').slice(0, 16),
      legacy: !String(r[11] || '').trim(),                                           // บันทึกก่อนมีระบบอนุมัติ
      order: String(r[15] || ''), orderUrl: driveUrl_(r[16]), orderSubj: String(r[17] || '') };
  });
  return out;
}
// วันหยุดในช่วงวันที่ → { 'YYYY-MM-DD': ชื่อ }
// + ช่วงปิดภาคของครู (แท็บปีการศึกษา) เป็นวันหยุดทั้งช่วง เว้นแต่ตั้ง "วันทำงาน"/"วันกิจกรรม" ทับไว้ในแท็บวันหยุด
const BREAK_MARK = 'ปิดภาค';
function readHolidays_(fromStr, toStr, noBreak) {
  const sh = ensureSheet_(SH_HOL, HOL_HEADER, 'A:A');
  const out = {};
  if (sh.getLastRow() >= 2) sh.getRange(2, 1, sh.getLastRow() - 1, 2).getValues().forEach(r => {
    const d = dstr_(r[0]);
    if (d >= fromStr && d <= toStr) out[d] = String(r[1] || 'วันหยุด');
  });
  if (!noBreak) ayRows_().filter(a => a.type === 'ปิดภาค' && a.to >= fromStr && a.from <= toStr).forEach(a => {
    for (let d = a.from < fromStr ? fromStr : a.from; d <= a.to && d <= toStr; d = addDays_(d, 1))
      if (!out[d] && dow_(d) !== 0) out[d] = BREAK_MARK + (a.note ? ' · ' + a.note : '');
  });
  return out;
}
const isBreak_ = h => String(h || '').indexOf(BREAK_MARK) === 0;

/* ========================= ปีการศึกษา / ปิดภาคของครู ========================= */
// แต่ละแถว: ปีการศึกษา (พ.ศ.) · ประเภท (นับวันลา / ปิดภาค) · เริ่ม · สิ้นสุด · หมายเหตุ
let AY_;
function ayRows_() {
  if (AY_) return AY_;
  const sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SH_AY);
  AY_ = !sh || sh.getLastRow() < 2 ? [] : sh.getRange(2, 1, sh.getLastRow() - 1, AY_HEADER.length).getValues()
    .map((r, i) => ({ row: i + 2, year: String(r[0] || '').trim(), type: String(r[1] || '').trim(), from: dstr_(r[2]), to: dstr_(r[3]), note: String(r[4] || ''), by: String(r[5] || ''),
                      at: r[6] instanceof Date ? Utilities.formatDate(r[6], TZ, 'yyyy-MM-dd HH:mm') : String(r[6] || '').slice(0, 16) }))
    .filter(a => isoDate_(a.from) && isoDate_(a.to) && a.to >= a.from && AY_TYPES.indexOf(a.type) >= 0);
  return AY_;
}
// ช่วงนับวันลาที่มีวันนี้อยู่ → { year, from, to } · ไม่มีในตาราง = 16 พ.ค.–31 มี.ค. ของปีนั้น · ปิดภาค (1 เม.ย.–15 พ.ค.) = null ไม่นับ
function leaveYear_(date) {
  const a = ayRows_().find(x => x.type === 'นับวันลา' && date >= x.from && date <= x.to);
  if (a) return { year: a.year, from: a.from, to: a.to };
  if (ayRows_().some(x => x.type === 'นับวันลา')) {     // ตั้งไว้แล้วบางปี: วันนี้ไม่อยู่ในช่วงไหน → ไม่นับ
    const y = Number(date.slice(0, 4));
    const guess = date.slice(5) >= '05-16' ? y : y - 1;
    if (!ayRows_().some(x => x.type === 'นับวันลา' && x.year === String(guess + 543))) return defaultLeaveYear_(date);
    return null;
  }
  return defaultLeaveYear_(date);
}
function defaultLeaveYear_(date) {
  const y = Number(date.slice(0, 4)), md = date.slice(5);
  if (md >= '04-01' && md < '05-16') return null;
  const s = md >= '05-16' ? y : y - 1;
  return { year: String(s + 543), from: s + '-05-16', to: (s + 1) + '-03-31' };
}
function academic_(p) {
  checkHr_(p);
  const today = Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd');
  return { ok: true, rows: ayRows_().slice().sort((a, b) => a.from.localeCompare(b.from)), current: leaveYear_(today), today };
}
function setAcademic_(p) {
  checkHr_(p);
  const type = AY_TYPES.indexOf(p.ayType) >= 0 ? p.ayType : '';
  const from = isoDate_(p.from), to = isoDate_(p.to);
  if (!type || !from || !to || to < from) throw new Error('ใส่ประเภทและช่วงวันที่ให้ถูกต้อง');
  const year = String(p.year || '').replace(/\D/g, '').slice(0, 4) || String((from.slice(5) >= '05-01' ? Number(from.slice(0, 4)) : Number(from.slice(0, 4)) - 1) + 543);
  const lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    const sh = ensureSheet_(SH_AY, AY_HEADER, 'A:D');
    if (p.row) { const r = Number(p.row); if (r >= 2 && r <= sh.getLastRow()) sh.deleteRow(r); }
    sh.appendRow([year, type, from, to, String(p.note || '').slice(0, 100), String(p.by || '').slice(0, 60), nowText_()]);
    sh.getRange(sh.getLastRow(), 3, 1, 2).setNumberFormat('@');
  } finally { lock.releaseLock(); }
  AY_ = null;
  return { ok: true };
}
function delAcademic_(p) {
  checkHr_(p);
  const sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SH_AY), r = Number(p.row);
  if (!sh || !(r >= 2 && r <= sh.getLastRow())) throw new Error('ไม่พบรายการ');
  sh.deleteRow(r); AY_ = null;
  return { ok: true };
}

/* ========================= วันมาทำงานเฉพาะคน (ครูพิเศษ) ========================= */
// ช่อง "วันมาทำงาน": "จ.08:30-12:00 พฤ." · ว่าง = มาทุกวันทำงาน · เวลาว่าง = ใช้เวลาเฉพาะคน/เวลาปกติ
const DOW_TH = ['อา.', 'จ.', 'อ.', 'พ.', 'พฤ.', 'ศ.', 'ส.'];
function parseSched_(v) {
  const s = String(v || '').trim();
  if (!s) return null;
  const out = {};
  s.split(/[\s,]+/).forEach(tok => {
    const m = /^(อา|จ|อ|พฤ|พ|ศ|ส)\.?(?:(\d{1,2}[:.]\d{2})\s*-\s*(\d{1,2}[:.]\d{2}))?$/.exec(tok);
    if (!m) return;
    const i = ['อา', 'จ', 'อ', 'พ', 'พฤ', 'ศ', 'ส'].indexOf(m[1]);
    const f = t => t ? ('0' + t.replace('.', ':')).slice(-5) : '';
    out[i] = { on: f(m[2]), leave: f(m[3]) };
  });
  return Object.keys(out).length ? out : null;
}
function schedText_(o) {
  return o ? Object.keys(o).map(Number).sort((a, b) => (a || 7) - (b || 7)).map(i => DOW_TH[i] + (o[i].on && o[i].leave ? o[i].on + '-' + o[i].leave : '')).join(' ') : '';
}
function scheduled_(r, date) { const o = r && parseSched_(r[P.SCHED]); return !o || !!o[dow_(date)]; }
function isWeekend_(iso) { const dow = new Date(iso + 'T12:00:00Z').getUTCDay(); return dow === 0 || dow === 6; }
function dow_(iso) { return new Date(iso + 'T12:00:00Z').getUTCDay(); }
const WORK_MARK = 'วันทำงาน';   // รายการในชีตวันหยุดที่ชื่อขึ้นต้นด้วยคำนี้ = บังคับเป็นวันทำงาน
const ACT_MARK = 'วันกิจกรรม';  // ... ขึ้นต้นด้วยคำนี้ = วันทำงานที่ทุกคนนับว่ามา (ไม่ต้องแตะบัตร · ลา/ไปราชการติ๊กทับได้)
const isActDay_ = h => String(h || '').indexOf(ACT_MARK) === 0;

/* วันทำงานหรือไม่ (ตามปฏิทินโรงเรียน)
 *  - อาทิตย์ หยุด · วันหยุด/วันพระในชีต หยุด
 *  - จันทร์–ศุกร์ ทำงาน
 *  - เสาร์ ทำงานเฉพาะสัปดาห์ที่มีวันพระตรงกับวันจันทร์–ศุกร์ (เรียนชดเชยวันพระ)
 *  - รายการ "วันทำงาน…" ในชีตวันหยุด บังคับให้เป็นวันทำงาน
 *  hol ต้องครอบคลุมตั้งแต่ 6 วันก่อน iso */
function dayInfo_(iso, hol) {
  const h = hol[iso] || '';
  if (h.indexOf(WORK_MARK) === 0 || isActDay_(h)) return { work: true, label: h };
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
function isHoliday_(name) { return !!name && name.indexOf(WORK_MARK) !== 0 && !isActDay_(name); }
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

/* ========================= Router =========================
 * ไฟล์ในโปรเจกต์: Code.gs (ระบบหลัก) · Login.gs (ล็อกอิน LINE/บทบาท/คำขอแก้เวลา) · Bot.gs (บอท MONDAY, doPost) */
/* กันข้อความกลายเป็นสูตรในชีต: ค่าที่ผู้ใช้พิมพ์ขึ้นต้นด้วย = + @ หรือ - (ที่ไม่ใช่ตัวเลข) → เติม ' นำหน้า ให้ชีตเก็บเป็นข้อความ */
function cellSafe_(v) { return typeof v === 'string' && (/^[=+@]/.test(v) || /^-(?!\d+(\.\d+)?$)./.test(v)) ? "'" + v : v; }
const RAW_KEYS = { action: 1, sess: 1, idToken: 1, pw: 1, hpw: 1, apw: 1, ho: 1, key: 1, k: 1, as: 1 };
const DEVICE_ACTS = { ping: 1, people: 1, tap: 1, status: 1, event: 1, admin: 1 };
function doGet(e) {
  const p = Object.assign({}, (e && e.parameter) || {});
  if (!DEVICE_ACTS[p.action]) Object.keys(p).forEach(k => { if (!RAW_KEYS[k]) p[k] = cellSafe_(p[k]); });
  VIEWER_ = undefined;
  try {
    switch (p.action) {
      case 'ver': return text_(CODE_VER + '\t' + (typeof BOT_VER !== 'undefined' ? BOT_VER : '-'));
      case 'ping': return text_('PONG\t' + Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd HH:mm:ss'));
      case 'people': return people_(p);
      case 'tap': return tap_(p);
      case 'status': return status_(p);
      case 'event': return event_(p);
      // อ่าน (ผ่านแคช — ตรวจรหัสก่อนเสมอ)
      case 'day': checkType_(p); return cached_(p, day_);
      case 'month': checkType_(p); return cached_(p, month_);
      case 'dashboard': checkType_(Object.assign({}, p, { type: 'teacher' })); return cached_(p, dashboard_);
      case 'holidays': return cached_(p, holidays_);
      case 'cards': checkHr_(p); return cached_(p, cards_);   // ข้อมูลบัตร/ชื่อเล่น/คนที่ซ่อน → เฉพาะฝ่ายบุคคล+แอดมิน ทุกโหมด
      case 'activity': return json_(activity_(p));
      case 'suandok': checkType_(Object.assign({}, p, { type: 'teacher' })); return cached_(p, suandok_);
      // เขียน (ฝ่ายบุคคล) → ล้างแคช
      case 'setLeave': return write_(setLeave_, p);
      case 'clearLeave': return write_(clearLeave_, p);
      case 'myLeave': return json_(myLeave_(p));
      case 'pendingLeave': return json_(pendingLeaveApi_(p));
      case 'decideLeave': return write_(decideLeave_, p);
      case 'dutyOrders': checkHr_(p, ['admin']); return json_({ ok: true, orders: dutyOrders_(p.fresh === '1') });
      case 'checkDuty': return json_(checkDuty_(p));
      case 'setDuty': return write_(setDuty_, p);
      case 'clearDuty': return write_(clearDuty_, p);
      case 'academic': return json_(academic_(p));
      case 'setAcademic': return write_(setAcademic_, p);
      case 'delAcademic': return write_(delAcademic_, p);
      case 'fines': checkHr_(p); return cached_(p, fines_);
      case 'setHoliday': return write_(setHoliday_, p);
      case 'clearHoliday': return write_(clearHoliday_, p);
      case 'setHolidays': return write_(setHolidays_, p);
      case 'setAdjust': return write_(setAdjust_, p);
      case 'setAdjustMany': return write_(setAdjustMany_, p);
      case 'clearAdjust': return write_(clearAdjust_, p);
      case 'setPair': return write_(setPair_, p);
      case 'cancelPair': return write_(cancelPair_, p);
      case 'unbind': return write_(unbind_, p);
      case 'setExempt': return write_(setExempt_, p);
      case 'setLoan': return write_(setLoan_, p);
      case 'returnLoan': return write_(returnLoan_, p);
      case 'addSpare': return write_(addSpare_, p);
      case 'setPersonTimes': return write_(setPersonTimes_, p);
      case 'setNick': return write_(setNick_, p);
      case 'setGroup': return write_(setGroup_, p);
      case 'addPerson': return write_(addPerson_, p);
      case 'setActive': return write_(setActive_, p);
      case 'setWorkTime': return write_(setWorkTime_, p);
      case 'clearWorkTime': return write_(clearWorkTime_, p);
      case 'info': return json_(info_());
      // ล็อกอิน LINE
      case 'config': return json_(config_());
      case 'login': return json_(handoff_(login_(p), p));
      case 'verify': return json_(handoff_(verify_(p), p));
      case 'claim': return json_(claim_(p));
      case 'whoami': return json_(whoami_(p));
      case 'logout': return json_(logout_(p));
      case 'logoutAll': return json_(logoutAll_(p));
      case 'setMode': return json_(setModeApi_(p));
      case 'botStats': checkAdmin_(p); return json_(botStats_(p.month));   // สถิติการใช้บอท · แอดมินเท่านั้น
      case 'requestEdit': return write_(requestEdit_, p);
      case 'requests': return json_(requests_(p));
      case 'decideRequest': return write_(decideRequest_, p);
      case 'admin': { const r = admin_(p); bump_(); adminAct_(p, r); return json_(r); }
      default: return json_({ ok: false, error: 'unknown action' });
    }
  } catch (err) {
    return ['tap', 'people', 'status', 'event'].indexOf(p.action) >= 0 ? text_('ERR\t' + err.message) : json_({ ok: false, error: err.message });
  }
}

function write_(fn, p) { const r = fn(p); bump_(); act_(p.action, p, r); return json_(r); }

/* ========================= Log กิจกรรม: ใครทำอะไร ตั้งอะไร (จากเว็บ/บอท) ========================= */
// เก็บในแท็บ log (เครื่อง = หน้าเว็บ / MONDAY) · ไม่เก็บรหัสผ่าน/โทเคน/เลข 4 ตัวท้าย
const WEB_DEVS = ['หน้าเว็บ', 'MONDAY'];
const ACT_LABEL = {
  setLeave: 'ลงลา', clearLeave: 'ยกเลิกลา', setDuty: 'ลงไปราชการตามคำสั่ง', clearDuty: 'ยกเลิกไปราชการทั้งคำสั่ง', setAdjustMany: 'ใส่เวลาหลายคน (เครื่องไม่มีเวลา)', setAdjust: 'แก้เวลา / ติ๊กมา', clearAdjust: 'ยกเลิกการแก้เวลา',
  setHoliday: 'ตั้งวันพิเศษ', clearHoliday: 'ยกเลิกวันพิเศษ', setWorkTime: 'ตั้งเวลางานรายวัน', clearWorkTime: 'ยกเลิกเวลางานรายวัน',
  setPair: 'ผูกบัตร (รอแตะ)', cancelPair: 'ยกเลิกรอผูกบัตร', setLoan: 'ยืมบัตรสำรอง', returnLoan: 'คืนบัตรสำรอง', addSpare: 'เพิ่มบัตรสำรอง',
  requestEdit: 'ส่งคำขอแก้เวลา', decideRequest: 'พิจารณาคำขอแก้เวลา',
  setAcademic: 'ตั้งปีการศึกษา/ปิดภาค', delAcademic: 'ลบปีการศึกษา/ปิดภาค', setHolidays: 'วางวันหยุดหลายวัน',
  pwlock: 'พักรหัสสำรอง 15 นาที (ใส่ผิดหลายครั้ง)', logoutAll: 'ออกจากระบบทุกเครื่อง', setMode: 'สลับโหมดครู/แอดมิน', decideLeave: 'พิจารณาคำขอลา', setEarly: 'แจ้งขอกลับก่อน', clearEarly: 'ยกเลิกแจ้งกลับก่อน'
};
function act_(action, p, r) {
  const label = ACT_LABEL[action];
  if (!label || (r && r.ok === false)) return;
  try {
    const nm = k => { if (!k) return ''; const x = peopleRows_().rows.find(v => personKey_(v) === String(k).trim()); return x ? String(x[P.NAME]) : String(k); };
    const D = x => x ? thDate_(x) : '';
    let who = '', d = '';
    switch (action) {
      case 'setLeave': who = nm(p.key); d = D(p.from || p.date) + (p.to && p.to !== (p.from || p.date) ? '–' + D(p.to) : '') + ' · ' + (LEAVE_OLD[p.ltype] || p.ltype || '') + ' ' + (p.part || '') + (p.note ? ' · ' + p.note : '') + (r && r.warn && r.warn.length ? ' · ⚠ ' + r.warn.join(' / ') : '') + (r && r.pending ? ' · รออนุมัติ ' + r.req : ''); break;
      case 'clearLeave': who = nm(p.key); d = D(p.from || p.date) + (p.to && p.to !== (p.from || p.date) ? '–' + D(p.to) : ''); break;
      case 'decideLeave': who = r && r.name || ''; d = 'คำขอ ' + (r && r.id || p.id) + ' · ' + (r ? r.type + (r.part !== 'เต็มวัน' ? ' ' + r.part : '') + ' ' + D(r.from) + (r.to !== r.from ? '–' + D(r.to) : '') : '') + ' · ' + (p.ok === '1' ? '✅ อนุมัติ' : '❌ ไม่อนุมัติ (ลบออก)') + (p.note ? ' · ' + p.note : ''); break;
      case 'setDuty': case 'clearDuty': who = r.names.join(', '); d = 'คำสั่งที่ ' + r.order + ' · ' + D(r.from) + (r.to !== r.from ? '–' + D(r.to) : '') + (r.part && r.part !== 'เต็มวัน' ? ' ' + r.part : '') + (r.edited ? ' · แก้ไข' : ''); break;
      case 'setEarly': who = nm(p.key); d = D(p.date) + ' · ' + (p.time || '') + (p.note ? ' · ' + p.note : ''); break;
      case 'clearEarly': who = nm(p.key); d = D(p.date); break;
      case 'setAdjustMany': who = r.n + ' คน'; d = D(p.date) + ' · เข้า ' + r.names.join(', ') + (p.note ? ' · ' + p.note : ''); break;
      case 'clearAdjust': who = nm(p.key); d = D(p.date); break;
      case 'setAcademic': d = (p.ayType || '') + ' ' + D(p.from) + '–' + D(p.to) + (p.note ? ' · ' + p.note : ''); break;
      case 'delAcademic': d = 'ลบรายการแถว ' + (p.row || ''); break;
      case 'setAdjust': who = nm(p.key); d = D(p.date) + ' · เข้า ' + (p.tin || 'ตามแตะ') + ' ออก ' + (p.tout || 'ตามแตะ') + (p.note ? ' · ' + p.note : ''); break;
      case 'setHoliday': d = String(p.name || 'วันหยุด') + ' · ' + D(p.from || p.date) + (p.to && p.to !== (p.from || p.date) ? '–' + D(p.to) : ''); break;
      case 'clearHoliday': case 'clearWorkTime': d = D(p.date); break;
      case 'setHolidays': d = (r && r.added || 0) + ' วัน · ชื่อเริ่มต้น ' + (p.name || 'วันพระ') + (r && r.bad && r.bad.length ? ' · อ่านไม่ได้ ' + r.bad.length + ' บรรทัด' : ''); break;
      case 'setWorkTime': d = D(p.date) + ' · ตรงเวลาถึง ' + (p.on || '-') + ' เลิก ' + (p.leave || '-') + (p.note ? ' · ' + p.note : ''); break;
      case 'setPair': case 'cancelPair': who = nm(p.key); d = p.slot === '2' ? 'บัตรที่ 2' : ''; break;
      case 'setLoan': who = nm(p.teacherKey); d = nm(p.spareKey) + ' · ' + D(p.date || Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd')); break;
      case 'returnLoan': d = nm(p.spareKey); break;
      case 'addSpare': d = r && r.code || ''; break;
      case 'requestEdit': who = nm(p.key) || (VIEWER_ && VIEWER_.name) || ''; d = D(p.date) + ' · เข้า ' + (p.tin || '-') + ' ออก ' + (p.tout || '-') + (p.reason ? ' · ' + p.reason : ''); break;
      case 'decideRequest': d = 'คำขอ #' + (p.id || '') + ' · ' + (p.ok === '1' ? 'อนุมัติ' : 'ไม่อนุมัติ') + (p.note ? ' · ' + p.note : ''); break;
    }
    const by = String(p.by || (VIEWER_ && VIEWER_.name) || '').slice(0, 60) || 'ไม่ระบุ';
    logEvent_(new Date(), p.__via || 'หน้าเว็บ', label, '', who, d + ' · โดย ' + by, '');
  } catch (e) { logErr_('บันทึก Log (' + action + ')', e); }
}
// งานในหน้าแอดมิน (ไม่เก็บค่ารหัส/โทเคน/เลข 4 ตัวท้าย — เก็บแค่ว่าเปลี่ยน)
function adminAct_(p, r) {
  const op = String(p.op || 'info');
  if (op === 'info' || (r && r.ok === false)) return;
  try {
    const ROLE = { admin: 'แอดมิน', hr: 'ฝ่ายบุคคล', exec: 'ผู้บริหาร', mega: 'โทรโข่ง', teacher: 'ครู' };
    let what = 'ตั้งค่าระบบ', who = '', d = '';
    if (op === 'mode') { what = 'เปลี่ยนโหมด'; d = p.value === 'live' ? 'เปิดใช้งานจริง' : 'กลับเป็นโหมดทดสอบ'; }
    else if (op === 'testtime') { what = 'นาฬิกาทดสอบ'; d = p.value ? 'ตั้ง ' + p.value : 'ปิด'; }
    else if (op === 'cleartest') { what = 'ลบข้อมูลทดสอบ'; }
    else if (op === 'setuser') { what = 'จัดการผู้ใช้ LINE'; const u = users_().list.find(x => x.uid === String(p.uid || ''));
      who = u ? u.name || u.key : ''; d = p.del === '1' ? 'ลบผู้ใช้' : [p.role ? 'บทบาท ' + (ROLE[p.role] || p.role) : '', p.status ? 'สถานะ ' + p.status : ''].filter(x => x).join(' · '); }
    else if (op === 'setphone') { what = 'ตั้งเลขยืนยันตัวตน'; const x = peopleRows_().rows.find(v => personKey_(v) === String(p.key || '')); who = x ? String(x[P.NAME]) : ''; d = p.value ? 'ตั้งวันเดือนเกิด' : 'ล้าง'; }
    else if (op === 'backupnow') { what = 'สำรองข้อมูลตอนนี้'; }
    else if (op === 'ai') { if (p.value === 'test') return; what = 'AI ของบอท'; d = p.value === 'off' ? 'ปิด' : 'เปิด'; }
    else if (op === 'richmenu') { what = 'เมนู MONDAY'; d = p.value === 'remove' ? 'ถอดเมนู' : 'ติดตั้ง/อัปเดตเมนู'; }
    else if (op === 'archive') { what = 'ปิดปีข้อมูล'; d = 'ย้ายข้อมูลก่อน ' + (p.before || '') + (p.__archived ? ' · ' + p.__archived.total + ' แถว' : ''); if (p.dry === '1') return; }
    else if (op === 'kick') { what = 'ให้ออกจากระบบทุกเครื่อง'; const u = users_().list.find(x => x.uid === String(p.uid || '')); who = u ? u.name || u.key : ''; }
    else if (op === 'setbot') { what = 'ตั้งโทเคน MONDAY'; }
    else if (op === 'sarabun') { what = 'ตั้งชีตทะเบียนสารบรรณ'; }
    else if (op === 'botflag') { what = 'ตั้งค่า MONDAY'; d = p.key + ' = ' + (p.value === 'TRUE' ? 'เปิด' : 'ปิด'); }
    else if (op === 'logflag') { what = 'ตั้งค่าหน้า Log'; d = p.value === 'TRUE' ? 'เปิดให้ฝ่ายบุคคล/ผู้บริหารดู' : 'ปิด (แอดมินดูได้คนเดียว)'; }
    else if (op === 'setpw') { what = 'เปลี่ยนรหัสสำรอง'; d = p.which === 'hr' ? 'รหัสฝ่ายบุคคล' : 'รหัสดูรายงาน'; }
    else d = op;
    const v = viewer_(p);
    logEvent_(new Date(), 'หน้าเว็บ', what, '', who, d + ' · โดย ' + (v && v.name ? v.name : 'แอดมิน (รหัสสำรอง)'), '');
  } catch (e) {}
}
// หน้า Log: กิจกรรมจากเว็บ/บอท ใหม่ → เก่า · แอดมินดูได้เสมอ · ฝ่ายบุคคล/ผู้บริหาร ดูได้เมื่อแอดมินเปิดให้
function activity_(p) {
  checkHr_(p);
  const v = viewer_(p);
  if (!(v && v.role === 'admin') && String(settings_().LOG_FOR_HR).toUpperCase() !== 'TRUE') throw new Error('หน้า Log ยังไม่เปิดให้ดู (แอดมินเปิดได้ที่หน้าแอดมิน)');
  const today = Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd');
  const to = isoDate_(p.to) || today, from = isoDate_(p.from) || addDays_(to, -13);
  const sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SH_EVT);
  if (!sh || sh.getLastRow() < 2) return { ok: true, from, to, items: [] };
  const items = sh.getRange(2, 1, sh.getLastRow() - 1, 7).getValues()
    .filter(r => WEB_DEVS.indexOf(String(r[2])) >= 0 && dstr_(r[1]) >= from && dstr_(r[1]) <= to)
    .map(r => {
      const det = String(r[6] || ''), m = / · โดย (.+)$/.exec(det) || /^โดย (.+)$/.exec(det);
      return { at: r[0] instanceof Date ? Utilities.formatDate(r[0], TZ, 'yyyy-MM-dd HH:mm') : String(r[0]).slice(0, 16),
               via: String(r[2]), what: String(r[3]), who: String(r[5] || ''), detail: m ? det.slice(0, m.index) : det,
               by: m ? m[1] : (String(r[3]) === 'ยกเลิกบัตร' ? det : '') };
    })
    .sort((a, b) => b.at.localeCompare(a.at)).slice(0, 800);
  return { ok: true, from, to, items };
}

/* ========================= ESP32: รายชื่อ ========================= */
// ส่งเวลาเข้า-ออกของวันนี้ไปด้วย เครื่องจะได้ตัดสิน "เข้างาน/ออกงาน" บนจอได้ถูก แม้เพิ่งเปิดเครื่อง หรือฝ่ายบุคคลเพิ่งแก้เวลา
// บัตรสำรองไม่ส่งไปเครื่อง → เครื่องจะถามชีตทุกครั้ง (ชีตรู้ว่าวันนี้ใครยืม)
function people_(p) {
  const set = settings_();
  if (p.key !== set.DEVICE_KEY) return text_('ERR\tkey');
  ensureLogHeader_();
  const today = Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd');
  const rows = peopleRows_().rows.filter(r => uids_(r).length && r[P.ACTIVE] !== false && !isSpare_(r[P.TYPE]));
  const wt = readWT_(today, today);
  const att = attendance_(today, today, rows, { withExempt: false, wt });
  const lines = [];
  rows.forEach(r => {
    const rec = (att.rec[personKey_(r)] || {})[today] || {};
    const t = timesFor_(r, today, wt, set);
    // 1 บรรทัดต่อ 1 บัตร (คนที่มีบัตร + สติกเกอร์ ได้ 2 บรรทัด) · ช่อง 7-8 = เวลาตรงเวลา/เลิกงานของคนนี้วันนี้
    uids_(r).forEach(u => lines.push([u, r[P.NAME], r[P.GROUP], r[P.TYPE], rec.in || '', rec.out || '', t.on, t.leave]
      .map(x => String(x).replace(/[\t\n]/g, ' ')).join('\t')));
  });
  const t0 = timesFor_(null, today, wt, set);
  const head = ['PEOPLE', lines.length, t0.on, t0.leave, hm_(set.OUT_CUTOFF || '12:00'), today];
  return text_(head.join('\t') + '\n' + lines.join('\n'));
}
function ensureLogHeader_() {
  const log = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SH_LOG);
  if (String(log.getRange(1, 11).getValue()) !== 'รหัส') log.getRange(1, 1, 1, LOG_HEADER.length).setValues([LOG_HEADER]).setFontWeight('bold').setBackground('#e2e8f0');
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
  if (uid) { const r = peopleRows_().rows.find(r => hasUid_(r, uid)); if (r) name = r[P.NAME]; }
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    logEvent_(ts, String(p.dev || '-').slice(0, 20), String(p.type || 'อื่นๆ').slice(0, 40), uid, name,
              String(p.detail || '').slice(0, 200), Number(p.ms) || '');
  } finally { lock.releaseLock(); }
  return text_('OK');
}

/* ========================= ยืมบัตร ========================= */
let LOAN_G_ = false;   // ชีตเดิมยังไม่มีหัวคอลัมน์ G "เวลาคืน" → เติมให้ครั้งเดียว
function ensureLoanSheet_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sh = ss.getSheetByName(SH_LOAN);
  if (!sh) {
    sh = ensureSheet_(SH_LOAN, LOAN_HEADER, 'A:C');
    sh.getRange(2, 5, 200, 1).insertCheckboxes();
    sh.getRange(1, 8).setValue('วิธีใช้: ใส่วันที่ (YYYY-MM-DD) · UID บัตรสำรอง · รหัสครู (เช่น T005) — ใช้ได้เฉพาะวันนั้น ไม่ต้องแก้บัตรเดิมของครู · คืนแล้วติ๊ก "คืนแล้ว"');
  }
  if (!LOAN_G_) { if (!String(sh.getRange(1, 7).getValue()).trim()) sh.getRange(1, 7).setValue('เวลาคืน'); LOAN_G_ = true; }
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
// ตอบกลับ: OK \t ชื่อ \t ตำแหน่ง \t สถานะ \t หมายเหตุ \t HH:MM
//   สถานะ: มา (เข้างาน) · กลับ (ออกงาน) · เข้าแล้ว (แตะซ้ำตอนเช้า ไม่นับ) · ออกแล้ว (แตะหลังออกงาน ไม่นับ)
//   DUP = แตะซ้ำภายใน 60 วินาที · BOUND = ผูกบัตรใหม่ · UNKNOWN = ไม่รู้จักบัตร
function tap_(p) {
  const set = settings_();
  if (p.key !== set.DEVICE_KEY) return text_('ERR\tkey');
  const uid = normUid_(p.uid);
  if (!uid) return text_('ERR\tuid');

  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    // ts = เวลาแตะจริง · age (เฟิร์มแวร์ 2.6) = แตะไปแล้วกี่วินาที ใช้เมื่อเครื่องยังไม่รู้เวลา · ไม่มีทั้งคู่ = ไม่รู้เวลาแตะ
    const age = /^\d{1,6}$/.test(String(p.age || '')) ? Number(p.age) : -1;
    const hasTs = Number(p.ts) > 1700000000, noClock = !hasTs && age < 0;
    let ts = hasTs ? new Date(Number(p.ts) * 1000) : new Date(Date.now() - Math.max(0, age) * 1000);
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
    if (!noClock && delayMin >= 2) logEvent_(new Date(), dev, 'ส่งย้อนหลัง', uid, '', 'ถึงช้ากว่าเวลาแตะ ' + delayMin + ' นาที', '');

    let person = rows.find(r => hasUid_(r, uid)) || null;
    let logUid = uid;

    // บัตรสำรอง → ดูว่าวันนี้ใครยืม (ไม่มีคนยืม = ใช้ไม่ได้)
    if (person && isSpare_(person[P.TYPE])) {
      const lp = loanPerson_(uid, dateStr, rows);
      if (!lp) {
        // กล่องบัตรสำรองที่ธุรการ: ครูหยิบไปแตะเอง เขียนชื่อในใบยืม → เก็บเวลาไว้ในชื่อบัตรสำรอง
        // ฝ่ายบุคคลใส่การยืมทีหลัง (หน้าเว็บ บัตร) ระบบจะย้ายเวลานี้ไปเป็นของครูคนนั้นให้เอง
        const log0 = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SH_LOG);
        const d0 = Utilities.formatDate(ts, TZ, 'yyyy-MM-dd'), t0 = Utilities.formatDate(ts, TZ, 'HH:mm:ss');
        log0.appendRow([ts, d0, t0, uid, person[P.NAME], SPARE, person[P.GROUP], 'สำรอง', 'รอระบุผู้ยืม', dev, String(person[P.CODE] || '')]);
        bump_();
        return text_(['OK', person[P.NAME], 'เขียนชื่อในใบยืมบัตร', 'สำรอง', 'บันทึกเวลาไว้แล้ว', t0.slice(0, 5)].join('\t'));
      }
      dev += ' (' + person[P.NAME] + ')';
      logEvent_(ts, dev, 'ใช้บัตรยืม', uid, lp[P.NAME], person[P.NAME] + ' แทนบัตรของ ' + lp[P.NAME], '');
      person = lp;
      logUid = normUid_(lp[P.UID]) || uid;
    }

    // ไม่อยู่ในรายชื่อหลัก → บัตรสำรองแบบเดิม (ใส่ UID ตรงในแท็บยืมบัตร) ที่ยืมไปวันนี้หรือไม่
    if (!person) {
      const lp = loanPerson_(uid, dateStr, rows);
      if (lp) {
        person = lp;
        logUid = normUid_(lp[P.UID]) || uid;
        dev += ' (บัตรยืม ' + uid + ')';
        logEvent_(ts, dev, 'ใช้บัตรยืม', uid, lp[P.NAME], 'บัตรสำรองแทน ' + (logUid !== uid ? logUid : '(ไม่มีบัตรเดิม)'), '');
      }
    }

    // บัตรใหม่: ถ้ามีคนติ๊ก "รอผูกบัตร" ไว้ 1 คน (และยังไม่หมดอายุ) → ผูกบัตรให้คนนั้นเลย
    if (!person) {
      const waiting = pairWaiting_(rows, sh);
      if (waiting.length === 1) {
        const i = waiting[0];
        const slot = PropertiesService.getScriptProperties().getProperty('PAIR_SLOT') === '2' ? P.UID2 : P.UID;
        PropertiesService.getScriptProperties().deleteProperty('PAIR_SLOT');
        sh.getRange(i + 2, slot + 1).setValue(uid);
        sh.getRange(i + 2, P.PAIR + 1).setValue(false);
        PropertiesService.getScriptProperties().deleteProperty('PAIR_AT');
        logEvent_(ts, dev, 'ผูกบัตร', uid, rows[i][P.NAME], '', '');
        bump_();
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

    const wk = timesFor_(person, dateStr, readWT_(dateStr, dateStr), set);   // เวลางานของคนนี้วันนี้
    const onTime = toMin_(wk.on), lateUntil = toMin_(wk.late), leave = toMin_(wk.leave);
    const cutoff = toMin_(set.OUT_CUTOFF || '12:00');
    const code = String(person[P.CODE] || '').trim();

    // การแตะของคนนี้วันนี้ (ไล่จากท้ายชีต พอเจอวันก่อนหน้าก็หยุด) — จับคู่ด้วยรหัส ถ้าไม่มีใช้ UID
    const log = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SH_LOG);
    const last = log.getLastRow();
    let firstIn = null, firstOut = null, lastTap = null, inTxt = '', inNote = '', outTxt = '', outNote = '';
    if (last > 1) {
      const start = Math.max(2, last - 600);          // วันหนึ่งมีไม่กี่ร้อยแถว อ่านแค่ท้ายชีต (เร็วขึ้น)
      const vals = log.getRange(start, 1, last - start + 1, LOGC).getValues();
      for (let i = vals.length - 1; i >= 0; i--) {
        const v = vals[i];
        const d = dstr_(v[1]);
        if (d && d < dateStr) break;
        if (d !== dateStr) continue;
        const same = code && String(v[10] || '').trim() ? String(v[10]).trim() === code : (normUid_(v[3]) === logUid || hasUid_(person, normUid_(v[3])));
        if (!same) continue;
        if (!lastTap) lastTap = v[0];
        if (v[7] === 'มา') { firstIn = v[0]; inTxt = tstr_(v[2]).slice(0, 5); inNote = String(v[8]); }
        if (v[7] === 'กลับ') { firstOut = v[0]; outTxt = tstr_(v[2]).slice(0, 5); outNote = String(v[8]); }
      }
    }

    let status, note;
    if (!firstIn) {
      status = 'มา';
      // ไม่รู้เวลาแตะ: ถ้าชีตได้รับก่อนเวลาเข้างาน ก็ตรงเวลาแน่นอน · ได้รับหลังจากนั้น = ตัดสินไม่ได้
      note = nowMin <= onTime ? 'ตรงเวลา' : noClock && !tt ? UNSURE : nowMin <= lateUntil ? 'สาย' : 'มาหลังเที่ยง';
    } else {
      if (lastTap && Math.abs(ts - new Date(lastTap)) < 60000) {
        logEvent_(ts, dev, 'แตะซ้ำ', uid, person[P.NAME], 'ภายใน 60 วินาทีหลังแตะครั้งก่อน', '');
        return text_(['DUP', person[P.NAME], person[P.GROUP], 'ลงเวลาไว้แล้ว'].join('\t'));
      }
      if (firstOut) {
        logEvent_(ts, dev, 'ลงเวลาออกแล้ว', uid, person[P.NAME], 'ออกงานไว้แล้ว ' + outTxt + ' น. — ไม่นับ', '');
        return text_(['OK', person[P.NAME], person[P.GROUP], 'ออกแล้ว', outNote, outTxt].join('\t'));
      }
      if (nowMin < cutoff || (ts - new Date(firstIn)) < IN_GAP_MIN * 60000) {
        logEvent_(ts, dev, 'ลงเวลาเข้าแล้ว', uid, person[P.NAME], 'เข้างานไว้แล้ว ' + inTxt + ' น. — ไม่นับ', '');
        return text_(['OK', person[P.NAME], person[P.GROUP], 'เข้าแล้ว', inNote, inTxt].join('\t'));
      }
      status = 'กลับ';
      note = nowMin < leave ? 'กลับก่อนเวลา' : 'ปกติ';
    }

    log.appendRow([ts, dateStr, timeStr, logUid, person[P.NAME], person[P.TYPE], person[P.GROUP], status, note, dev, code]);
    bump_();
    return text_(['OK', person[P.NAME], person[P.GROUP], status, note, timeStr.slice(0, 5)].join('\t'));
  } finally {
    lock.releaseLock();
  }
}

// แถวที่รอผูกบัตร (index ในชีตบุคคล) · ถ้าตั้งจากหน้าเว็บแล้วเกิน 10 นาที → ยกเลิกให้เอง
function pairWaiting_(rows, sh) {
  const waiting = rows.map((r, i) => (r[P.PAIR] === true ? i : -1)).filter(i => i >= 0);
  const at = Number(PropertiesService.getScriptProperties().getProperty('PAIR_AT') || 0);
  if (at && Date.now() - at > PAIR_MIN * 60000) {
    waiting.forEach(i => sh.getRange(i + 2, P.PAIR + 1).setValue(false));
    PropertiesService.getScriptProperties().deleteProperty('PAIR_AT');
    return [];
  }
  return waiting;
}

/* ========================= สรุปประจำวัน (ตอนเย็น) ========================= */
// กด Run ฟังก์ชันนี้ 1 ครั้ง → ระบบจะเรียก dailySummary ทุกวันราว 17:00 เอง
// กด Run 1 ครั้งหลังอัปเดต 2.4 เพื่ออนุญาตให้อ่านชีตห้องเรียนออนไลน์ (หน้า สอนสวนดอก)
// ปิด sess ของผู้ใช้คนนี้ (เปลี่ยนบทบาท/ระงับ → มีผลทันที)
function dropSessions_(uid) {
  const pr = PropertiesService.getScriptProperties(), all = pr.getProperties(), c = CacheService.getScriptCache();
  Object.keys(all).forEach(k => { if (k.indexOf('ss:') === 0) { try { if (JSON.parse(all[k]).u === uid) { pr.deleteProperty(k); c.remove('su:' + k.slice(3)); } } catch (e) {} } });
}
// กด Run 1 ครั้งหลังอัปเดต: อนุญาตอ่านชีตห้องเรียนออนไลน์ + เรียก LINE (ตรวจล็อกอิน)
// เปลี่ยนชื่อประเภทลาเดิมในชีต (ลาอื่นๆ → ลากิจพิเศษ) · เรียกจาก authorize() หรือรันเองครั้งเดียว
function migrateLeaveNames() {
  const sh = leaveSheet_();
  if (!sh || sh.getLastRow() < 2) return 0;
  const rg = sh.getRange(2, 4, sh.getLastRow() - 1, 1), v = rg.getValues();
  let n = 0;
  v.forEach(r => { if (LEAVE_OLD[String(r[0]).trim()]) { r[0] = LEAVE_OLD[String(r[0]).trim()]; n++; } });
  if (n) rg.setValues(v);
  // ช่องประเภทมีรายการเลือกที่ตั้งไว้เดิม (ลาอื่นๆ) → เปลี่ยนเป็นประเภทตามระเบียบ ไม่งั้นบันทึก "ลากิจพิเศษ" ไม่ได้
  try { const rg = sh.getRange(2, 4, sh.getMaxRows() - 1, 1); if (rg.getDataValidation()) rg.setDataValidation(SpreadsheetApp.newDataValidation().requireValueInList(LEAVE_TYPES, true).setAllowInvalid(false).build()); } catch (e) {}
  return n;
}
function authorize() {
  try { migrateLeaveNames(); } catch (e) {}
  try { DriveApp.getRootFolder().getName(); } catch (e) {}          // ขอสิทธิ์ Drive (สำรองข้อมูลทุกคืน)
  try { UrlFetchApp.fetch('https://api.line.me/oauth2/v2.1/verify', { muteHttpExceptions: true }); } catch (e) {}
  hashPhones_();
  SpreadsheetApp.openById(String(settings_().SUANDOK_SHEET_ID || '1G5WzCqBNI-D4l1aJl0-3jmPv3LMYqokQ80_hN66QPW8').trim()).getName();
  Logger.log('อนุญาตแล้ว');
}

const TRIGGERS = ['dailySummary', 'keepWarm', 'backupNightly'];
function installTriggers() {
  ScriptApp.getProjectTriggers().filter(t => TRIGGERS.indexOf(t.getHandlerFunction()) >= 0).forEach(t => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('dailySummary').timeBased().everyDays(1).atHour(17).nearMinute(0).inTimezone(TZ).create();
  ScriptApp.newTrigger('keepWarm').timeBased().everyMinutes(5).create();
  ScriptApp.newTrigger('backupNightly').timeBased().everyDays(1).atHour(2).nearMinute(0).inTimezone(TZ).create();
  Logger.log('ตั้งสรุปประจำวัน 17:00 + อุ่นเครื่องทุก 5 นาที + สำรองข้อมูลทุกคืน 02:00 แล้ว');
}

/* ========================= สำรองข้อมูลทุกคืน =========================
 * คัดลอกทั้งไฟล์ชีตไปโฟลเดอร์ "สำรองข้อมูล ระบบลงเวลา NFC" ใน Drive ของเจ้าของสคริปต์ · เก็บล่าสุด BACKUP_KEEP ชุด (เก่ากว่านั้นย้ายไปถังขยะ) */
const BACKUP_KEEP = 30, BACKUP_FOLDER_NAME = 'สำรองข้อมูล ระบบลงเวลา NFC';
function backupFolder_() {
  const pr = PropertiesService.getScriptProperties();
  let f = null;
  try { const id = pr.getProperty('BACKUP_FOLDER'); if (id) { f = DriveApp.getFolderById(id); if (f.isTrashed()) f = null; } } catch (e) { f = null; }
  if (!f) { f = DriveApp.createFolder(BACKUP_FOLDER_NAME); pr.setProperty('BACKUP_FOLDER', f.getId()); }
  return f;
}
function backupNightly() {
  const pr = PropertiesService.getScriptProperties();
  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet(), folder = backupFolder_();
    const name = 'สำรอง ' + ss.getName() + ' ' + Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd HHmm');
    try { botStatPrune_(); } catch (e) {}                       // ข้อความที่บอทไม่เข้าใจ เก็บแค่ 30 วัน
    DriveApp.getFileById(ss.getId()).makeCopy(name, folder);
    const files = [], it = folder.getFiles();
    while (it.hasNext()) files.push(it.next());
    files.sort((a, b) => b.getDateCreated().getTime() - a.getDateCreated().getTime());
    files.slice(BACKUP_KEEP).forEach(f => { try { f.setTrashed(true); } catch (e) {} });
    pr.setProperty('BACKUP_LAST', JSON.stringify({ at: nowText_(), ok: true, n: Math.min(files.length, BACKUP_KEEP) }));
    return { ok: true, name };
  } catch (e) {
    pr.setProperty('BACKUP_LAST', JSON.stringify({ at: nowText_(), ok: false, err: String(e.message || e).slice(0, 200) }));
    throw e;
  }
}
/* ========================= ปิดปีข้อมูล =========================
 * ย้ายแถวที่เก่ากว่าวันที่ before ออกไปไว้ไฟล์ "เก็บถาวร …" ในโฟลเดอร์สำรอง (ชีตหลักเล็กลง เว็บเร็วขึ้น)
 * เก็บไว้ในชีตหลัก: บุคคล ตั้งค่า การลา วันหยุด ปีการศึกษา ผู้ใช้ และคำขอที่ยังรอพิจารณา
 * สำรองข้อมูลทั้งไฟล์ก่อนย้ายทุกครั้ง · dry = ดูจำนวนอย่างเดียว */
function archiveSheets_() { return [[SH_LOG, 1], [SH_EVT, 1], [SH_ADJ, 0], [SH_LOAN, 0], [SH_EARLY, 0], [SH_SUM, 0], [SH_WT, 0], ['คำขอแก้เวลา', 4], [SH_BSTAT, 0]]; }
function archive_(before, dry) {
  const today = Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd');
  before = isoDate_(before);
  if (!before) throw new Error('เลือกวันที่');
  if (before > addDays_(today, -30)) throw new Error('ย้ายได้เฉพาะข้อมูลที่เก่ากว่า 30 วัน');
  const ss = SpreadsheetApp.getActiveSpreadsheet(), counts = {};
  const plan = archiveSheets_().map(([name, col]) => {
    const sh = ss.getSheetByName(name);
    if (!sh || sh.getLastRow() < 2) { counts[name] = 0; return null; }
    const nc = sh.getLastColumn(), vals = sh.getRange(2, 1, sh.getLastRow() - 1, nc).getValues(), old = [], keep = [];
    vals.forEach(r => { const d = dstr_(r[col]); (d && d < before && !(name === 'คำขอแก้เวลา' && String(r[8]) === 'รอพิจารณา') ? old : keep).push(r); });
    counts[name] = old.length;
    return { sh, name, nc, n: vals.length, old, keep };
  }).filter(x => x && x.old.length);
  const total = plan.reduce((a, x) => a + x.old.length, 0);
  if (dry || !total) return { ok: true, dry: !!dry, before, counts, total };
  backupNightly();                                     // สำรองทั้งไฟล์ก่อนเสมอ
  const dest = SpreadsheetApp.create('เก็บถาวร ' + ss.getName() + ' (ก่อน ' + before + ')');
  try { DriveApp.getFileById(dest.getId()).moveTo(backupFolder_()); } catch (e) {}
  const first = dest.getSheets()[0];
  plan.forEach(x => {
    const ds = dest.insertSheet(x.name);
    ds.getRange(1, 1, 1, x.nc).setValues(x.sh.getRange(1, 1, 1, x.nc).getValues()).setFontWeight('bold');
    ds.getRange(2, 1, x.old.length, x.nc).setValues(x.old);
    ds.setFrozenRows(1);
    x.sh.getRange(2, 1, x.n, x.nc).clearContent();
    if (x.keep.length) x.sh.getRange(2, 1, x.keep.length, x.nc).setValues(x.keep);
    const extra = x.sh.getMaxRows() - (x.keep.length + 1) - 50;      // ลดแถวว่างท้ายชีต (เหลือไว้ 50 แถว)
    if (extra > 0) x.sh.deleteRows(x.keep.length + 52, extra);
  });
  try { dest.deleteSheet(first); } catch (e) {}
  PropertiesService.getScriptProperties().setProperty('ARCHIVE_LAST', JSON.stringify({ at: nowText_(), before, total, url: dest.getUrl() }));
  return { ok: true, before, counts, total, url: dest.getUrl() };
}
/* เช็กลิสต์ขึ้นปีการศึกษาใหม่ (หน้าแอดมิน → สุขภาพระบบ) · ✅ ตรวจให้เองเท่าที่ระบบรู้ · ☐ ต้องดูเอง */
function yearCheck_() {
  const today = Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd');
  const by = Number(today.slice(0, 4)) + (today.slice(5) >= '03-01' ? 1 : 0);   // ปีการศึกษาถัดไป (ค.ศ. ที่เปิดเรียน พ.ค.)
  const nextStart = by + '-05-16', nextEnd = (by + 1) + '-03-31';
  const ay = ayRows_();
  const hasYear = ay.some(a => a.type === 'นับวันลา' && a.from <= nextStart && a.to >= addDays_(nextStart, 30));
  const hasBreak = ay.some(a => a.type === 'ปิดภาค' && a.to >= today);
  const hol = readHolidays_(nextStart, nextEnd, true), nHol = Object.keys(hol).length, nPra = Object.keys(hol).filter(d => hol[d].indexOf('วันพระ') === 0).length;
  let loans = 0; try { loans = loansOf_(today, peopleRows_().rows).filter(l => !l.returned).length; } catch (e) {}
  let bk = null; try { bk = JSON.parse(PropertiesService.getScriptProperties().getProperty('BACKUP_LAST') || 'null'); } catch (e) {}
  const yTh = by + 543;
  return { year: yTh, items: [
    { t: 'ตั้งช่วงนับวันลา ปีการศึกษา ' + yTh + ' (หน้า วันหยุด)', ok: hasYear, auto: true },
    { t: 'ตั้งช่วงปิดภาคของครูที่จะถึง (หน้า วันหยุด)', ok: hasBreak, auto: true },
    { t: 'ใส่วันหยุด/วันพระ ปีการศึกษา ' + yTh + ' (มีแล้ว ' + nHol + ' วัน · วันพระ ' + nPra + ' วัน) — วางทั้งปีได้ที่หน้า วันหยุด', ok: nPra >= 40, auto: true },
    { t: 'บัตรสำรองคืนครบ' + (loans ? ' (ค้าง ' + loans + ' ใบ)' : ''), ok: !loans, auto: true },
    { t: 'สำรองข้อมูลภายใน 2 วันที่ผ่านมา', ok: !!(bk && bk.ok && bk.at >= addDays_(today, -2)), auto: true },
    { t: 'เพิ่มบุคลากรใหม่ / ตั้งพ้นสภาพคนที่ย้ายออก (หน้า บัตร)', ok: false, auto: false },
    { t: 'ผูกบัตรให้คนใหม่ + ตั้งวันมาทำงานของครูพิเศษ (หน้า บัตร)', ok: false, auto: false },
    { t: 'ตรวจบทบาทผู้ใช้ LINE (ฝ่ายบุคคล/ผู้บริหาร) ให้ตรงกับคำสั่งปีใหม่', ok: false, auto: false },
    { t: 'ปิดปีข้อมูลเก่า (ด้านล่าง) เมื่อส่งรายงานปีที่แล้วครบ', ok: false, auto: false }
  ] };
}

/* สุขภาพระบบ (หน้าแอดมิน): ทริกเกอร์ · สำรองข้อมูลล่าสุด · โควตา LINE · ขนาดชีต · รหัสสำรองถูกพักไหม */
const CODE_VER = '2569-12-30f';   // รุ่นไฟล์นี้ (Code.gs) — แก้พร้อม BOT_VER และ GS_VER ในหน้าเว็บ
// ข้อผิดพลาดที่ระบบเจอเองแต่ผู้ใช้ไม่เห็น เก็บ 15 เรื่องล่าสุด แสดงในหน้าสุขภาพระบบ (ตัดรหัส LINE ออก)
function logErr_(where, e) {
  try {
    const msg = String(e && e.message || e).replace(/U[0-9a-f]{32}/g, 'U…').replace(/Bearer\s+\S+/g, '…').slice(0, 200), pr = PropertiesService.getScriptProperties();
    console.log('ผิดพลาด [' + where + '] ' + msg);
    let L = []; try { L = JSON.parse(pr.getProperty('ERR_LOG') || '[]'); } catch (x) {}
    const same = L.find(x => x.w === where && x.m === msg);
    if (same) { same.n = (same.n || 1) + 1; same.at = nowText_(); L = [same].concat(L.filter(x => x !== same)); }
    else L.unshift({ at: nowText_(), w: where, m: msg, n: 1 });
    pr.setProperty('ERR_LOG', JSON.stringify(L.slice(0, 15)));
  } catch (x) {}
}
function errList_() { try { return JSON.parse(PropertiesService.getScriptProperties().getProperty('ERR_LOG') || '[]').filter(x => x.at.slice(0, 10) >= addDays_(Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd'), -14)); } catch (e) { return []; } }
function health_() {
  const pr = PropertiesService.getScriptProperties();
  let trig = [];
  try { trig = ScriptApp.getProjectTriggers().map(t => t.getHandlerFunction()); } catch (e) {}
  let bk = null; try { bk = JSON.parse(pr.getProperty('BACKUP_LAST') || 'null'); } catch (e) {}
  let folderUrl = ''; try { const id = pr.getProperty('BACKUP_FOLDER'); if (id) folderUrl = 'https://drive.google.com/drive/folders/' + id; } catch (e) {}
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let cells = 0; const big = [];
  ss.getSheets().forEach(sh => { const c = sh.getMaxRows() * sh.getMaxColumns(); cells += c; big.push({ name: sh.getName(), rows: sh.getLastRow() }); });
  big.sort((a, b) => b.rows - a.rows);
  let quota = null; try { quota = lineQuota_(); } catch (e) {}
  let arc = null; try { arc = JSON.parse(pr.getProperty('ARCHIVE_LAST') || 'null'); } catch (e) {}
  let yc = null; try { yc = yearCheck_(); } catch (e) {}
  const today = Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd'), ly = leaveYear_(today) || defaultLeaveYear_(today);
  return { triggers: TRIGGERS.map(n => ({ name: n, on: trig.indexOf(n) >= 0 })), backup: bk, backupUrl: folderUrl, cells, cellLimit: 10000000,
           sheets: big.slice(0, 5), quota, pwLocked: pwLocked_(), devDown: devDownList_(), archive: arc, yearCheck: yc, errs: errList_(), ver: CODE_VER, botVer: typeof BOT_VER !== 'undefined' ? BOT_VER : '',
           archiveDefault: ly ? ly.from : addDays_(today, -365) };
}

/* สรุปตอนเช้า: ส่งครั้งเดียวต่อวัน (ทำงานจาก keepWarm ทุก 5 นาที เมื่อถึง MORNING_TIME)
 * เฉพาะวันทำงานที่ไม่ใช่วันกิจกรรม · คนละ 1 ข้อความถึงฝ่ายบุคคล ผู้บริหาร แอดมิน */
function morningSummary_(force) {
  const s = settings_(), now = new Date();
  const date = Utilities.formatDate(now, TZ, 'yyyy-MM-dd'), hm = Utilities.formatDate(now, TZ, 'HH:mm');
  if (!force && (String(s.MONDAY_PUSH_MORNING).toUpperCase() === 'FALSE' || hm < (String(s.MORNING_TIME || '09:00').trim() || '09:00'))) return null;
  const pr = PropertiesService.getScriptProperties(), k = 'msent:' + date, done = pr.getProperty(k);
  if (!force && done && done !== 'skip') return null;               // 'skip' = เคยข้าม → ตรวจซ้ำ (เผื่อเพิ่งตั้งเป็นวันทำงาน)
  const hmap = readHolidays_(addDays_(date, -6), date), di = dayInfo_(date, hmap);   // ย้อน 6 วัน: วันเสาร์เรียนชดเชยต้องเห็นวันพระในสัปดาห์
  if ((!di.work || isActDay_(hmap[date])) && done === 'skip') return null;
  if (!di.work || isActDay_(hmap[date])) { if (!force) pr.setProperty(k, 'skip'); return null; }
  VIEWER_ = { role: 'admin', key: '', name: 'ระบบ', via: 'sys' };
  const text = attendText_(day_({ type: 'teacher', date, pw: s.TEACHER_PASSWORD }), date, 'morning');
  if (!force) { pr.setProperty(k, hm); botPushRoles_(['hr', 'exec', 'admin'], text); }
  return text;
}
// สรุปเช้า: การลาที่ครูลงเองตั้งแต่สรุปเช้าครั้งก่อน (ย้อนหลัง / ล่วงหน้า) + คำเตือนตามระเบียบ
function recentLeaveText_(date) {
  const sh = leaveSheet_();
  if (!sh || sh.getLastRow() < 2) return '';
  const since = addDays_(date, -1) + ' ' + (String(settings_().MORNING_TIME || '09:00').trim() || '09:00');
  const seen = {}, back = [], ahead = [], warn = [];
  sh.getRange(2, 1, sh.getLastRow() - 1, LEAVE_HEADER.length).getValues().forEach(r => {
    const at = r[7] instanceof Date ? Utilities.formatDate(r[7], TZ, 'yyyy-MM-dd HH:mm') : String(r[7] || '').slice(0, 16);
    if (at < since) return;
    const d = dstr_(r[0]), id = r[1] + '|' + at;
    const ty = LEAVE_OLD[String(r[3])] || String(r[3]);
    const g = seen[id] || (seen[id] = { name: String(r[2]), type: ty, from: d, to: d, via: String(r[8] || ''), self: r[9] === true, warn: String(r[10] || '') });
    if (d < g.from) g.from = d; if (d > g.to) g.to = d;
  });
  Object.keys(seen).forEach(k => {
    const g = seen[k], t = g.name + ' · ' + g.type + ' ' + thDate_(g.from) + (g.to !== g.from ? '–' + thDate_(g.to) : '') + (g.self ? ' (ลงเอง' + (g.via ? ' ผ่าน ' + g.via : '') + ')' : '');
    if (g.from < date) back.push(t); else if (g.from > date) ahead.push(t);
    if (g.warn) warn.push(g.name + ': ' + g.warn);
  });
  const sec = (h, a) => a.length ? '\n\n' + h + ' (' + a.length + ')\n' + a.map(x => '• ' + x).join('\n') : '';
  return sec('🕑 ลงลาย้อนหลัง', back) + sec('📅 ลงลาล่วงหน้า', ahead) + sec('⚠ ควรตรวจตามระเบียบ', warn);
}
// ข้อความสรุปพร้อมรายชื่อ (ไม่นับคนที่ยกเว้นลงเวลา)
function attendText_(d, date, when) {
  const ppl = d.people.filter(x => !x.exempt && !x.offDuty);
  const nm = x => x.nick ? x.name + ' (' + x.nick + ')' : x.name;
  const came = ppl.filter(x => x.in), late = came.filter(x => x.inNote && x.inNote !== 'ตรงเวลา' && x.inNote !== UNSURE), uns = came.filter(x => x.inNote === UNSURE);
  const lv = ppl.filter(x => !x.in && x.leave), miss = ppl.filter(x => !x.in && !x.leave);
  const early = ppl.filter(x => x.out && x.outNote && x.outNote !== 'ปกติ');
  const list = (t, a, f) => a.length ? '\n\n' + t + ' (' + a.length + ')\n' + a.map(x => '• ' + f(x)).join('\n') : '';
  return (when === 'morning' ? '☀️ สรุปเช้า ' : '📋 สรุปเย็น ') + thDate_(date) +
    '\nมาแล้ว ' + came.length + '/' + ppl.length + ' · สาย ' + late.length + ' · ลา/ราชการ ' + lv.length + ' · ยังไม่มา ' + miss.length +
    list('❌ ยังไม่มา', miss, nm) +
    list('⏰ มาสาย', late, x => nm(x) + ' ' + x.in) +
    list('🕒 รอตรวจสอบเวลา (เครื่องไม่มีเวลาตอนแตะ ยังไม่นับสาย) ใส่เวลาได้ที่หน้ารายวัน', uns, nm) +
    list('📝 ลา/ไปราชการ', lv, x => nm(x) + ' · ' + (x.leave.type || 'ลา') + (x.leave.part && x.leave.part !== 'เต็มวัน' ? ' ' + x.leave.part : '') +
      (x.leave.order ? ' · คำสั่งที่ ' + x.leave.order : '') +
      (x.leave.self ? ' · ลงเอง' + (x.leave.via ? ' ผ่าน ' + x.leave.via : '') + (x.leave.at ? ' ' + x.leave.at.slice(11, 16) : '') : '') + (x.leave.status === LEAVE_PENDING ? ' · ⏳ รออนุมัติ' : '')) +
    (when === 'morning' ? pendingText_() : '') +
    (when === 'morning' ? recentLeaveText_(date) : '') +
    (when === 'morning' ? newBindText_(date) : '') +
    (when === 'evening' ? list('🏃 กลับก่อน', early, x => nm(x) + ' ' + x.out + (x.earlyReq ? ' (แจ้งไว้ ' + x.earlyReq + ')' : '')) : '');
}
// สรุปเช้า: ใครผูกบัญชี LINE ใหม่ตั้งแต่สรุปเช้าครั้งก่อน (กันคนสวมรอยด้วยวันเกิดของคนอื่น)
function newBindText_(date) {
  let L = [];
  try {
    const since = addDays_(date, -1) + ' ' + (String(settings_().MORNING_TIME || '09:00').trim() || '09:00');
    L = users_().list.filter(u => { const at = String(u.at || '').slice(0, 16); return u.status === 'ใช้งาน' && at >= since && u.by !== 'ADMIN_LINE_IDS'; });
  } catch (e) {}
  if (!L.length) return '';
  return '\n\n🔗 ผูกบัญชี LINE ใหม่ (' + L.length + ')\n' + L.map(u => '• ' + u.name + ' (LINE: ' + u.lineName + ') ' + String(u.at).slice(5, 16).replace(/(\d+)-(\d+) /, '$2/$1 ')).join('\n') +
    '\nถ้าไม่ใช่ตัวจริง: ระงับได้ที่หน้าแอดมิน → ผู้ใช้ LINE';
}
// สรุปเช้า: คำขอลาที่ยังรออนุมัติทั้งหมด (กด "คำขอลา" ในเมนู MONDAY เพื่ออนุมัติ)
function pendingText_() {
  let L = []; try { L = pendingLeave_(); } catch (e) {}
  if (!L.length) return '';
  return '\n\n⏳ คำขอลารออนุมัติ (' + L.length + ')\n' + L.slice(0, 10).map(x => '• ' + x.id + ' ' + x.name + ' · ' + x.type + (x.part !== 'เต็มวัน' ? ' ' + x.part : '') + ' ' + thDate_(x.from) + (x.to !== x.from ? '–' + thDate_(x.to) : '')).join('\n') +
    (L.length > 10 ? '\n…' : '') + '\nอนุมัติ: กด "คำขอลา" ในเมนู MONDAY';
}
// อุ่นเครื่องทุก 5 นาที (06:30–18:30): คำนวณหน้ารายวัน/รายเดือน/บัตรของวันนี้เตรียมไว้ในแคช
// → คนเปิดเว็บได้คำตอบจากแคช ไม่ต้องรอคำนวณ และ Apps Script ไม่หลับ
function keepWarm() {
  const now = new Date(), hm = Utilities.formatDate(now, TZ, 'HH:mm');
  if (hm < '06:30' || hm > '18:30') return;
  try { morningSummary_(); } catch (e) {}
  try { deviceWatch_(now); } catch (e) {}
  VIEWER_ = { role: 'admin', key: '', name: 'ระบบ', via: 'sys' };
  const date = Utilities.formatDate(now, TZ, 'yyyy-MM-dd'), c = CacheService.getScriptCache();
  [[{ action: 'day', type: 'teacher', date }, day_], [{ action: 'month', type: 'teacher', month: date.slice(0, 7) }, month_], [{ action: 'cards' }, cards_]].forEach(([p, fn]) => {
    try { const k = cacheKey_(p); if (!c.get(k)) { const s = JSON.stringify(fn(Object.assign({ pw: settings_().TEACHER_PASSWORD, __internal: true }, p))); if (s.length < 95000) c.put(k, s, CACHE_SEC); } } catch (e) {}
  });
}

/* เครื่องสแกนเงียบ (ไม่ส่งสถานะเกิน DEV_SILENT_MIN นาที · เครื่องส่งทุก 10 นาที) → LINE ถึงแอดมิน 1 ครั้งต่อเหตุการณ์ + แจ้งเมื่อกลับมา
 * ตรวจเฉพาะวันทำงาน 07:00–16:45 (นอกเวลานั้นอาจปิดเครื่องตามปกติ) · ปิดได้ที่สวิตช์ MONDAY_PUSH_DEVICE */
const DEV_SILENT_MIN = 30;
function devDownList_() {
  const pr = PropertiesService.getScriptProperties().getProperties();
  return Object.keys(pr).filter(k => k.indexOf('devdown:') === 0).map(k => ({ name: k.slice(8), since: pr[k] }));
}
function deviceWatch_(now) {
  now = now || new Date();
  if (String(settings_().MONDAY_PUSH_DEVICE).toUpperCase() === 'FALSE') return;
  const pr = PropertiesService.getScriptProperties(), hm = Utilities.formatDate(now, TZ, 'HH:mm'), date = Utilities.formatDate(now, TZ, 'yyyy-MM-dd');
  devices_().forEach(d => {
    const k = 'devdown:' + d.name, down = pr.getProperty(k), mins = d.at ? Math.round((now.getTime() - d.at) / 60000) : 9999;
    if (down && mins < DEV_SILENT_MIN) {
      pr.deleteProperty(k);
      botPushRoles_(['admin'], '✅ เครื่อง ' + d.name + ' กลับมาออนไลน์แล้ว (ส่งสถานะล่าสุด ' + d.atText + ' · สัญญาณ ' + (d.level || '-') + ')', true);
      return;
    }
    if (down || mins < DEV_SILENT_MIN || !d.at || hm < '07:00' || hm > '16:45') return;
    const hmap = readHolidays_(addDays_(date, -6), date);
    if (!dayInfo_(date, hmap).work) return;
    pr.setProperty(k, nowText_());
    botPushRoles_(['admin'], '⚠️ เครื่อง ' + d.name + ' เงียบไป ' + mins + ' นาที\nส่งสถานะล่าสุด ' + d.atText + '\nอาจไฟดับ / WiFi หลุด / เครื่องค้าง — ลองดูที่เครื่อง\n(กลับมาเมื่อไรจะแจ้งอีกครั้ง)', true);
  });
}

// สรุปของวัน (ค่าเริ่มต้น = วันนี้) → เขียน/แทนที่ 1 แถวในแท็บ "สรุปประจำวัน"
function dailySummary(dateArg) {
  const date = typeof dateArg === 'string' && isoDate_(dateArg) ? dateArg : Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd');
  VIEWER_ = { role: 'admin', key: '', name: 'ระบบ', via: 'sys' };
  const hmap = readHolidays_(addDays_(date, -6), date);
  const di = dayInfo_(date, hmap);
  const d = day_({ type: 'teacher', date: date, pw: settings_().TEACHER_PASSWORD });
  const people = d.people;
  const came = people.filter(x => x.in);
  const onTime = came.filter(x => x.inNote === 'ตรงเวลา').length;
  const late = came.filter(x => x.inNote !== 'ตรงเวลา' && x.inNote !== UNSURE).length;
  const onLeave = people.filter(x => !x.in && x.leave);
  const missing = people.filter(x => !x.in && !x.leave && !x.offDuty);
  const out = people.filter(x => x.out).length;

  // เหตุการณ์ของวันนี้จากแท็บ log
  const ev = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SH_EVT);
  const evRows = ev && ev.getLastRow() > 1 ? ev.getRange(2, 1, ev.getLastRow() - 1, 8).getValues().filter(r => dstr_(r[1]) === date) : [];
  const INFO = ['ผูกบัตร', 'เปิดเครื่อง', 'แตะระหว่างวัน', 'ใช้บัตรยืม', 'RC522 กลับมาใช้ได้', 'แตะซ้ำ', 'ลงเวลาเข้าแล้ว', 'ลงเวลาออกแล้ว', 'ยกเลิกบัตร'];   // ไม่นับเป็นปัญหา
  const prob = evRows.filter(r => INFO.indexOf(String(r[3])) < 0 && WEB_DEVS.indexOf(String(r[2])) < 0);   // ไม่นับกิจกรรมจากเว็บ/บอท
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

  // ลืมบัตร (ใช้บัตรสำรอง หรือฝ่ายบุคคลแก้เวลาเข้า) เกิน FORGOT_LIMIT ครั้งในเดือนนี้ → แจ้งฝ่ายบุคคล
  const forgot = forgotCount_(date.slice(0, 8) + '01', date);
  const forgotText = Object.keys(forgot).filter(k => forgot[k].n > FORGOT_LIMIT).map(k => forgot[k].name + ' (' + forgot[k].n + ')').join(', ');
  const flagText = buddyFlags_(date).join(' · ');

  const summary = !di.work && came.length === 0 ? 'วันหยุด (' + (di.label || '') + ')' :
    'มา ' + came.length + '/' + people.length + ' คน (สาย ' + late + ') · ยังไม่แตะ ' + missing.length + ' · ลา/ราชการ ' + onLeave.length +
    ' · ปัญหา ' + prob.length + ' ครั้ง' + (typeText ? ' (' + typeText + ')' : '') +
    (boots.length ? ' · เครื่องรีสตาร์ทผิดปกติ: ' + boots.join(', ') : '') +
    (forgotText ? ' · ลืมบัตรเกิน ' + FORGOT_LIMIT + ' ครั้งเดือนนี้: ' + forgotText : '') +
    (flagText ? ' · ⚑ ควรตรวจ: ' + flagText : '');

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
  if (typeof dateArg !== 'string' && botFlag_('MONDAY_PUSH_SUMMARY') && di.work)
    botPushRoles_(['hr', 'exec', 'admin'], attendText_(d, date, 'evening'));
  return summary;
}

/* ธงให้ตรวจ (ไม่ได้ตัดสินว่าผิด — ให้ฝ่ายบุคคลเทียบกับสมุดลงชื่อ)
 *  1) วันนี้คนเดียวแตะทั้งบัตรใบที่ 1 และใบที่ 2 (บัตร + สติกเกอร์)
 *  2) เดือนนี้ สองคนแตะห่างกันไม่เกิน 5 วินาที ตั้งแต่ 3 วันขึ้นไป */
function buddyFlags_(date) {
  const flags = [];
  const rows = peopleRows_().rows.filter(r => r[P.NAME] && !isSpare_(r[P.TYPE]));
  const byUid = {};
  rows.forEach(r => uids_(r).forEach((u, i) => { byUid[u] = { key: personKey_(r), name: String(r[P.NAME]), slot: i }; }));
  const logs = readLog_(date.slice(0, 8) + '01', date).filter(v => v[7] === 'มา' || v[7] === 'กลับ');
  const both = {};
  logs.filter(v => dstr_(v[1]) === date).forEach(v => { const p = byUid[normUid_(v[3])]; if (p) (both[p.key] = both[p.key] || { name: p.name, s: {} }).s[p.slot] = 1; });
  Object.keys(both).forEach(k => { if (both[k].s[0] && both[k].s[1]) flags.push(both[k].name + ' แตะทั้งบัตรและสติกเกอร์วันนี้'); });
  const pairDays = {};
  const t = logs.map(v => ({ ms: v[0] instanceof Date ? v[0].getTime() : 0, d: dstr_(v[1]), p: byUid[normUid_(v[3])] || { key: String(v[10] || v[4]), name: String(v[4]) } }))
    .filter(x => x.ms).sort((a, b) => a.ms - b.ms);
  for (let i = 1; i < t.length; i++) {
    const a = t[i - 1], b = t[i];
    if (a.p.key === b.p.key || b.ms - a.ms > 5000) continue;
    const id = [a.p.name, b.p.name].sort().join(' + ');
    (pairDays[id] = pairDays[id] || {})[b.d] = 1;
  }
  Object.keys(pairDays).forEach(id => { const n = Object.keys(pairDays[id]).length; if (n >= 3) flags.push(id + ' แตะติดกันไม่เกิน 5 วินาที ' + n + ' วันในเดือนนี้'); });
  return flags;
}

// นับครั้งที่ลืมบัตรต่อคนในช่วงวันที่: วันที่ยืมบัตรสำรอง + วันที่ฝ่ายบุคคลใส่เวลาเข้าแทน (นับวันละครั้ง)
function forgotCount_(from, to) {
  const out = {}, seen = {};
  const add = (k, name, d) => { if (!k || seen[k + d]) return; seen[k + d] = 1; (out[k] = out[k] || { name, n: 0 }).n++; };
  const ln = ensureLoanSheet_();
  if (ln.getLastRow() > 1) ln.getRange(2, 1, ln.getLastRow() - 1, 4).getValues().forEach(r => {
    const d = dstr_(r[0]); if (d >= from && d <= to && r[2]) add(String(r[2]).trim(), String(r[3]), d);
  });
  // แก้เวลาเพราะเครื่องไม่มีนาฬิกา ไม่ใช่ลืมบัตร
  const uns = {}, codeOf = {};
  peopleRows_().rows.forEach(r => uids_(r).forEach(u => { codeOf[u] = personKey_(r); }));
  readLog_(from, to).forEach(v => { if (v[7] === 'มา' && String(v[8]).trim() === UNSURE) { const d = dstr_(v[1]); uns[d + '|' + String(v[10] || '').trim()] = 1; uns[d + '|' + codeOf[normUid_(v[3])]] = 1; } });
  const adj = readAdj_(from, to);
  Object.keys(adj).forEach(id => { if (adj[id].in && adj[id].in !== '-' && !uns[id]) add(id.slice(11), '', id.slice(0, 10)); });
  const names = {};
  peopleRows_().rows.forEach(r => { names[personKey_(r)] = r[P.NAME]; });
  Object.keys(out).forEach(k => { out[k].name = names[k] || out[k].name || k; });
  return out;
}

/* ========================= หน้าเว็บสรุป ========================= */
// อ่านเฉพาะแถวในช่วงวันที่ (อ่านคอลัมน์วันที่ก่อน แล้วอ่านเฉพาะช่วงที่ต้องใช้ — เร็วกว่าอ่านทั้งชีต)
function readLog_(fromStr, toStr) {
  const log = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SH_LOG);
  const last = log.getLastRow();
  if (last < 2) return [];
  const dates = log.getRange(2, 2, last - 1, 1).getValues();
  let a = -1, b = -1;
  for (let i = 0; i < dates.length; i++) {
    const d = dstr_(dates[i][0]);
    if (d >= fromStr && d <= toStr) { if (a < 0) a = i; b = i; }
  }
  if (a < 0) return [];
  return log.getRange(a + 2, 1, b - a + 1, LOGC).getValues()
    .filter(r => { const d = dstr_(r[1]); return d >= fromStr && d <= toStr; });
}

// ฝ่ายบุคคลปรับปรุงเวลา → { 'YYYY-MM-DD|key': {in, out, note, by} }
function readAdj_(fromStr, toStr) {
  const sh = ensureSheet_(SH_ADJ, ADJ_HEADER, 'A:E');
  const out = {};
  if (sh.getLastRow() < 2) return out;
  sh.getRange(2, 1, sh.getLastRow() - 1, ADJ_HEADER.length).getValues().forEach(r => {
    const d = dstr_(r[0]);
    if (d < fromStr || d > toStr || !r[1]) return;
    const v = c => String(c).trim() === '-' ? '-' : hm_(c);   // "-" = ไม่นับ
    out[d + '|' + String(r[1]).trim()] = { in: v(r[3]), out: v(r[4]), note: String(r[5] || ''), by: String(r[6] || '') };
  });
  return out;
}

/* เวลาเข้า-ออกจริงของทุกคนในช่วงวันที่ (รวมการแตะ + ฝ่ายบุคคลแก้ + ยกเว้นลงเวลา)
 *  rows = แถวในชีตบุคคล · opts.workdays = วันทำงาน (ใช้กับคนที่ยกเว้น) · opts.leave = การลา (ลาเต็มวันทับการยกเว้น)
 *  → { rec: { key: { 'YYYY-MM-DD': {in, inNote, out, outNote, manual, exempt} } } } */
function attendance_(from, to, rows, opts) {
  opts = opts || {};
  const set = settings_();
  const byCode = {}, byUid = {}, byName = {}, rec = {};
  rows.forEach(r => {
    const k = personKey_(r);
    rec[k] = {};
    const c = String(r[P.CODE] || '').trim(); if (c) byCode[c] = k;
    uids_(r).forEach(u => { byUid[u] = k; });
    const n = String(r[P.NAME] || '').trim(); if (n && !byName[n]) byName[n] = k;
  });
  const spareTaps = {};                     // 'S001|YYYY-MM-DD' → [HH:MM] (แตะตอนยังไม่มีใครยืม)
  readLog_(from, to).forEach(v => {
    const c = String(v[10] || '').trim();
    if (v[7] === 'สำรอง') { const id = c + '|' + dstr_(v[1]); (spareTaps[id] = spareTaps[id] || []).push(tstr_(v[2]).slice(0, 5)); return; }
    const k = (c && byCode[c]) || byUid[normUid_(v[3])] || byName[String(v[4]).trim()];
    if (!k) return;
    const d = dstr_(v[1]);
    const x = rec[k][d] || (rec[k][d] = {});
    const t = tstr_(v[2]).slice(0, 5);
    if (v[7] === 'มา' && (!x.in || t < x.in)) { x.in = t; x.tapIn = true; x.unsure = String(v[8]).trim() === UNSURE; }
    if (v[7] === 'กลับ' && (!x.out || t < x.out)) { x.out = t; x.tapOut = true; }   // ออกงาน = ครั้งแรก
  });
  if (Object.keys(spareTaps).length) {
    const cutoff = hm_(set.OUT_CUTOFF || '12:00');
    const spareCode = {};
    peopleRows_().rows.forEach(r => { if (isSpare_(r[P.TYPE])) uids_(r).forEach(u => { spareCode[u] = String(r[P.CODE] || '').trim(); }); });
    loansRange_(from, to).forEach(l => {
      const times = (spareTaps[(spareCode[l.uid] || '') + '|' + l.date] || []).filter(t => inLoan_(l, t)).sort();
      if (!times.length || !rec[l.teacherKey]) return;
      const x = rec[l.teacherKey][l.date] || (rec[l.teacherKey][l.date] = {});
      if (!x.in || times[0] < x.in) x.in = times[0];
      x.tapIn = true;
      const gap = t => toMin_(t) - toMin_(x.in) >= IN_GAP_MIN;
      const o = times.find(t => t >= cutoff && gap(t));
      if (o && (!x.out || o < x.out)) { x.out = o; x.tapOut = true; }
      x.spare = true;
    });
  }
  const adj = readAdj_(from, to);
  Object.keys(adj).forEach(id => {
    const [d, k] = [id.slice(0, 10), id.slice(11)];
    if (!rec[k]) return;
    const a = adj[id], x = rec[k][d] || (rec[k][d] = {});
    if (a.in) x.unsure = false;
    if (a.in === '-') delete x.in; else if (a.in) x.in = a.in;          // "-" = ฝ่ายบุคคลกดไม่นับ
    if (a.out === '-') delete x.out; else if (a.out) x.out = a.out;
    x.manual = a;
  });
  // ตรงเวลา/สาย/กลับก่อน คิดใหม่ทุกครั้งตามเวลางานของวันนั้น (แก้เวลางานย้อนหลังแล้วผลเปลี่ยนตาม)
  const wt = opts.wt || readWT_(from, to);
  const byKey = {};
  rows.forEach(r => { byKey[personKey_(r)] = r; });
  Object.keys(rec).forEach(k => Object.keys(rec[k]).forEach(d => {
    const x = rec[k][d], t = timesFor_(byKey[k], d, wt, set);
    if (x.in) x.inNote = noteIn_(x.in, t);
    if (x.unsure && x.inNote !== 'ตรงเวลา') x.inNote = UNSURE;
    if (x.out) x.outNote = noteOut_(x.out, t);
  }));
  if (opts.withExempt !== false && opts.workdays) {
    const today = Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd');
    const nowHm = Utilities.formatDate(new Date(), TZ, 'HH:mm');
    const leave = opts.leave || {};
    rows.filter(isExempt_).forEach(r => {
      const k = personKey_(r);
      opts.workdays.forEach(d => {
        if (d > today || !scheduled_(r, d)) return;
        const l = leave[d + '|' + k];
        if (l && l.part === 'เต็มวัน') return;
        const x = rec[k][d] || (rec[k][d] = {});
        const t = timesFor_(r, d, wt, set);
        x.exempt = true;
        if (!(x.manual && x.manual.in)) { x.in = t.on; x.inNote = 'ตรงเวลา'; }
        // เวลาออก: เติมให้เมื่อถึงเวลาเลิกงานแล้ว (วันก่อนๆ เติมเลย)
        if (!(x.manual && x.manual.out) && (d < today || nowHm >= t.leave)) { x.out = t.leave; x.outNote = 'ปกติ'; }
      });
    });
    // วันกิจกรรม: ทุกคนที่ไม่ได้แตะ/ไม่ได้ลาเต็มวัน นับว่ามาตรงเวลา (คนที่แตะจริงใช้เวลาจริง)
    const hm = readHolidays_(from, to);
    const acts = opts.workdays.filter(d => d <= today && isActDay_(hm[d]));
    if (acts.length) rows.filter(r => !isExempt_(r) && !isSpare_(r[P.TYPE])).forEach(r => {
      const k = personKey_(r);
      acts.forEach(d => {
        if (!scheduled_(r, d)) return;                  // ครูพิเศษ: วันกิจกรรมนับเฉพาะวันที่มีเวร
        const l = leave[d + '|' + k];
        if (l && l.part === 'เต็มวัน') return;
        const x = rec[k][d] || (rec[k][d] = {});
        const t = timesFor_(r, d, wt, set);
        x.act = hm[d];
        if (!x.in && !(x.manual && x.manual.in === '-')) { x.in = t.on; x.inNote = 'ตรงเวลา'; x.actFill = true; }
        if (!x.out && !(x.manual && x.manual.out === '-') && (d < today || nowHm >= t.leave)) { x.out = t.leave; x.outNote = 'ปกติ'; }
      });
    });
  }
  return { rec, wt };
}

function checkType_(p) {
  const type = p.type === 'student' ? 'student' : 'teacher';
  if (type === 'teacher' && !isOpen_() && !viewer_(p)) throw new Error(isLineOn_() ? 'กรุณาเข้าสู่ระบบด้วย LINE' : 'รหัสผ่านไม่ถูกต้อง');
  return type;
}
// ปิดรายละเอียดการลาของคนอื่น: ครู (และคนที่ไม่ได้ล็อกอิน) เห็นแค่ "ลา" · ไปราชการไม่ใช่การลา แสดงตามจริง
function seesLeave_(v) { return !!v && ['admin', 'hr', 'exec'].indexOf(v.role) >= 0; }
function maskLeave_(o, p) {
  const v = viewer_(p);
  if (seesLeave_(v)) return o;
  const me = v ? v.key : '';
  if (p.action === 'day') (o.people || []).forEach(x => {
    if (x.leave && x.key !== me && x.leave.type !== 'ไปราชการ') x.leave = { type: 'ลา', part: x.leave.part, note: '', by: '' };
    else if (x.leave && (!me || x.key !== me)) { x.leave.orderUrl = ''; x.leave.orderSubj = ''; }   // ไฟล์คำสั่ง: ครูเปิดได้เฉพาะคำสั่งที่มีชื่อตัวเอง
  });
  if (p.action === 'month') (o.people || []).forEach(x => {
    if (x.key === me) return;
    x.otherLeave = (x.sick || 0) + (x.personal || 0) + (x.maternity || 0) + (x.otherLeave || 0);
    x.sick = x.personal = x.maternity = null; x.masked = true;
  });
  return o;
}
function reportRows_(wantTeacher) {
  return peopleRows_().rows.filter(r => r[P.NAME] && r[P.ACTIVE] !== false && !isSpare_(r[P.TYPE]) && isTeacher_(r[P.TYPE]) === wantTeacher);
}
// วันแรกที่ใช้ระบบ = วันแรกที่มีการแตะบัตรในชีต (ก่อนหน้านั้นไม่นับขาด)
function firstDay_(todayStr) {
  const log = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SH_LOG);
  return log.getLastRow() >= 2 ? (dstr_(log.getRange(2, 2).getValue()) || todayStr) : todayStr;
}

function day_(p) {
  const type = checkType_(p);
  const date = isoDate_(p.date) || Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd');
  const wantTeacher = type === 'teacher';
  const rows = reportRows_(wantTeacher);
  const leave = wantTeacher ? readLeave_(date, date) : {};
  const hmap = readHolidays_(addDays_(date, -6), date);
  const di = dayInfo_(date, hmap);
  const wt = readWT_(date, date);
  const att = attendance_(date, date, rows, { workdays: di.work ? [date] : [], leave, wt });
  const t0 = timesFor_(null, date, wt);
  const ereq = wantTeacher ? readEarly_(date, date) : {};
  const people = rows.map(r => {
    const key = personKey_(r);
    const x = att.rec[key][date] || {};
    const er = ereq[date + '|' + key];
    const t = timesFor_(r, date, wt);
    return { key, code: String(r[P.CODE] || ''), name: r[P.NAME], group: r[P.GROUP], hide: isHide_(r), exempt: isExempt_(r), grp: grp_(r),
             onTime: t.on, leaveTime: t.leave, own: !!(hm_(r[P.ON]) || hm_(r[P.LEAVE]) || String(r[P.SCHED] || '').trim()),
             sched: schedText_(parseSched_(r[P.SCHED])), offDuty: di.work && !scheduled_(r, date),
             in: x.in || '', inNote: x.inNote || '', out: x.out || '', outNote: x.outNote || '',
             manual: x.manual || null, leave: leave[date + '|' + key] || null, act: !!x.actFill, earlyReq: er ? er.time : '' };
  });
  const hol = isHoliday_(hmap[date]) ? hmap[date] : '';
  return { ok: true, type, date, open: isOpen_(), holiday: hol, brk: isBreak_(hmap[date]), workday: di.work, dayLabel: di.label,
           forcedWork: (hmap[date] || '').indexOf(WORK_MARK) === 0, act: isActDay_(hmap[date]) ? hmap[date].slice(ACT_MARK.length).replace(/^[\s·:–-]+/, '') || 'วันกิจกรรม' : '', weekend: !di.work && !hol,
           leaveTypes: LEAVE_TYPES, leaveParts: LEAVE_PARTS, onTime: t0.on, leaveTime: t0.leave,
           dayTimes: Object.assign({ custom: !!wt[date] }, wt[date] || {}, { on: t0.on, leave: t0.leave }),
           normal: { on: hm_(settings_().STAFF_ON_TIME || '08:30'), leave: hm_(settings_().STAFF_LEAVE || '16:30') },
           summaryOn: summaryTrigger_(),
           spares: sparesOf_(date),
           updated: Utilities.formatDate(new Date(), TZ, 'HH:mm'), people };
}

function month_(p) {
  const type = checkType_(p);
  const month = /^\d{4}-\d{2}$/.test(p.month || '') ? p.month : Utilities.formatDate(new Date(), TZ, 'yyyy-MM');
  const wantTeacher = type === 'teacher';
  const todayStr = Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd');
  const from = month + '-01';
  let to = addDays_(addDays_(from, 32).slice(0, 8) + '01', -1);    // วันสุดท้ายของเดือน
  if (to > todayStr) to = todayStr;
  const firstDay = firstDay_(todayStr);

  const hmap = readHolidays_(addDays_(from, -6), to);
  const holidays = {};
  const workdays = [];
  for (let d = from; d <= to; d = addDays_(d, 1)) {
    if (d < firstDay) continue;                       // ก่อนเริ่มใช้ระบบ ไม่นับทั้งวันทำงานและวันหยุด
    if (isHoliday_(hmap[d]) && dow_(d) !== 0) holidays[d] = hmap[d];
    if (dayInfo_(d, hmap).work) workdays.push(d);
  }
  const rows = reportRows_(wantTeacher);
  const leave = wantTeacher ? readLeave_(from, to) : {};
  const att = attendance_(from, to, rows, { workdays, leave });

  const list = rows.map(r => {
    const key = personKey_(r), rec = att.rec[key];
    const lv = { 'ลาป่วย': 0, 'ลากิจ': 0, 'ลาคลอด': 0, 'ลากิจพิเศษ': 0, 'ไปราชการ': 0 };
    let present = 0, late = 0, afterNoon = 0, early = 0, absent = 0, offDay = 0;
    const myDays = workdays.filter(d => scheduled_(r, d));     // ครูพิเศษ: นับเฉพาะวันที่มีเวร
    Object.keys(rec).forEach(d => {
      const x = rec[d];
      if (!x.in) return;
      if (myDays.indexOf(d) < 0) { offDay++; return; }    // มาวันหยุด/นอกเวร นับแยก ไม่ปนกับวันทำงาน
      present++; if (x.inNote === 'สาย') late++; if (x.inNote === 'มาหลังเที่ยง') afterNoon++;
      if (earlyCounts_(x, leave[d + '|' + key])) early++;
    });
    myDays.forEach(d => {
      const l = leave[d + '|' + key];
      const part = l ? (l.part === 'เต็มวัน' ? 1 : 0.5) : 0;
      if (l && lv[l.type] !== undefined) lv[l.type] += part;
      if (!(rec[d] && rec[d].in)) absent += Math.max(0, 1 - part);
    });
    return { key, name: r[P.NAME], group: r[P.GROUP], hide: isHide_(r), exempt: isExempt_(r), grp: grp_(r), present, late, afterNoon, early, offDay,
             days: myDays.length, sched: schedText_(parseSched_(r[P.SCHED])),
             sick: lv['ลาป่วย'], personal: lv['ลากิจ'], maternity: lv['ลาคลอด'], otherLeave: lv['ลากิจพิเศษ'], duty: lv['ไปราชการ'], absent };
  });
  return { ok: true, type, month, open: isOpen_(), workdays: workdays.length, holidays: Object.keys(holidays).length,
           schoolDays: workdays.length, people: list };
}

/* ========================= การลา / ไปราชการ =========================
 * ครูลงลาของตัวเองได้ (เว็บ/MONDAY) มีผลทันที ไม่ต้องอนุมัติ · บอกว่าใครลง ผ่านทางไหน
 * ฝ่ายบุคคล/ผู้บริหาร/แอดมิน ลงให้ทุกคน ทุกประเภท ไม่จำกัดวัน
 * กติกาครูลงเอง: เฉพาะของตัวเอง · ไม่รวมไปราชการ · ย้อนหลังไม่เกิน LEAVE_BACK วันทำการ · ยกเลิกได้เฉพาะที่ยังไม่ถึงวัน
 *               วันที่แตะบัตรแล้วลงได้แค่ครึ่งวัน
 * เตือน (ไม่บล็อก ตามระเบียบ 2561): ลากิจ > 2 วัน/ครั้ง · ลากิจพิเศษ > 5 วัน/ครั้ง · ลากิจ/กิจพิเศษ ครั้งที่ 3+ ของเดือน · เกินโควตาปีการศึกษา */
function earlyCounts_(x, l) {
  return !!x && x.outNote === 'กลับก่อนเวลา' && !x.exempt && !x.actFill && !(l && (l.part === 'ครึ่งบ่าย' || l.part === 'เต็มวัน' || l.type === 'ไปราชการ'));
}
// วันทำงานของคนนี้ในช่วง from..to (ตามปฏิทินโรงเรียน + ปิดภาค + วันมีเวร)
function personWorkdays_(r, from, to) {
  const hmap = readHolidays_(addDays_(from, -6), to), out = [];
  for (let d = from; d <= to && out.length < 200; d = addDays_(d, 1)) if (dayInfo_(d, hmap).work && scheduled_(r, d)) out.push(d);
  return out;
}
// วันแรกที่ครูลงย้อนหลังได้ = ย้อนไป LEAVE_BACK วันทำการ
function leaveBackLimit_(r, today) {
  const hmap = readHolidays_(addDays_(today, -40), today);
  let d = today, n = 0;
  for (let i = 0; i < 40 && n < LEAVE_BACK; i++) { d = addDays_(d, -1); if (dayInfo_(d, hmap).work && scheduled_(r, d)) n++; }
  return d;
}
const isBiz_ = t => t === 'ลากิจ' || t === 'ลากิจพิเศษ';
// "ครั้ง" ของลากิจ/กิจพิเศษ = วันลาที่ติดกัน (นับเฉพาะวันทำงาน) ประเภทเดียวกัน
function leaveRuns_(r, key, leave, from, to) {
  const days = personWorkdays_(r, from, to), runs = [];
  let cur = null;
  days.forEach(d => {
    const l = leave[d + '|' + key];
    if (l && isBiz_(l.type)) { if (cur && cur.type === l.type && cur.last === prevDay_(days, d)) { cur.last = d; cur.days += l.part === 'เต็มวัน' ? 1 : 0.5; } else { cur = { type: l.type, first: d, last: d, days: l.part === 'เต็มวัน' ? 1 : 0.5 }; runs.push(cur); } }
    else cur = null;
  });
  return runs;
}
function prevDay_(days, d) { const i = days.indexOf(d); return i > 0 ? days[i - 1] : ''; }
// ยอดลาในปีการศึกษา (ไม่นับปิดภาค)
function leaveTotals_(key, ly, leave) {
  const t = { 'ลาป่วย': 0, 'ลากิจ': 0, 'ลากิจพิเศษ': 0, 'ลาคลอด': 0, 'ไปราชการ': 0 };
  if (!ly) return t;
  Object.keys(leave).forEach(id => {
    const d = id.slice(0, 10), k = id.slice(11), l = leave[id];
    if (k !== key || d < ly.from || d > ly.to || t[l.type] === undefined) return;
    t[l.type] += l.part === 'เต็มวัน' ? 1 : 0.5;
  });
  return t;
}
function leaveWarnings_(r, key, ltype, dates, part) {
  const w = [];
  if (LEAVE_MAX[ltype] && dates.length * (part === 'เต็มวัน' ? 1 : 0.5) > LEAVE_MAX[ltype]) w.push(ltype + ' ครั้งละไม่เกิน ' + LEAVE_MAX[ltype] + ' วันทำการ (ครั้งนี้ ' + dates.length + ' วัน)');
  if (isBiz_(ltype) && dates.length) {
    const m = dates[0].slice(0, 7), from = m + '-01', to = addDays_(addDays_(from, 32).slice(0, 8) + '01', -1);
    const lv = readLeave_(from, to);
    const runs = leaveRuns_(r, key, lv, from, to);
    const n = runs.length;
    if (n >= 3) w.push('ลากิจ/ลากิจพิเศษ ครั้งที่ ' + n + ' ของเดือนนี้ (ระเบียบ: เกิน 2 ครั้งมีข้อปฏิบัติให้ปรับ)');
  }
  const ly = leaveYear_(dates[0] || '');
  if (ly && dates.length) {
    const tot = leaveTotals_(key, ly, readLeave_(ly.from, ly.to));
    const biz = tot['ลากิจ'] + tot['ลากิจพิเศษ'];
    if (isBiz_(ltype) && biz > LEAVE_QUOTA.biz) w.push('ลากิจ+ลากิจพิเศษ ปีการศึกษา ' + ly.year + ' รวม ' + biz + ' วัน (เกิน ' + LEAVE_QUOTA.biz + ')');
    if (ltype === 'ลาป่วย' && tot['ลาป่วย'] > LEAVE_QUOTA.sick) w.push('ลาป่วย ปีการศึกษา ' + ly.year + ' รวม ' + tot['ลาป่วย'] + ' วัน (เกิน ' + LEAVE_QUOTA.sick + ')');
  }
  return w;
}
// ใครลงได้: ฝ่ายบุคคล/ผู้บริหาร/แอดมิน = ทุกคน · คนอื่น = ตัวเอง (ต้องล็อกอิน LINE)
function leaveActor_(p, key) {
  if (p.__internal) return { hr: !!p.__hr, by: String(p.by || ''), self: !p.__hr };
  const v = viewer_(p);
  if (v && v.viewAs) throw new Error('กำลังดูในมุมมองของคนอื่น แก้ไขไม่ได้');
  if (isOpen_() && !isLineOn_()) return { hr: true, by: String(p.by || ''), self: false };
  if (v && HR_ROLES.indexOf(v.role) >= 0) { p.by = v.name; return { hr: true, by: v.name, self: v.key === key }; }
  if (!v) throw new Error(isLineOn_() ? 'กรุณาเข้าสู่ระบบด้วย LINE' : 'รหัสผ่านฝ่ายบุคคลไม่ถูกต้อง');
  if (!v.key || v.key !== key) throw new Error('ลงลาได้เฉพาะของตัวเอง');
  p.by = v.name;
  return { hr: false, by: v.name, self: true };
}
function setLeave_(p) {
  const key = String(p.key || '').trim();
  const ac = leaveActor_(p, key);
  const ltype = LEAVE_OLD[String(p.ltype || '')] || String(p.ltype || '');
  const part = LEAVE_PARTS.indexOf(p.part) >= 0 ? p.part : 'เต็มวัน';
  const from = isoDate_(p.from || p.date), to = isoDate_(p.to) || from;
  if (!from || !key || to < from) throw new Error('ข้อมูลไม่ครบ');
  if (LEAVE_TYPES.indexOf(ltype) < 0) throw new Error('ประเภทการลาไม่ถูกต้อง');
  const person = peopleRows_().rows.find(r => personKey_(r) === key);
  if (!person) throw new Error('ไม่พบรายชื่อ');
  const today = Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd');
  let dates = from === to ? [from] : personWorkdays_(person, from, to);
  if (from === to && !ac.hr && !personWorkdays_(person, from, from).length) throw new Error(thDate_(from) + ' ไม่ใช่วันทำงานของท่าน');
  if (!dates.length) throw new Error('ช่วงนี้ไม่มีวันทำงาน');
  if (dates.length > 60) throw new Error('ลงได้ครั้งละไม่เกิน 60 วันทำงาน');
  if (!ac.hr) {
    if (LEAVE_SELF.indexOf(ltype) < 0) throw new Error(ltype + ' ให้ฝ่ายบุคคลเป็นคนลง');
    const lim = leaveBackLimit_(person, today);
    if (dates[0] < lim) throw new Error('ลงย้อนหลังได้ไม่เกิน ' + LEAVE_BACK + ' วันทำการ (ถึง ' + thDate_(lim) + ') · ย้อนหลังกว่านี้ติดต่อฝ่ายบุคคล');
    if (part === 'เต็มวัน') {
      const att = attendance_(dates[0], dates[dates.length - 1], [person], {});
      const tapped = dates.filter(d => { const x = att.rec[key][d]; return x && x.tapIn; });
      if (tapped.length) throw new Error('วันที่ ' + tapped.map(thDate_).join(', ') + ' แตะบัตรแล้ว ลงได้เฉพาะครึ่งวัน');
    }
    const old = readLeave_(dates[0], dates[dates.length - 1]);
    const byHr = dates.filter(d => { const l = old[d + '|' + key]; return l && !l.self; });
    if (byHr.length) throw new Error('วันที่ ' + byHr.map(thDate_).join(', ') + ' ฝ่ายบุคคลลงไว้แล้ว แก้ได้ที่ฝ่ายบุคคล');
  }
  const via = p.__via || 'หน้าเว็บ';
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  let warn = [], pending = false, req = '';
  try {
    const sh = leaveSheet_();
    const set = {}; dates.forEach(d => { set[d] = 1; });
    deleteRows_(sh, r => set[dstr_(r[0])] && String(r[1]).trim() === key);     // 1 คน 1 รายการต่อวัน
    const now = nowText_();
    pending = !ac.hr || (ac.self && !p.__noPend);   // ลาของตัวเอง (รวมฝ่ายบุคคล/ผู้บริหาร/แอดมิน) รออนุมัติ · อนุมัติตัวเองได้
    if (pending) { const pr = PropertiesService.getScriptProperties(); req = 'L' + (Number(pr.getProperty('LEAVE_SEQ') || 0) + 1); pr.setProperty('LEAVE_SEQ', req.slice(1)); }
    const rows = dates.map(d => [d, key, person[P.NAME], ltype, part, String(p.note || '').slice(0, 200), String(ac.by || p.by || '').slice(0, 60), now, via, ac.self && !ac.hr, '',
                                 pending ? LEAVE_PENDING : 'อนุมัติ', req, pending ? '' : String(ac.by || p.by || '').slice(0, 60), pending ? '' : now, '', '', '']);
    sh.getRange(sh.getLastRow() + 1, 1, rows.length, LEAVE_HEADER.length).setValues(rows);
    warn = leaveWarnings_(person, key, ltype, dates, part);
    if (warn.length) sh.getRange(sh.getLastRow() - rows.length + 1, 11, rows.length, 1).setValues(rows.map(() => [warn.join(' · ')]));
  } finally { lock.releaseLock(); }
  return { ok: true, days: dates.length, from: dates[0], to: dates[dates.length - 1], warn, pending, req };
}

/* ========================= คำขอลา (รออนุมัติ) ========================= */
// รายการที่รออนุมัติทั้งหมด รวมวันของคำขอเดียวกันเป็น 1 รายการ
function pendingLeave_() {
  const sh = leaveSheet_(), g = {};
  if (!sh || sh.getLastRow() < 2) return [];
  sh.getRange(2, 1, sh.getLastRow() - 1, LEAVE_HEADER.length).getValues().forEach(r => {
    if (String(r[11] || '').trim() !== LEAVE_PENDING) return;
    const d = dstr_(r[0]), id = String(r[12] || '') || ('?' + String(r[1]).trim() + d), x = g[id];
    if (x) { if (d < x.from) x.from = d; if (d > x.to) x.to = d; x.days++; return; }
    g[id] = { id, key: String(r[1]).trim(), name: String(r[2]), type: LEAVE_OLD[String(r[3]).trim()] || String(r[3]).trim(), part: String(r[4] || 'เต็มวัน'), note: String(r[5] || ''),
              from: d, to: d, days: 1, via: String(r[8] || ''), warn: String(r[10] || ''),
              at: r[7] instanceof Date ? Utilities.formatDate(r[7], TZ, 'yyyy-MM-dd HH:mm') : String(r[7] || '').slice(0, 16) };
  });
  return Object.keys(g).map(k => g[k]).sort((a, b) => a.from.localeCompare(b.from));
}
function pendingLeaveApi_(p) { checkHr_(p); return { ok: true, list: pendingLeave_() }; }
// อนุมัติ = เปลี่ยนสถานะ · ไม่อนุมัติ = ลบออก (บันทึกใน Log · ครูเห็นตอนทักบอทครั้งถัดไป / ในหน้าวันลา)
function decideLeave_(p) {
  checkHr_(p);
  const id = String(p.id || '').trim().toUpperCase(), ok = p.ok === '1';
  if (!id) throw new Error('ระบุเลขที่คำขอ');
  const x = pendingLeave_().find(q => q.id.toUpperCase() === id);
  if (!x) throw new Error('ไม่พบคำขอ ' + id + ' ที่รออนุมัติ (อาจพิจารณาไปแล้ว)');
  const by = String(p.by || (VIEWER_ && VIEWER_.name) || '').slice(0, 60), now = nowText_();
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const sh = leaveSheet_();
    const vals = sh.getRange(2, 1, sh.getLastRow() - 1, LEAVE_HEADER.length).getValues();
    const match = r => String(r[11] || '').trim() === LEAVE_PENDING && (String(r[12] || '').toUpperCase() === id || ('?' + String(r[1]).trim() + dstr_(r[0])).toUpperCase() === id);
    if (ok) vals.forEach((r, i) => { if (match(r)) sh.getRange(i + 2, 12, 1, 4).setValues([['อนุมัติ', r[12], by, now]]); });
    else deleteRows_(sh, match);
  } finally { lock.releaseLock(); }
  return { ok: true, id: x.id, name: x.name, key: x.key, type: x.type, part: x.part, from: x.from, to: x.to, days: x.days, approved: ok };
}

function clearLeave_(p) {
  const key = String(p.key || '').trim();
  const ac = leaveActor_(p, key);
  const from = isoDate_(p.from || p.date), to = isoDate_(p.to) || from;
  if (!from || !key) throw new Error('ข้อมูลไม่ครบ');
  const today = Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd');
  if (!ac.hr) {
    if (from <= today) throw new Error('ยกเลิกได้เฉพาะวันลาที่ยังไม่ถึง · วันที่ผ่านมาแล้วติดต่อฝ่ายบุคคล');
    const old = readLeave_(from, to);
    if (Object.keys(old).some(id => id.slice(11) === key && !old[id].self)) throw new Error('รายการนี้ฝ่ายบุคคลลงไว้ ยกเลิกได้ที่ฝ่ายบุคคล');
  }
  const lock = LockService.getScriptLock();
  let n = 0;
  lock.waitLock(20000);
  try {
    n = deleteRows_(leaveSheet_(), r => { const d = dstr_(r[0]); return d >= from && d <= to && String(r[1]).trim() === key; });
  } finally { lock.releaseLock(); }
  if (!n) throw new Error('ไม่พบการลาในวันที่เลือก (' + from + (to !== from ? ' ถึง ' + to : '') + ')');
  return { ok: true, n };
}

/* ========================= ไปราชการตามคำสั่ง (เชื่อมทะเบียนสารบรรณ) =========================
 * แอดมิน (งานสารบรรณ) เลือกคำสั่งจากทะเบียน → เลือกคน + วันที่ → ลง "ไปราชการ" ให้ทุกคน อนุมัติทันที
 * ทะเบียนสารบรรณ: อ่านอย่างเดียว ห้ามเขียน · 1 ครั้งที่ลง = 1 ชุด (เลข D… ในคอลัมน์ "เลขที่คำขอ") แก้/ยกเลิกได้ทั้งชุด
 * วันที่คนนั้นมีการลา/ไปราชการอื่นอยู่แล้ว → ข้ามไว้ เว้นแต่ส่ง replace=1 */
function sarabunId_() { return String(settings_().SARABUN_SHEET_ID || SARABUN_ID).trim(); }
function canDuty_(v) { return !!v && v.role === 'admin' && !v.viewAs; }
function driveUrl_(v) { const m = /https:\/\/(?:drive|docs)\.google\.com\/[^\s"'<>,]+/.exec(String(v || '')); return m ? m[0] : ''; }
function normName_(s) { return String(s || '').replace(/[\s\u200b-\u200d\ufeff]/g, '').replace(/^(นางสาว|นาง|นาย|น\.ส\.)/, ''); }
function readRegister_(id) {
  let ss;
  try { ss = SpreadsheetApp.openById(id); } catch (e) { throw new Error('เปิดชีตทะเบียนสารบรรณไม่ได้ (ตรวจ ID และสิทธิ์ของบัญชีที่รันสคริปต์)'); }
  const sh = ss.getSheetByName('Database');
  if (!sh) throw new Error('ไม่พบแท็บ Database ในชีตทะเบียนสารบรรณ');
  const rows = sh.getDataRange().getValues(), head = rows[0].map(x => String(x).trim());
  const col = n => { const i = head.findIndex(h => h.indexOf(n) === 0); if (i < 0) throw new Error('ทะเบียนสารบรรณไม่มีคอลัมน์ "' + n + '"'); return i; };
  const C = { id: col('ID'), type: col('ประเภทเอกสาร'), subj: col('เรื่อง'), st: col('สถานะ'), no: col('เลขหนังสือราชการ'), date: col('วันที่อนุมัติ'), file: col('ไฟล์แนบ'), resp: col('ผู้รับผิดชอบ'), a1: 17, a2: 18 };   // 17–18 = วันปฏิบัติเริ่มต้น/สิ้นสุด (คอลัมน์ R–S)
  const day = v => isoDate_(dstr_(v === undefined ? '' : v).slice(0, 10));
  const ord = no => { const m = String(no).replace(/[๐-๙]/g, c => c.charCodeAt(0) - 0x0E50).match(/(\d+)\s*\/\s*(\d+)/); return m ? Number(m[2]) * 10000 + Number(m[1]) : 0; };
  return rows.slice(1).filter(r => r[C.id] && String(r[C.type]).trim() === 'คำสั่ง' && String(r[C.no]).trim() && String(r[C.st]).indexOf('ยกเลิก') < 0)
    .map(r => ({ id: String(r[C.id]).trim(), no: String(r[C.no]).trim(), subj: String(r[C.subj] || '').trim().slice(0, 160), date: dstr_(r[C.date]).slice(0, 10), url: driveUrl_(r[C.file]), resp: String(r[C.resp] || ''), a1: day(r[C.a1]), a2: day(r[C.a2]) }))
    .sort((a, b) => ord(b.no) - ord(a.no));
}
// คำสั่ง 80 ฉบับล่าสุด (แคช 5 นาที) + รหัสคนที่ชื่อตรงกับ "ผู้รับผิดชอบ"
function dutyOrders_(fresh) {
  const c = CacheService.getScriptCache();
  if (!fresh) { try { const j = c.get('sarabun'); if (j) return JSON.parse(j); } catch (e) {} }
  const ppl = reportRows_(true).map(r => {
    const name = String(r[P.NAME]).trim(), first = name.split(/\s+/)[0];
    return { key: personKey_(r), full: normName_(name), first: /^พระ/.test(first) && first.length >= 6 ? first : '' };
  });
  const list = readRegister_(sarabunId_()).slice(0, 80).map(o => {
    const names = o.resp.split(/[,;\n]+/).map(x => x.trim()).filter(x => x);
    const keys = ppl.filter(x => names.some(n => normName_(n).indexOf(x.full) >= 0 || (x.first && n.split(/\s+/)[0] === x.first))).map(x => x.key);
    return { id: o.id, no: o.no, subj: o.subj, date: o.date, url: o.url, keys, a1: o.a1, a2: o.a2 };
  });
  try { c.put('sarabun', JSON.stringify(list), CACHE_SEC); } catch (e) {}
  return list;
}
// ชุดที่ลงไว้ (รวมทุกคนทุกวันของชุดเดียวกัน) · id = เอาเฉพาะชุดนั้น
function dutyList_(fromDay, id) {
  const sh = leaveSheet_(), g = {};
  if (sh.getLastRow() < 2) return [];
  sh.getRange(2, 1, sh.getLastRow() - 1, LEAVE_HEADER.length).getValues().forEach(r => {
    const k = String(r[12] || '');
    if (!/^D\d+$/.test(k) || !r[15] || (id && k !== id)) return;
    const d = dstr_(r[0]), x = g[k] || (g[k] = { id: k, order: String(r[15]), url: driveUrl_(r[16]), subj: String(r[17] || ''), part: String(r[4] || 'เต็มวัน'), note: String(r[5] || ''), by: String(r[6] || ''), from: d, to: d, people: [] });
    if (d < x.from) x.from = d; if (d > x.to) x.to = d;
    const key = String(r[1]).trim(), q = x.people.find(y => y.key === key);
    if (q) q.n++; else x.people.push({ key, name: String(r[2]), n: 1 });
  });
  return Object.keys(g).map(k => g[k]).filter(x => !fromDay || x.to >= fromDay).sort((a, b) => b.from.localeCompare(a.from) || Number(b.id.slice(1)) - Number(a.id.slice(1)));
}
// ตรวจข้อมูล + คำนวณวันของแต่ละคน + หาวันที่ชนการลาเดิม (ใช้ทั้งตอนตรวจและตอนบันทึก)
function dutyPlan_(p) {
  checkHr_(p, ['admin']);
  const from = isoDate_(p.from), to = isoDate_(p.to) || from, part = LEAVE_PARTS.indexOf(p.part) >= 0 ? p.part : 'เต็มวัน';
  const keys = String(p.keys || '').split('|').map(x => x.trim()).filter((x, i, a) => x && a.indexOf(x) === i);
  if (!from) throw new Error('เลือกวันที่ไปราชการ');
  if (to < from) throw new Error('วันที่สิ้นสุดอยู่ก่อนวันที่เริ่ม');
  if (addDays_(from, 90) < to) throw new Error('ลงได้ครั้งละไม่เกิน 90 วัน');
  if (!keys.length) throw new Error('เลือกคนที่ไปราชการอย่างน้อย 1 คน');
  let order, edit = '';
  if (p.id) {
    const x = dutyList_('', String(p.id))[0];
    if (!x) throw new Error('ไม่พบรายการไปราชการ ' + p.id + ' (อาจถูกยกเลิกไปแล้ว)');
    edit = x.id; order = { no: x.order, url: x.url, subj: x.subj };
  } else {
    const f = l => l.find(o => o.id === String(p.oid || ''));
    order = f(dutyOrders_(false)) || f(dutyOrders_(true));
    if (!order) throw new Error('ไม่พบคำสั่งนี้ในทะเบียนสารบรรณ');
  }
  const all = peopleRows_().rows, hmap = readHolidays_(addDays_(from, -6), to), cal = [];
  for (let d = from; d <= to; d = addDays_(d, 1)) if (dayInfo_(d, hmap).work) cal.push(d);
  const old = readLeave_(from, to);
  const people = keys.map(key => {
    const r = all.find(x => personKey_(x) === key);
    if (!r) throw new Error('ไม่พบรายชื่อ ' + key);
    const dates = from === to ? [from] : cal.filter(d => scheduled_(r, d));    // วันเดียว = ลงได้แม้เป็นวันหยุด (เหมือนลงทีละคน)
    const clash = dates.filter(d => { const l = old[d + '|' + key]; return l && !(edit && l.req === edit); }).map(d => ({ d, type: old[d + '|' + key].type, part: old[d + '|' + key].part, order: old[d + '|' + key].order }));
    return { key, name: String(r[P.NAME]), dates, clash };
  });
  return { edit, order, from, to, part, people, holiday: from === to && !cal.length };
}
function checkDuty_(p) {
  const x = dutyPlan_(p);
  return { ok: true, order: x.order.no, from: x.from, to: x.to, part: x.part, holiday: x.holiday, people: x.people.map(q => ({ name: q.name, n: q.dates.length, clash: q.clash })) };
}
function setDuty_(p) {
  checkHr_(p, ['admin']);
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const x = dutyPlan_(p), rep = p.replace === '1', now = nowText_(), by = String(p.by || '').slice(0, 60);
    const todo = [];
    x.people.forEach(q => q.dates.forEach(d => { if (rep || !q.clash.some(c => c.d === d)) todo.push([d, q]); }));
    if (!todo.length) throw new Error('ไม่มีวันที่จะลง (ไม่ใช่วันทำงาน หรือชนกับการลาเดิมทั้งหมด)');
    let id = x.edit;
    if (!id) { const pr = PropertiesService.getScriptProperties(); const n = Number(pr.getProperty('DUTY_SEQ') || 0) + 1; pr.setProperty('DUTY_SEQ', String(n)); id = 'D' + n; }
    const rows = todo.map(([d, q]) => [d, q.key, q.name, 'ไปราชการ', x.part, String(p.note || '').slice(0, 200), by, now, 'หน้าเว็บ', false, '', 'อนุมัติ', id, by, now, x.order.no, x.order.url, cellSafe_(x.order.subj)]);
    const gone = {}; todo.forEach(([d, q]) => { gone[d + '|' + q.key] = 1; });
    const sh = leaveSheet_(), last = sh.getLastRow();
    // เขียนแถวใหม่ก่อน แล้วค่อยลบแถวเดิม (ถ้าสะดุดกลางทาง ข้อมูลเดิมไม่หาย)
    if (last + rows.length > sh.getMaxRows()) sh.insertRowsAfter(sh.getMaxRows(), last + rows.length - sh.getMaxRows());
    sh.getRange(last + 1, 16, rows.length, 1).setNumberFormat('@');           // กัน 1/2569 กลายเป็นวันที่
    sh.getRange(last + 1, 1, rows.length, LEAVE_HEADER.length).setValues(rows);
    if (last >= 2) {
      const v = sh.getRange(2, 1, last - 1, 13).getValues();
      for (let i = v.length - 1; i >= 0; i--) if ((x.edit && String(v[i][12]) === x.edit) || gone[dstr_(v[i][0]) + '|' + String(v[i][1]).trim()]) sh.deleteRow(i + 2);
    }
    const ds = todo.map(t => t[0]).sort(), names = x.people.filter(q => todo.some(t => t[1] === q)).map(q => q.name);
    return { ok: true, id, order: x.order.no, names, from: ds[0], to: ds[ds.length - 1], part: x.part, rows: rows.length, edited: !!x.edit };
  } finally { lock.releaseLock(); }
}
function clearDuty_(p) {
  checkHr_(p, ['admin']);
  const id = String(p.id || ''), lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const x = dutyList_('', id)[0];
    if (!/^D\d+$/.test(id) || !x) throw new Error('ไม่พบรายการไปราชการนี้ (อาจถูกยกเลิกไปแล้ว)');
    const n = deleteRows_(leaveSheet_(), r => String(r[12]) === id);
    return { ok: true, n, order: x.order, names: x.people.map(q => q.name), from: x.from, to: x.to, part: x.part };
  } finally { lock.releaseLock(); }
}

/* ========================= แจ้งขอกลับก่อน (ผ่านบอท) =========================
 * ครูแจ้งล่วงหน้าว่าจะกลับก่อนกี่โมง + เหตุผล → ฝ่ายบุคคลเห็นในสรุปเย็น / หน้ารายวัน · การนับครั้งยังนับจากเวลาแตะออกจริง (earlyCounts_)
 * สมุดขออนุญาตกลับก่อน (ระเบียบข้อ 5) ยังเป็นระบบกระดาษ */
const SH_EARLY = 'ขอกลับก่อน';
const EARLY_HEADER = ['วันที่', 'รหัส', 'ชื่อ', 'เวลา', 'เหตุผล', 'แจ้งโดย', 'ช่องทาง', 'แจ้งเมื่อ'];
function readEarly_(fromStr, toStr) {
  const sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SH_EARLY), out = {};
  if (!sh || sh.getLastRow() < 2) return out;
  sh.getRange(2, 1, sh.getLastRow() - 1, EARLY_HEADER.length).getValues().forEach(r => {
    const d = dstr_(r[0]);
    if (d < fromStr || d > toStr || !r[1]) return;
    out[d + '|' + String(r[1]).trim()] = { time: hm_(r[3]) || String(r[3] || ''), note: String(r[4] || ''), by: String(r[5] || ''), via: String(r[6] || ''),
      at: r[7] instanceof Date ? Utilities.formatDate(r[7], TZ, 'yyyy-MM-dd HH:mm') : String(r[7] || '').slice(0, 16) };
  });
  return out;
}
function setEarly_(p) {
  const key = String(p.key || '').trim(), date = isoDate_(p.date), time = hm_(p.time);
  if (!key || !date || !time) throw new Error('ข้อมูลไม่ครบ (วันที่ / เวลา)');
  const r = peopleRows_().rows.find(x => personKey_(x) === key);
  if (!r) throw new Error('ไม่พบรายชื่อ');
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const sh = ensureSheet_(SH_EARLY, EARLY_HEADER, 'A:B');
    deleteRows_(sh, x => dstr_(x[0]) === date && String(x[1]).trim() === key);
    sh.appendRow([date, key, String(r[P.NAME]), time, String(p.note || '').slice(0, 200), String(p.by || '').slice(0, 60), String(p.via || 'หน้าเว็บ'), nowText_()]);
  } finally { lock.releaseLock(); }
  const month = date.slice(0, 7), all = readEarly_(month + '-01', month + '-31');
  return { ok: true, n: Object.keys(all).filter(k => k.slice(11) === key).length };
}
function clearEarly_(p) {
  const key = String(p.key || '').trim(), date = isoDate_(p.date);
  const sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SH_EARLY);
  if (!sh) return { ok: true, n: 0 };
  return { ok: true, n: deleteRows_(sh, x => dstr_(x[0]) === date && String(x[1]).trim() === key) };
}

// การลาที่ยังไม่ถึงวันของคนหนึ่ง (รวมวันติดกันประเภทเดียวกันเป็น 1 รายการ) — ใช้กับบอท "ยกเลิกลา" ไม่ใส่วัน
function upcomingLeave_(key, fromDay) {
  const lv = readLeave_(fromDay, addDays_(fromDay, 200));
  const out = [];
  Object.keys(lv).filter(id => id.slice(11) === key).sort().forEach(id => {
    const d = id.slice(0, 10), x = lv[id], g = out[out.length - 1];
    if (g && g.type === x.type && g.part === x.part && g.at === x.at) { g.to = d; g.n++; }
    else out.push({ from: d, to: d, n: 1, type: x.type, part: x.part, self: x.self, at: x.at, status: x.status, req: x.req });
  });
  return out;
}
// วันลาของฉัน (ทุกคนที่ล็อกอิน) · ฝ่ายบุคคล/ผู้บริหาร/แอดมิน ส่ง all=1 ได้ยอดทุกคน
function myLeave_(p) {
  checkType_(Object.assign({}, p, { type: 'teacher' }));
  const v = viewer_(p);
  const today = Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd');
  const ly = leaveYear_(isoDate_(p.date) || today) || defaultLeaveYear_(addDays_(today, 60)) || leaveYear_(addDays_(today, -60));
  const from = ly ? ly.from : addDays_(today, -365), to = ly ? addDays_(ly.to, 0) : addDays_(today, 120);
  const leave = readLeave_(addDays_(from, -40), addDays_(to, 180));
  const rows = peopleRows_().rows.filter(r => r[P.NAME] && r[P.ACTIVE] !== false && !isSpare_(r[P.TYPE]) && isTeacher_(r[P.TYPE]));
  const mk = r => {
    const key = personKey_(r), tot = leaveTotals_(key, ly, leave);
    const items = Object.keys(leave).filter(id => id.slice(11) === key).sort().map(id => Object.assign({ date: id.slice(0, 10) }, leave[id]));
    // รวมวันติดกันประเภทเดียวกันเป็น 1 รายการ
    const groups = [];
    items.forEach(x => {
      const g = groups[groups.length - 1];
      if (g && g.type === x.type && g.part === x.part && g.at === x.at && g.via === x.via && g.status === x.status && g.order === x.order) { g.to = x.date; g.n++; }
      else groups.push({ from: x.date, to: x.date, n: 1, type: x.type, part: x.part, note: x.note, by: x.by, at: x.at, via: x.via, self: x.self, warn: x.warn, status: x.status, req: x.req, decidedBy: x.decidedBy, decidedAt: x.decidedAt, legacy: x.legacy, order: x.order, orderUrl: x.orderUrl, orderSubj: x.orderSubj });
    });
    return { key, name: String(r[P.NAME]), tot, biz: tot['ลากิจ'] + tot['ลากิจพิเศษ'], groups: groups.reverse() };
  };
  const meRow = v && v.key ? rows.find(r => personKey_(r) === v.key) : null;
  const out = { ok: true, year: ly, quota: LEAVE_QUOTA, max: LEAVE_MAX, back: LEAVE_BACK, today, selfTypes: LEAVE_SELF, types: LEAVE_TYPES, parts: LEAVE_PARTS,
                me: meRow ? mk(meRow) : null, backLimit: meRow ? leaveBackLimit_(meRow, today) : '' };
  if (v && HR_ROLES.indexOf(v.role) >= 0 && !v.viewAs) out.pending = pendingLeave_();
  if (canDuty_(v)) out.duty = dutyList_(addDays_(today, -180));
  if (p.all === '1' && v && HR_ROLES.indexOf(v.role) >= 0) {
    const every = rows.map(mk);
    out.hist = leaveHist_(every);
    out.all = every.map(o => ({ key: o.key, name: o.name, tot: o.tot, biz: o.biz, n: o.groups.length }));
  }
  return out;
}

// ประวัติการลาของทุกคน เรียงตามวันที่แจ้ง ใหม่สุดก่อน (เฉพาะฝ่ายบุคคล/ผู้บริหาร/แอดมิน) · ไปราชการคำสั่งเดียวกันรวมเป็นรายการเดียว
function leaveHist_(people) {
  const out = [], duty = {};
  people.forEach(o => o.groups.forEach(g => {
    const half = g.part !== 'เต็มวัน', days = half ? g.n / 2 : g.n, d = /^D\d+$/.test(g.req) ? g.req : '';
    const who = { key: o.key, name: o.name, days };
    let x = d && duty[d];
    if (x) {
      const w = x.people.find(q => q.key === o.key);
      if (w) w.days += days; else x.people.push(who);
      if (g.from < x.from) x.from = g.from; if (g.to > x.to) x.to = g.to;
      return;
    }
    x = { from: g.from, to: g.to, type: g.type, part: g.part, note: g.note, at: g.at, by: g.by, via: g.via, self: g.self, status: g.status, req: g.req, decidedBy: g.decidedBy, decidedAt: g.decidedAt,
          warn: g.warn, legacy: g.legacy, order: g.order, orderUrl: g.orderUrl, orderSubj: g.orderSubj, people: [who] };
    if (d) duty[d] = x;
    out.push(x);
  }));
  const k = x => (x.at || x.from) + '|' + x.from;
  return out.sort((a, b) => k(b).localeCompare(k(a))).slice(0, 1000);
}

/* ========================= รายงานค่าปรับประจำเดือน (ใช้ภายใน) =========================
 * ตามระเบียบโรงเรียนฯ ว่าด้วยข้อปฏิบัติในการปฏิบัติงานของครูและบุคลากร พ.ศ. ๒๕๖๑
 *  ข้อ 4  สาย 08:31–09:00 = 20 · 09:01–10:00 = 30 · 10:01–11:00 = 40 · 11:01–12:00 = 50 · ลืมลงเวลา (ฝ่ายบุคคลติ๊กให้ ไม่มีการแตะ) = 20
 *  ข้อ 5  กลับก่อน เกิน 4 ครั้ง/เดือน ตั้งแต่ครั้งที่ 5 ครั้งละ 20
 *  ข้อ 8  ลากิจ/กิจพิเศษ ครั้งที่ 3 = 200 · ครั้งที่ 4+ = ตามเงินเดือน (ระบบไม่มีเงินเดือน แจ้งเป็นจำนวนครั้งให้ฝ่ายบุคคลคิดเอง)
 * ไม่นับ: คนยกเว้นลงเวลา · วันที่ระบบเติมให้ (วันกิจกรรม) · ส่วนที่ต้องดูจากสมุด/ใบลา (ข้อ 5(1), ข้อ 10) */
const FINE = { late: [['09:00', 20], ['10:00', 30], ['11:00', 40], ['12:00', 50]], forgot: 20, earlyFree: 4, early: 20, bizFree: 2, biz3: 200 };
function fines_(p) {
  const month = /^\d{4}-\d{2}$/.test(p.month || '') ? p.month : Utilities.formatDate(new Date(), TZ, 'yyyy-MM');
  const todayStr = Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd');
  const from = month + '-01';
  let to = addDays_(addDays_(from, 32).slice(0, 8) + '01', -1);
  if (to > todayStr) to = todayStr;
  const firstDay = firstDay_(todayStr);
  const hmap = readHolidays_(addDays_(from, -6), to), workdays = [];
  for (let d = from; d <= to; d = addDays_(d, 1)) if (d >= firstDay && dayInfo_(d, hmap).work) workdays.push(d);
  const rows = reportRows_(true).filter(r => !isExempt_(r));
  const leave = readLeave_(from, to);
  const att = attendance_(from, to, rows, { workdays, leave });
  const people = rows.map(r => {
    const key = personKey_(r), rec = att.rec[key], my = workdays.filter(d => scheduled_(r, d));
    const late = { 20: 0, 30: 0, 40: 0, 50: 0, after: 0 }, items = [];
    let forgotIn = 0, forgotOut = 0, early = 0;
    my.forEach(d => {
      const x = rec[d], l = leave[d + '|' + key];
      if (!x) return;
      if (x.in && x.inNote === UNSURE) items.push({ d, t: UNSURE, amt: 0 });
      else if (x.in && !x.actFill && x.inNote && x.inNote !== 'ตรงเวลา') {
        const tier = FINE.late.find(t => x.in <= t[0]);
        if (tier) { late[tier[1]]++; items.push({ d, t: 'สาย ' + x.in, amt: tier[1] }); } else { late.after++; items.push({ d, t: 'มาหลังเที่ยง ' + x.in, amt: 0 }); }
      }
      if (x.manual && x.manual.in && x.manual.in !== '-' && !x.tapIn) { forgotIn++; items.push({ d, t: 'ลืมลงเวลาเข้า', amt: FINE.forgot }); }
      if (x.manual && x.manual.out && x.manual.out !== '-' && !x.tapOut) { forgotOut++; items.push({ d, t: 'ลืมลงเวลาออก', amt: FINE.forgot }); }
      if (earlyCounts_(x, l)) { early++; items.push({ d, t: 'กลับก่อน ' + x.out + ' (ครั้งที่ ' + early + ')', amt: early > FINE.earlyFree ? FINE.early : 0 }); }
    });
    const runs = leaveRuns_(r, key, leave, from, to);
    runs.forEach((g, i) => items.push({ d: g.first, t: g.type + ' ครั้งที่ ' + (i + 1) + (g.first !== g.last ? ' (' + g.days + ' วัน)' : ''), amt: i + 1 === 3 ? FINE.biz3 : 0, salary: i + 1 > 3 }));
    const lateAmt = FINE.late.reduce((a, t) => a + late[t[1]] * t[1], 0);
    const forgotAmt = (forgotIn + forgotOut) * FINE.forgot;
    const earlyAmt = Math.max(0, early - FINE.earlyFree) * FINE.early;
    const bizAmt = runs.length >= 3 ? FINE.biz3 : 0, bizSalary = Math.max(0, runs.length - 3);
    return { key, name: String(r[P.NAME]), group: String(r[P.GROUP] || ''), grp: grp_(r), late, lateAmt, forgotIn, forgotOut, forgotAmt, early, earlyAmt,
             biz: runs.length, bizAmt, bizSalary, total: lateAmt + forgotAmt + earlyAmt + bizAmt, items: items.sort((a, b) => a.d.localeCompare(b.d)) };
  });
  return { ok: true, month, from, to, workdays: workdays.length, fine: FINE, people };
}

/* ========================= วันหยุด ========================= */
function holidays_(p) {
  const y = Utilities.formatDate(new Date(), TZ, 'yyyy');
  const from = isoDate_(p.from) || (Number(y) - 1) + '-01-01';
  const to = isoDate_(p.to) || (Number(y) + 1) + '-12-31';
  const h = readHolidays_(from, to, true);
  const list = Object.keys(h).sort().map(d => ({ date: d, name: h[d] }));
  const today = Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd');
  return { ok: true, open: isOpen_(), holidays: list, academic: ayRows_().slice().sort((a, b) => a.from.localeCompare(b.from)), leaveYear: leaveYear_(today) };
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
      if (dow_(d) === 0 && name.indexOf(WORK_MARK) !== 0 && !isActDay_(name)) continue;   // วันอาทิตย์หยุดอยู่แล้ว
      rows.push([d, name, String(p.by || '').slice(0, 60), nowText_()]); n++;
    }
    if (rows.length) sh.getRange(sh.getLastRow() + 1, 1, rows.length, HOL_HEADER.length).setValues(rows);
  } finally { lock.releaseLock(); }
  return { ok: true, added: n };
}

/* วางหลายวันพร้อมกัน (เช่น วันพระทั้งปี): บรรทัดละ 1 วัน — "3/1/70", "2570-01-03", "3 ม.ค. 70", "5-7 ม.ค. ปิดภาค" + ชื่อ (ไม่ใส่ = ชื่อที่ตั้งไว้)
 * วันที่ซ้ำกับที่มีอยู่ → แทนที่ · วันอาทิตย์ข้าม (หยุดอยู่แล้ว) */
function setHolidays_(p) {
  checkHr_(p);
  const def = String(p.name || 'วันพระ').trim().slice(0, 100) || 'วันพระ';
  const lines = String(p.lines || '').split(/\r?\n/).map(x => x.trim()).filter(x => x).slice(0, 300);
  if (!lines.length) throw new Error('ยังไม่ได้วางรายการวันที่');
  const items = [], bad = [];
  lines.forEach(line => {
    const t = line.replace(/^'/, '').replace(/^(\d{4})-(\d{2})-(\d{2})/, (m, y, mo, d) => (+d) + '/' + (+mo) + '/' + y);
    const rg = botRange_(t);
    if (!rg.used || !rg.from || !rg.to || rg.to < rg.from) { bad.push(line); return; }
    const nm = t.replace(rg.used, ' ').replace(/^[\s·:,–-]+|[\s·:,–-]+$/g, '').replace(/\s+/g, ' ').trim();
    items.push({ from: rg.from, to: rg.to, name: cellSafe_(nm || def).slice(0, 100) });
  });
  if (!items.length) throw new Error('อ่านวันที่ไม่ได้เลย ตัวอย่างที่ใช้ได้: 3/1/70 · 2570-01-03 · 3 ม.ค. 70');
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  let n = 0;
  try {
    const sh = ensureSheet_(SH_HOL, HOL_HEADER, 'A:A'), days = {};
    items.forEach(it => { for (let d = it.from; d <= it.to && Object.keys(days).length < 400; d = addDays_(d, 1)) if (dow_(d) !== 0 || it.name.indexOf(WORK_MARK) === 0 || isActDay_(it.name)) days[d] = it.name; });
    deleteRows_(sh, r => days[dstr_(r[0])] !== undefined);
    const rows = Object.keys(days).sort().map(d => [d, days[d], String(p.by || '').slice(0, 60), nowText_()]);
    if (rows.length) sh.getRange(sh.getLastRow() + 1, 1, rows.length, HOL_HEADER.length).setValues(rows);
    n = rows.length;
  } finally { lock.releaseLock(); }
  return { ok: true, added: n, bad };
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
// รหัส: o ตรงเวลา · l สาย · a มาหลังเที่ยง · u รอตรวจสอบเวลา (ไม่นับในสถิติตรงเวลา/สาย) · v ลา · d ไปราชการ · x ขาด
function grid_(from, to) {
  const todayStr = Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd');
  if (to > todayStr) to = todayStr;
  const firstDay = firstDay_(todayStr);
  const hmap = readHolidays_(addDays_(from, -6), to);
  const holidays = {};
  const workdays = [];
  for (let d = from; d <= to; d = addDays_(d, 1)) {
    if (isHoliday_(hmap[d]) && dow_(d) !== 0) holidays[d] = hmap[d];
    if (d >= firstDay && dayInfo_(d, hmap).work) workdays.push(d);
  }
  const rows = reportRows_(true);
  const leave = readLeave_(from, to);
  const att = attendance_(from, to, rows, { workdays, leave });
  const list = rows.map(r => ({ key: personKey_(r), name: String(r[P.NAME]), group: String(r[P.GROUP] || ''), hide: isHide_(r), grp: grp_(r), s: {}, t: {} }));
  if (workdays.length <= DET_DAYS) list.forEach(o => gridDet_(o, workdays, att.rec[o.key], leave));
  const arrivals = [];
  const sum = { personDays: 0, arrivals: 0, onTime: 0, late: 0, afterNoon: 0, unsure: 0, leave: 0, duty: 0, absent: 0 };
  const byK = {}; rows.forEach(r => { byK[personKey_(r)] = r; });
  list.forEach(o => workdays.forEach(d => {
    if (!scheduled_(byK[o.key], d)) { const x0 = att.rec[o.key][d]; if (x0 && x0.in) { o.s[d] = 'o'; o.t[d] = x0.in; } else o.s[d] = 'n'; return; }
    sum.personDays++;
    const x = att.rec[o.key][d];
    const l = leave[d + '|' + o.key];
    const part = l ? (l.part === 'เต็มวัน' ? 1 : 0.5) : 0;
    if (l) { if (l.type === 'ไปราชการ') sum.duty += part; else sum.leave += part; }
    if (x && x.in) {
      if (x.inNote === UNSURE) { o.s[d] = 'u'; sum.unsure++; return; }
      o.s[d] = x.inNote === 'ตรงเวลา' ? 'o' : x.inNote === 'สาย' ? 'l' : 'a';
      o.t[d] = x.in;
      if (!x.exempt && !x.actFill) arrivals.push(toMin_(x.in));
      sum.arrivals++;
      if (o.s[d] === 'o') sum.onTime++; else if (o.s[d] === 'l') sum.late++; else sum.afterNoon++;
    } else if (l) {
      o.s[d] = l.type === 'ไปราชการ' ? 'd' : 'v';
      sum.absent += Math.max(0, 1 - part);
    } else { o.s[d] = 'x'; sum.absent++; }
  }));
  return { from, to, workdays, holidays, people: list, arrivals, sum, det: workdays.length <= DET_DAYS };
}

// รายละเอียดสำหรับมุมมอง "ย่อ เข้า–ออก" / "เวลาจริง" (ช่วงไม่เกิน DET_DAYS วันทำงาน ไม่ให้ข้อมูลใหญ่จนแคชไม่ได้)
// out[i] ตรงกับ workdays[i]: '16:32' ปกติ · '!15:45' กลับก่อน · '' ไม่มีเวลาออก    lv = { วันที่: 'กิจ' | 'กิจ|เช้า' | 'กิจ|บ่าย' }
const DET_DAYS = 45;
const LEAVE_SHORT = { 'ลาป่วย': 'ป่วย', 'ลากิจ': 'กิจ', 'ลากิจพิเศษ': 'พิเศษ', 'ลาคลอด': 'คลอด', 'ไปราชการ': 'ราชการ' };
function gridDet_(o, days, rec, leave) {
  o.lv = {};
  o.out = days.map(d => {
    const x = rec[d], l = leave[d + '|' + o.key];
    if (l) o.lv[d] = (LEAVE_SHORT[l.type] || 'ลา') + (l.part === 'ครึ่งเช้า' ? '|เช้า' : l.part === 'ครึ่งบ่าย' ? '|บ่าย' : '');
    return x && x.out ? (earlyCounts_(x, l) ? '!' : '') + x.out : '';
  });
}

function dashboard_(p) {
  checkType_(Object.assign({}, p, { type: 'teacher' }));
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
           det: cur.det, arrivals: cur.arrivals, sum: cur.sum, prev: { sum: prev.sum, workdays: prev.workdays.length } };
}

/* ========================= สอนสวนดอก (วันหยุด) ========================= */
// วันเรียน + ครูตามตาราง (หลังสลับสอน) จากชีตห้องเรียนออนไลน์ เทียบกับเวลาแตะบัตรของวันนั้น
// เวลาเข้า-ออกชุดเดียวทุกคนทุกวัน: SUANDOK_IN / SUANDOK_OUT ในแท็บตั้งค่า
const NAME_PREFIX = /^(พระอาจารย์|พอ\.|พระมหา|พระครูใบฎีกา|พระครูสมุห์|พระครูปลัด|พระครู|พระอธิการ|พระปลัด|พระ|พม\.|พ\.ม\.|นางสาว|นาง|นาย|ครู|อาจารย์|อ\.|น\.ส\.)\s*/;
function firstName_(n) {
  let s = String(n || '').trim(), prev;
  do { prev = s; s = s.replace(NAME_PREFIX, ''); } while (s !== prev);
  return s.split(/\s+/)[0];
}
function suandok_(p) {
  const set = settings_();
  const id = String(set.SUANDOK_SHEET_ID || '1G5WzCqBNI-D4l1aJl0-3jmPv3LMYqokQ80_hN66QPW8').trim();
  const tin = hm_(set.SUANDOK_IN || '09:00') || '09:00', tout = hm_(set.SUANDOK_OUT || '15:30') || '15:30';
  const todayStr = Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd');
  const from = isoDate_(p.from) || addDays_(todayStr, -120), to = isoDate_(p.to) || todayStr;
  const ext = SpreadsheetApp.openById(id);
  const tab = n => { const sh = ext.getSheetByName(n); return sh && sh.getLastRow() > 1 ? sh.getRange(2, 1, sh.getLastRow() - 1, sh.getLastColumn()).getValues() : []; };
  const days = tab('วันเรียน').map(r => ({ date: dstr_(r[0]), set: String(r[1] || '').trim(), note: String(r[2] || '') }))
    .filter(d => d.date >= from && d.date <= to).sort((a, b) => a.date.localeCompare(b.date));
  const plan = {};                                     // ชุดตาราง → [ชื่อครูในตาราง]
  tab('ตารางเรียน').forEach(r => {
    const k = String(r[1] || '').trim(), t = String(r[6] || '').trim();
    if (!k || !t) return;
    (plan[k] = plan[k] || []).indexOf(t) < 0 && plan[k].push(t);
  });
  const swaps = {};                                    // วันที่ → [{from, to, type}]
  const swapRows = [];
  tab('สลับสอน').forEach(r => { const d = dstr_(r[0]); const sw = { date: d, type: String(r[1] || '').trim(), from: String(r[2] || '').trim(), to: String(r[3] || '').trim() };
    swapRows.push(sw); (swaps[d] = swaps[d] || []).push(sw); });

  const rows = reportRows_(true);
  const byFirst = {};
  rows.forEach(r => { const f = firstName_(r[P.NAME]); if (f) byFirst[f] = r; });
  const match = short => byFirst[firstName_(short)] || null;
  const att = attendance_(from, to, rows, {});
  const unmatched = {}, sum = {};
  const out = days.map(d => {
    let teachers = (plan[d.set] || []).slice();
    (swaps[d.date] || []).forEach(sw => {
      const i = teachers.indexOf(sw.from);
      if (i >= 0) teachers.splice(i, 1);
      if (sw.to && teachers.indexOf(sw.to) < 0) teachers.push(sw.to);
    });
    const list = teachers.map(short => {
      const r = match(short);
      if (!r) { unmatched[short] = 1; return { short, key: '', name: short }; }
      const key = personKey_(r), x = (att.rec[key] || {})[d.date] || {};
      const o = { short, key, name: String(r[P.NAME]), in: x.in || '', out: x.out || '',
                  inNote: x.in ? (x.in <= tin ? 'ตรงเวลา' : 'สาย') : '', outNote: x.out ? (x.out < tout ? 'กลับก่อนเวลา' : 'ปกติ') : '',
                  swap: (swaps[d.date] || []).some(sw => sw.to === short) };
      if (d.date <= todayStr) {
        const s0 = sum[key] || (sum[key] = { key, name: o.name, days: 0, came: 0, late: 0, early: 0, missing: 0 });
        s0.days++;
        if (o.in) { s0.came++; if (o.inNote === 'สาย') s0.late++; } else s0.missing++;
        if (o.outNote === 'กลับก่อนเวลา') s0.early++;
      }
      return o;
    });
    return { date: d.date, set: d.set, note: d.note, teachers: list };
  });
  // สอนแทน / ค้างสอน (จากแท็บสลับสอน): "แทน" = ครูที่มาสอน สอนแทนครูตามตาราง → ครูตามตารางค้างสอนคืน 1 วัน
  //                                        "ค้างสอนคืน N วัน" = ครูที่มาสอน สอนคืนให้ครูตามตาราง → ลดค้าง N วัน
  const owe = {};                                      // ผู้ค้าง → { เจ้าของวัน(short): วัน }
  const sub = {};                                      // ผู้สอนแทน → [{date, for}]
  const ensure = r => { const k = personKey_(r); return sum[k] || (sum[k] = { key: k, name: String(r[P.NAME]), days: 0, came: 0, late: 0, early: 0, missing: 0 }); };
  swapRows.filter(sw => sw.date >= from && sw.date <= to && sw.date <= todayStr && sw.from && sw.to).sort((a, b) => a.date.localeCompare(b.date)).forEach(sw => {
    const rf = match(sw.from), rt = match(sw.to);
    if (/คืน/.test(sw.type)) {                       // to สอนคืนให้ from
      if (!rt) return;
      const n = Number((/(\d+)/.exec(sw.type) || [])[1]) || 1;
      const k = personKey_(rt), o = owe[k] || (owe[k] = {});
      o[sw.from] = (o[sw.from] || 0) - n; ensure(rt);
    } else if (/แทน/.test(sw.type)) {               // to สอนแทน from
      if (rt) { (sub[personKey_(rt)] = sub[personKey_(rt)] || []).push({ date: sw.date, who: sw.from }); ensure(rt); }
      if (rf) { const k = personKey_(rf), o = owe[k] || (owe[k] = {}); o[sw.to] = (o[sw.to] || 0) + 1; ensure(rf); }
    }
  });
  Object.keys(sum).forEach(k => {
    const s = sum[k], subs = sub[k] || [], o = owe[k] || {};
    s.sub = subs.length;
    s.subFor = subs.map(x => x.who).filter((w, i, a) => a.indexOf(w) === i);
    s.subNote = subs.map(x => thDate_(x.date) + ' แทน ' + x.who).join('\n');
    const owed = Object.keys(o).filter(w => o[w] > 0);
    s.owe = owed.reduce((a, w) => a + o[w], 0);
    s.oweTo = owed.map(w => w + (o[w] > 1 ? ' ' + o[w] + ' วัน' : ''));
  });
  return { ok: true, open: isOpen_(), from, to, tin, tout, days: out.reverse(),
           summary: Object.keys(sum).map(k => sum[k]).sort((a, b) => a.name.localeCompare(b.name, 'th')), unmatched: Object.keys(unmatched) };
}

/* ========================= ฝ่ายบุคคล: แก้เวลา / ติ๊ก "มา" แทน ========================= */
// 1 คน 1 รายการต่อวัน (บันทึกใหม่ทับของเดิม) · เวลาที่เว้นว่าง = ใช้เวลาจากการแตะจริง
function setAdjust_(p) {
  checkHr_(p);
  const date = isoDate_(p.date);
  const key = String(p.key || '').trim();
  // เวลา HH:MM · "-" = ไม่นับเวลาช่องนั้น (เช่น แตะออกผิด) · ว่าง = ใช้เวลาที่แตะจริง
  const val = x => String(x || '').trim() === '-' ? '-' : hm_(x);
  const tin = val(p.tin), tout = val(p.tout);
  if (!date || !key) throw new Error('ข้อมูลไม่ครบ');
  if (String(p.tin || '').trim() && !tin) throw new Error('เวลาเข้าต้องเป็น HH:MM');
  if (String(p.tout || '').trim() && !tout) throw new Error('เวลาออกต้องเป็น HH:MM');
  if (!tin && !tout) throw new Error('ใส่เวลาเข้าหรือเวลาออกอย่างน้อย 1 ช่อง');
  if (tin && tout && tin !== '-' && tout !== '-' && tout <= tin) throw new Error('เวลาออกต้องหลังเวลาเข้า');
  const person = peopleRows_().rows.find(r => personKey_(r) === key);
  if (!person) throw new Error('ไม่พบรายชื่อ');
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const sh = ensureSheet_(SH_ADJ, ADJ_HEADER, 'A:E');
    deleteRows_(sh, r => dstr_(r[0]) === date && String(r[1]).trim() === key);
    sh.appendRow([date, key, person[P.NAME], tin, tout, String(p.note || '').slice(0, 200), String(p.by || '').slice(0, 60), nowText_()]);
  } finally { lock.releaseLock(); }
  return { ok: true };
}

// ใส่เวลาเข้าหลายคนครั้งเดียว (วันที่เครื่องไม่มีเวลา) · items = JSON [{key, tin}] · ไม่แตะเวลาออก · แก้ได้เฉพาะคนที่ยังรอตรวจสอบเวลา
function setAdjustMany_(p) {
  checkHr_(p);
  const date = isoDate_(p.date);
  let items; try { items = JSON.parse(p.items || '[]'); } catch (e) { items = null; }
  if (!date || !Array.isArray(items) || !items.length || items.length > 100) throw new Error('ข้อมูลไม่ครบ');
  const rows = peopleRows_().rows, byK = {}; rows.forEach(r => { byK[personKey_(r)] = r; });
  const list = items.map(x => ({ key: String(x.key || '').trim(), tin: hm_(x.tin) }));
  list.forEach(x => { if (!byK[x.key]) throw new Error('ไม่พบรายชื่อ'); if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(x.tin)) throw new Error('เวลาเข้าของ ' + byK[x.key][P.NAME] + ' ต้องเป็น HH:MM'); });
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const rec = attendance_(date, date, rows, { withExempt: false }).rec;
    const todo = list.filter(x => (rec[x.key][date] || {}).inNote === UNSURE);
    todo.forEach(x => { const got = rec[x.key][date].in; if (x.tin > got) throw new Error('เวลาเข้าของ ' + byK[x.key][P.NAME] + ' ต้องไม่เกิน ' + got + ' (เวลาที่ระบบได้รับ)'); });
    if (!todo.length) throw new Error('ไม่มีคนที่รอตรวจสอบเวลาแล้ว กดรีเฟรชหน้านี้');
    const sh = ensureSheet_(SH_ADJ, ADJ_HEADER, 'A:E'), old = readAdj_(date, date);
    const keys = {}; todo.forEach(x => { keys[x.key] = 1; });
    deleteRows_(sh, r => dstr_(r[0]) === date && !!keys[String(r[1]).trim()]);
    todo.forEach(x => { const o = old[date + '|' + x.key];
      sh.appendRow([date, x.key, byK[x.key][P.NAME], x.tin, o ? o.out : '', String(p.note || 'เครื่องไม่มีเวลาตอนแตะ').slice(0, 200), String(p.by || '').slice(0, 60), nowText_()]); });
    return { ok: true, n: todo.length, names: todo.map(x => String(byK[x.key][P.NAME]) + ' ' + x.tin) };
  } finally { lock.releaseLock(); }
}

function clearAdjust_(p) {
  checkHr_(p);
  const date = isoDate_(p.date);
  const key = String(p.key || '').trim();
  if (!date || !key) throw new Error('ข้อมูลไม่ครบ');
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try { deleteRows_(ensureSheet_(SH_ADJ, ADJ_HEADER, 'A:E'), r => dstr_(r[0]) === date && String(r[1]).trim() === key); }
  finally { lock.releaseLock(); }
  return { ok: true };
}

/* ========================= บัตร: ผูกบัตร / ยืมบัตร / ยกเว้น ========================= */
function rowOf_(key, rows) {
  const i = rows.findIndex(r => personKey_(r) === String(key || '').trim());
  if (i < 0) throw new Error('ไม่พบรายชื่อ');
  return i;
}

// แตะบัตรสำรองตอนยังไม่มีใครยืม และยังไม่ได้ใส่ผู้ยืม → ให้ฝ่ายบุคคลระบุชื่อจากใบยืม
function pendingSpare_(from, to, rows) {
  const loaned = {};
  loansRange_(from, to).forEach(l => { (loaned[l.uid + '|' + l.date] = loaned[l.uid + '|' + l.date] || []).push(l); });
  const out = {};
  readLog_(from, to).filter(v => v[7] === 'สำรอง').forEach(v => {
    const uid = normUid_(v[3]), d = dstr_(v[1]);
    const t0 = tstr_(v[2]).slice(0, 5);
    if ((loaned[uid + '|' + d] || []).some(l => inLoan_(l, t0))) return;
    const sp = rows.find(r => hasUid_(r, uid));
    const id = uid + '|' + d;
    const o = out[id] || (out[id] = { date: d, spareKey: sp ? personKey_(sp) : '', spareName: sp ? String(sp[P.NAME]) : 'บัตร ...' + uid.slice(-4), times: [] });
    o.times.push(tstr_(v[2]).slice(0, 5));
  });
  return Object.keys(out).map(k => out[k]).sort((a, b) => b.date.localeCompare(a.date));
}

// การยืมในช่วงวันที่ → [{date, uid, teacherKey, from, until}] ช่วงเวลาที่ "เวลาแตะบัตรสำรอง" นับเป็นของคนนี้
// ใช้ย้ายเวลาที่แตะตอน "ยังไม่มีคนยืม" ไปให้คนยืม:
//  · ยังไม่คืน → ได้เวลาตั้งแต่คนก่อนหน้าคืน จนถึงสิ้นวัน
//  · คืนแล้ว (มีเวลาคืน) → ได้เวลาก่อนเวลาคืน · คืนแล้วแต่ไม่มีเวลาคืน (ข้อมูลเก่า) → ไม่ได้เลย
// (เวลาที่แตะระหว่างยืมอยู่ ลงเป็นชื่อคนยืมตั้งแต่ตอนแตะแล้ว ไม่ผ่านตรงนี้)
function loansRange_(from, to) {
  const sh = ensureLoanSheet_();
  if (sh.getLastRow() < 2) return [];
  const raw = sh.getRange(2, 1, sh.getLastRow() - 1, 7).getValues()
    .map(v => ({ date: dstr_(v[0]), uid: normUid_(v[1]), teacherKey: String(v[2] || '').trim(), returned: v[4] === true, back: v[6] ? tstr_(v[6]).slice(0, 5) : '' }))
    .filter(l => l.uid && l.teacherKey && l.date >= from && l.date <= to);
  const lastBack = {};
  raw.forEach(l => { if (l.returned && l.back) { const id = l.uid + '|' + l.date; if (!lastBack[id] || l.back > lastBack[id]) lastBack[id] = l.back; } });
  return raw.filter(l => !l.returned || l.back).map(l => {
    if (!l.returned) return { date: l.date, uid: l.uid, teacherKey: l.teacherKey, from: lastBack[l.uid + '|' + l.date] || '00:00', until: '99:99' };
    const prev = raw.filter(x => x.uid === l.uid && x.date === l.date && x.returned && x.back && x.back < l.back).map(x => x.back).sort().pop();
    return { date: l.date, uid: l.uid, teacherKey: l.teacherKey, from: prev || '00:00', until: l.back };
  });
}
const inLoan_ = (l, t) => t >= l.from && t < l.until;

// การยืมบัตรของวันนั้น
function loansOf_(date, rows) {
  const sh = ensureLoanSheet_();
  const out = [];
  if (sh.getLastRow() < 2) return out;
  sh.getRange(2, 1, sh.getLastRow() - 1, 6).getValues().forEach((v, i) => {
    if (dstr_(v[0]) !== date || !v[1]) return;
    const uid = normUid_(v[1]);
    const sp = rows.find(r => hasUid_(r, uid));
    out.push({ row: i + 2, spareKey: sp ? personKey_(sp) : '', spareName: sp ? String(sp[P.NAME]) : 'บัตร ...' + uid.slice(-4),
               teacherKey: String(v[2] || '').trim(), teacherName: String(v[3] || ''), returned: v[4] === true, note: String(v[5] || '') });
  });
  return out;
}

// บัตรสำรองของวันนั้น (แสดงในหน้ารายวัน ทุกคนเห็น): ใครยืมใบไหน + ใบที่แตะแล้วแต่ยังไม่มีคนแจ้ง
function sparesOf_(date) {
  const all = peopleRows_().rows;
  return { loans: loansOf_(date, all).map(l => ({ spareKey: l.spareKey, spareName: l.spareName, teacherKey: l.teacherKey, teacherName: l.teacherName, note: l.note, returned: l.returned })),
           pending: pendingSpare_(date, date, all) };
}

function cards_(p) {
  const rows = peopleRows_().rows;
  const today = Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd');
  const at = Number(PropertiesService.getScriptProperties().getProperty('PAIR_AT') || 0);
  const pairLeft = at ? Math.max(0, Math.round((at + PAIR_MIN * 60000 - Date.now()) / 1000)) : 0;
  const aud = audits_();
  const people = rows.filter(r => r[P.NAME] && String(r[P.TYPE]).trim() !== 'นักเรียน').map(r => {
    const uid = normUid_(r[P.UID]), uid2 = normUid_(r[P.UID2]);
    return { key: personKey_(r), code: String(r[P.CODE] || ''), name: String(r[P.NAME]), group: String(r[P.GROUP] || ''),
             spare: isSpare_(r[P.TYPE]), active: r[P.ACTIVE] !== false, card: uid ? uid.slice(-4) : '', card2: uid2 ? uid2.slice(-4) : '', nick: String(r[P.NICK] || ''),
             pair: r[P.PAIR] === true && (!at || pairLeft > 0), exempt: isExempt_(r), grp: grp_(r), on: hm_(r[P.ON]), leave: hm_(r[P.LEAVE]), sched: schedText_(parseSched_(r[P.SCHED])), schedMap: parseSched_(r[P.SCHED]) || {}, aud: aud[personKey_(r)] || {} };
  });
  const slot = PropertiesService.getScriptProperties().getProperty('PAIR_SLOT') === '2' ? 2 : 1;
  return { ok: true, open: isOpen_(), today, pairLeft, pairSlot: slot, people, loans: loansOf_(today, rows), pending: pendingSpare_(addDays_(today, -13), today, rows) };
}

// ตั้ง "รอผูกบัตร" ให้คนเดียว (ยกเลิกคนอื่น) · หมดอายุใน 10 นาที
function setPair_(p) {
  checkHr_(p);
  const { sh, rows } = peopleRows_();
  const i = rowOf_(p.key, rows);
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const vals = rows.map((r, j) => [j === i]);
    if (vals.length) sh.getRange(2, P.PAIR + 1, vals.length, 1).setValues(vals);
    PropertiesService.getScriptProperties().setProperty('PAIR_AT', String(Date.now()));
    PropertiesService.getScriptProperties().setProperty('PAIR_SLOT', String(p.slot) === '2' ? '2' : '1');   // 2 = บัตรที่ 2 (สติกเกอร์)
  } finally { lock.releaseLock(); }
  return { ok: true };
}

function cancelPair_(p) {
  checkHr_(p);
  const { sh, rows } = peopleRows_();
  if (rows.length) sh.getRange(2, P.PAIR + 1, rows.length, 1).setValues(rows.map(() => [false]));
  PropertiesService.getScriptProperties().deleteProperty('PAIR_AT');
  return { ok: true };
}

// ยกเลิกบัตร (บัตรหาย) → ลบ UID ออก ประวัติการแตะเดิมยังอยู่ (จับคู่ด้วยรหัส) · slot=2 = บัตรที่ 2
function unbind_(p) {
  checkHr_(p);
  const { sh, rows } = peopleRows_();
  const i = rowOf_(p.key, rows);
  const col = String(p.slot) === '2' ? P.UID2 : P.UID;
  const old = normUid_(rows[i][col]);
  sh.getRange(i + 2, col + 1).setValue('');
  sh.getRange(i + 2, P.PAIR + 1).setValue(false);
  logEvent_(new Date(), 'หน้าเว็บ', 'ยกเลิกบัตร', old, rows[i][P.NAME], (String(p.slot) === '2' ? 'บัตรที่ 2' : 'บัตรหลัก') + ' · โดย ' + (String(p.by || '') || 'ไม่ระบุ'), '');
  return { ok: true };
}

// เวลาเข้างาน/เลิกงานเฉพาะคน (ว่าง = ใช้เวลาเดียวกับทุกคน)
function setPersonTimes_(p) {
  checkHr_(p);
  const { sh, rows } = peopleRows_();
  const i = rowOf_(p.key, rows);
  const on = hm_(p.on), leave = hm_(p.leave);
  if (String(p.on || '').trim() && !on) throw new Error('เวลาเข้างานต้องเป็น HH:MM');
  if (String(p.leave || '').trim() && !leave) throw new Error('เวลาเลิกงานต้องเป็น HH:MM');
  sh.getRange(i + 2, P.ON + 1, 1, 2).setNumberFormat('@').setValues([[on, leave]]);
  // วันมาทำงาน (ครูพิเศษ): "จ.08:30-12:00 พฤ." · ว่าง = ทุกวัน
  let sched = rows[i][P.SCHED] || '';
  if (p.sched !== undefined) {
    const raw = String(p.sched || '').trim(), o = parseSched_(raw);
    if (raw && !o) throw new Error('รูปแบบวันมาทำงานไม่ถูกต้อง');
    sched = schedText_(o);
    if (!String(sh.getRange(1, P.SCHED + 1).getValue()).trim()) sh.getRange(1, P.SCHED + 1).setValue(PEOPLE_HEADER[P.SCHED]);
    sh.getRange(i + 2, P.SCHED + 1).setNumberFormat('@').setValue(sched);
  }
  audit_(p, 'เวลาเฉพาะคน', rows[i], (on || leave ? (on || '-') + '–' + (leave || '-') : 'เวลาปกติ') + (sched ? ' · วันมาทำงาน ' + sched : ''));
  return { ok: true };
}

function setGroup_(p) {
  checkHr_(p);
  const g = Number(p.value);
  if ([1, 2, 3].indexOf(g) < 0) throw new Error('กลุ่มต้องเป็น 1, 2 หรือ 3');
  const { sh, rows } = peopleRows_();
  const i = rowOf_(p.key, rows);
  sh.getRange(i + 2, P.GRP + 1).setValue(g);
  audit_(p, 'กลุ่ม', rows[i], 'กลุ่ม ' + g);
  return { ok: true };
}
// ชื่อเล่น (บอท MONDAY ใช้หาตัวคน) · หลายชื่อคั่นด้วย ,
function setNick_(p) {
  checkHr_(p);
  const { sh, rows } = peopleRows_();
  const i = rowOf_(p.key, rows);
  const v = String(p.value || '').split(/[,，]/).map(x => x.trim()).filter(x => x).join(', ').slice(0, 120);
  sh.getRange(i + 2, P.NICK + 1).setValue(v);
  audit_(p, 'ชื่อเล่น', rows[i], v || 'ลบ');
  return { ok: true };
}

// เวลางานรายวัน (ใช้กับทุกคนในวันนั้น · ตั้งย้อนหลังได้ ผลตรงเวลา/กลับก่อนจะคำนวณใหม่)
function setWorkTime_(p) {
  checkHr_(p, WT_ROLES);
  const date = isoDate_(p.date);
  const on = hm_(p.on), leave = hm_(p.leave);
  if (!date) throw new Error('ไม่มีวันที่');
  if (!on && !leave) throw new Error('ใส่เวลาเข้างานหรือเวลาเลิกงานอย่างน้อย 1 ช่อง');
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const sh = ensureSheet_(SH_WT, WT_HEADER, 'A:C');
    deleteRows_(sh, r => dstr_(r[0]) === date);
    sh.appendRow([date, on, leave, String(p.note || '').slice(0, 200), String(p.by || '').slice(0, 60), nowText_()]);
  } finally { lock.releaseLock(); }
  return { ok: true };
}
function clearWorkTime_(p) {
  checkHr_(p, WT_ROLES);
  const date = isoDate_(p.date);
  if (!date) throw new Error('ไม่มีวันที่');
  deleteRows_(ensureSheet_(SH_WT, WT_HEADER, 'A:C'), r => dstr_(r[0]) === date);
  return { ok: true };
}

// ตั้งสรุปประจำวันอัตโนมัติไว้หรือยัง (ให้หน้าเว็บเตือนผู้ดูแล)
function summaryTrigger_() {
  try { return ScriptApp.getProjectTriggers().some(t => t.getHandlerFunction() === 'dailySummary'); } catch (e) { return null; }
}

function setExempt_(p) {
  checkHr_(p);
  const { sh, rows } = peopleRows_();
  const i = rowOf_(p.key, rows);
  sh.getRange(i + 2, P.EXEMPT + 1).setValue(String(p.value) === '1');
  audit_(p, 'ยกเว้น', rows[i], String(p.value) === '1' ? 'ยกเว้นลงเวลา' : 'ยกเลิกยกเว้น');
  return { ok: true };
}

// ให้ยืมบัตรสำรอง (เฉพาะวันนี้)
function setLoan_(p) {
  checkHr_(p);
  const rows = peopleRows_().rows;
  const now = Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd');
  const today = isoDate_(p.date) && p.date <= now ? p.date : now;     // ใส่ย้อนหลังได้ (ครูหยิบบัตรจากกล่องเอง)
  const sp = rows[rowOf_(p.spareKey, rows)];
  const tc = rows[rowOf_(p.teacherKey, rows)];
  if (!isSpare_(sp[P.TYPE])) throw new Error('ต้องเลือกบัตรสำรอง');
  const uid = normUid_(sp[P.UID]);
  if (!uid) throw new Error(sp[P.NAME] + ' ยังไม่ได้ผูกบัตร — ผูกบัตรสำรองก่อน');
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const loans = loansOf_(today, rows).filter(l => !l.returned);
    if (loans.some(l => l.spareKey === personKey_(sp))) throw new Error(sp[P.NAME] + ' ถูกยืมอยู่แล้ววันนั้น');
    if (loans.some(l => l.teacherKey === personKey_(tc))) throw new Error(tc[P.NAME] + ' ยืมบัตรสำรองอยู่แล้ววันนั้น');
    const sh = ensureLoanSheet_();
    const n = Math.max(sh.getLastRow() - 1, 1);
    const colA = sh.getRange(2, 1, n, 2).getValues();
    let r = colA.findIndex(v => !v[0] && !v[1]);
    r = r >= 0 ? r + 2 : sh.getLastRow() + 1;
    sh.getRange(r, 1, 1, 6).setValues([[today, uid, personKey_(tc), tc[P.NAME], false, String(p.note || '').slice(0, 100)]]);
  } finally { lock.releaseLock(); }
  return { ok: true };
}

function returnLoan_(p) {
  checkHr_(p);
  const rows = peopleRows_().rows;
  const today = Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd');
  const sh = ensureLoanSheet_();
  loansOf_(today, rows).filter(l => l.spareKey === String(p.spareKey || '').trim() && !l.returned)
    .forEach(l => { sh.getRange(l.row, 5).setValue(true); sh.getRange(l.row, 7).setNumberFormat('@').setValue(Utilities.formatDate(new Date(), TZ, 'HH:mm')); });
  bump_();   // คืนผ่านบอทก็ให้หน้าเว็บโหลดใหม่
  return { ok: true };
}

// เพิ่มบัตรสำรองใบใหม่ในแท็บบุคคล (S001, S002, …)
// แถวใหม่ในแท็บบุคคล ตามตำแหน่งคอลัมน์ P (ไม่ผูกกับลำดับคอลัมน์)
function newPersonRow_(o) {
  const row = PEOPLE_HEADER.map(() => '');
  Object.keys(o).forEach(k => { row[P[k]] = o[k]; });
  return row;
}
function blankRowIndex_(rows) {
  return rows.findIndex(v => !String(v[P.CODE]).trim() && !String(v[P.NAME]).trim() && !normUid_(v[P.UID]));
}
function addSpare_(p) {
  checkHr_(p);
  const { sh, rows } = peopleRows_();
  const n = rows.filter(r => isSpare_(r[P.TYPE])).length + 1;
  const code = 'S' + ('00' + n).slice(-3);
  let r = blankRowIndex_(rows);
  r = r >= 0 ? r + 2 : sh.getLastRow() + 1;
  sh.getRange(r, 1, 1, PEOPLE_HEADER.length).setValues([newPersonRow_({ CODE: code, NAME: SPARE + ' ' + n, TYPE: SPARE, GROUP: SPARE, ACTIVE: true, PAIR: false, EXEMPT: false })]);
  return { ok: true, code };
}

/* ========================= ฝ่ายบุคคล: เพิ่ม / พ้นสภาพ ========================= */
// เพิ่มบุคลากร: ออกรหัส T ถัดไปให้เอง · แทรกก่อนแถวบัตรสำรอง · แล้วไปผูกบัตรที่หน้าบัตร
const PERSON_TYPES = ['ผู้บริหาร', 'ครู', 'บุคลากร', 'นักศึกษา'];
function addPerson_(p) {
  checkHr_(p);
  const name = String(p.name || '').trim().replace(/\s+/g, ' ');
  const type = String(p.type || '').trim();
  const pos = String(p.pos || '').trim() || type;
  const grp = [1, 2, 3].indexOf(Number(p.grp)) >= 0 ? Number(p.grp) : (type === 'นักศึกษา' ? 2 : 1);
  if (name.length < 3) throw new Error('ใส่ชื่อ-นามสกุล');
  if (PERSON_TYPES.indexOf(type) < 0) throw new Error('เลือกประเภท');
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const { sh, rows } = peopleRows_();
    if (rows.some(r => String(r[P.NAME]).replace(/\s+/g, ' ').trim() === name && r[P.ACTIVE] !== false)) throw new Error('มีชื่อนี้อยู่แล้ว');
    const max = rows.reduce((m, r) => { const x = /^T(\d+)$/.exec(String(r[P.CODE]).trim()); return x ? Math.max(m, Number(x[1])) : m; }, 0);
    const code = 'T' + ('00' + (max + 1)).slice(-3);
    const row = newPersonRow_({ CODE: code, NAME: name, TYPE: type, GROUP: pos, ACTIVE: true, PAIR: false, EXEMPT: false, HIDE: false, GRP: grp });
    const sp = rows.findIndex(r => isSpare_(r[P.TYPE]));
    let at;
    if (sp >= 0) { at = sp + 2; sh.insertRowBefore(at); }
    else { const b = blankRowIndex_(rows); at = b >= 0 ? b + 2 : sh.getLastRow() + 1; }
    sh.getRange(at, 1, 1, row.length).setValues([row]);
    audit_(p, 'สถานะ', row, 'เพิ่มบุคลากร ' + type + ' กลุ่ม ' + grp);
    try { [P.ACTIVE, P.PAIR, P.EXEMPT, P.HIDE].forEach(c => sh.getRange(at, c + 1).insertCheckboxes()); sh.getRange(at, P.UID + 1, 1, 2).setNumberFormat('@'); } catch (e) {}
    return { ok: true, code };
  } finally { lock.releaseLock(); }
}
// พ้นสภาพ / กลับมาใช้งาน: แค่ติ๊กช่อง "ใช้งาน" — ไม่ลบแถว ประวัติเดิมยังอยู่ · พ้นสภาพแล้วล็อกอิน LINE ไม่ได้
function setActive_(p) {
  checkHr_(p);
  const { sh, rows } = peopleRows_();
  const i = rowOf_(p.key, rows);
  const on = p.value === 'TRUE';
  sh.getRange(i + 2, P.ACTIVE + 1).setValue(on);
  audit_(p, 'สถานะ', rows[i], on ? 'กลับมาใช้งาน' : 'พ้นสภาพ');
  if (!on) { try { const u = users_().list.filter(x => x.key === personKey_(rows[i])); u.forEach(x => dropSessions_(x.uid)); } catch (e) {} }
  return { ok: true };
}

/* ========================= ผู้ดูแลระบบ ========================= */
function setSetting_(key, value) {
  SET_ = null;
  const sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SH_SET);
  const keys = sh.getRange(1, 1, sh.getLastRow(), 1).getValues().map(r => String(r[0]).trim());
  const i = keys.indexOf(key);
  if (i >= 0) sh.getRange(i + 1, 2).setNumberFormat('@').setValue(value);
  else sh.appendRow([key, value, '']);
}
// ตรวจสิทธิ์แอดมินจุดเดียว — ตอนนี้ใช้ ADMIN_PASSWORD · รอบ 4 จะเพิ่มล็อกอิน LINE (รหัสนี้ยังเป็นทางสำรองฉุกเฉิน)
function checkAdmin_(p) {
  const set = settings_();
  const u = sessUser_(String(p.sess || ''));
  if (u && u.role === 'admin') return set;
  if (!set.ADMIN_PASSWORD) throw new Error('ยังไม่ได้ตั้ง ADMIN_PASSWORD ในชีต "ตั้งค่า"');
  if (!pwOk_(p.apw, set.ADMIN_PASSWORD, p)) throw new Error('รหัสผู้ดูแลระบบไม่ถูกต้อง');
  return set;
}
// เครื่องสแกน: IP ล่าสุดจากแท็บสถานะเครื่อง (เครื่องส่งมาเองทุกรอบ แม้ IP เปลี่ยนหลังรีสตาร์ท)
function devices_() {
  const sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SH_DEV);
  if (!sh || sh.getLastRow() < 2) return [];
  return sh.getRange(2, 1, sh.getLastRow() - 1, 7).getValues().filter(r => r[0]).map(r => ({
    name: String(r[0]), at: r[1] instanceof Date ? r[1].getTime() : 0,
    atText: r[1] instanceof Date ? Utilities.formatDate(r[1], TZ, 'd/M HH:mm') : String(r[1] || ''),
    fw: String(r[2] || ''), rssi: String(r[3] || ''), level: String(r[4] || ''), ip: String(r[6] || '').trim(),
    host: 'nfc-' + String(r[0]).toLowerCase().replace(/[^a-z0-9-]+/g, '-') }));
}
function admin_(p) {
  const set = checkAdmin_(p);
  const op = String(p.op || 'info');
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    if (op === 'mode') {
      const live = p.value === 'live';
      if (live && isLineOn_()) {
        const us = users_().list.filter(u => u.status === 'ใช้งาน');
        // แอดมินทำงานฝ่ายบุคคลได้ทุกอย่าง → มีแอดมินที่ล็อกอิน LINE แล้ว 1 คนก็เปิดได้ (ตั้งฝ่ายบุคคลทีหลังได้)
        if (!us.some(u => u.role === 'admin')) throw new Error('ต้องมีแอดมินที่ล็อกอิน LINE แล้วอย่างน้อย 1 คน ก่อนเปิดใช้งานจริง');
      } else if (live && (!set.TEACHER_PASSWORD || !set.HR_PASSWORD)) throw new Error('ตั้งรหัสดูรายงานและรหัสฝ่ายบุคคลให้ครบก่อนเปิดใช้งานจริง');
      setSetting_('OPEN_MODE', live ? 'FALSE' : 'TRUE');
      if (live) setSetting_('TEST_TIME', '');                 // เปิดใช้จริง → ปิดนาฬิกาทดสอบ
    } else if (op === 'testtime') {
      const v = String(p.value || '').trim();
      if (v && !testTime_({ TEST_TIME: v })) throw new Error('รูปแบบเวลาต้องเป็น HH:mm เช่น 08:25');
      if (v && String(set.OPEN_MODE).toUpperCase() !== 'TRUE') throw new Error('ใช้นาฬิกาทดสอบได้เฉพาะโหมดทดสอบ');
      setSetting_('TEST_TIME', v ? testTime_({ TEST_TIME: v }) : '');
    } else if (op === 'cleartest') {
      deleteRows_(SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SH_LOG), r => String(r[9]).indexOf('(ทดสอบ)') >= 0);
    } else if (op === 'setuser') {
      usersDirty_();
      const { sh, list } = users_();
      const u = list.find(x => x.uid === String(p.uid || ''));
      if (!u) throw new Error('ไม่พบผู้ใช้');
      if (p.del === '1') sh.deleteRow(u.row);
      else {
        if (p.role) { if (!ROLE_TH[p.role]) throw new Error('บทบาทไม่ถูกต้อง'); sh.getRange(u.row, 5).setValue(ROLE_TH[p.role]); if (p.role !== 'admin') PropertiesService.getScriptProperties().deleteProperty('TMODE_' + u.uid); richMenuFor_(u.uid, p.role === 'admin' && tmodeOn_(u.uid) ? 'teacher' : p.role); }
        if (p.status) { if (['ใช้งาน', 'ระงับ'].indexOf(p.status) < 0) throw new Error('สถานะไม่ถูกต้อง'); sh.getRange(u.row, 6).setValue(p.status); sh.getRange(u.row, 7).setValue(0); }
        const me = viewer_(p);
        sh.getRange(u.row, 10).setValue((me ? me.name : 'แอดมิน') + ' ' + nowText_());
      }
      dropSessions_(u.uid);
    } else if (op === 'archive') {
      lock.releaseLock();
      const ar = archive_(p.before, p.dry === '1');
      lock.waitLock(20000);
      if (p.dry === '1') return Object.assign({ ok: true, preview: ar });
      p.__archived = ar;
    } else if (op === 'ai') {
      lock.releaseLock();
      const ar = aiAdmin_(p);
      lock.waitLock(20000);
      if (p.value === 'test') return ar;
    } else if (op === 'richmenu') {
      lock.releaseLock();
      if (p.value === 'remove') richMenuRemove_(); else richMenuInstall_();
      lock.waitLock(20000);
    } else if (op === 'backupnow') {
      lock.releaseLock();
      backupNightly();
      lock.waitLock(20000);
    } else if (op === 'kick') {
      const u = users_().list.find(x => x.uid === String(p.uid || ''));
      if (!u) throw new Error('ไม่พบผู้ใช้');
      dropSessions_(u.uid);
    } else if (op === 'setphone') {
      const { sh, rows } = peopleRows_();
      const i = rowOf_(p.key, rows);
      const d = String(p.value || '').replace(/\D/g, '');
      if (d && !birthOk_(d)) throw new Error('ใส่วันเดือนเกิด 4 หลักติดกัน: วัน 2 หลัก + เดือน 2 หลัก เช่น 14 เม.ย. = 1404 · 5 ม.ค. = 0501');
      sh.getRange(i + 2, P.PHONE + 1).setNumberFormat('@').setValue(d ? birthHash_(personKey_(rows[i]), d) : '');
    } else if (op === 'setbot') {
      const t = String(p.value || '').trim();
      if (t.length < 50) throw new Error('Channel access token สั้นผิดปกติ ตรวจว่าคัดลอกมาครบ');
      PropertiesService.getScriptProperties().setProperty('MONDAY_TOKEN', t);
    } else if (op === 'logflag') {               // เปิด/ปิดหน้า Log ให้ฝ่ายบุคคล+ผู้บริหาร (แอดมินดูได้เสมอ)
      setSetting_('LOG_FOR_HR', p.value === 'TRUE' ? 'TRUE' : 'FALSE');
    } else if (op === 'sarabun') {               // ID (หรือลิงก์) ของชีตทะเบียนสารบรรณ
      const m = /\/d\/([\w-]{20,})/.exec(String(p.value || '')), id = m ? m[1] : String(p.value || '').trim();
      if (!/^[\w-]{20,}$/.test(id)) throw new Error('วางลิงก์หรือ ID ของชีตทะเบียนสารบรรณ');
      readRegister_(id);                         // เปิดไม่ได้/ไม่มีแท็บ Database → แจ้งข้อผิดพลาด ไม่บันทึก
      setSetting_('SARABUN_SHEET_ID', id);
      CacheService.getScriptCache().remove('sarabun');
    } else if (op === 'botflag') {
      if (['MONDAY_GROUP', 'MONDAY_PUSH_MORNING', 'MONDAY_PUSH_SUMMARY', 'MONDAY_PUSH_REQ', 'MONDAY_PUSH_DECISION', 'MONDAY_PUSH_DEVICE', 'GIFT_ON'].indexOf(p.key) < 0) throw new Error('ไม่รู้จักค่านี้');
      if (p.key === 'GIFT_ON' && p.value === 'TRUE') giftCheck_();   // ชีตเปิดไม่ได้/ยังไม่ใส่ลิงก์ → แจ้ง ไม่เปิดให้
      setSetting_(p.key, p.value === 'TRUE' ? 'TRUE' : 'FALSE');
    } else if (op === 'giftsheet') {             // ลิงก์ชีตทะเบียนของขวัญปีใหม่ (เปลี่ยนทุกปี)
      const id = giftId_(p.value);
      if (!id) throw new Error('วางลิงก์ Google Sheets ทะเบียนของขวัญ');
      giftCheck_(id);                            // เปิดไม่ได้/แท็บไม่ครบ → แจ้งข้อผิดพลาด ไม่บันทึก
      setSetting_('GIFT_SHEET_ID', id);
    } else if (op === 'morningtime') {
      const v = String(p.value || '').trim();
      if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(v)) throw new Error('ใส่เวลาแบบ 09:00');
      setSetting_('MORNING_TIME', v);
    } else if (op === 'setpw') {
      const v = String(p.value || '').trim();
      if (v.length < 8) throw new Error('รหัสต้องยาวอย่างน้อย 8 ตัวอักษร (กันการเดา)');
      if (p.which === 'view') setSetting_('TEACHER_PASSWORD', v);
      else if (p.which === 'hr') setSetting_('HR_PASSWORD', v);
      else throw new Error('ไม่รู้จักรหัสที่ต้องการตั้ง');
    }
  } finally { lock.releaseLock(); }
  const s2 = settings_();
  return { ok: true, open: String(s2.OPEN_MODE).toUpperCase() === 'TRUE', hasView: !!s2.TEACHER_PASSWORD, hasHr: !!s2.HR_PASSWORD,
           testTime: testTime_(s2), testCount: countTest_(), devices: devices_(), now: Date.now(), logHr: String(s2.LOG_FOR_HR).toUpperCase() === 'TRUE', sarabun: sarabunId_(),
           line: isLineOn_(), users: isLineOn_() ? users_().list.map(u => ({ uid: u.uid, lineName: u.lineName, key: u.key, name: u.name, role: u.role, status: u.status, wrong: u.wrong, at: u.at, last: u.last })) : [],
           bot: botInfo_(), health: (() => { try { return health_(); } catch (e) { return { err: String(e.message || e) }; } })(),
           phones: peopleRows_().rows.filter(isStaff_).map(r => ({ key: personKey_(r), name: String(r[P.NAME]), set: !!String(r[P.PHONE] || '').trim(), kind: pinKind_(r[P.PHONE]) })) };
}
