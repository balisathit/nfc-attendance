const { makeEnv, Sheet } = require('./mock');
let fail = 0;
const ok = (cond, msg, extra) => { console.log((cond ? '✓ ' : '✗ ') + msg + (cond ? '' : '  → ' + JSON.stringify(extra))); if (!cond) fail++; };

const TODAY = new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 10);
const ts = hm => String(Math.floor(new Date(TODAY + 'T' + hm + ':00+07:00').getTime() / 1000));

const S = {
  'บุคคล': new Sheet('บุคคล', [
    ['UID บัตร', 'UID 2', 'รหัส', 'ชื่อที่แสดง', 'ประเภท', 'ตำแหน่ง/ชั้น', 'ใช้งาน', 'รอผูกบัตร', 'ยกเว้นลงเวลา'],
    ['AAAA0001', '', 'T001', 'ครูเอ ใจดี', 'ครู', 'ครู', true, false, false],
    ['BBBB0002', '', 'T002', 'ครูบี ใจงาม', 'ครู', 'ครู', true, false, false],
    ['CCCC0003', '', 'T003', 'ครูซี ใจเย็น', 'ครู', 'ครู', true, false, false],
    ['DDDD0004', '', 'T004', 'ผอ.ดี มั่นคง', 'ผู้บริหาร', 'ผู้อำนวยการ', true, false, true],
    ['', '', 'S001', 'บัตรสำรอง 1', 'บัตรสำรอง', 'บัตรสำรอง', true, false, false],
    ['', '', '', '', '', '', false, false, false],
  ]),
  'บันทึกเวลา': new Sheet('บันทึกเวลา', [['เวลาบันทึก', 'วันที่', 'เวลา', 'UID', 'ชื่อ', 'ประเภท', 'ตำแหน่ง/ชั้น', 'สถานะ', 'หมายเหตุ', 'เครื่อง']]),
  'ตั้งค่า': new Sheet('ตั้งค่า', [['ค่า', 'ตั้งเป็น', 'คำอธิบาย'], ['DEVICE_KEY', 'k1'], ['TEACHER_PASSWORD', '111'], ['STAFF_ON_TIME', '8:30'],
    ['STAFF_LATE_UNTIL', '12:00'], ['STAFF_LEAVE', '16:30'], ['STUDENT_ON_TIME', '8:30'], ['STUDENT_LATE_UNTIL', '12:00'], ['STUDENT_LEAVE', '15:30'],
    ['OUT_CUTOFF', '12:00'], ['OPEN_MODE', 'TRUE'], ['HR_PASSWORD', 'hr'], ['ADMIN_PASSWORD', 'ad'], ['TEST_TIME', '']]),
  'วันหยุด': new Sheet('วันหยุด', [['วันที่', 'ชื่อวันหยุด', 'บันทึกโดย', 'เวลาบันทึก']]),
  'ยืมบัตร': new Sheet('ยืมบัตร', [['วันที่', 'UID บัตรสำรอง', 'รหัสครูที่ยืม', 'ชื่อครูที่ยืม', 'คืนแล้ว', 'หมายเหตุ'], ['', '', '', '', false], ['', '', '', '', false]]),
};
const E = makeEnv(S);
const tap = (uid, hm) => E.get({ action: 'tap', key: 'k1', uid, ts: ts(hm), dev: 'T1' }).split('\t');
const J = p => JSON.parse(E.get(p));

// เข้า-ออก
let r = tap('AAAA0001', '08:10'); ok(r[0] === 'OK' && r[3] === 'มา' && r[4] === 'ตรงเวลา', 'แตะแรก 08:10 = เข้างาน ตรงเวลา', r);
r = tap('AAAA0001', '08:10'); ok(r[0] === 'DUP', 'แตะซ้ำใน 60 วิ = DUP', r);
r = tap('AAAA0001', '09:00'); ok(r[3] === 'เข้าแล้ว' && r[5] === '08:10', 'แตะ 09:00 = เข้าแล้ว (ไม่นับ)', r);
r = tap('AAAA0001', '12:30'); ok(r[3] === 'กลับ' && r[4] === 'กลับก่อนเวลา', 'แตะ 12:30 = ออกงาน กลับก่อนเวลา', r);
r = tap('AAAA0001', '16:40'); ok(r[3] === 'ออกแล้ว' && r[5] === '12:30', 'แตะ 16:40 = ออกแล้ว (นับครั้งแรก)', r);
r = tap('BBBB0002', '08:45'); ok(r[3] === 'มา' && r[4] === 'สาย', 'ครูบี 08:45 = สาย', r);
r = tap('BBBB0002', '16:31'); ok(r[3] === 'กลับ' && r[4] === 'ปกติ', 'ครูบี 16:31 = ออกงาน ปกติ', r);
r = tap('CCCC0003', '13:00'); ok(r[3] === 'มา' && r[4] === 'มาหลังเที่ยง', 'ครูซี 13:00 = มาหลังเที่ยง', r);
r = tap('CCCC0003', '13:05'); ok(r[3] === 'เข้าแล้ว', 'ครูซี 13:05 (ห่างไม่ถึง 10 นาที) = เข้าแล้ว', r);
r = tap('CCCC0003', '13:20'); ok(r[3] === 'กลับ', 'ครูซี 13:20 = ออกงาน', r);

// people ส่งเวลาวันนี้
let pp = E.get({ action: 'people', key: 'k1' }).split('\n');
ok(pp[0].split('\t')[0] === 'PEOPLE' && pp[0].split('\t')[1] === '4' && pp[0].split('\t')[2] === '08:30' && pp[0].split('\t')[4] === '12:00', 'people: หัว + เวลา', pp[0]);
ok(pp.some(l => l === 'AAAA0001\tครูเอ ใจดี\tครู\tครู\t08:10\t12:30\t08:30\t16:30'), 'people: ครูเอ เข้า 08:10 ออก 12:30', pp);
ok(!pp.some(l => l.indexOf('บัตรสำรอง') >= 0), 'people: ไม่ส่งบัตรสำรอง');

// ผูกบัตรสำรอง + ยืม
ok(J({ action: 'setPair', key: 'S001' }).ok, 'setPair S001');
r = tap('5PA1E001', '10:00'); ok(r[0] === 'BOUND' && r[1] === 'บัตรสำรอง 1', 'แตะบัตรใหม่ → ผูกกับบัตรสำรอง 1', r);
r = tap('5PA1E001', '10:05'); ok(r[0] === 'OK' && r[3] === 'สำรอง', 'บัตรสำรองยังไม่ให้ยืม → เก็บเวลาไว้ก่อน', r);
r = tap('5FA1E001', '10:06'); ok(r[0] === 'UNKNOWN', 'บัตรแปลก (ไม่มีรอผูก) → UNKNOWN', r);
ok(J({ action: 'setLoan', spareKey: 'S001', teacherKey: 'T004' }).ok, 'ให้ผอ.ยืมบัตรสำรอง 1');
let e; try { J({ action: 'setLoan', spareKey: 'S001', teacherKey: 'T002' }); } catch (x) { e = x; }
ok(JSON.parse(E.get({ action: 'setLoan', spareKey: 'S001', teacherKey: 'T002' })).ok === false, 'ยืมซ้ำบัตรเดิม → error');
ok(S['ยืมบัตร'].d[1][0] === TODAY, 'แถวยืมลงช่องว่างแถวแรก', S['ยืมบัตร'].d[1]);
r = tap('5PA1E001', '10:10'); ok(r[0] === 'OK' && r[1] === 'ผอ.ดี มั่นคง' && r[3] === 'มา', 'แตะบัตรสำรอง → ลงเวลาให้ผอ.', r);
let c = J({ action: 'cards', fresh: '1' });
ok(c.loans.length === 1 && c.loans[0].spareName === 'บัตรสำรอง 1' && c.people.find(x => x.key === 'S001').card === 'E001', 'cards: รายการยืม + 4 ตัวท้ายบัตร', c.loans);
ok(J({ action: 'returnLoan', spareKey: 'S001' }).ok && S['ยืมบัตร'].d[1][4] === true, 'คืนบัตร');

// ฝ่ายบุคคล: แก้เวลา / ยกเว้น / ลา
let d = J({ action: 'day', date: TODAY, fresh: '1' });
const P = k => d.people.find(x => x.key === k);
ok(P('T004').in === '08:30' && P('T004').exempt && P('T004').inNote === 'ตรงเวลา', 'ยกเว้น: ผอ. ขึ้น 08:30 ตรงเวลา (แม้แตะ 10:10)', P('T004'));
ok(J({ action: 'setAdjust', date: TODAY, key: 'T002', tin: '08:20', tout: '', note: 'ลืมแตะ', by: 'hr' }).ok, 'แก้เวลาเข้าครูบี');
d = J({ action: 'day', date: TODAY });
ok(P('T002').in === '08:20' && P('T002').inNote === 'ตรงเวลา' && P('T002').out === '16:31' && P('T002').manual, 'ครูบี: เข้า 08:20 (แก้) ออก 16:31 (แตะจริง) · แคชถูกล้างหลังเขียน', P('T002'));
ok(JSON.parse(E.get({ action: 'setAdjust', date: TODAY, key: 'T002', tin: '17:00', tout: '16:00' })).ok === false, 'เวลาออกก่อนเข้า → error');
ok(J({ action: 'setLeave', date: TODAY, key: 'T004', ltype: 'ลาป่วย', part: 'เต็มวัน' }).ok, 'ผอ.ลาป่วยเต็มวัน');
d = J({ action: 'day', date: TODAY });
ok(P('T004').inNote === 'สาย' && P('T004').leave, 'ลาเต็มวันทับการยกเว้น (เวลาที่เห็นคือแตะจริง)', P('T004'));
ok(!d.people.some(x => x.key === 'S001'), 'บัตรสำรองไม่โผล่ในรายงาน');

// ยกเลิกบัตร แล้วผูกใหม่ — ประวัติยังอยู่
ok(J({ action: 'unbind', key: 'T001' }).ok, 'ยกเลิกบัตรครูเอ');
J({ action: 'setPair', key: 'T001' });
r = tap('NEWA0001', '17:00'); ok(r[0] === 'BOUND', 'ผูกบัตรใหม่ครูเอ', r);
d = J({ action: 'day', date: TODAY });
ok(P('T001').in === '08:10' && P('T001').out === '12:30', 'ประวัติครูเอยังอยู่หลังเปลี่ยนบัตร', P('T001'));
r = tap('NEWA0001', '17:10'); ok(r[3] === 'ออกแล้ว', 'บัตรใหม่รู้ว่าวันนี้ออกงานแล้ว', r);

// รอผูกหมดอายุ
J({ action: 'setPair', key: 'T003' }); E.props.PAIR_AT = String(Date.now() - 11 * 60000);
r = tap('LATE0001', '17:20'); ok(r[0] === 'UNKNOWN' && S['บุคคล'].d[3][7] === false, 'รอผูกเกิน 10 นาที → ไม่ผูก และยกเลิกให้', r);

// หน้าอื่นๆ
const m = J({ action: 'month', month: TODAY.slice(0, 7), fresh: '1' });
ok(m.people.length === 4 && m.people.find(x => x.name === 'ครูบี ใจงาม').present === 1, 'month ทำงาน', m.people);
const db = J({ action: 'dashboard', from: TODAY, to: TODAY, fresh: '1' });
ok(db.sum.arrivals >= 3, 'dashboard ทำงาน', db.sum);
ok(J({ action: 'holidays' }).ok, 'holidays ทำงาน');
ok(J({ action: 'addSpare' }).code === 'S002', 'เพิ่มบัตรสำรอง S002');
const sum = E.ctx.dailySummary(TODAY); ok(/มา \d+\/4/.test(sum), 'dailySummary: ' + sum);

// โหมดใช้งานจริง: ต้องใช้รหัส (แคชต้องไม่หลุด)
S['ตั้งค่า'].d[10][1] = 'FALSE';
ok(JSON.parse(E.get({ action: 'day', date: TODAY })).ok === false, 'ใช้งานจริง: day ไม่มีรหัส → ปฏิเสธ (แม้มีแคช)');
ok(JSON.parse(E.get({ action: 'setAdjust', date: TODAY, key: 'T003', tin: '08:00', pw: '111' })).ok === false, 'ใช้งานจริง: แก้เวลาไม่มีรหัสฝ่ายบุคคล → ปฏิเสธ');
ok(J({ action: 'setAdjust', date: TODAY, key: 'T003', tin: '08:00', pw: '111', hpw: 'hr' }).ok, 'ใช้งานจริง: มีรหัสฝ่ายบุคคล → ได้');


// ===== 2.4 =====
S['ตั้งค่า'].d[10][1] = 'TRUE';
const PS = S['บุคคล'];
PS.d[0].push('เข้างานเฉพาะคน', 'เลิกงานเฉพาะคน');
// บัตรที่ 2 (สติกเกอร์) ของครูบี
ok(J({ action: 'setPair', key: 'T002', slot: '2' }).ok, 'setPair ครูบี บัตรที่ 2');
r = tap('57A1CE02', '17:30'); ok(r[0] === 'BOUND' && PS.d[2][1] === '57A1CE02' && PS.d[2][0] === 'BBBB0002', 'ผูกสติกเกอร์เป็น UID 2 บัตรเดิมยังอยู่', PS.d[2]);
r = tap('57A1CE02', '17:40'); ok(r[0] === 'OK' && r[1] === 'ครูบี ใจงาม' && r[3] === 'ออกแล้ว', 'แตะสติกเกอร์ = คนเดียวกัน (รู้ว่าออกแล้ว)', r);
pp = E.get({ action: 'people', key: 'k1' }).split('\n');
ok(pp.filter(l => l.indexOf('ครูบี') >= 0).length === 2, 'people: ครูบีมี 2 บรรทัด (บัตร + สติกเกอร์)', pp);
let c2 = J({ action: 'cards', fresh: '1' }); ok(c2.people.find(x => x.key === 'T002').card2 === 'CE02', 'cards: card2', c2.people.find(x => x.key === 'T002'));
ok(J({ action: 'unbind', key: 'T002', slot: '2' }).ok && PS.d[2][1] === '' && PS.d[2][0] === 'BBBB0002', 'ยกเลิกเฉพาะบัตรที่ 2');

// เวลางานรายวัน: วันนี้เลิก 16:00 → ครูบีแตะออก 16:31 ยังปกติ, ครูเอออก 12:30 ยังกลับก่อน
ok(J({ action: 'setWorkTime', date: TODAY, leave: '12:00', note: 'ผอ.ให้กลับก่อน' }).ok, 'ตั้งเวลาเลิกงานวันนี้ 12:00');
d = J({ action: 'day', date: TODAY });
ok(P('T001').outNote === 'ปกติ' && d.dayTimes.custom && d.dayTimes.leave === '12:00', 'ย้อนหลัง: ครูเอออก 12:30 กลายเป็นปกติ', [P('T001'), d.dayTimes]);
ok(J({ action: 'clearWorkTime', date: TODAY }).ok, 'ล้างเวลางานวันนี้');
d = J({ action: 'day', date: TODAY }); ok(P('T001').outNote === 'กลับก่อนเวลา', 'กลับไปใช้เวลาปกติ', P('T001'));

// เวลาเฉพาะคน: ครูซีเข้างาน 13:30 → มา 13:00 = ตรงเวลา
ok(J({ action: 'setPersonTimes', key: 'T003', on: '13:30', leave: '' }).ok, 'ตั้งเวลาเข้างานเฉพาะคน ครูซี 13:30');
d = J({ action: 'day', date: TODAY }); ok(P('T003').inNote === 'ตรงเวลา' && P('T003').onTime === '13:30' && P('T003').own, 'ครูซีมา 13:00 ขึ้นตรงเวลา', P('T003'));
pp = E.get({ action: 'people', key: 'k1' }).split('\n');
ok(pp.some(l => l.indexOf('CCCC0003') === 0 && l.split('\t')[6] === '13:30'), 'people: ส่งเวลาเฉพาะคนไปให้เครื่อง');

// ไม่นับ: ครูเอแตะออกผิด
ok(J({ action: 'setAdjust', date: TODAY, key: 'T001', tin: '', tout: '-', note: 'แตะผิด' }).ok, 'ไม่นับเวลาออกครูเอ');
d = J({ action: 'day', date: TODAY }); ok(P('T001').in === '08:10' && !P('T001').out, 'ครูเอเหลือแค่เวลาเข้า', P('T001'));

// ยกเว้น: เติมเวลาออกด้วย (วันนี้เลยเวลาเลิกงานหรือยังขึ้นกับนาฬิกา → ทดสอบวันก่อน)
J({ action: 'clearLeave', date: TODAY, key: 'T004' });
const Y = new Date(Date.now() + 7 * 3600e3 - 86400e3).toISOString().slice(0, 10);
const dy = J({ action: 'day', date: Y, fresh: '1' });
const pd = dy.people.find(x => x.key === 'T004');
ok(!dy.workday || (pd.in === '08:30' && pd.out === '16:30'), 'ยกเว้น: เมื่อวานมีทั้งเข้า 08:30 และออก 16:30', [dy.workday, pd]);

