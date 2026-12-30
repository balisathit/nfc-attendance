// เซิร์ฟเวอร์ทดสอบ: เสิร์ฟหน้าเว็บ docs/ + จำลอง Apps Script (/exec) ด้วย Code.gs จริง
const http = require('http'), fs = require('fs'), path = require('path');
const { makeEnv, Sheet } = require('./mock');
const TODAY = new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 10);
const names = ['พระมหาตัวอย่าง หนึ่ง', 'พระมหาตัวอย่าง สอง', 'นางตัวอย่างสาม นามสกุลยาวมาก', 'นายตัวอย่างสี่ ทดสอบ', 'นางตัวอย่างห้า ทดสอบ', 'พระมหาตัวอย่าง หก', 'นายตัวอย่างเจ็ด ทดสอบ', 'นางตัวอย่างแปด ทดสอบ'];
const groups = ['ครู', 'ผู้อำนวยการ', 'รองผู้อำนวยการ', 'รองผู้อำนวยการ', 'รองผู้อำนวยการ', 'ครู', 'ครู', 'ครู'];
const people = [['UID บัตร', 'UID 2', 'รหัส', 'ชื่อที่แสดง', 'ประเภท', 'ตำแหน่ง/ชั้น', 'ใช้งาน', 'รอผูกบัตร', 'ยกเว้นลงเวลา', 'UID 2', 'เข้างานเฉพาะคน', 'เลิกงานเฉพาะคน']];
names.forEach((n, i) => people.push([i === 7 ? '' : 'AA00' + (10 + i), '', 'T00' + (i + 1), n, i >= 1 && i <= 4 ? 'ผู้บริหาร' : 'ครู', groups[i], true, false, i === 1]));
people.push(['5PA10001', '', 'S001', 'บัตรสำรอง 1', 'บัตรสำรอง', 'บัตรสำรอง', true, false, false]);
people.push(['', '', 'S002', 'บัตรสำรอง 2', 'บัตรสำรอง', 'บัตรสำรอง', true, false, false]);
if (process.env.LINE) { people[1][11] = '0811111234'; people[7][11] = '0899995678'; }
const S = {
  'บุคคล': new Sheet('บุคคล', people),
  'บันทึกเวลา': new Sheet('บันทึกเวลา', [['เวลาบันทึก', 'วันที่', 'เวลา', 'UID', 'ชื่อ', 'ประเภท', 'ตำแหน่ง/ชั้น', 'สถานะ', 'หมายเหตุ', 'เครื่อง', 'รหัส']]),
  'ตั้งค่า': new Sheet('ตั้งค่า', [['ค่า', 'ตั้งเป็น'], ['DEVICE_KEY', 'k1'], ['TEACHER_PASSWORD', '111'], ['STAFF_ON_TIME', '8:30'], ['STAFF_LATE_UNTIL', '12:00'], ['STAFF_LEAVE', '16:30'],
    ['STUDENT_ON_TIME', '8:30'], ['STUDENT_LATE_UNTIL', '12:00'], ['STUDENT_LEAVE', '15:30'], ['OUT_CUTOFF', '12:00'], ['OPEN_MODE', 'TRUE'], ['HR_PASSWORD', 'hr'], ['ADMIN_PASSWORD', 'ad'], ...(process.env.LINE ? [['LINE_CHANNEL_ID', '1'], ['LIFF_ID', '1-x'], ['ADMIN_LINE_IDS', 'UADM']] : []), ['TEST_TIME', '']]),
  'วันหยุด': new Sheet('วันหยุด', [['วันที่', 'ชื่อวันหยุด', 'บันทึกโดย', 'เวลาบันทึก'], ['2026-12-31', 'วันสิ้นปี']]),
  'ยืมบัตร': new Sheet('ยืมบัตร', [['วันที่', 'UID บัตรสำรอง', 'รหัสครูที่ยืม', 'ชื่อครูที่ยืม', 'คืนแล้ว', 'หมายเหตุ']]),
};
global.EXT = {
  'วันเรียน': new Sheet('วันเรียน', [['วันที่', 'ชุดตาราง', 'หมายเหตุ'], ['2026-12-20', 'อาทิตย์', ''], [TODAY, 'พระ', 'ทดสอบ']]),
  'ตารางเรียน': new Sheet('ตารางเรียน', [['ห้อง', 'ชุดตาราง', 'คาบ', 'เวลา', 'รหัส', 'วิชา', 'ครู'], ['ม.1', 'อาทิตย์', '1', '', '', '', 'พม.หนึ่ง'], ['ม.1', 'อาทิตย์', '2', '', '', '', 'ครูตัวอย่างสี่'], ['ม.1', 'พระ', '1', '', '', '', 'ครูตัวอย่างแปด'], ['ม.1', 'พระ', '2', '', '', '', 'ครูตัวอย่างเจ็ด']]),
  'สลับสอน': new Sheet('สลับสอน', [['วันที่', 'แบบ', 'ครูตามตาราง', 'ครูที่มาสอน', 'หมายเหตุ'], [TODAY, 'แทน', 'ครูตัวอย่างแปด', 'พม.หนึ่ง', '']]),
};
S['สถานะเครื่อง'] = new Sheet('สถานะเครื่อง', [['เครื่อง', 'อัปเดตล่าสุด', 'เวอร์ชัน', 'สัญญาณ (dBm)', 'ระดับสัญญาณ', 'WiFi', 'IP'], ['Teacher-1', new Date(), '2.4.0', '-55', 'แรง', 'x', '192.168.0.10']]);
const E = makeEnv(S);
const ts = hm => String(Math.floor(new Date(TODAY + 'T' + hm + ':00+07:00').getTime() / 1000));
const tap = (u, hm) => E.get({ action: 'tap', key: 'k1', uid: u, ts: ts(hm), dev: 'Teacher-1' });
tap('AA0010', '08:05'); tap('AA0012', '08:41'); tap('AA0013', '08:29'); tap('AA0015', '12:40'); tap('AA0013', '16:35'); tap('AA0016', '08:15'); tap('AA0016', '15:10');
E.get({ action: 'setLeave', date: TODAY, key: 'T005', ltype: 'ไปราชการ', part: 'เต็มวัน', note: 'อบรม' });
E.get({ action: 'setAdjust', date: TODAY, key: 'T004', tin: '08:20', note: 'ลืมแตะ', by: 'ฝ่ายบุคคล' });
tap('5PA10001', '07:59');