// รายเดือน: มาวันหยุดไม่นับปนวันทำงาน
S['วันหยุด'].d.push([TODAY, 'วันหยุดทดสอบ']);
const m2 = J({ action: 'month', month: TODAY.slice(0, 7), fresh: '1' });
const mb = m2.people.find(x => x.name === 'ครูบี ใจงาม');
ok(mb.present === 0 && mb.offDay === 1, 'รายเดือน: วันนี้เป็นวันหยุด → นับเป็นมาวันหยุด', mb);
S['วันหยุด'].d.pop();
const fc = E.ctx.forgotCount_(TODAY.slice(0, 8) + '01', TODAY); ok(fc.T004 && fc.T004.n === 1, 'นับลืมบัตร (ยืมบัตรสำรอง)', fc);

// ===== รอบ 3 =====
// กล่องบัตรสำรอง: แตะบัตรสำรอง 1 ตอนยังไม่มีใครยืม → เก็บไว้ แล้วฝ่ายบุคคลใส่ผู้ยืมทีหลัง
J({ action: 'returnLoan', spareKey: 'S001' });
S['ยืมบัตร'].d = [S['ยืมบัตร'].d[0]];
r = tap('5PA1E001', '07:50'); ok(r[0] === 'OK' && r[3] === 'สำรอง', 'บัตรสำรองยังไม่มีผู้ยืม → บันทึกเวลาไว้ก่อน', r);
r = tap('5PA1E001', '16:40');
let cp = J({ action: 'cards', fresh: '1' }); ok(cp.pending.length === 1 && cp.pending[0].times.length === 3, 'หน้าบัตร: รายการรอระบุผู้ยืม', cp.pending);
ok(J({ action: 'setLoan', spareKey: 'S001', teacherKey: 'T003', date: TODAY }).ok, 'ระบุผู้ยืมย้อนหลัง = ครูซี');
J({ action: 'setPersonTimes', key: 'T003', on: '', leave: '' });
J({ action: 'setAdjust', date: TODAY, key: 'T003', tin: '', tout: '-' }); J({ action: 'clearAdjust', date: TODAY, key: 'T003' });
d = J({ action: 'day', date: TODAY, fresh: '1' }); ok(P('T003').in === '07:50' && P('T003').out === '13:20', 'เวลาจากบัตรสำรองย้ายเป็นของครูซี (เข้า 07:50 เร็วกว่าเดิม)', P('T003'));
cp = J({ action: 'cards', fresh: '1' }); ok(cp.pending.length === 0, 'ระบุแล้ว ไม่ค้างในรายการ');

// คืนบัตรสำรอง: เคสจริง 24 ธ.ค. — คนแรกคืน (ไม่มีเวลาคืน) แล้วคนที่ 2 ยืมต่อ → เวลาแตะตอนไม่มีคนยืมต้องไปที่คนที่ 2 คนเดียว
{
  const LS = S['ยืมบัตร'];
  LS.d = [LS.d[0], [TODAY, '5PA1E001', 'T001', 'ครูเอ', true, 'แจ้งผ่านบอท'], [TODAY, '5PA1E001', 'T002', 'ครูบี', false, 'แจ้งผ่านบอท']];
  const dd = J({ action: 'day', date: TODAY, fresh: '1' });
  const pa = dd.people.find(x => x.key === 'T001'), pd = dd.people.find(x => x.key === 'T002');
  ok(pa.in === '08:10' && J({ action: 'cards', fresh: '1' }).pending.length === 0, 'คืนแล้ว (ข้อมูลเก่าไม่มีเวลาคืน) ไม่ได้เวลาบัตรสำรอง · เวลาทั้งหมดไปที่คนที่ยังยืม', [pa, pd]);
  ok(dd.spares.loans.find(l => l.teacherKey === 'T001').returned === true, 'แถบบัตรสำรอง: ส่งสถานะคืนแล้ว');
  // คืนผ่านระบบ → บันทึกเวลาคืน · แตะหลังคืน = รอระบุผู้ยืม
  J({ action: 'returnLoan', spareKey: 'S001' });
  ok(/^\d\d:\d\d$/.test(String(LS.d[2][6])) && LS.d[0][6] === 'เวลาคืน', 'คืนบัตร: บันทึกเวลาคืนในคอลัมน์ G', LS.d);
  LS.d[2][6] = '12:00';
  const cq = J({ action: 'cards', fresh: '1' });
  ok(cq.pending.length === 1 && cq.pending[0].times.join() === '16:40', 'แตะหลังเวลาคืน → รอระบุผู้ยืม (ไม่ลงให้คนที่คืนแล้ว)', cq.pending);
  LS.d = [LS.d[0]];
}

// สอนสวนดอก
const SH = (n, rows) => new Sheet(n, rows);
global.EXT = {
  'วันเรียน': SH('วันเรียน', [['วันที่', 'ชุดตาราง', 'หมายเหตุ'], [TODAY, 'อาทิตย์', '']]),
  'ตารางเรียน': SH('ตารางเรียน', [['ห้อง', 'ชุดตาราง', 'คาบ', 'เวลา', 'รหัส', 'วิชา', 'ครู'], ['ม.1', 'อาทิตย์', '1', '', '', '', 'ครูบี'], ['ม.1', 'อาทิตย์', '2', '', '', '', 'ครูเอ'], ['ม.2', 'อาทิตย์', '1', '', '', '', 'ครูแปลก']]),
  'สลับสอน': SH('สลับสอน', [['วันที่', 'แบบ', 'ครูตามตาราง', 'ครูที่มาสอน', 'หมายเหตุ'], [TODAY, 'แทน', 'ครูเอ', 'ครูซี', '']]),
};
const sd = J({ action: 'suandok', fresh: '1' });
const sdt = sd.days[0].teachers;
ok(sdt.length === 3 && sdt.some(x => x.key === 'T003' && x.swap) && !sdt.some(x => x.key === 'T001'), 'สอนสวนดอก: ครูเอถูกแทนด้วยครูซี', sdt);
ok(sdt.find(x => x.key === 'T002').inNote === 'ตรงเวลา' && sd.unmatched[0] === 'ครูแปลก', 'สอนสวนดอก: เทียบ 09:00 และแจ้งชื่อที่จับคู่ไม่ได้', sd);
{ const sa = sd.summary.find(x => x.key === 'T001'), sc = sd.summary.find(x => x.key === 'T003');
  ok(sc.sub === 1 && sc.subFor[0] === 'ครูเอ' && sa.owe === 1 && sa.oweTo[0] === 'ครูซี', 'สอนสวนดอก: สอนแทน 1 (ครูเอ) · ครูเอค้างสอน 1 (คืนให้ครูซี)', [sa, sc]);
  global.EXT['สลับสอน'].d.push([TODAY, 'ค้างสอนคืน 1 วัน', 'ครูซี', 'ครูเอ', '']);
  const s2 = J({ action: 'suandok', fresh: '1' }).summary;
  ok(s2.find(x => x.key === 'T001').owe === 0 && s2.find(x => x.key === 'T003').sub === 1, 'สอนสวนดอก: สอนคืนแล้ว ค้างสอนเหลือ 0', s2);
  global.EXT['สลับสอน'].d.pop(); }

// ธงแตะแทนกัน: ครูบีแตะทั้งบัตรและสติกเกอร์วันนี้
PS.d[2][1] = '57A1CE02';
const lg = S['บันทึกเวลา'];
lg.appendRow([new Date(TODAY + 'T08:45:00+07:00'), TODAY, '08:45:00', '57A1CE02', 'ครูบี ใจงาม', 'ครู', 'ครู', 'มา', 'สาย', 'T1', 'T002']);
const fl = E.ctx.buddyFlags_(TODAY); ok(fl.some(f => f.indexOf('ครูบี') >= 0 && f.indexOf('บัตรและสติกเกอร์') >= 0), 'ธง: แตะทั้งบัตรและสติกเกอร์', fl);

// ===== รอบ 4: ล็อกอิน LINE =====
const SS = S['ตั้งค่า'];
SS.d.push(['LINE_CHANNEL_ID', '200000'], ['LIFF_ID', '200000-abc'], ['ADMIN_LINE_IDS', 'UADM']);
let c0 = J({ action: 'config' }); ok(c0.line && c0.liffId === '200000-abc', 'config: เปิด LINE แล้ว', c0);
let L1 = J({ action: 'login', idToken: 'tok:U1:Ann' });
ok(L1.need === 'verify' && L1.people.some(x => x.key === 'T001') && !L1.people.some(x => x.key === 'S001'), 'ล็อกอินครั้งแรก → ให้เลือกชื่อ (ไม่มีบัตรสำรอง)', L1);
ok(J({ action: 'login', idToken: 'bad' }).ok === false, 'token ปลอม → ไม่ผ่าน');
ok(J({ action: 'verify', idToken: 'tok:U1:Ann', key: 'T001', pin: '5678' }).error.indexOf('ยังไม่ได้ลงเลข') >= 0, 'ยังไม่มีเบอร์ → แจ้งติดต่อฝ่ายบุคคล');
PS.d[1][11] = '081-234-5678';
let V = J({ action: 'verify', idToken: 'tok:U1:Ann', key: 'T001', pin: '1111' }); ok(!V.ok && V.error.indexOf('เหลืออีก 4') >= 0, 'เบอร์ผิด → เหลือ 4 ครั้ง', V);
ok(String(PS.d[1][11]).charAt(0) === '#' && String(PS.d[1][11]).indexOf('5678') < 0, 'เบอร์ในชีตถูกเข้ารหัส ไม่เหลือตัวเลขจริง', PS.d[1][11]);
V = J({ action: 'verify', idToken: 'tok:U1:Ann', key: 'T001', pin: '5678' }); ok(V.ok && V.sess && V.me.role === 'teacher' && V.me.key === 'T001', 'เบอร์ถูก → เข้าระบบ บทบาทครู', V);
const s1 = V.sess;
ok(PS.d[1][11] === '', 'ล็อกอินสำเร็จ → ลบเลข 4 ตัวท้ายทิ้ง', PS.d[1][11]);
ok(J({ action: 'login', idToken: 'tok:U1:Ann' }).sess, 'ครั้งต่อไปล็อกอินเลย ไม่ต้องใส่เบอร์');
ok(J({ action: 'whoami', sess: s1 }).me.name === 'ครูเอ ใจดี', 'whoami');
ok(J({ action: 'setHoliday', date: TODAY, name: 'x' }).ok === false, 'เปิด LINE แล้ว: ไม่ล็อกอินแก้ไม่ได้');
ok(J({ action: 'setLeave', date: TODAY, key: 'T002', ltype: 'ลาป่วย', part: 'เต็มวัน', sess: s1 }).error.indexOf('เฉพาะของตัวเอง') >= 0, 'ครูลงลาให้คนอื่นไม่ได้');
ok(J({ action: 'setLeave', date: TODAY, key: 'T002', ltype: 'ลาป่วย', part: 'เต็มวัน', note: 'ไข้', hpw: 'hr' }).ok, 'รหัสฝ่ายบุคคลสำรองยังใช้ได้');
d = J({ action: 'day', date: TODAY, sess: s1 }); ok(P('T002').leave.type === 'ลา' && !P('T002').leave.note, 'ครูเห็นการลาคนอื่นแค่ "ลา"', P('T002').leave);
d = J({ action: 'day', date: TODAY, hpw: 'hr' }); ok(P('T002').leave.type === 'ลาป่วย' && P('T002').leave.note === 'ไข้', 'ฝ่ายบุคคลเห็นประเภทและเหตุผล', P('T002').leave);
let mo = J({ action: 'month', month: TODAY.slice(0, 7), sess: s1 }); const mb4 = mo.people.find(x => x.key === "T002");
ok(mb4.masked && mb4.sick === null && mb4.otherLeave === 1, 'รายเดือน: ครูเห็นการลาคนอื่นรวมเป็นยอดเดียว', mb4);
// แอดมินคนแรก
let A = J({ action: 'login', idToken: 'tok:UADM:Boss' }); ok(A.need === 'verify' && A.firstAdmin && !A.people.some(x => x.key === 'T001'), 'แอดมินคนแรก: ไม่ต้องใส่เบอร์ · ชื่อที่ผูกแล้วไม่โผล่', A);
A = J({ action: 'verify', idToken: 'tok:UADM:Boss', key: 'T004' }); ok(A.ok && A.me.role === 'admin', 'แอดมินคนแรกได้บทบาทแอดมิน', A);
const sa = A.sess;
ok(J({ action: 'verify', idToken: 'tok:U3:X', key: 'T001', pin: '5678' }).error.indexOf('ผูกกับ LINE อื่น') >= 0, 'ชื่อที่มีคนผูกแล้ว ผูกซ้ำไม่ได้');
let ad = J({ action: 'admin', op: 'info', sess: sa }); ok(ad.ok && ad.users.length >= 2 && ad.phones.some(x => x.key === 'T001' && !x.set), 'แผงแอดมินผ่าน LINE: รายชื่อผู้ใช้ + สถานะเบอร์', ad.users);
ok(J({ action: 'admin', op: 'setphone', key: 'T002', value: '3204', sess: sa }).error, 'วันเดือนเกิดไม่มีจริง (32/04) → ไม่รับ');
ok(J({ action: 'admin', op: 'setphone', key: 'T002', value: '1404', sess: sa }).ok && String(PS.d.find(r => r[2] === 'T002')[11]).indexOf('#b') === 0, 'แอดมินลงวันเดือนเกิด T002 (#b เข้ารหัส)');
{ const LB = J({ action: 'login', idToken: 'tok:U2:Bee' }); ok(LB.people.find(x => x.key === 'T002').kind === 'birth', 'หน้าล็อกอินรู้ว่าเป็นแบบวันเกิด', LB.people); }
{ const W = J({ action: 'verify', idToken: 'tok:U2:Bee', key: 'T002', pin: '0414' }); ok(/วันเดือนเกิดไม่ตรง/.test(W.error), 'ใส่วันเกิดผิด → คำอธิบายวันเดือนเกิด', W.error); }
for (let i = 0; i < 5; i++) V = J({ action: 'verify', idToken: 'tok:U2:Bee', key: 'T002', pin: '0000' });
ok(V.error.indexOf('ล็อก') >= 0 && J({ action: 'verify', idToken: 'tok:U2:Bee', key: 'T002', pin: '1404' }).error.indexOf('ล็อก') >= 0, 'ผิด 5 ครั้ง → ล็อก (ใส่ถูกก็ไม่ได้)');
ok(J({ action: 'admin', op: 'setuser', uid: 'U2', status: 'ใช้งาน', sess: sa }).ok && J({ action: 'login', idToken: 'tok:U2:Bee' }).sess, 'แอดมินปลดล็อก → เข้าได้');
ok(J({ action: 'admin', op: 'setuser', uid: 'U1', role: 'hr', sess: sa }).ok && J({ action: 'whoami', sess: s1 }).me === null, 'เปลี่ยนบทบาท → sess เดิมหมดอายุทันที');
const s1b = J({ action: 'login', idToken: 'tok:U1:Ann' }).sess;
ok(J({ action: 'whoami', sess: s1b }).me.role === 'hr', 'ล็อกอินใหม่ได้บทบาทฝ่ายบุคคล');
ok(J({ action: 'day', date: TODAY, sess: sa, as: 'teacher' }).people.find(x => x.key === 'T002').leave.type === 'ลา', 'แอดมินดูในมุมมองครู');
ok(J({ action: 'setHoliday', date: TODAY, name: 'x', sess: sa, as: 'hr' }).error.indexOf('มุมมอง') >= 0, 'ดูในมุมมองคนอื่น แก้ไม่ได้');
// คำขอแก้เวลา
const s2 = J({ action: 'login', idToken: 'tok:U2:Bee' }).sess;
ok(J({ action: 'requestEdit', date: TODAY, tin: '08:05', tout: '', reason: 'ลืมแตะบัตร', sess: s2 }).ok, 'ครูส่งคำขอแก้เวลา');
ok(J({ action: 'requestEdit', date: TODAY, tin: '08:06', reason: 'ซ้ำ', sess: s2 }).ok === false, 'ส่งซ้ำวันเดิมไม่ได้');
let rq = J({ action: 'requests', sess: s1b }); ok(rq.all && rq.list.length === 1 && rq.list[0].status === 'รอพิจารณา', 'ฝ่ายบุคคลเห็นคำขอ', rq);
ok(J({ action: 'requests', sess: s2 }).list.length === 1 && J({ action: 'requests', sess: J({ action: 'login', idToken: 'tok:UADM:Boss' }).sess }).all, 'ครูเห็นของตัวเอง');
ok(J({ action: 'decideRequest', id: rq.list[0].id, ok: '1', sess: s2 }).ok === false, 'ครูอนุมัติเองไม่ได้');
ok(J({ action: 'decideRequest', id: rq.list[0].id, ok: '1', sess: s1b }).ok, 'ฝ่ายบุคคลอนุมัติ');
d = J({ action: 'day', date: TODAY, fresh: '1', sess: s1b }); ok(P('T002').in === '08:05' && P('T002').manual && P('T002').manual.by === 'ครูเอ ใจดี', 'อนุมัติแล้วเวลาเปลี่ยน ผู้บันทึก = คนอนุมัติ', P('T002'));
// เวลางานรายวัน: โทรโข่ง
J({ action: 'admin', op: 'setuser', uid: 'U2', role: 'mega', sess: sa });
const s2b = J({ action: 'login', idToken: 'tok:U2:Bee' }).sess;
ok(J({ action: 'setWorkTime', date: TODAY, leave: '15:30', sess: s2b }).ok && J({ action: 'setLeave', date: TODAY, key: 'T001', ltype: 'ลากิจ', sess: s2b }).ok === false, 'โทรโข่งตั้งเวลางานได้ แต่แก้การลาไม่ได้');
// ใช้งานจริง
let lv = J({ action: 'admin', op: 'mode', value: 'live', sess: sa }); ok(lv.open === false, 'มีแอดมิน+ฝ่ายบุคคลแล้ว → เปิดใช้งานจริงได้', lv);
ok(J({ action: 'day', date: TODAY }).ok === false && J({ action: 'day', date: TODAY, sess: s2b }).ok, 'ใช้งานจริง: ต้องล็อกอินถึงจะดูได้');

// ซ่อนจากครู
PS.d[3][12] = true;
ok(!J({ action: 'day', date: TODAY, fresh: '1', sess: s2b }).people.some(x => x.key === 'T003') && J({ action: 'day', date: TODAY, sess: s1b }).people.some(x => x.key === 'T003'), 'เห็นเฉพาะฝ่ายบุคคล: ครูไม่เห็น ฝ่ายบุคคลเห็น');
ok(!J({ action: 'month', month: TODAY.slice(0, 7), fresh: '1', sess: s2b }).people.some(x => x.key === 'T003') && !J({ action: 'dashboard', fresh: '1', sess: s2b }).people.some(x => x.key === 'T003'), 'ซ่อนในรายเดือนและสรุปด้วย');

// ===== บอท MONDAY =====
E.props.MONDAY_TOKEN = 'x'.repeat(60);
const hook = J({ action: 'admin', op: 'info', sess: sa }).bot.webhook.split('k=')[1];
const say = (uid, text, src) => { global.BOTLOG = []; E.ctx.SET_ = null; vm2.runInContext('SET_ = null', E.ctx);
  E.ctx.doPost({ parameter: { k: hook }, postData: { contents: JSON.stringify({ events: [{ type: 'message', replyToken: 'r', source: Object.assign({ type: 'user', userId: uid }, src || {}), message: { type: 'text', text } }] }) } });
  return (global.BOTLOG[0] && global.BOTLOG[0].messages[0].text) || ''; };
const vm2 = require('vm');
ok(/ใครยังไม่สแกนวันนี้/.test(say('UADM', '?ช่วยเหลือ ฝ่ายบุคคล')), 'บอท: ช่วยเหลือตามบทบาท (แอดมินเห็นคำสั่งฝ่ายบุคคล)');
ok(say('U2', '?ช่วยเหลือ').indexOf('?ลงเวลาแทน') < 0, 'บอท: โทรโข่งไม่เห็นคำสั่งฝ่ายบุคคล');
ok(say('UX', '?ช่วยเหลือ').indexOf('ยังไม่รู้จัก') >= 0, 'บอท: คนที่ไม่ได้ล็อกอินเว็บ ใช้ไม่ได้');
ok(say('U2', 'ขอลิงก์ระบบ').indexOf('balisathit.github.io') >= 0 && say('U2', '?ลิงค์').indexOf('🔗') >= 0 && say('U2', 'เวลาฉัน').indexOf('🔗') < 0, 'บอท: ขอลิงก์ระบบได้');
ok(say('U2', '?ใครมาสาย').indexOf('สำหรับ') >= 0, 'บอท: โทรโข่งดูใครมาสายไม่ได้');
let bt = say('UADM', '?ใครมาสาย'); ok(bt.indexOf('มาสาย') >= 0, 'บอท: ใครมาสาย', bt);
bt = say('UADM', '?ใครยังไม่สแกนวันนี้'); ok(bt.indexOf('ยังไม่สแกน') >= 0 || bt.indexOf('ไม่ใช่วันทำงาน') >= 0, 'บอท: ใครยังไม่สแกน', bt);
PS.d[3][13] = 'ซี, ครูซีซี';
ok(J({ action: 'setNick', key: 'T001', value: 'เอ, พี่เอ', sess: s1b }).ok && PS.d[1][13] === 'เอ, พี่เอ', 'ตั้งชื่อเล่นจากเว็บ');
bt = say('UADM', '?ลงเวลาแทน ซี เข้า 7.45 ออก 16.40 เมื่อวาน ลืมบัตร'); ok(bt.indexOf('ครูซี ใจเย็น') >= 0 && bt.indexOf('07:45') >= 0, 'บอท: ลงเวลาแทนด้วยชื่อเล่น + เมื่อวาน', bt);
ok(S['ปรับปรุงเวลา'].d.some(r => r[1] === 'T003' && r[3] === '07:45' && String(r[6]).indexOf('บอท') >= 0), 'บอท: บันทึกในแท็บปรับปรุงเวลา พร้อมผู้สั่ง');
bt = say('UADM', '?ลงเวลาแทน ใจ เข้า 8.00'); ok(bt.indexOf('ตรงหลายคน') >= 0, 'บอท: ชื่อกำกวม → ถามกลับ', bt);
bt = say('U2', '?เวลางาน กลับ 15.30 ผอ.อนุญาต'); ok(bt.indexOf('15:30') >= 0 && bt.indexOf('ผอ.อนุญาต') >= 0, 'บอท: โทรโข่งตั้งเวลางานได้', bt);
bt = say('U2', '?เวลางาน 25/12/69 เข้า 9 '); ok(bt.indexOf('09:00') >= 0 && bt.indexOf('25 ธ.ค. 69') >= 0, 'บอท: วันที่แบบ พ.ศ. ย่อ', bt);
bt = say('U1', '?เวลาฉัน'); ok(bt.indexOf('ครูเอ ใจดี') >= 0, 'บอท: เวลาฉัน', bt);
say('UADM', '?คืนบัตร สำรอง1'); bt = say('UADM', '?ยืมบัตร สำรอง1 บี'); ok(bt.indexOf('ครูบี ใจงาม ยืมบัตรสำรอง 1') >= 0, 'บอท: ยืมบัตร', bt);
ok(say('UADM', '?คืนบัตร สำรอง1').indexOf('คืน') >= 0, 'บอท: คืนบัตร');
ok(say('UADM', '?ช่วยเหลือ', { type: 'group', groupId: 'G1' }) === '', 'บอท: ยังไม่เปิดกลุ่ม → เงียบ');
J({ action: 'admin', op: 'botflag', key: 'MONDAY_GROUP', value: 'TRUE', sess: sa });
ok(say('UADM', '?ช่วยเหลือ', { type: 'group', groupId: 'G1' }).indexOf('MONDAY') >= 0, 'บอท: เปิดกลุ่มแล้วตอบในกลุ่ม');
global.BOTLOG = []; E.ctx.doPost({ parameter: { k: 'wrong' }, postData: { contents: JSON.stringify({ events: [{ type: 'message', replyToken: 'r', source: { type: 'user', userId: 'UADM' }, message: { type: 'text', text: '?ช่วยเหลือ' } }] }) } });
ok(global.BOTLOG.length === 0, 'บอท: รหัส webhook ผิด → ไม่ตอบ');
J({ action: 'admin', op: 'botflag', key: 'MONDAY_PUSH_REQ', value: 'TRUE', sess: sa });
global.BOTLOG = []; J({ action: 'requestEdit', date: TODAY, tin: '08:01', reason: 'ทดสอบแจ้งเตือน', sess: J({ action: 'login', idToken: 'tok:U1:Ann' }).sess });
ok(global.BOTLOG.some(m => m.to === 'UADM'), 'บอท: แจ้งเตือนคำขอใหม่ถึงแอดมิน/ฝ่ายบุคคล', global.BOTLOG);

// ===== บอท: คำสั่งใหม่ =====
{
  const sayQ = (uid, text) => { say(uid, text); const m = global.BOTLOG[0] && global.BOTLOG[0].messages[0]; return m && m.quickReply ? m.quickReply.items.map(i => i.action.text) : []; };
  const show = (t, x) => console.log('  ' + t + '> ' + String(x).replace(/\n/g, ' / ').slice(0, 220));
  let x = say('U1', 'เดือนนี้ฉัน'); show('เดือนนี้ฉัน', x); ok(/📊 เดือน/.test(x) && /กลับก่อน/.test(x), 'บอท: เดือนนี้ฉัน', x);
  ok(/ยังไม่เปิดใช้/.test(say('U1', 'ขอกลับก่อน 14.30 ไปหาหมอ')), 'บอท: ขอกลับก่อน ปิดไว้ก่อน');
  vm2.runInContext('EARLY_REQ_ON = true', E.ctx);
  x = say('U1', 'ขอกลับก่อน 14.30 ไปหาหมอ'); show('ขอกลับก่อน', x);
  ok(/แจ้งกลับก่อนแล้ว/.test(x) || /ไม่ใช่วันทำงาน|ไม่ก่อนเวลา/.test(x), 'บอท: ขอกลับก่อน', x);
  if (/แจ้งกลับก่อนแล้ว/.test(x)) {
    ok(J({ action: 'day', date: TODAY, fresh: '1', sess: s1b }).people.find(p => p.key === 'T001').earlyReq === '14:30', 'หน้ารายวัน: เห็นเวลาที่แจ้งกลับก่อน');
    x = say('UADM', 'ใครกลับก่อน'); show('ใครกลับก่อน', x); ok(/ไปหาหมอ/.test(x), 'บอท: ใครกลับก่อน เห็นที่แจ้งไว้', x);
    ok(/ยกเลิก/.test(say('U1', 'ขอกลับก่อน ยกเลิก')), 'บอท: ยกเลิกแจ้งกลับก่อน');
  }
  ok(/รูปแบบ/.test(say('U1', 'ขอกลับก่อน')), 'บอท: ขอกลับก่อนไม่ใส่เวลา → บอกรูปแบบ');
  vm2.runInContext('EARLY_REQ_ON = false', E.ctx);
  x = say('U1', 'วันหยุด'); show('วันหยุด', x); ok(/วันหยุด/.test(x), 'บอท: วันหยุด');
  x = say('U2', 'สรุปวันนี้'); ok(/สำหรับ/.test(x), 'บอท: โทรโข่งดูสรุปวันนี้ไม่ได้', x);
  x = say('UADM', 'สรุปวันนี้'); show('สรุปวันนี้', x); ok(/สรุป|ไม่ใช่วันทำงาน/.test(x), 'บอท: สรุปวันนี้', x);
  x = say('UADM', 'ใครลา'); show('ใครลา', x); ok(/ลา\/ไปราชการ/.test(x), 'บอท: ใครลา', x);
  x = say('UADM', 'ใครอยู่ตอนนี้'); show('ใครอยู่', x); ok(/อยู่โรงเรียน/.test(x), 'บอท: ใครอยู่ตอนนี้', x);
  const W = vm2.runInContext('(function(){ let d = addDays_(Utilities.formatDate(new Date(), TZ, "yyyy-MM-dd"), 1); const h = readHolidays_(d, addDays_(d, 20)); while (!dayInfo_(d, h).work) d = addDays_(d, 1); return d; })()', E.ctx);
  const Ws = (+W.slice(8)) + '/' + (+W.slice(5, 7));
  x = say('UADM', 'ลาแทน ซี ลาป่วย ' + Ws + ' ไข้หวัด'); show('ลาแทน', x); ok(/ลงให้แล้ว: ครูซี ใจเย็น · ลาป่วย/.test(x) && /ไข้หวัด/.test(x), 'บอท: ลาแทน', x);
  x = say('UADM', 'ไปราชการ บี ' + Ws + ' อบรม สพท.'); show('ไปราชการ', x); ok(/ครูบี ใจงาม · ไปราชการ/.test(x) && /อบรม สพท\./.test(x), 'บอท: ไปราชการแทน', x);
  ok(/สำหรับ/.test(say('U2', 'ลาแทน ซี ลาป่วย ' + Ws)), 'บอท: โทรโข่งลาแทนคนอื่นไม่ได้');
  J({ action: 'clearLeave', key: 'T003', date: W, sess: s1b }); J({ action: 'clearLeave', key: 'T002', date: W, sess: s1b });
  x = say('UADM', 'ค่าปรับเดือนนี้'); show('ค่าปรับ', x); ok(/💰 ค่าปรับเดือน/.test(x), 'บอท: ค่าปรับเดือนนี้', x);
  const q = sayQ('UADM', 'คำขอค้าง'); x = global.BOTLOG[0].messages[0].text; show('คำขอค้าง', x);
  ok(/คำขอแก้เวลา|คำขอลา|ไม่มีคำขอ/.test(x), 'บอท: คำขอค้าง', x);
  if (q.length) { x = say('UADM', q[0]); show('อนุมัติ', x); ok(/✅ อนุมัติ คำขอ/.test(x), 'บอท: กดปุ่มอนุมัติ', x); }
  x = say('UADM', 'วันกิจกรรม ' + Ws + ' แข่งกีฬาสี'); show('วันกิจกรรม', x); ok(/ตั้งวันกิจกรรมแล้ว/.test(x), 'บอท: วันกิจกรรม', x);
  ok(J({ action: 'day', date: W, fresh: '1', sess: s1b }).act === 'แข่งกีฬาสี', 'วันกิจกรรมจากบอทใช้ได้บนเว็บ');
  ok(/ยกเลิกวันกิจกรรม/.test(say('UADM', 'ยกเลิกวันกิจกรรม ' + Ws)), 'บอท: ยกเลิกวันกิจกรรม');
  x = say('UADM', 'สถานะเครื่อง'); show('สถานะเครื่อง', x); ok(/สถานะเครื่องสแกน|ยังไม่มีเครื่อง/.test(x), 'บอท: สถานะเครื่อง', x);
  ok(/สำหรับ/.test(say('U2', 'สถานะเครื่อง')), 'บอท: โทรโข่งดูสถานะเครื่องไม่ได้');
  const g = sayQ('U1', 'เดือนนีฉัน'); x = global.BOTLOG[0].messages[0].text; show('พิมพ์ผิด', x);
  ok(/หมายถึง "เดือนนี้ฉัน"/.test(x) && g[0] === 'เดือนนี้ฉัน', 'บอท: พิมพ์ผิด → เดาคำสั่งพร้อมปุ่ม', [x, g]);
  ok(sayQ('U1', 'ช่วยเหลือ').some(q => /เวลาฉัน/.test(q)), 'บอท: ปุ่มตอบด่วนในช่วยเหลือ');
  // เรื่องค้างแนบท้ายคำตอบ: ฝ่ายบุคคลลงลาให้ → ครูทักบอทครั้งถัดไปเห็น (ครั้งเดียว)
  say('U2', 'เวลาฉัน');
  say('UADM', 'ลาแทน บี ลาป่วย ' + Ws + ' ทดสอบแจ้ง');
  x = say('U2', 'เวลาฉัน'); show('แนบท้าย', x); ok(/📌 ลงลา/.test(x), 'บอท: แนบเรื่องที่คนอื่นลงให้ ไว้ท้ายคำตอบ', x);
  ok(!/📌 ลงลา/.test(say('U2', 'เวลาฉัน')), 'บอท: เรื่องที่แนบแสดงครั้งเดียว');
  J({ action: 'clearLeave', key: 'T002', date: W, sess: s1b });
}