const DOCS = __dirname + '/../docs';
http.createServer((req, res) => {
  const u = new URL(req.url, 'http://x');
  if (u.pathname === '/exec' && req.method === 'POST') {
    let b = ''; req.on('data', c => b += c); req.on('end', () => {
      const p = JSON.parse(b || '{}');
      const delay = p.action === 'holidays' ? 1500 : 300;
      setTimeout(() => { res.writeHead(200, { 'content-type': 'application/json' }); res.end(E.post(p)); }, delay);
    });
    return;
  }
  if (u.pathname === '/exec') {
    const p = Object.fromEntries(u.searchParams);
    const delay = p.action === 'holidays' ? 1500 : 300;      // จำลองความช้า (ทดสอบสลับหน้าเร็วๆ)
    setTimeout(() => { res.writeHead(200, { 'content-type': 'application/json' }); res.end(E.get(p)); }, delay);
    return;
  }
  const f = path.join(DOCS, u.pathname === '/' ? 'index.html' : u.pathname);
  if (!fs.existsSync(f)) { res.writeHead(404); return res.end(); }
  let body = fs.readFileSync(f);
  if (f.endsWith('index.html')) body = body.toString().replace(/const SCRIPT_URL = '[^']+'/, "const SCRIPT_URL = '/exec'");
  res.writeHead(200, { 'content-type': f.endsWith('.html') ? 'text/html; charset=utf-8' : f.endsWith('.png') ? 'image/png' : 'font/woff2' });
  res.end(body);
}).listen(8787, () => console.log('ready'));