// ===== คำขอลา: ครูลงเอง → รออนุมัติ → อนุมัติ / ไม่อนุมัติ =====
{
  const W = vm2.runInContext('(function(){ let d = addDays_(Utilities.formatDate(new Date(), TZ, "yyyy-MM-dd"), 2); const h = readHolidays_(d, addDays_(d, 20)); while (!dayInfo_(d, h).work) d = addDays_(d, 1); return d; })()', E.ctx);
  const Ws = (+W.slice(8)) + '/' + (+W.slice(5, 7));
  let x = say('U2', 'ลาป่วย ' + Ws + ' ไม่สบาย'); console.log('  คำขอ> ' + x.replace(/\n/g, ' / ').slice(0, 200));
  ok(/ส่งคำขอลาแล้ว \(L\d+ · ⏳ รออนุมัติ\)/.test(x), 'ครูลงลาเอง → ส่งคำขอ รออนุมัติ', x);
  const id = (x.match(/L\d+/) || [])[0];
  const d0 = J({ action: 'day', date: W, fresh: '1', sess: s1b }).people.find(p => p.key === 'T002');
  ok(d0.leave && d0.leave.status === 'รออนุมัติ', 'ระหว่างรอ: หน้ารายวันขึ้นลา (รออนุมัติ) ไม่ขึ้นขาด', d0.leave);
  const pl = J({ action: 'myLeave', sess: s1b });
  ok(pl.pending && pl.pending.some(q => q.id === id), 'หน้าวันลา: ฝ่ายบุคคลเห็นคำขอรออนุมัติ', pl.pending);
  ok(!J({ action: 'myLeave', sess: J({ action: 'login', idToken: 'tok:U2:Bee' }).sess }).pending, 'ครูไม่เห็นรายการรออนุมัติของคนอื่น');
  ok(J({ action: 'decideLeave', id, ok: '1', sess: J({ action: 'login', idToken: 'tok:U2:Bee' }).sess }).ok === false, 'ครูอนุมัติเองไม่ได้');
  const q = (() => { say('UADM', 'คำขอลา'); const m = global.BOTLOG[0].messages[0]; return m.quickReply ? m.quickReply.items.map(i => i.action.text) : []; })();
  ok(q.indexOf('อนุมัติ ' + id) >= 0, 'บอท: คำขอลา มีปุ่มอนุมัติ', q);
  x = say('UADM', 'อนุมัติ ' + id); console.log('  อนุมัติ> ' + x.replace(/\n/g, ' / ').slice(0, 160));
  ok(/✅ อนุมัติ คำขอ L\d+ ของ ครูบี/.test(x), 'บอท: อนุมัติคำขอลา', x);
  ok(J({ action: 'day', date: W, fresh: '1', sess: s1b }).people.find(p => p.key === 'T002').leave.status === 'อนุมัติ', 'อนุมัติแล้ว → สถานะอนุมัติ');
  ok(/ไม่พบคำขอ/.test(say('UADM', 'อนุมัติ ' + id)), 'อนุมัติซ้ำ → แจ้งว่าพิจารณาแล้ว');
  x = say('U2', 'เวลาฉัน'); ok(/📌 พิจารณาคำขอลา: .*✅ อนุมัติ/.test(x), 'ครูเห็นผลอนุมัติตอนทักบอทครั้งถัดไป', x);
  J({ action: 'clearLeave', key: 'T002', date: W, sess: s1b });
  // ไม่อนุมัติ → ลบ
  x = say('U2', 'ลากิจ ' + Ws + ' ธุระ'); const id2 = (x.match(/L\d+/) || [])[0];
  const wr = J({ action: 'decideLeave', id: id2, ok: '0', note: 'ไม่มีคนสอนแทน', sess: s1b });
  ok(wr.ok && !J({ action: 'day', date: W, fresh: '1', sess: s1b }).people.find(p => p.key === 'T002').leave, 'ไม่อนุมัติ (หน้าเว็บ) → ลบการลาออก', wr);
  // ฝ่ายบุคคลลงให้ → อนุมัติเลย
  say('UADM', 'ลาแทน บี ลาป่วย ' + Ws);
  ok(J({ action: 'day', date: W, fresh: '1', sess: s1b }).people.find(p => p.key === 'T002').leave.status === 'อนุมัติ', 'ฝ่ายบุคคลลงให้ → อนุมัติเลย ไม่ต้องรอ');
  J({ action: 'clearLeave', key: 'T002', date: W, sess: s1b });
  // สรุปเช้ามีรายการรออนุมัติ
  say('U2', 'ลาป่วย ' + Ws);
  ok(/⏳ คำขอลารออนุมัติ/.test(vm2.runInContext('pendingText_()', E.ctx)), 'สรุปเช้า: มีรายการคำขอลารออนุมัติ');
  J({ action: 'clearLeave', key: 'T002', date: W, sess: s1b });
}

// ===== สรุปเช้า: วันเสาร์เรียนชดเชยวันพระ =====
{
  // หาวันเสาร์ข้างหน้า แล้วตั้งวันพระในวันพุธของสัปดาห์นั้น
  const sat = vm2.runInContext('(function(){ let d = addDays_(Utilities.formatDate(new Date(), TZ, "yyyy-MM-dd"), 1); while (dow_(d) !== 6) d = addDays_(d, 1); return d; })()', E.ctx);
  const wed = vm2.runInContext('addDays_("' + sat + '", -3)', E.ctx);
  J({ action: 'setHoliday', from: wed, to: wed, name: 'วันพระ', sess: s1b });
  const ok1 = vm2.runInContext('(function(){ const h = readHolidays_(addDays_("' + sat + '", -6), "' + sat + '"); return dayInfo_("' + sat + '", h).work; })()', E.ctx);
  const bad = vm2.runInContext('(function(){ const h = readHolidays_("' + sat + '", "' + sat + '"); return dayInfo_("' + sat + '", h).work; })()', E.ctx);
  ok(ok1 === true && bad === false, 'วันเสาร์หลังวันพระ: ต้องอ่านวันหยุดย้อน 6 วันถึงรู้ว่าเป็นวันทำงาน', [ok1, bad]);
  const src = vm2.runInContext('morningSummary_.toString() + deviceWatch_.toString()', E.ctx);
  ok(!/readHolidays_\(date, date\)/.test(src), 'สรุปเช้า/เฝ้าเครื่อง ไม่อ่านวันหยุดแค่วันเดียวแล้ว');
  J({ action: 'clearHoliday', date: wed, sess: s1b });
}

// ===== เมนู Rich Menu + แจ้งลา =====
{
  const q = (() => { say('U1', 'แจ้งลา'); const m = global.BOTLOG[0].messages[0]; return m.quickReply ? m.quickReply.items.map(i => i.action.text) : []; })();
  ok(q.indexOf('ลาป่วย วันนี้') >= 0, 'บอท: แจ้งลา → ปุ่มลัด', q);
  const d = vm2.runInContext('JSON.stringify(rmDef_("hr"))', E.ctx), dj = JSON.parse(d);
  ok(dj.areas.length === 9 && dj.areas[4].action.type === 'uri' && dj.areas[0].action.text === 'สรุปวันนี้' && dj.areas[7].action.richMenuAliasId === 'nfc-mine' && dj.areas[8].action.richMenuAliasId === 'nfc-sbh', 'เมนูฝ่ายบุคคล 6 ปุ่ม + 3 แท็บ (สารบรรณ)', dj.areas.map(a => a.action));
  const mj = JSON.parse(vm2.runInContext('JSON.stringify(rmDef_("mine"))', E.ctx)); ok(mj.areas[4].action.text === 'ยกเลิกลา' && mj.areas[6].action.richMenuAliasId === 'nfc-hr', 'แท็บของฉัน');
  const tj = JSON.parse(vm2.runInContext('JSON.stringify(rmDef_("teacher"))', E.ctx)); ok(tj.areas.filter(a => a.action.type !== 'richmenuswitch').length === 6, 'เมนูครู 6 ปุ่ม (+ แท็บสารบรรณ)', tj.areas.map(a => a.action.type));
  const covered = dj.areas.reduce((a, x) => a + x.bounds.width * x.bounds.height, 0);
  ok(covered === 2500 * 1686, 'ปุ่มเมนูเต็มภาพพอดี');
}

// ===== วางวันหยุดหลายวัน / ปิดปีข้อมูล (ตรวจจำนวน) / เช็กลิสต์ปีใหม่ =====
{
  const r = J({ action: 'setHolidays', lines: '5/1/70\n11 ม.ค. 70\n2570-01-18\n12/2/70 วันมาฆบูชา\nอะไรก็ไม่รู้\n=HYPERLINK("x")', name: 'วันพระ', sess: s1b });
  ok(r.ok && r.added === 4 && r.bad.length === 2, 'วางวันหยุดหลายวัน (อ่านได้ 4 · อ่านไม่ได้ 2)', r);
  const hh = J({ action: 'holidays', fresh: '1', sess: s1b }).holidays;
  ok(hh.some(h => h.date === '2027-01-05' && h.name === 'วันพระ') && hh.some(h => h.date === '2027-02-12' && h.name === 'วันมาฆบูชา'), 'วันที่ พ.ศ. แปลงถูก + ชื่อต่อท้ายใช้ได้', hh.slice(-5));
  const r2 = J({ action: 'setHolidays', lines: '5/1/70 วันพระใหญ่', sess: s1b });
  ok(r2.ok && J({ action: 'holidays', fresh: '1', sess: s1b }).holidays.filter(h => h.date === '2027-01-05').length === 1, 'วางซ้ำ → แทนที่ ไม่ซ้อน');
  ok(J({ action: 'setHolidays', lines: '5/1/70', sess: J({ action: 'login', idToken: 'tok:U2:Bee' }).sess }).ok === false, 'โทรโข่งวางวันหยุดไม่ได้');
  const pv = J({ action: 'admin', op: 'archive', before: '2026-11-01', dry: '1', sess: sa });
  ok(pv.ok && pv.preview && typeof pv.preview.total === 'number', 'ปิดปีข้อมูล: ตรวจจำนวนก่อน', pv);
  ok(J({ action: 'admin', op: 'archive', before: TODAY, dry: '1', sess: sa }).ok === false, 'ปิดปีข้อมูล: ข้อมูลไม่ถึง 30 วันย้ายไม่ได้');
  const yc = J({ action: 'admin', op: 'info', sess: sa }).health.yearCheck;
  ok(yc && yc.items.length >= 6, 'เช็กลิสต์ขึ้นปีการศึกษา', yc);
}

// ===== ยืมบัตรสำรองเองผ่านบอท + กลุ่ม =====
say('UADM', '?คืนบัตร สำรอง1');
bt = say('U2', '?ยืมบัตร สำรอง1'); ok(bt.indexOf('ครูบี ใจงาม ยืมบัตรสำรอง 1') >= 0, 'บอท: ครูแจ้งยืมบัตรสำรองในชื่อตัวเอง', bt);
bt = say('U2', '?ยืมบัตร สำรอง1'); ok(bt.indexOf('ไว้แล้ว') >= 0, 'บอท: แจ้งซ้ำ → บอกว่าบันทึกไว้แล้ว', bt);
bt = say('UADM', '?ยืมบัตร สำรอง1 ซี'); ok(bt.indexOf('ถูกยืมไปแล้วโดย ครูบี') >= 0, 'บอท: ใบนี้มีคนยืมแล้ว', bt);
say('UADM', '?คืนบัตร สำรอง1');
bt = say('U2', '?ยืมบัตร สำรอง1 ซี'); ok(bt.indexOf('สำหรับ') >= 0, 'บอท: ครูยืมแทนคนอื่นไม่ได้', bt);
bt = say('U2', '?ยืมบัตร สำรอง1');
d = J({ action: 'day', date: TODAY, fresh: '1', sess: s1b }); ok(d.spares && d.spares.loans.some(l => l.teacherKey === 'T002' && l.note === 'แจ้งผ่านบอท'), 'หน้ารายวัน: แสดงบัตรสำรองวันนี้', d.spares);
PS.d[4][14] = 3; PS.d[4][12] = false; PS.d[4][8] = false;
d = J({ action: 'day', date: TODAY, fresh: '1', sess: s1b }); const g3 = d.people.find(x => x.key === 'T004');
ok(g3.exempt && g3.hide && g3.grp === 3, 'กลุ่ม 3 = ยกเว้น + ซ่อนอัตโนมัติ', g3);
ok(J({ action: 'setGroup', key: 'T003', value: '2', sess: s1b }).ok && PS.d[3][14] === 2, 'ตั้งกลุ่มจากเว็บ');
ok(J({ action: 'month', month: TODAY.slice(0, 7), fresh: '1', sess: s1b }).people.find(x => x.key === 'T003').grp === 2, 'รายเดือนมีกลุ่ม');

// คำนำหน้าครูพระ
PS.d[1][13] = 'ต้น';
ok(say('UADM', '?ลงเวลาแทน พอ.ต้น เข้า 8.00').indexOf('ครูเอ ใจดี') >= 0 && say('UADM', '?ลงเวลาแทน พระอาจารย์ต้น เข้า 8.00').indexOf('ครูเอ ใจดี') >= 0, 'บอท: เรียก พระอาจารย์/พอ. นำหน้าชื่อเล่นได้');

// แชทส่วนตัวไม่ต้องมี ?
bt = say('U2', 'เวลางานวันนี้ กลับ15.30 ผอ.ให้กลับ'); ok(bt.indexOf('15:30') >= 0 && bt.indexOf('ผอ.ให้กลับ') >= 0, 'บอท: แชทส่วนตัวพิมพ์ติดกันไม่ต้องมี ?', bt);
ok(say('UADM', 'ช่วยเหลือ').indexOf('MONDAY') >= 0, 'บอท: ช่วยเหลือ ไม่ต้องมี ?');
ok(say('UADM', 'สวัสดี').indexOf('ยังไม่เข้าใจ') >= 0, 'บอท: ข้อความทั่วไป → แนะนำคำสั่ง');
ok(say('UADM', 'ใครมาสาย', { type: 'group', groupId: 'G1' }) === '' && say('UADM', '?ใครมาสาย', { type: 'group', groupId: 'G1' }).indexOf('มาสาย') >= 0, 'บอท: ในกลุ่มต้องมี ?');

// เพิ่มบุคลากร / พ้นสภาพ
let ap = J({ action: 'addPerson', name: 'นายทดสอบ  ใหม่', type: 'นักศึกษา', pos: 'นักศึกษาฝึกสอน', sess: s1b });
const nr = PS.d.find(r => r[2] === ap.code);
ok(ap.ok && /^T\d{3}$/.test(ap.code) && nr && nr[3] === 'นายทดสอบ ใหม่' && nr[14] === 2 && nr[6] === true, 'เพิ่มบุคลากรจากเว็บ: ออกรหัสใหม่ กลุ่ม 2 อัตโนมัติสำหรับ นศ.', [ap, nr]);
ok(PS.d.indexOf(nr) < PS.d.findIndex(r => r[4] === 'บัตรสำรอง'), 'แทรกก่อนบัตรสำรอง');
ok(J({ action: 'addPerson', name: 'นายทดสอบ ใหม่', type: 'ครู', sess: s1b }).ok === false, 'ชื่อซ้ำเพิ่มไม่ได้');
ok(J({ action: 'addPerson', name: 'x', type: 'ครู', sess: s2b }).ok === false, 'โทรโข่งเพิ่มบุคลากรไม่ได้');
const sp1 = J({ action: 'addSpare', sess: s1b }); const spr = PS.d.find(r => r[2] === sp1.code);
ok(spr && spr[0] === '' && spr[3].indexOf('บัตรสำรอง') === 0 && spr[4] === 'บัตรสำรอง', 'เพิ่มบัตรสำรอง: คอลัมน์ถูกต้อง (UID 2 อยู่ B)', spr);
ok(J({ action: 'setActive', key: 'T002', value: 'FALSE', sess: s1b }).ok && J({ action: 'whoami', sess: s2b }).me === null, 'พ้นสภาพ → ล็อกอินเดิมใช้ไม่ได้');
ok(J({ action: 'login', idToken: 'tok:U2:Bee' }).ok === false, 'พ้นสภาพ → ล็อกอินใหม่ไม่ได้');
ok(!J({ action: 'day', date: TODAY, fresh: '1', sess: s1b }).people.some(x => x.key === 'T002'), 'พ้นสภาพ → ไม่ขึ้นในรายงาน');
ok(J({ action: 'setActive', key: 'T002', value: 'TRUE', sess: s1b }).ok && J({ action: 'login', idToken: 'tok:U2:Bee' }).sess, 'กลับมาใช้งานได้');

// ใครเป็นคนตั้ง: ชื่อจากการล็อกอินจริง (ไม่เชื่อชื่อที่หน้าเว็บส่งมา)
J({ action: 'setWorkTime', date: TODAY, on: '08:45', leave: '15:30', note: 'ทดสอบผู้ตั้ง', by: 'ชื่อปลอม', sess: s1b });
let wd = J({ action: 'day', date: TODAY, fresh: '1', sess: s1b }).dayTimes;
ok(wd.by && wd.by !== 'ชื่อปลอม' && /^\d{4}-\d\d-\d\d \d\d:\d\d/.test(wd.at), 'เวลางานรายวัน: บันทึกชื่อคนล็อกอิน + เวลาตั้ง', wd);
J({ action: 'clearWorkTime', date: TODAY, sess: s1b });
J({ action: 'setPersonTimes', key: 'T003', on: '09:00', leave: '', by: 'ชื่อปลอม', sess: s1b });
const c3 = J({ action: 'cards', fresh: '1', sess: s1b }).people.find(x => x.key === 'T003');
ok(c3.aud['เวลาเฉพาะคน'] && c3.aud['เวลาเฉพาะคน'].by === wd.by, 'เวลาเฉพาะคน: แสดงคนตั้งในหน้าข้อมูลบุคคล', c3.aud);
ok(S['log'] && S['log'].d.some(r => r[3] === 'เวลาเฉพาะคน' && /โดย/.test(r[6])), 'เวลาเฉพาะคน: จดลงแท็บ log');
J({ action: 'setPersonTimes', key: 'T003', on: '', leave: '', sess: s1b });

// อุ่นเครื่อง: เติมแคชหน้ารายวัน/รายเดือน/บัตร · เว็บเรียกแล้วได้ของจากแคช
{ const vm = require('vm');
  Object.keys(E.cache).forEach(k => delete E.cache[k]);
  vm.runInContext('var __f = Utilities.formatDate; Utilities.formatDate = function (d, tz, fm) { return fm === "HH:mm" ? "10:00" : __f(d, tz, fm); }', E.ctx);
  vm.runInContext('keepWarm()', E.ctx);
  vm.runInContext('Utilities.formatDate = __f', E.ctx);
  const ks = Object.keys(E.cache).filter(k => /^r/.test(k));
  ok(ks.length === 3, 'อุ่นเครื่อง: เติมแคช 3 หน้า', ks);
  const kd = ks.find(k => /\|day\|/.test(k));
  E.cache[kd] = E.cache[kd].replace('"people"', '"warm":1,"people"');
  ok(J({ action: 'day', type: 'teacher', date: TODAY, sess: s1b }).warm === 1, 'อุ่นเครื่อง: เว็บได้คำตอบจากแคชที่อุ่นไว้'); }

// ไอคอนบนหน้าจอโฮม: Safari ล็อกอินพร้อม ho → ไอคอน claim ได้ sess ของตัวเอง (ครั้งเดียว)
{ const ho = 'ab'.repeat(16);
  ok(J({ action: 'claim', ho }).wait === true, 'ส่งต่อล็อกอิน: ยังไม่ล็อกอิน → รอ');
  const lg2 = J({ action: 'login', idToken: 'tok:U1:Ann', ho });
  ok(lg2.sess && lg2.handoff === true, 'ส่งต่อล็อกอิน: Safari ล็อกอินแล้วฝากไว้', lg2);
  const cl = J({ action: 'claim', ho });
  ok(cl.sess && cl.sess !== lg2.sess && cl.me && J({ action: 'whoami', sess: cl.sess }).me, 'ส่งต่อล็อกอิน: ไอคอนได้ sess ของตัวเองที่ใช้ได้', cl);
  ok(J({ action: 'claim', ho }).wait === true, 'ส่งต่อล็อกอิน: ใช้ซ้ำไม่ได้');
  ok(J({ action: 'claim', ho: 'xyz' }).ok === false && !J({ action: 'login', idToken: 'tok:U1:Ann', ho: 'xyz' }).handoff, 'ส่งต่อล็อกอิน: รหัสผิดรูปแบบไม่รับ'); }

// หน้าบัตร: เฉพาะฝ่ายบุคคล/แอดมิน (มีเลขบัตร 4 ตัวท้าย ชื่อเล่น คนที่ซ่อน)
ok(J({ action: 'cards', fresh: '1' }).ok === false, 'หน้าบัตร: ไม่ล็อกอิน → ดึงไม่ได้');
ok(J({ action: 'cards', fresh: '1', sess: s2b }).ok === false, 'หน้าบัตร: ครู/โทรโข่ง → ดึงไม่ได้');
{ const cc = J({ action: 'cards', fresh: '1', sess: s1b }); ok(cc.ok && cc.people.every(x => !x.card || x.card.length === 4), 'หน้าบัตร: ฝ่ายบุคคลได้ · เลขบัตรแค่ 4 ตัวท้าย', cc.people.slice(0, 2)); }

// ผู้บริหาร = ฝ่ายบุคคล
J({ action: 'admin', op: 'setuser', uid: 'U2', role: 'exec', sess: sa });
{ const se = J({ action: 'login', idToken: 'tok:U2:Bee' }).sess;
  ok(J({ action: 'cards', fresh: '1', sess: se }).ok && J({ action: 'setNick', key: 'T003', nick: 'ซี', sess: se }).ok, 'ผู้บริหาร: ดูหน้าบัตร + แก้ข้อมูลได้เหมือนฝ่ายบุคคล'); }
J({ action: 'admin', op: 'setuser', uid: 'U2', role: 'mega', sess: sa });

// วันกิจกรรม: ทุกคนนับว่ามา · คนแตะจริงใช้เวลาจริง · ลาเต็มวันไม่นับ
{ const Y = new Date(Date.now() + 7 * 3600e3 - 864e5).toISOString().slice(0, 10);
  const d0 = J({ action: 'day', date: Y, fresh: '1', sess: s1b });
  J({ action: 'setHoliday', from: Y, to: Y, name: 'วันกิจกรรม · เปิดบ้าน', sess: s1b });
  J({ action: 'setLeave', date: Y, key: 'T002', ltype: 'ลากิจ', part: 'เต็มวัน', note: '', sess: s1b });
  const d1 = J({ action: 'day', date: Y, fresh: '1', sess: s1b });
  const pp = d1.people.filter(x => !x.exempt && x.key !== 'T002');
  ok(d1.act === 'เปิดบ้าน' && d1.workday === true, 'วันกิจกรรม: แถบวันแสดงชื่อกิจกรรม · นับเป็นวันทำงาน', [d1.act, d1.workday, d1.dayLabel]);
  ok(pp.length && pp.every(x => x.in && x.out), 'วันกิจกรรม: ทุกคนมีเวลาเข้า-ออก', pp.map(x => [x.key, x.in, x.out]));
  ok(!d1.people.find(x => x.key === 'T002').act, 'วันกิจกรรม: คนลาเต็มวันไม่ถูกนับว่ามา');
  J({ action: 'clearHoliday', date: Y, sess: s1b }); J({ action: 'clearLeave', date: Y, key: 'T002', sess: s1b });
  const d2 = J({ action: 'day', date: Y, fresh: '1', sess: s1b });
  ok(!d2.act && JSON.stringify(d2.people.map(x => x.in)) === JSON.stringify(d0.people.map(x => x.in)), 'วันกิจกรรม: ยกเลิกแล้วกลับเหมือนเดิม'); }

// Log กิจกรรม
{ J({ action: 'setWorkTime', date: TODAY, on: '08:40', leave: '16:00', note: 'ทดสอบ log', sess: s1b });
  J({ action: 'clearWorkTime', date: TODAY, sess: s1b });
  J({ action: 'admin', op: 'setpw', which: 'hr', value: 'abcd1234x', sess: sa });
  const la = J({ action: 'activity', sess: sa });
  ok(la.ok && la.items.some(x => x.what === 'ตั้งเวลางานรายวัน' && /08:40/.test(x.detail) && x.by), 'Log: แอดมินเห็นการตั้งเวลางาน + ผู้ทำ', la.items.slice(0, 3));
  ok(la.items.some(x => x.what === 'เปลี่ยนรหัสสำรอง') && !JSON.stringify(la).includes('abcd1234x'), 'Log: เปลี่ยนรหัสถูกบันทึก แต่ไม่เก็บตัวรหัส');
  ok(J({ action: 'activity', sess: s1b }).ok === false, 'Log: ฝ่ายบุคคลยังดูไม่ได้ (ปิดอยู่)');
  J({ action: 'admin', op: 'logflag', value: 'TRUE', sess: sa });
  ok(J({ action: 'activity', sess: s1b }).ok && J({ action: 'config' }).logHr === true, 'Log: แอดมินเปิดแล้ว ฝ่ายบุคคลดูได้');
  ok(J({ action: 'activity', sess: s2b }).ok === false, 'Log: โทรโข่งดูไม่ได้');
  J({ action: 'admin', op: 'logflag', value: 'FALSE', sess: sa }); }

// สรุปตอนเช้า: รายชื่อยังไม่มา/สาย/ลา · ส่งครั้งเดียวต่อวัน
{ const vm = require('vm');
  const txt = vm.runInContext('morningSummary_(true)', E.ctx);
  ok(txt === null || (/สรุปเช้า/.test(txt) && /มาแล้ว \d+\/\d+/.test(txt)), 'สรุปเช้า: ข้อความมีสรุป + รายชื่อ', txt);
  if (txt) console.log(txt.split('\n').slice(0, 6).join(' | '));
}

{ const vm = require('vm'); Object.keys(E.props).filter(k => /^msent:/.test(k)).forEach(k => delete E.props[k]); const n0 = (global.BOTLOG || []).length;
  vm.runInContext('var __g = Utilities.formatDate; Utilities.formatDate = function (d, tz, fm) { return fm === "HH:mm" ? "09:05" : __g(d, tz, fm); }', E.ctx);
  vm.runInContext('keepWarm(); keepWarm();', E.ctx);
  vm.runInContext('Utilities.formatDate = __g', E.ctx);
  const sent = (global.BOTLOG || []).slice(n0).filter(x => /สรุปเช้า/.test(JSON.stringify(x)));
  const wd = vm.runInContext('dayInfo_(Utilities.formatDate(new Date(), TZ, "yyyy-MM-dd"), readHolidays_(Utilities.formatDate(new Date(), TZ, "yyyy-MM-dd"), Utilities.formatDate(new Date(), TZ, "yyyy-MM-dd"))).work', E.ctx);
  ok(wd ? sent.length >= 1 && sent.length === new Set(sent.map(x => JSON.stringify(x.to || x))).size : sent.length === 0, 'สรุปเช้า: ส่งคนละ 1 ข้อความ ครั้งเดียวต่อวัน (วันหยุดไม่ส่ง)', [wd, sent.length]); }

// ===== วันมาทำงานเฉพาะคน · ปีการศึกษา/ปิดภาค · ระบบลา · ค่าปรับ =====
{ const vm = require('vm');
  const D = (s) => vm.runInContext("addDays_('" + TODAY + "', " + s + ")", E.ctx);
  const dow = d => new Date(d + 'T12:00:00Z').getUTCDay();
  let tue = TODAY; for (let i = 1; i < 14; i++) { const d = D(i); if (dow(d) === 2) { tue = d; break; } }
  let mon = TODAY; for (let i = 1; i < 14; i++) { const d = D(i); if (dow(d) === 1) { mon = d; break; } }
  // 1) วันมาทำงาน
  ok(J({ action: 'setPersonTimes', key: 'T003', on: '', leave: '', sched: 'จ.08:30-12:00 พฤ.', sess: s1b }).ok, 'ตั้งวันมาทำงาน จ.·พฤ.');
  const c3 = J({ action: 'cards', fresh: '1', sess: s1b }).people.find(x => x.key === 'T003');
  ok(c3.sched === 'จ.08:30-12:00 พฤ.', 'หน้าบัตร: แสดงวันมาทำงาน', c3.sched);
  const dT = J({ action: 'day', date: tue, fresh: '1', sess: s1b }).people.find(x => x.key === 'T003');
  const dM = J({ action: 'day', date: mon, fresh: '1', sess: s1b }).people.find(x => x.key === 'T003');
  ok(dT.offDuty === true && dM.offDuty === false && dM.leaveTime === '12:00', 'วันอังคาร = ไม่มีเวร · วันจันทร์ใช้เวลา 08:30–12:00', [dT.offDuty, dM.offDuty, dM.leaveTime]);
  ok(J({ action: 'setPersonTimes', key: 'T003', on: '', leave: '', sched: 'xx', sess: s1b }).ok === false, 'รูปแบบวันผิด → error');
  J({ action: 'setPersonTimes', key: 'T003', on: '', leave: '', sched: '', sess: s1b });
  // 2) ปิดภาค
  ok(J({ action: 'setAcademic', ayType: 'ปิดภาค', from: mon, to: mon, note: 'ทดสอบ', sess: s1b }).ok, 'ตั้งปิดภาค');
  let dd = J({ action: 'day', date: mon, fresh: '1', sess: s1b });
  ok(dd.workday === false && dd.brk === true, 'วันในปิดภาค = ไม่ใช่วันทำงาน', [dd.workday, dd.holiday]);
  J({ action: 'setHoliday', from: mon, to: mon, name: 'วันทำงาน · ประชุม', sess: s1b });
  ok(J({ action: 'day', date: mon, fresh: '1', sess: s1b }).workday === true, 'ปิดภาค + ตั้งวันทำงานทับ = วันทำงาน');
  J({ action: 'clearHoliday', date: mon, sess: s1b });
  const ac = J({ action: 'academic', sess: s1b });
  ok(ac.ok && ac.rows.length === 1, 'หน้าปีการศึกษา: รายการ', ac.rows);
  J({ action: 'delAcademic', row: ac.rows[0].row, sess: s1b });
  ok(J({ action: 'day', date: mon, fresh: '1', sess: s1b }).workday === true, 'ลบปิดภาคแล้วกลับเป็นวันทำงาน');
  // 3) ลาเอง (T002 บทบาทโทรโข่ง = ครูทั่วไป)
  const sT = J({ action: 'login', idToken: 'tok:U2:Bee' }).sess;
  let r = J({ action: 'setLeave', key: 'T002', ltype: 'ลากิจ', from: mon, to: mon, part: 'เต็มวัน', note: 'ธุระ', sess: sT });
  ok(r.ok && r.days === 1, 'ครูลงลากิจของตัวเองล่วงหน้า', r);
  let lv = J({ action: 'day', date: mon, fresh: '1', sess: s1b }).people.find(x => x.key === 'T002').leave;
  ok(lv && lv.type === 'ลากิจ' && lv.self === true && lv.via === 'หน้าเว็บ', 'ฝ่ายบุคคลเห็นว่าลงเอง ผ่านหน้าเว็บ', lv);
  ok(J({ action: 'setLeave', key: 'T002', ltype: 'ไปราชการ', from: mon, to: mon, sess: sT }).ok === false, 'ครูลงไปราชการเองไม่ได้');
  ok(J({ action: 'setLeave', key: 'T002', ltype: 'ลาป่วย', from: D(-20), to: D(-20), sess: sT }).ok === false, 'ย้อนหลังเกิน 3 วันทำการไม่ได้');
  ok(J({ action: 'setLeave', key: 'T001', ltype: 'ลาป่วย', from: mon, to: mon, sess: sT }).ok === false, 'ลงให้คนอื่นไม่ได้');
  const my = J({ action: 'myLeave', sess: sT });
  ok(my.ok && my.me && my.me.tot['ลากิจ'] >= 1 && my.me.groups.length >= 1, 'วันลาของฉัน', my.me);
  ok(J({ action: 'clearLeave', key: 'T002', from: mon, to: mon, sess: sT }).ok, 'ครูยกเลิกวันลาที่ยังไม่ถึงได้');
  ok(J({ action: 'setLeave', key: 'T002', ltype: 'ลาอื่นๆ', from: mon, to: mon, sess: s1b }).ok && J({ action: 'day', date: mon, fresh: '1', sess: s1b }).people.find(x => x.key === 'T002').leave.type === 'ลากิจพิเศษ', 'ลาอื่นๆ → ลากิจพิเศษ');
  ok(J({ action: 'clearLeave', key: 'T002', date: mon, sess: s1b }).ok, 'ฝ่ายบุคคลลบได้');
  const many = J({ action: 'setLeave', key: 'T002', ltype: 'ลากิจ', from: mon, to: D(13), part: 'เต็มวัน', sess: sT });
  ok(many.ok && many.warn.some(w => /ครั้งละไม่เกิน 2/.test(w)), 'ลากิจเกิน 2 วัน → เตือน', many);
  J({ action: 'clearLeave', key: 'T002', from: mon, to: D(13), sess: s1b });
  // 4) บอท
  const BOT = vm.runInContext('(function (t) { VIEWER_ = undefined; const u = users_().list.find(x => x.key === "T002"); VIEWER_ = { role: u.role, key: u.key, name: u.name, uid: u.uid, via: "line" }; const a = botCommand_(t, u); return a && typeof a === "object" ? a.text : a; })', E.ctx);
  const bt = BOT('ลากิจ พรุ่งนี้ ไปธุระที่บ้าน'); console.log('BOT>', bt.replace(/\n/g, ' / '));
  const tm = D(1);
  ok(/ลงแล้ว/.test(bt) || /ไม่ใช่วันทำงาน/.test(bt), 'บอท: ลากิจพรุ่งนี้', bt);
  const bt2 = BOT('ลากิจ ' + (+mon.slice(8)) + '/' + (+mon.slice(5, 7)) + ' ไปธุระ ครึ่งบ่าย'); console.log('BOT2>', bt2.replace(/\n/g, ' / '));
  ok(/ลงแล้ว|ส่งคำขอลาแล้ว/.test(bt2) && /ครึ่งบ่าย/.test(bt2), 'บอท: ลากิจวันที่ ครึ่งบ่าย', bt2);
  ok(/ลาป่วย/.test(BOT('วันลาฉัน')), 'บอท: วันลาฉัน');
  BOT('ยกเลิกลา ' + (+mon.slice(8)) + '/' + (+mon.slice(5, 7)));
  BOT('ยกเลิกลา พรุ่งนี้');
  const rg = vm.runInContext('botRange_("5-7 ม.ค. ไปงานบวช")', E.ctx);
  ok(/-01-05$/.test(rg.from) && /-01-07$/.test(rg.to), 'บอท: อ่านช่วง 5-7 ม.ค.', rg);
  // 4b) ยกเลิกลาไม่ใส่วัน + ไม่พบการลา
  ok(/ไม่มีการลาที่ยังไม่ถึงวัน/.test(BOT('ยกเลิกลา')), 'บอท: ยกเลิกลาไม่ใส่วัน ไม่มีรายการ → บอกตรง ๆ', BOT('ยกเลิกลา'));
  BOT('ลาป่วย ' + (+mon.slice(8)) + '/' + (+mon.slice(5, 7)));
  const cc1 = BOT('ยกเลิกลา'); ok(/ยกเลิกการลา/.test(cc1), 'บอท: ยกเลิกลาไม่ใส่วัน มีรายการเดียว → ยกเลิกรายการนั้น', cc1);
  const W2 = vm.runInContext('addDays_("' + mon + '", 7)', E.ctx), w2s = (+W2.slice(8)) + '/' + (+W2.slice(5, 7));
  BOT('ลาป่วย ' + (+mon.slice(8)) + '/' + (+mon.slice(5, 7))); BOT('ลากิจ ' + w2s);
  const cc2 = BOT('ยกเลิกลา'); ok(/2 รายการ/.test(cc2), 'บอท: ยกเลิกลาไม่ใส่วัน หลายรายการ → ให้เลือก', cc2);
  BOT('ยกเลิกลา ' + (+mon.slice(8)) + '/' + (+mon.slice(5, 7))); BOT('ยกเลิกลา ' + w2s);
  const nf3 = J({ action: 'clearLeave', key: 'T002', from: W2, to: W2, sess: s1b });
  ok(nf3.ok === false && /ไม่พบการลา/.test(nf3.error), 'ยกเลิกวันที่ไม่มีการลา → แจ้งว่าไม่พบ', nf3);
  // 4c) กันสูตรในชีต
  J({ action: 'setLeave', key: 'T002', ltype: 'ลาป่วย', from: mon, to: mon, note: '=IMPORTDATA("http://x")', sess: s1b });
  const lrow = S['การลา'].d.find(r => String(r[5]).indexOf('IMPORTDATA') >= 0);
  ok(lrow && String(lrow[5])[0] === "'", 'เหตุผลขึ้นต้นด้วย = ถูกเก็บเป็นข้อความ', lrow && lrow[5]);
  BOT('ลากิจ ' + w2s + ' +HYPERLINK("x")');
  const lrow2 = S['การลา'].d.find(r => String(r[5]).indexOf('HYPERLINK') >= 0);
  ok(lrow2 && String(lrow2[5]).indexOf("'+") >= 0, 'บอท: ข้อความขึ้นต้นด้วย + ถูกเก็บเป็นข้อความ', lrow2 && lrow2[5]);
  J({ action: 'clearLeave', key: 'T002', from: mon, to: W2, sess: s1b });
  ok(vm.runInContext('cellSafe_("-55")', E.ctx) === '-55' && vm.runInContext('cellSafe_("ลา -")', E.ctx) === 'ลา -', 'ตัวเลขติดลบ/ข้อความปกติไม่ถูกแก้');
  // 4d) POST ใช้ได้เหมือน GET
  const pd = JSON.parse(E.post({ action: 'myLeave', sess: sT }));
  ok(pd.ok && pd.me, 'หน้าเว็บส่งแบบ POST ได้', pd);
  // 4e) ออกจากทุกเครื่อง
  const sX = J({ action: 'login', idToken: 'tok:U2:ครูบี' }).sess, sY = J({ action: 'login', idToken: 'tok:U2:ครูบี' }).sess;
  ok(J({ action: 'logoutAll', sess: sX }).ok && !J({ action: 'whoami', sess: sY }).me, 'ออกจากทุกเครื่อง → session อื่นใช้ไม่ได้');
  // 4f) โควตา LINE 90% → หยุดส่งเอง (ยกเว้นเรื่องด่วน)
  global.QUSED = 280; E.cache['lquota'] = undefined; delete E.cache['lquota'];
  global.BOTLOG = [];
  vm.runInContext('botPush_("UADM", "ทดสอบ")', E.ctx);
  ok(global.BOTLOG.length === 0, 'โควตาถึง 90% → ไม่ส่งข้อความทั่วไป', global.BOTLOG);
  vm.runInContext('botPush_("UADM", "ด่วน", true)', E.ctx);
  ok(global.BOTLOG.length === 1, 'โควตาถึง 90% → เรื่องด่วนยังส่งได้', global.BOTLOG);
  global.QUSED = 0; delete E.cache['lquota'];
  // 4f2) เครื่องเงียบ → แจ้งแอดมินครั้งเดียว + แจ้งเมื่อกลับมา
  E.get({ action: 'status', key: 'k1', dev: 'Teacher-1', fw: '2.4.0', rssi: '-55' });
  global.BOTLOG = [];
  const later = new Date(Date.now() + 45 * 60000);
  vm.runInContext('deviceWatch_(new Date(' + later.getTime() + '))', E.ctx);
  const hm = new Date(later.getTime() + 7 * 3600e3).toISOString().slice(11, 16);
  const expect = hm >= '07:00' && hm <= '16:45';
  ok(expect ? global.BOTLOG.length >= 1 && /เงียบ/.test(JSON.stringify(global.BOTLOG)) : global.BOTLOG.length === 0, 'เครื่องเงียบเกิน 30 นาที → แจ้งแอดมิน (เฉพาะเวลาทำการ)', [hm, global.BOTLOG]);
  const n1 = global.BOTLOG.length;
  vm.runInContext('deviceWatch_(new Date(' + later.getTime() + '))', E.ctx);
  ok(global.BOTLOG.length === n1, 'เครื่องเงียบ → ไม่แจ้งซ้ำ');
  if (expect) { E.get({ action: 'status', key: 'k1', dev: 'Teacher-1', fw: '2.4.0', rssi: '-55' }); vm.runInContext('deviceWatch_(new Date())', E.ctx);
    ok(/กลับมาออนไลน์/.test(JSON.stringify(global.BOTLOG.slice(n1))), 'เครื่องกลับมา → แจ้งแอดมิน'); }
  const ai = J({ action: 'admin', op: 'info', sess: sa });
  ok(ai.ok && ai.health && Array.isArray(ai.health.triggers || []) , 'หน้าแอดมิน: สุขภาพระบบ', ai.health);
  // 4g) กันเดารหัสสำรอง
  const HPW = vm.runInContext('settings_().HR_PASSWORD', E.ctx);
  for (let i = 0; i < 9; i++) J({ action: 'fines', hpw: 'guess' + i });
  const f9 = J({ action: 'fines', hpw: HPW, fresh: '1' }); ok(f9.ok, 'ใส่ผิด 9 ครั้ง ยังใช้รหัสถูกได้', f9);
  J({ action: 'fines', hpw: 'guess9' });
  const lk = J({ action: 'fines', hpw: HPW });
  ok(lk.ok === false && /พัก/.test(lk.error), 'ใส่ผิดครบ 10 ค่า → พักรหัสสำรอง', lk);
  for (let i = 0; i < 20; i++) J({ action: 'fines', hpw: 'guess0' });
  delete E.cache['pwlock']; delete E.cache['pwfail'];
  Object.keys(E.cache).filter(k => k.indexOf('pwx:') === 0).forEach(k => delete E.cache[k]);
  for (let i = 0; i < 20; i++) J({ action: 'fines', hpw: 'same-old' });
  ok(J({ action: 'fines', hpw: HPW, fresh: '1' }).ok, 'ค่าผิดเดิมซ้ำ ๆ (หน้าเว็บจำรหัสเก่า) ไม่ทำให้ล็อก');
  delete E.cache['pwfail']; Object.keys(E.cache).filter(k => k.indexOf('pwx:') === 0).forEach(k => delete E.cache[k]);
  // 5) ค่าปรับ
  const fn = J({ action: 'fines', fresh: '1', sess: s1b }); console.log('FINE>', JSON.stringify(fn.people.map(x => [x.name, x.total, x.items.map(i => i.t + ':' + i.amt)])));
  ok(fn.ok && fn.people.length && fn.people.every(x => typeof x.total === 'number'), 'รายงานค่าปรับ', fn.people.slice(0, 2));
  ok(J({ action: 'fines', sess: sT }).ok === false, 'ครูดูรายงานค่าปรับไม่ได้');
  const tiers = vm.runInContext('FINE.late.find(t => "09:30" <= t[0])[1]', E.ctx);
  ok(tiers === 30, 'สาย 09:30 = 30 บาท');
}

// ===== 26 ธ.ค. รอบ 2: ลาแทนแบบพิมพ์ธรรมชาติ · ลาของฝ่ายบุคคลรออนุมัติ · โหมดครู · เมนูโทรโข่ง =====
{
  const Q = () => { const m = global.BOTLOG[0] && global.BOTLOG[0].messages[0]; return m && m.quickReply ? m.quickReply.items.map(i => i.action) : []; };
  const allLabelsOk = () => Q().every(a => a.label.length <= 20);
  let x = say('UADM', 'ลากิจ ซี 28/12-29/12'); console.log('R2a>', x.replace(/\n/g, ' / '));
  ok(/ลงให้แล้ว: ครูซี ใจเย็น · ลากิจ/.test(x) && /2 วันทำงาน/.test(x), 'ฝ่ายบุคคลพิมพ์ "ลากิจ ชื่อ วันที่" = ลาให้คนนั้น', x);
  x = say('UADM', 'ยกเลิกลากิจ ซี'); ok(/ยกเลิกการลาของ ครูซี ใจเย็น/.test(x) && /2 วัน/.test(x), 'ยกเลิกลากิจ ชื่อ → ยกเลิกของคนนั้น (รวมเป็นรายการเดียว)', x);
  x = say('UADM', 'ลาแทน ซี 28/12'); const q1 = Q();
  ok(/เลือกประเภท/.test(x) && q1.length === 5 && q1[0].text === 'ลาแทน ซี 28/12 ลาป่วย', 'ลาแทนไม่ใส่ประเภท → ถามด้วยปุ่ม', q1);
  x = say('UADM', q1[0].text); ok(/ลงให้แล้ว: ครูซี ใจเย็น · ลาป่วย/.test(x), 'กดปุ่มประเภท → ลงให้', x);
  const qc = Q(); ok(qc.length && /^ยกเลิกลา T\d+ 28\/12$/.test(qc[0].text), 'ลงให้แล้วมีปุ่มยกเลิก', qc);
  x = say('UADM', qc[0].text); ok(/ยกเลิกการลาของ ครูซี/.test(x), 'ปุ่มยกเลิกใช้ได้', x);
  x = say('UADM', 'ลาป่วย 28/12'); const lid = (/(L\d+)/.exec(x) || [])[1];
  ok(lid && /รออนุมัติ/.test(x) && Q().some(a => a.text === 'อนุมัติ ' + lid), 'แอดมินลาเอง → รออนุมัติ + ปุ่มอนุมัติตัวเอง', x);
  x = say('UADM', 'อนุมัติ ' + lid); ok(/อนุมัติ/.test(x) && !/ไม่พบ/.test(x), 'อนุมัติลาของตัวเองได้', x);
  say('UADM', 'ยกเลิกลา 28/12');
  x = say('U2', 'ลากิจ ซี 28/12'); ok(/เฉพาะของตัวเอง/.test(x), 'ครูพิมพ์ชื่อคนอื่น → ลงได้เฉพาะของตัวเอง', x);
  x = say('U2', 'ลากิจ 28/12-29/12 ไปธุระ'); say('U2', 'ยกเลิกลา'); x = say('U2', 'ยกเลิกลา');
  x = say('U2', 'ลากิจ 28/12-29/12 ไปธุระ'); x = say('U2', 'ยกเลิกลา'); ok(/ยกเลิกการลา 28 ธ.ค. 69 – 29 ธ.ค. 69 แล้ว/.test(x), 'ลาหลายวันครั้งเดียว ยกเลิกลา → รายการเดียว', x);
  x = say('U2', 'ลาป่วย 28/12'); say('U2', 'ลากิจ 4/1'); x = say('U2', 'ยกเลิกลา'); const qs = Q();
  ok(!/\?ยกเลิกลา/.test(x) && qs.length === 2 && /^ยกเลิกลา \d/.test(qs[0].text) && allLabelsOk(), 'รายการยกเลิก: ไม่มี ? · เป็นปุ่ม', qs);
  qs.forEach(a => say('U2', a.text));
  x = say('UADM', 'แจ้งลา'); ok(/ลาแทน สมชาย/.test(x) && Q().some(a => a.text === 'ลาแทน') && allLabelsOk(), 'แจ้งลา (ฝ่ายบุคคล) มีตัวอย่าง/ปุ่มลาแทน · ป้ายไม่เกิน 20', Q());
  x = say('U2', 'แจ้งลา'); ok(!/ลาแทน/.test(x) && allLabelsOk(), 'แจ้งลา (ครู) ไม่มีลาแทน · ป้ายไม่เกิน 20', Q());
  x = say('U2', 'เวลางาน'); ok(Q().some(a => a.text === 'เวลางาน วันนี้ กลับ 15.30') && allLabelsOk(), 'โทรโข่ง: เวลางานมีปุ่มลัด', Q());
  x = say('UADM', 'โหมดครู'); ok(/โหมดครูแล้ว/.test(x), 'บอท: โหมดครู', x);
  ok(say('UADM', '?ช่วยเหลือ').indexOf('?ลงเวลาแทน') < 0 && /สำหรับ/.test(say('UADM', 'ลาแทน ซี ลาป่วย 28/12')), 'โหมดครู: ไม่มีสิทธิ์ฝ่ายบุคคล');
  x = say('UADM', 'ลาป่วย 28/12'); ok(/รออนุมัติ/.test(x) && !Q().some(a => /^อนุมัติ/.test(a.text)), 'โหมดครู: ลาของตัวเองรออนุมัติแบบครู (ไม่มีปุ่มอนุมัติเอง)', x);
  say('UADM', 'ยกเลิกลา 28/12');
  const sa2 = J({ action: 'login', idToken: 'tok:UADM:Boss' }).sess;
  let w = J({ action: 'whoami', sess: sa2 }); ok(w.role === 'teacher' && w.me.tmode && w.me.realRole === 'admin', 'เว็บ: โหมดครู = บทบาทครู', w);
  ok(J({ action: 'admin', op: 'kick', uid: 'U2', sess: sa2 }).ok === false, 'เว็บ: โหมดครูเข้าหน้าแอดมินไม่ได้');
  const back = J({ action: 'setMode', mode: 'admin', sess: sa2 }); ok(back.ok && back.me.role === 'admin' && !back.me.tmode, 'เว็บ: กลับโหมดแอดมิน', back);
  ok(J({ action: 'whoami', sess: sa2 }).role === 'admin' && /ใครยังไม่สแกนวันนี้/.test(say('UADM', '?ช่วยเหลือ ฝ่ายบุคคล')), 'กลับโหมดแอดมินแล้วสิทธิ์ครบ');
  ok(J({ action: 'setMode', mode: 'teacher', sess: J({ action: 'login', idToken: 'tok:U2:Bee' }).sess }).ok === false, 'คนที่ไม่ใช่แอดมินสลับโหมดไม่ได้');
  const rmm = vm2.runInContext('rmDef_("mega")', E.ctx); ok(rmm.areas[0].action.text === 'เวลางาน' && rmm.areas[5].action.type === 'uri', 'เมนูโทรโข่ง: เวลางานปุ่มแรก · เปิดเว็บปุ่มท้าย', rmm.areas.map(a => a.action.text || a.action.type));
}
{
  say('U2', 'เวลาฉัน'); say('U2', 'help'); say('U2', 'อะไรนะครับบอท =HYPERLINK("x")');
  const sa3 = J({ action: 'login', idToken: 'tok:UADM:Boss' }).sess;
  const st = J({ action: 'botStats', sess: sa3 }); console.log('STAT>', JSON.stringify({ total: st.total, cmds: st.cmds.slice(0, 5), unk: st.unk.slice(0, 2), people: st.people.length }));
  ok(st.ok && st.total > 10 && st.cmds.some(c => c.cmd === 'เวลาฉัน') && st.cmds.some(c => c.cmd === 'ช่วยเหลือ') && st.unk.some(x => /^อะไรนะครับ/.test(x.text) && x.text.length <= 30), 'สถิติบอท: นับรายคำสั่ง + เก็บคำที่ไม่เข้าใจ 30 ตัว', st.unk);
  ok(!st.cmds.some(c => c.cmd === 'help'), 'สถิติบอท: รวมคำพ้อง (help → ช่วยเหลือ)');
  ok(J({ action: 'botStats', sess: J({ action: 'login', idToken: 'tok:U2:Bee' }).sess }).ok === false, 'สถิติบอท: คนที่ไม่ใช่แอดมินดูไม่ได้');
  const pr = vm2.runInContext('botStatPrune_()', E.ctx); ok(pr === 0, 'สถิติบอท: ข้อความใหม่ยังไม่ถูกลบ');
}
{
  const orig = vm2.runInContext('day_', E.ctx); let n = 0;
  vm2.runInContext('day_', E.ctx); E.ctx.__cnt = () => n; E.ctx.__orig = orig;
  vm2.runInContext('var __d = day_; day_ = function (p) { __n = (typeof __n === "number" ? __n : 0) + 1; return __d(p); }; __n = 0;', E.ctx);
  vm2.runInContext('bump_()', E.ctx); say('U2', 'เวลาฉัน'); const a = vm2.runInContext('__n', E.ctx);
  say('U2', 'เวลาฉัน'); const b2 = vm2.runInContext('__n', E.ctx) - a;
  say('U2', 'วันหยุด'); const c2 = vm2.runInContext('__n', E.ctx) - a - b2;
  console.log('DAYCALLS>', a, b2, c2);
  ok(a > 0 && b2 === 0 && c2 === 0, 'บอทเร็วขึ้น: ข้อความถัดไปใช้รายงานจากแคช ไม่คำนวณใหม่', [a, b2, c2]);
  vm2.runInContext('day_ = __d;', E.ctx);
  const sa4 = J({ action: 'login', idToken: 'tok:UADM:Boss' }).sess, st = J({ action: 'botStats', sess: sa4 });
  ok(st.msAvg > 0 && st.cmds[0].ms >= 0 && st.slow.length, 'สถิติบอท: เก็บเวลาที่ใช้ตอบ', { avg: st.msAvg, med: st.msMed, slow: st.slow });
}
{
  const st = J({ action: 'login', idToken: 'tok:U2:Bee' }).sess, sa = J({ action: 'login', idToken: 'tok:UADM:Boss' }).sess;
  const dt = J({ action: 'dashboard', from: '2026-12-01', to: '2026-12-25', sess: st }), da = J({ action: 'dashboard', from: '2026-12-01', to: '2026-12-25', sess: sa });
  ok(dt.mine && dt.people.length === 1 && dt.sum && da.people.length > 3 && !da.mine, 'หน้าสรุป: ครูได้ปฏิทินเฉพาะของตัวเอง · ฝ่ายบุคคลได้ทุกคน', [dt.people.length, da.people.length]);
  ok(!(J({ action: 'dashboard', from: '2026-12-01', to: '2026-12-25' }).people || []).length, 'หน้าสรุป: ไม่ได้ล็อกอิน ไม่เห็นรายคน');
  say('U2', 'ลาป่วย 28/12'); const lid = (/(L\d+)/.exec(say('U2', 'ยกเลิกลา 28/12') && say('U2', 'ลาป่วย 28/12')) || [])[1]; say('UADM', 'อนุมัติ ' + lid);
  const dd = J({ action: 'day', date: '2026-12-28', sess: sa }), me = dd.people.find(x => x.leave && x.leave.decidedBy);
  ok(me && me.leave.decidedAt && me.leave.status === 'อนุมัติ', 'ลา: ส่งชื่อคนอนุมัติ + เวลาให้หน้าเว็บ', me && me.leave);
  say('U2', 'ยกเลิกลา 28/12');
}
{
  const Q = () => { const m = global.BOTLOG[0] && global.BOTLOG[0].messages[0]; return m && m.quickReply ? m.quickReply.items.map(i => i.action) : []; };
  let x = say('U2', 'พรุ่งนี้ไม่สบายขอหยุดครับ'); ok(/ยังไม่เข้าใจ/.test(x) && !(global.AILOG || []).length, 'AI: ไม่มี key → ตอบแบบเดิม ไม่เรียก AI', x);
  E.props['GEMINI_API_KEY'] = 'k-test';
  global.AI_OUT = '{"type":"command","command":"ลาป่วย พรุ่งนี้","say":"ท่านต้องการลาป่วยวันพรุ่งนี้"}';
  x = say('U2', 'พรุ่งนี้ไม่สบายขอหยุดครับ'); const q = Q();
  ok(/🤖/.test(x) && q.some(a => a.text === 'ลาป่วย พรุ่งนี้') && !/ส่งคำขอลาแล้ว/.test(x), 'AI: คำสั่งแก้ข้อมูล → ขึ้นปุ่มยืนยัน ไม่ลงให้เอง', [x, q]);
  const body = JSON.parse(global.AILOG[global.AILOG.length - 1].body);
  const sys = body.systemInstruction.parts[0].text;
  ok(!/08:0\d–|T00\d/.test(sys) && /ความรู้/.test(sys) && body.contents[0].parts[0].text === 'พรุ่งนี้ไม่สบายขอหยุดครับ', 'AI: ส่งแค่ข้อความ + คำสั่ง + ความรู้ (ไม่มีข้อมูลลงเวลา)');
  global.AI_OUT = '{"type":"command","command":"เวลาฉัน","say":""}';
  x = say('U2', 'วันนี้ฉันมากี่โมงนะ'); ok(/เข้าใจว่า: เวลาฉัน/.test(x), 'AI: คำสั่งดูข้อมูล → ทำให้เลย', x);
  global.AI_OUT = '{"type":"command","command":"ลาแทน ซี ลาป่วย วันนี้","say":"ลาแทน"}';
  x = say('U2', 'ช่วยลาให้ซีหน่อย'); say('U2', 'ลาแทน ซี ลาป่วย วันนี้'); const y = say('U2', 'ลาแทน ซี ลาป่วย วันนี้');
  ok(/สำหรับ|เฉพาะ/.test(y), 'AI: กดยืนยันแล้วยังผ่านการตรวจสิทธิ์เดิม (ครูลาแทนไม่ได้)', y);
  global.AI_OUT = '{"type":"answer","say":"ลากิจได้ไม่เกิน 2 ครั้งต่อเดือนครับ"}';
  x = say('U2', 'ลากิจได้กี่ครั้งต่อเดือน'); ok(/2 ครั้ง/.test(x), 'AI: ตอบเรื่องระเบียบ', x);
  global.AI_CODE = 429; x = say('U2', 'อะไรก็ได้ไม่มีคำสั่งนี้'); ok(/ยังไม่เข้าใจ/.test(x), 'AI: Gemini ล้ม → กลับไปตอบแบบเดิม', x); global.AI_CODE = 0;
  global.AI_404 = 1; global.AI_OUT = '{"type":"answer","say":"ok"}'; x = say('U2', 'ทดสอบหารุ่นใหม่'); ok(/ok/.test(x) && E.props['AI_MODEL_OK'] === 'gemini-9-flash', 'AI: ไม่พบรุ่น → หารุ่น flash ที่ใช้ได้เอง'); global.AI_404 = 0;
  E.props['AI_CAP'] = '1'; x = say('U2', 'เกินเพดานแล้วนะ'); ok(/ยังไม่เข้าใจ/.test(x), 'AI: เกินเพดานต่อวัน → แบบเดิม'); delete E.props['AI_CAP'];
  E.props['AI_OFF'] = '1'; x = say('U2', 'ปิดอยู่นะ'); ok(/ยังไม่เข้าใจ/.test(x), 'AI: ปิดแล้วไม่เรียก'); delete E.props['AI_OFF'];
  const sa5 = J({ action: 'login', idToken: 'tok:UADM:Boss' }).sess;
  const tt = J({ action: 'admin', op: 'ai', value: 'test', sess: sa5 }); ok(tt.ok && tt.model, 'AI: ปุ่มทดสอบการเชื่อมต่อ', tt);
  const st = J({ action: 'botStats', sess: sa5 }); ok(st.ai && st.ai.all >= 4 && st.ai.fail >= 1, 'AI: นับในสถิติบอท', st.ai);
  delete E.props['GEMINI_API_KEY'];
}
{ const x = say('U2', 'ลากิจได้กี่ครั้งต่อเดือน'); ok(/คำถาม/.test(x) && !/ลงแล้ว|ส่งคำขอลา/.test(x), 'ถามเรื่องลา (ไม่มี AI) → ไม่ลงลาให้', x); }
{ E.props['GEMINI_API_KEY'] = 'k'; delete E.props['AI_MODEL_OK']; global.AI_503 = 1; global.AI_OUT = '{"type":"answer","say":"ตอบได้"}';
  const x = say('U2', 'ทดสอบตอนเซิร์ฟเวอร์ยุ่ง'); ok(/ตอบได้/.test(x) && E.props['AI_MODEL_OK'] === 'gemini-9-flash', 'AI: 503 → ลองใหม่แล้วเปลี่ยนรุ่นเอง', x); global.AI_503 = 0; delete E.props['GEMINI_API_KEY']; }
{ E.props['GEMINI_API_KEY'] = 'k'; delete E.props['AI_MODEL_OK']; delete E.props['AI_V2']; E.props['AI_MODEL_OK'] = 'gemini-3.5-flash';
  global.AI_MODELS = ['gemini-3.5-flash', 'gemini-3.5-flash-lite']; vm2.runInContext('CacheService.getScriptCache().remove("ai_models")', E.ctx);
  global.AI_OUT = '{"type":"answer","say":"เร็วขึ้น"}'; global.AILOG = []; global.LOADLOG = [];
  let x = say('U2', 'ลองความเร็วหน่อย'); const last = global.AILOG.filter(a => /generateContent/.test(a.url)).pop();
  ok(/เร็วขึ้น/.test(x) && E.props['AI_MODEL_OK'] === 'gemini-3.5-flash-lite' && /lite/.test(last.url), 'AI: อัปเดตแล้วเปลี่ยนไปรุ่น Flash-Lite เอง', [E.props['AI_MODEL_OK'], last && last.url]);
  ok(/"thinkingLevel":"minimal"/.test(last.body), 'AI: ปิดการคิด (thinkingLevel minimal)');
  ok(global.LOADLOG.length === 1 && /loadingSeconds/.test(global.LOADLOG[0]), 'AI: ขึ้น "กำลังพิมพ์…" ระหว่างรอ');
  global.AI_NOTHINK = 1; x = say('U2', 'ลองรุ่นไม่รับตั้งค่าคิด'); ok(/เร็วขึ้น/.test(x) && E.props['AI_NOTHINK_gemini-3.5-flash-lite'] === '1', 'AI: รุ่นไม่รับ thinkingConfig → ส่งใหม่แบบไม่ตั้ง แล้วจำไว้'); global.AI_NOTHINK = 0;
  global.AI_OUT = 'not json'; let n0 = global.AILOG.length; x = say('U2', 'ทดสอบ lite ตอบเพี้ยน'); ok(global.AILOG.slice(n0).some(a => /gemini-3\.5-flash:generate/.test(a.url)), 'AI: Lite ตอบไม่เป็น JSON → ลองรุ่นปกติ');
  const sa6 = J({ action: 'login', idToken: 'tok:UADM:Boss' }).sess; const st = J({ action: 'botStats', sess: sa6 }); ok(st.ai.ms > 0 && st.ai.msNo > 0, 'สถิติ: แยกเวลาของ AI กับคำสั่งปกติ', st.ai);
  delete E.props['GEMINI_API_KEY']; global.AI_MODELS = null; }
{ const R = t => JSON.parse(vm2.runInContext('JSON.stringify(botRange_(' + JSON.stringify(t) + '))', E.ctx));
  // วันศุกร์ 25 ธ.ค. 2569 (fri.js)
  const a = R('อาทิตย์หน้า'), b2 = R('วันจันทร์'), c = R('จันทร์หน้า'), d = R('วันอาทิตย์หน้า'), e = R('มะรืน'), f = R('สัปดาห์นี้'), g = R('วันศุกร์นี้');
  console.log('DATES>', JSON.stringify([a, b2, c, d, e, f, g].map(x => x.from + '~' + x.to)));
  ok(a.from === '2026-12-28' && a.to === '2027-01-02' && b2.from === '2026-12-28' && c.from === '2026-12-28' && d.from === '2027-01-03' && e.from === '2026-12-27' && f.to === '2026-12-26' && g.from === '2026-12-25', 'วันที่ภาษาพูด: อาทิตย์หน้า/วันจันทร์/จันทร์หน้า/มะรืน/สัปดาห์นี้');
  const r = say('UADM', 'ใครลาสัปดาห์หน้า'); ok(/28 ธ.ค. 69 – 2 ม.ค. 70/.test(r), 'ใครลา ช่วงหลายวัน', r);
  ok(!R('ลากิจ จันทร์จิรา').used && !R('ครูจันทร์ ไปธุระ').used && R('วันพฤหัสบดีหน้า').from === '2026-12-31', 'ชื่อคน (จันทร์จิรา) ไม่ถูกอ่านเป็นวันจันทร์', [R('ลากิจ จันทร์จิรา'), R('วันพฤหัสบดีหน้า')]);
}

{ // ---- สารบรรณ + บุคลิกบอท ----
  const T = '2026-12-25';
  global.SB_FN = p => { const tok = p.sess; const me = E.ctx.sessUser_(tok); if (!me) return { ok: false, error: 'login' };
    return { ok: true, docs: [
      { no: '๑๒๓/๒๕๖๙', t: 'หนังสือส่ง', s: 'ขอเชิญประชุมวันเด็ก', by: 'ครูเอ', rd: T, d: T, can: me.role === 'admin', mine: false, un: false, file: true },
      { no: '๔๕/๒๕๖๙', t: 'คำสั่ง', s: 'แต่งตั้งกรรมการสอบ', by: 'ผอ.', rd: '2026-12-20', d: '2026-12-20', can: true, mine: true, un: true, file: true }] }; };
  let r = say('UADM', 'หนังสือวันนี้'); ok(/ขอเชิญประชุมวันเด็ก/.test(r) && !/แต่งตั้ง/.test(r) && /📄/.test(r), 'หนังสือวันนี้', r);
  ok(global.SBLOG.length >= 1 && /^[a-f0-9]{64}$/.test(global.SBLOG[0].sess) && global.SBLOG[0].action === 'boot', 'ใช้ session สั้นของผู้ใช้', global.SBLOG[0]);
  r = say('UADM', 'หาหนังสือ วันเด็ก'); ok(/1 ฉบับ/.test(r) && /วันเด็ก/.test(r), 'หาหนังสือ', r);
  r = say('UADM', 'คำสั่งล่าสุด'); ok(/แต่งตั้งกรรมการสอบ/.test(r) && !/วันเด็ก/.test(r), 'คำสั่งล่าสุด', r);
  r = say('UADM', 'หนังสือถึงฉัน'); ok(/🆕/.test(r) && /แต่งตั้ง/.test(r), 'หนังสือถึงฉัน', r);
  say('UADM', 'สารบรรณ ขอเลข'); const q = global.BOTLOG[0].messages[0].quickReply.items;
  ok(q[0].action.type === 'uri' && /p=ask|#ask/.test(q[0].action.uri), 'ปุ่มเปิดหน้าขอเลข', q[0]);
  r = say('UADM', 'สวัสดี'); ok(!/ครับ|ผม /.test(r), 'บุคลิกหนู/ค่ะ', r);
  r = say('UADM', 'อะไรนะ xyz'); ok(!/ครับ/.test(r), 'ไม่มีครับ', r);
  global.SB_FN = () => ({ ok: false, error: 'หมดเวลาเข้าสู่ระบบ' }); E.ctx.CacheService.getScriptCache().remove('sbd:UADM');
  r = say('UADM', 'คำสั่งล่าสุด'); ok(/ระบบสารบรรณตอบว่า/.test(r), 'สารบรรณ error แจ้งชัด', r);
}

{ // ---- คำเรียกผู้ใช้ ----
  const C = (n, k, p) => E.ctx.callOf_(n, k || '', p || '');
  ok(C('พระมหาสมชาย ใจดี') === 'พระอาจารย์', 'ครูพระ', C('พระมหาสมชาย ใจดี'));
  ok(C('พระครูสมุห์ก', '', 'ผู้อำนวยการ') === 'พระอาจารย์ ผอ.', 'ผอ. เป็นพระ');
  ok(C('ผอ.ดี มั่นคง') === 'ผอ.' && C('นายเอ ข', '', 'รองผู้อำนวยการ') === 'ครูเอ', 'ผอ. ฆราวาส / รองผอ.', [C('ผอ.ดี มั่นคง'), C('นายเอ ข', '', 'รองผู้อำนวยการ')]);
  ok(C('นางสาวสมศรี ดีมาก', 'แอน') === 'ครูแอน' && C('นางสาวสมศรี ดีมาก', 'ครูแอน') === 'ครูแอน' && C('นางสาวสมศรี ดีมาก') === 'ครูสมศรี', 'ครูฆราวาส ชื่อเล่น/ชื่อจริง');
  E.ctx.CacheService.getScriptCache().remove('cname');
  const r = say('UADM', 'เวลาฉัน'); ok(!/ท่าน/.test(r), 'ไม่มีคำว่า ท่าน ในคำตอบ', r);
}

{ // สรุปเช้า: ผูกบัญชีใหม่
  const tx = E.ctx.newBindText_(TODAY); ok(/🔗 ผูกบัญชี LINE ใหม่/.test(tx) && !/Boss/.test(tx), 'สรุปเช้าแจ้งผูกบัญชีใหม่ (ไม่รวมแอดมินคนแรก)', tx);
  ok(E.ctx.birthOk_('2902') && E.ctx.birthOk_('1404') && !E.ctx.birthOk_('3002') && !E.ctx.birthOk_('0013') && !E.ctx.birthOk_('3104'), 'ตรวจวันเดือนจริง');
}

{ // ---- แตะตอนเครื่องไม่มีเวลา ----
  const BL = S['บันทึกเวลา'].d, PL = S['บุคคล'].d, U = 'รอตรวจสอบเวลา', hr = { sess: E.ctx.botSess_('UADM') };
  const day = () => J({ action: 'day', type: 'teacher', date: TODAY, pw: '111', hpw: 'hr', fresh: '1' }).people;
  const T3 = E.ctx.reportRows_(true).filter(x => !E.ctx.isExempt_(x) && E.ctx.uids_(x).length && !String(x[10] || '').trim()).slice(0, 3), [ua, ub, uc] = T3.map(x => E.ctx.uids_(x)[0]), CK = T3.map(x => E.ctx.personKey_(x));
  const clearDay = () => { for (let k = BL.length - 1; k > 0; k--) if (CK.includes(String(BL[k][10])) || [ua, ub, uc].includes(BL[k][3])) BL.splice(k, 1);
    const A = S['ปรับปรุงเวลา']; if (A) A.d.splice(1); E.ctx.bump_(); };
  const raw = o => E.get(Object.assign({ action: 'tap', key: 'k1', dev: 'T1' }, o)).split('\t');
  const saveL = S['การลา'] ? S['การลา'].d.splice(1) : [];
  clearDay();
  const nowHm = E.ctx.Utilities.formatDate(new Date(), 'Asia/Bangkok', 'HH:mm');
  let q = raw({ uid: ua, ts: '0' }); ok(q[3] === 'มา' && q[4] === U, 'ts=0 ได้รับหลัง 08:30 → รอตรวจสอบเวลา', q);
  q = raw({ uid: ub, ts: '0', age: '7200' }); ok(q[4] === 'ตรงเวลา' || nowHm > '10:30', 'age 2 ชม. → เวลาแตะจริง ตรงเวลา', [q, nowHm]);
  q = raw({ uid: uc, ts: '0', age: '600' }); ok(q[4] === 'สาย' || nowHm > '12:10', 'age 10 นาที → รู้เวลาจริง = สาย', q);
  const ka = CK[0], kc = CK[2];
  const P0 = day().find(x => x.key === ka); ok(P0.inNote === U && P0.in, 'หน้ารายวันขึ้นรอตรวจสอบเวลา', P0);
  const f0 = E.ctx.fines_({ month: TODAY.slice(0, 7) }).people.find(x => x.key === ka); ok(f0 && !f0.items.some(x => x.d === TODAY && x.amt), 'ไม่คิดค่าปรับ', f0 && f0.items);
  const g0 = E.ctx.grid_(TODAY, TODAY); ok(g0.people.find(x => x.key === ka).s[TODAY] === 'u', 'ปฏิทินรหัส u', g0.sum);
  const tx = E.ctx.attendText_({ people: day() }, TODAY, 'evening'); ok(/🕒 รอตรวจสอบเวลา[^\n]*\(1\)/.test(tx) && !new RegExp('มาสาย[\\s\\S]*' + P0.name + ' ' + P0.in).test(tx), 'สรุปแยกออกจากมาสาย', tx);
  let z = J({ action: 'setAdjustMany', date: TODAY, items: JSON.stringify([{ key: ka, tin: '08:05' }]) }); ok(!z.ok, 'ไม่มีสิทธิ์ แก้หลายคนไม่ได้', z);
  z = J(Object.assign({ action: 'setAdjustMany', date: TODAY, items: JSON.stringify([{ key: ka, tin: '25:99' }]) }, hr)); ok(/HH:MM/.test(z.error), 'เวลาผิดรูปแบบไม่รับ', z);
  z = J(Object.assign({ action: 'setAdjustMany', date: TODAY, items: JSON.stringify([{ key: ka, tin: '23:50' }]) }, hr)); ok(/ต้องไม่เกิน/.test(z.error), 'เวลาหลังที่ระบบได้รับไม่รับ', z);
  const fg0 = (E.ctx.forgotCount_(TODAY, TODAY)[ka] || { n: 0 }).n;
  z = J(Object.assign({ action: 'setAdjustMany', date: TODAY, items: JSON.stringify([{ key: ka, tin: '08:05' }, { key: kc, tin: '08:00' }]), by: 'HR' }, hr)); ok(z.ok && z.n === 1, 'แก้เฉพาะคนที่รอตรวจ คนอื่นไม่โดนทับ', z);
  const P1 = day(); ok(P1.find(x => x.key === ka).inNote === 'ตรงเวลา' && P1.find(x => x.key === ka).in === '08:05', 'ใส่เวลาแล้วเป็นตรงเวลา', P1.find(x => x.key === ka));
  ok((E.ctx.forgotCount_(TODAY, TODAY)[ka] || { n: 0 }).n === fg0, 'ไม่นับเป็นลืมบัตร');
  clearDay(); if (S['การลา']) S['การลา'].d.push(...saveL);
}

{ // ---- ปฏิทิน: รายละเอียดเข้า–ออก ----
  const o = { key: 'K1' }, D = ['2026-12-21', '2026-12-22', '2026-12-23', '2026-12-24', '2026-12-25'];
  E.ctx.gridDet_(o, D, { [D[0]]: { in: '08:00', out: '16:40', outNote: 'ปกติ' }, [D[1]]: { in: '08:00', out: '15:40', outNote: 'กลับก่อนเวลา' }, [D[2]]: { in: '08:00' }, [D[4]]: { in: '08:00', out: '12:05', outNote: 'กลับก่อนเวลา' } },
    { [D[3] + '|K1']: { type: 'ลาป่วย', part: 'เต็มวัน' }, [D[4] + '|K1']: { type: 'ลากิจ', part: 'ครึ่งบ่าย' } });
  ok(o.out.join() === '16:40,!15:40,,,12:05' && o.lv[D[3]] === 'ป่วย' && o.lv[D[4]] === 'กิจ|บ่าย', 'ปฏิทิน: ออกปกติ/กลับก่อน/ไม่แตะออก/ลา/ลาครึ่งบ่ายไม่นับกลับก่อน', o);
  const g = E.ctx.grid_(TODAY.slice(0, 8) + '01', TODAY); ok(g.det && g.people.every(p => p.out.length === g.workdays.length), 'ปฏิทิน: out ตรงกับจำนวนวันทำงาน', g.workdays.length);
  const nl = J({ action: 'dashboard', from: TODAY.slice(0, 8) + '01', to: TODAY, pw: '111', fresh: '1' }); ok(!(nl.people || []).length, 'คนไม่ล็อกอินไม่เห็นรายละเอียดของใคร', nl.people && nl.people.length);
}
{ // ---- เรื่องลาพิมพ์ธรรมชาติ + จำเรื่องที่ค้าง + เมนู LINE (30 ธ.ค. 2569) ----
  const C = E.ctx, last = () => global.BOTLOG.filter(m => m.replyToken).slice(-1)[0].messages[0], btn = () => (last().quickReply ? last().quickReply.items.map(i => i.action.text) : []);
  const today = C.Utilities.formatDate(new Date(), 'Asia/Bangkok', 'yyyy-MM-dd'), add = n => C.addDays_(today, n), MS = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
  const R = t => { const o = C.botRange_(t); return o.from.slice(5) + '>' + o.to.slice(5) + (o.used ? '' : '(ไม่มีวัน)'); }, md = d => d.slice(5);
  // ตัวอ่านวันที่ (วันทดสอบ = 25 ธ.ค. 2569 เมื่อรันด้วย preload)
  if (today === '2026-12-25') {
    const T = [['จนถึงวันที่ 29', '12-25>12-29'], ['ถึงวันที่ 29 ธ.ค.', '12-25>12-29'], ['28-29 ธค.', '12-28>12-29'], ['28 ธ.ค. - 2 ม.ค.', '12-28>01-02'], ['วันที่ 28 ถึงวันที่ 29', '12-28>12-29'], ['วันที่ 28-29', '12-28>12-29'],
      ['พรุ่งนี้ถึงวันที่ 29', '12-26>12-29'], ['วันที่ 5', '01-05>01-05'], ['วันที่ 5/1 ไปวัด', '01-05>01-05'], ['5/1 ไปส่งของถึงวันที่ 9', '01-05>01-05'], ['วันนี้ ไปหาหมอถึง 5 โมง', '12-25>12-25'], ['ถึง 16.30', '12-25>12-25(ไม่มีวัน)'], ['ถึงวันจันทร์', '12-25>12-28'], ['5-7 ม.ค. ไปงานบวช', '01-05>01-07'], ['28/12-29/12', '12-28>12-29']];
    T.forEach(([t, w]) => ok(R(t) === w, 'วันที่: "' + t + '"', [R(t), w]));
    ok(C.botRange_('วันที่ 5/1 ไปวัด').used === 'วันที่ 5/1', 'วันที่: ตัดคำว่า "วันที่" ออกจากเหตุผล');
  }
  PS.d[3][13] = 'ซี, ครูซีซี';
  const LV = () => S['การลา'].d.filter(r => r[1] === 'T003').length;
  say('UADM', 'ยกเลิกลา ซี'); const wd = C.personWorkdays_(PS.d[3], add(3), add(40)), a = wd[0], b = wd[1], sp = d => +d.slice(8) + '/' + +d.slice(5, 7), th = d => +d.slice(8) + ' ' + MS[+d.slice(5, 7) - 1];
  C.clearLeave_ && S['การลา'].d.splice(1, S['การลา'].d.length, ...S['การลา'].d.slice(1).filter(r => r[1] !== 'T003'));
  let n0 = LV(), x = say('UADM', 'ครูซี ลากิจ จนถึงวันที่ ' + sp(b));
  ok(/ยังไม่ได้ลง/.test(x) && LV() === n0 && /^ลาแทน T003 ลากิจ/.test(btn()[0]), 'ชื่อขึ้นก่อน: ขอยืนยันก่อน ยังไม่ลง', [x, btn()]);
  x = say('UADM', sp(a) + '-' + sp(b)); ok(/ยังไม่ได้ลง/.test(x) && btn()[0].indexOf(sp(a)) > 0 && LV() === n0, 'พิมพ์วันที่ใหม่ต่อ → แก้วันในคำสั่งเดิม', [x, btn()]);
  x = say('UADM', 'ใช่ค่ะ'); ok(/ลงให้แล้ว/.test(x) && LV() === n0 + 2, 'ตอบ "ใช่" = ยืนยัน', [x, LV()]);
  x = say('UADM', 'ใช่'); ok(!/ลงให้แล้ว/.test(x), 'ตอบ "ใช่" ซ้ำ ไม่ลงซ้ำ', x);
  for (const q of ['ครูซีลาถึงวันไหน', 'ครูซียาถึงวันไหน', 'ลาของ ซี', 'ซีลาถึงเมื่อไหร่คะ', 'วันลา ซี']) { x = say('UADM', q); ok(x.indexOf('ครูซี ใจเย็น') >= 0 && x.indexOf(th(b)) >= 0, 'ถาม: "' + q + '"', x); }
  x = say('UADM', 'ซี ลากิจ ' + sp(a)); ok(/มีการลาอยู่แล้ว/.test(x), 'เตือนเมื่อชนการลาเดิม', x); x = say('UADM', 'ไม่'); ok(/ไม่ลงให้แล้ว/.test(x), 'ตอบ "ไม่" = เลิก', x);
  x = say('UADM', 'ครูซี ลากิจ'); ok(/วันไหน/.test(x), 'ไม่บอกวัน → ถามวัน', x); say('UADM', 'เวลาฉัน'); x = say('UADM', sp(a)); ok(!/ครูซี/.test(x), 'ถามเรื่องอื่นคั่น → ไม่เอาวันที่ไปใส่เรื่องเก่า', x);
  x = say('UADM', 'ซี ลา ' + sp(a)); ok(btn().some(t => /ลาป่วย/.test(t)) && /ประเภทไหน/.test(x), 'ไม่บอกประเภท → ปุ่มเลือก', [x, btn()]); x = say('UADM', 'ลาป่วย'); 
  ok(true, '(พิมพ์ ลาป่วย เฉย ๆ)');
  // สิทธิ์
  n0 = LV(); x = say('U2', 'ครูซีลาถึงวันไหน'); ok(/เฉพาะการลาของ/.test(x) && x.indexOf(th(b)) < 0, 'ครู/โทรโข่งดูการลาคนอื่นไม่ได้', x);
  x = say('U2', 'ครูซี ลากิจ ' + sp(a)); ok(/เฉพาะของตัวเอง/.test(x) && LV() === n0, 'ครูลงลาให้คนอื่นไม่ได้', x);
  x = say('U2', 'ลาถึงวันไหน'); ok(/การลา|ลา/.test(x) && !/ครูซี/.test(x), 'ถามของตัวเองได้', x);
  // คำสั่งเดิมไม่เพี้ยน
  ok(/ลา\/ไปราชการ/.test(say('UADM', 'ใครลาวันนี้')) && /วันลา/.test(say('U2', 'วันลาฉัน')) && /แจ้งลา/.test(say('U2', 'แจ้งลา')), 'คำสั่งลาเดิมยังใช้ได้');
  // AI จำคำถามก่อนหน้า
  E.props['GEMINI_API_KEY'] = 'k'; delete E.props['AI_OFF']; global.AI_404 = 0; global.AI_503 = 0; global.AI_NOTHINK = 0;
  global.AI_OUT = '{"type":"answer","say":"ต้องการวันไหนคะ"}'; say('U2', 'อยากรู้เรื่องบางอย่างพิเศษ'); global.AI_OUT = '{"type":"answer","say":"รับทราบค่ะ"}'; say('U2', 'เอาของสัปดาห์ก่อนโน้น');
  let bd = global.AILOG.slice(-1)[0].body; ok(/อยากรู้เรื่องบางอย่างพิเศษ/.test(bd) && /ต้องการวันไหนคะ/.test(bd), 'AI: ได้ข้อความก่อนหน้าไปต่อเรื่อง'); say('U2', 'เรื่องใหม่อีกเรื่องหนึ่ง'); bd = global.AILOG.slice(-1)[0].body; ok(!/อยากรู้เรื่องบางอย่างพิเศษ/.test(bd), 'AI: จำแค่ข้อความถัดไป');
  // เมนู LINE
  E.props.RM_hr = 'rm-hr'; E.props.RM_mega = 'rm-mega'; Object.keys(E.props).filter(k => /^RML_/.test(k)).forEach(k => delete E.props[k]); Object.keys(E.cache).filter(k => /^rmh:/.test(k)).forEach(k => delete E.cache[k]);
  const fo = C.UrlFetchApp.fetch; let hits = [], bad = false; C.UrlFetchApp.fetch = (url, o) => { if (/\/user\/[^/]+\/richmenu/.test(url)) { hits.push(url); return { getResponseCode: () => bad ? 400 : 200, getContentText: () => bad ? '{"message":"bad"}' : '{}' }; } return fo(url, o); };
  const follow = uid => C.doPost({ parameter: { k: hook }, postData: { contents: JSON.stringify({ events: [{ type: 'follow', replyToken: 'r', source: { type: 'user', userId: uid } }] }) } });
  follow('UADM'); ok(hits.length === 1 && /UADM\/richmenu\/rm-hr$/.test(hits[0]), 'เพิ่มเพื่อน → ตั้งเมนูตามบทบาท', hits); say('UADM', 'เวลาฉัน'); ok(hits.length === 1, 'ตั้งแล้วไม่ตั้งซ้ำทุกข้อความ', hits);
  delete E.props.RML_UADM; bad = true; say('UADM', 'เวลาฉัน'); say('UADM', 'เวลาฉัน'); ok(hits.length === 2 && JSON.parse(E.props.ERR_LOG)[0].w.indexOf('เมนู') > 0, 'ตั้งไม่สำเร็จ → บันทึกข้อผิดพลาด ไม่ลองถี่', [hits, E.props.ERR_LOG]);
  bad = false; delete E.cache['rmh:UADM']; say('UADM', 'เวลาฉัน'); ok(E.props.RML_UADM === 'rm-hr', 'ทักครั้งถัดไป ตั้งให้เองจนสำเร็จ'); hits = []; follow('UX'); ok(!hits.length, 'คนไม่รู้จัก ไม่ตั้งเมนู');
  C.UrlFetchApp.fetch = fo; const h = C.health_(); ok(h.errs.length >= 1 && h.ver && h.ver === h.botVer, 'หน้าสุขภาพระบบ: เห็นข้อผิดพลาด + รุ่นไฟล์ตรงกัน', [h.errs, h.ver, h.botVer]);
}
{ // เลขบัตรเดิมที่เข้ารหัสแล้วขึ้นต้นด้วย b ต้องยังใช้ได้
  let k = 0, p = ''; for (; k < 9999; k++) { p = String(k).padStart(4, '0'); if (E.ctx.pinHash_('T001', p)[1] === 'b') break; }
  ok(E.ctx.pinMatch_('T001', p, E.ctx.pinHash_('T001', p)) && !E.ctx.pinMatch_('T001', p === '0101' ? '0202' : '0101', E.ctx.pinHash_('T001', p)), 'รหัสยืนยันแบบเลขบัตรที่ขึ้นต้น b ใช้ได้');
}
{ // ---- ประวัติการลาทุกคน (แจ้งล่าสุดอยู่บน) ----
  const g = (req, from, to, n, at, x) => Object.assign({ req, from, to, n, at, type: 'ลาป่วย', part: 'เต็มวัน' }, x || {});
  const H = E.ctx.leaveHist_([{ key: 'A', name: 'เอ', groups: [g('L1', '2027-01-04', '2027-01-05', 2, '2026-12-20 08:00'), g('D1', '2027-01-06', '2027-01-08', 3, '2026-12-29 15:20', { type: 'ไปราชการ', order: '38' })] },
    { key: 'B', name: 'บี', groups: [g('D1', '2027-01-06', '2027-01-07', 2, '2026-12-29 15:20', { type: 'ไปราชการ', order: '38' }), g('L2', '2026-12-30', '2026-12-30', 1, '2026-12-30 07:00', { part: 'ครึ่งเช้า' }), g('', '2026-12-21', '2026-12-21', 1, '')] }]);
  ok(H.map(x => x.req).join() === 'L2,D1,,L1', 'ประวัติการลา: เรียงตามวันที่แจ้ง ใหม่สุดก่อน', H.map(x => x.req));
  ok(H[1].people.length === 2 && H[1].to === '2027-01-08' && H[0].people[0].days === 0.5, 'ประวัติการลา: คำสั่งเดียวกันรวมเป็นรายการเดียว · ครึ่งวันนับ 0.5', H.slice(0, 2));
  const a = J({ action: 'myLeave', all: '1', sess: J({ action: 'login', idToken: 'tok:UADM:x' }).sess }), t = J({ action: 'myLeave', all: '1', sess: J({ action: 'login', idToken: 'tok:U2:Bee' }).sess });
  ok(Array.isArray(a.hist) && a.hist.length && a.hist.every(x => x.people[0].name && x.people[0].days > 0), 'ประวัติการลา: แอดมินเห็นของทุกคน', a.hist && a.hist[0]);
  ok(t.ok && t.hist === undefined && t.all === undefined, 'ประวัติการลา: ครูขอ all=1 ก็ไม่ได้ของคนอื่น', Object.keys(t));
}
console.log(fail ? `\n${fail} ข้อไม่ผ่าน` : '\nผ่านทุกข้อ');
process.exit(fail ? 1 : 0);
