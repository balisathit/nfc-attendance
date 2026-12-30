// Gift.gs — ของขวัญปีใหม่ผ่าน MONDAY: ลงทะเบียน · เช็ก · จ่ายออก
// เปิด/ปิด และเปลี่ยนชีตประจำปี: หน้าเว็บ → แอดมิน → บอท MONDAY → 🎁 ของขวัญปีใหม่ (ไม่ต้องแก้โค้ด)
// เขียนเฉพาะชีตทะเบียนของขวัญ ไม่แตะชีตลงเวลา · ลบไฟล์นี้ได้ MONDAY ทำงานต่อตามปกติ

const GIFT_TAB = 'ทะเบียน', GIFT_TAB_SP = 'ของขวัญครู';
const GIFT_CACHE_SEC = 20;                                // แก้ชีตแล้วบอทเห็นภายใน 20 วินาที

// คืนคำตอบ ถ้าเป็นคำถามเรื่องของขวัญ · ไม่ใช่ → null (ให้ MONDAY ทำงานตามปกติ)
function giftCmd_(text) {
  let q;
  try {
    q = giftParse_(text);
    if (!q) return null;
    if (!botFlag_('GIFT_ON')) {                          // ปิดอยู่ → บอกเฉพาะคำสั่งบันทึก นอกนั้นปล่อยให้ MONDAY
      if (!q.write || q.type === 'bad') return null;
      BOT_STAT_.cmd = 'ของขวัญ';
      return 'ระบบของขวัญปีใหม่ปิดอยู่ค่ะ ยังไม่ได้บันทึกให้\nถ้าถึงช่วงจัดงานแล้ว แจ้งแอดมินให้เปิดในหน้าเว็บนะคะ';
    }
  } catch (e) { console.log('Gift: ' + e.message); return null; }
  BOT_STAT_.cmd = 'ของขวัญ';
  try { return q.write ? giftWrite_(q) : giftAnswer_(q, giftRows_()); }
  catch (e) { BOT_STAT_.err = true; return '⚠️ เปิดทะเบียนของขวัญไม่ได้ค่ะ: ' + e.message; }
}

function giftParse_(text) {
  const dr = giftParseDraw_(text);
  if (dr) return dr;
  let s = String(text || '').replace(/[๐-๙]/g, d => '๐๑๒๓๔๕๖๗๘๙'.indexOf(d)).replace(/\s+/g, ' ').trim();
  const m = /^(ของขวัญ|ข)(?=[\s.\d]|สรุป|[มป]\.?\s*\d|ประถม|$)[\s.]*/.exec(s);
  if (m) s = s.slice(m[0].length).trim();
  const o = giftParseOut_(s);
  if (o) return o;
  const w = giftParseWrite_(s);
  if (w) return w;
  const n = s.replace(/^(เลขที่|เลข)\s*(?=\d)/, '');
  if (/^\d{1,3}(?:[\s,]+\d{1,3})*$/.test(n)) return { type: 'num', nums: n.split(/[\s,]+/).map(Number).filter((x, i, a) => a.indexOf(x) === i).slice(0, 40) };
  const r = /^([มป])\.?\s*(\d)(?:\s*\/\s*(\d{1,2}))?$/.exec(s);
  if (r) return { type: 'room', room: r[1] + '.' + r[2] + (r[3] ? '/' + Number(r[3]) : '') };
  if (/^(ประถม|ป\.?)\s*ดอนจั่น$/.test(s)) return { type: 'room', room: 'ประถมดอนจั่น' };
  if (!m) return null;
  if (!s) return { type: 'help' };
  if (/^(สรุป|ทั้งหมด|ยอด|ยอดรวม)$/.test(s)) return { type: 'sum' };
  return s.length >= 2 ? { type: 'name', name: s } : { type: 'help' };
}

// ผลจับฉลาก (คนก่อน ของทีหลัง · บรรทัดละคน): 31 ได้ 45 · 31 ได้ พิเศษ 5 · ยกเลิก 31 ได้ 45 · ใครได้ 45 · 31 ได้อะไร · ใครยังไม่จับ
function giftParseDraw_(text) {
  const L = String(text || '').replace(/[๐-๙]/g, d => '๐๑๒๓๔๕๖๗๘๙'.indexOf(d)).split(/\r?\n/)
    .map(x => x.replace(/^\s*[?？]?\s*(ข(?=[\s\d]))?/, '').replace(/\s+/g, ' ').replace(/\s*(ครับ|ค่ะ|คะ)$/, '').trim()).filter(x => x);
  if (!L.length) return null;
  if (L.length === 1) {
    let m = /^ใคร(?:จับ)?ได้\s*(พิเศษ)?\s*(\d{1,3})$/.exec(L[0]);
    if (m) return { type: 'who', sp: !!m[1], no: Number(m[2]) };
    m = /^(\d{1,3})\s*(?:จับ)?ได้\s*(อะไร|ไร|กล่องไหน|เลขอะไร)/.exec(L[0]);
    if (m) return { type: 'got', no: Number(m[1]) };
    if (/^ใครยังไม่(ได้)?จับ/.test(L[0])) return { type: 'left' };
  }
  const isDraw = x => /^(ยกเลิก\s*)?\d{1,3}\s*(จับ)?ได้/.test(x);
  if (!L.some(isDraw)) return null;
  const items = [], bad = [];
  L.slice(0, 40).forEach(x => {
    const m = /^(ยกเลิก\s*)?(\d{1,3})\s*(?:จับ)?ได้\s*(พิเศษ|กล่อง|เลข)?\s*(\d{1,3})$/.exec(x);
    if (m) items.push({ undo: !!m[1], p: Number(m[2]), sp: m[3] === 'พิเศษ', b: Number(m[4]) }); else bad.push(x.slice(0, 40));
  });
  if (L.length > 40) bad.push('… เกิน 40 บรรทัด อีก ' + (L.length - 40) + ' บรรทัด');
  return { type: 'draw', write: true, items, bad };
}
const giftSp_ = n => 'พิเศษ ' + ('0' + n).slice(-2);

// จ่ายของออก: ออก 34 67 · ออก พิเศษ 5 · ออก 34 พิเศษ 5 · ยกเลิกออก 34 · เหลือ
function giftParseOut_(s) {
  if (/^(ของ)?(เหลือ|คงเหลือ)(เท่าไร|เท่าไหร่|อะไรบ้าง|อะไร|กี่ชิ้น)?$/.test(s)) return { type: 'stock' };
  const m = /^(ยกเลิก\s*)?(?:จ่าย)?ออก(?:แล้ว)?\s*(?=\d|พิเศษ\s*\d)/.exec(s);
  if (!m) return null;
  const r = s.slice(m[0].length).replace(/\s*(ครับ|ค่ะ|คะ)$/, '').replace(/\s*แล้ว$/, '');
  const ask = /^([\d\s,]+?)\s*(หรือ)?(ยัง|ไหม|มั้ย)/.exec(r);
  if (ask) return { type: 'num', nums: giftNums_(ask[1]).filter(n => n < 1000) };
  if (!/^(?:พิเศษ\s*)?\d{1,3}(?:[\s,]+(?:พิเศษ\s*)?\d{1,3})*$/.test(r)) return /^\d{1,2}[.:]\d{2}/.test(r) ? null : { type: 'bad', write: true, help: 'ออก 34 67\nออก พิเศษ 5' };
  const items = []; let sp = false;                      // หลังคำว่า พิเศษ ถือเป็นของขวัญครูทั้งหมด
  (r.match(/พิเศษ|\d+/g) || []).forEach(t => { if (t === 'พิเศษ') { sp = true; return; } const n = Number(t); if (!items.some(x => x.sp === sp && x.n === n)) items.push({ sp, n }); });
  return { type: 'out', write: true, undo: !!m[1], items: items.slice(0, 60) };
}

const giftNums_ = t => t.split(/[\s,]+/).filter(x => x).map(Number).filter((x, i, a) => a.indexOf(x) === i);
const GIFT_LIST = /^\d{1,3}(?:[\s,]+\d{1,3})*$/;
// คำสั่งบันทึก: ส่ง 31 45 · ส่ง 31 กระบอกน้ำ 120 · ยกเลิกส่ง 31 · ลงชื่อ 901 ชื่อ ม.1/1
function giftParseWrite_(s) {
  const bad = help => ({ type: 'bad', write: true, help });
  let m = /^(ยกเลิก\s*ส่ง(?:ของ)?|ส่งของ|ส่งแล้ว|ส่ง|ลงทะเบียน)\s*(?=\d)/.exec(s);
  if (m) {
    const undo = /^ยกเลิก/.test(m[1]);
    let r = s.slice(m[0].length).trim();
    // เป็นคำถาม เช่น "ส่ง 31 หรือยัง" → แค่ดู ไม่บันทึก
    if (/ยัง|ไหม|มั้ย|หรือเปล่า|รึเปล่า|[?？]/.test(r)) { const ns = (r.match(/\d+/g) || []).filter(x => x.length < 4).join(' '); return ns ? { type: 'num', nums: giftNums_(ns) } : null; }
    r = r.replace(/\s*(นะ)?(ครับ|ค่ะ|คะ|จ้า)$/, '').replace(/\s*แล้ว$/, '').trim();
    if (GIFT_LIST.test(r)) return { type: undo ? 'undo' : 'send', write: true, nums: giftNums_(r).slice(0, 40) };
    if (undo) return bad('ยกเลิกส่ง 31');
    m = /^(\d{1,3})(?!\d)\s*([^\d\s,].*)$/.exec(r);
    if (!m) return bad('ส่ง 31 45 502  หรือ  ส่ง 31 กระบอกน้ำ 120\n(ใส่ของข้างในได้ทีละเลข)');
    const it = /^(.*?)(?:\s*ราคา)?\s*(\d+(?:\.\d+)?)\s*(?:บาท|บ\.|฿)?$/.exec(m[2]);
    return { type: 'send', write: true, nums: [Number(m[1])], item: (it && it[1] ? it[1] : m[2]).trim().slice(0, 100), price: it && it[1] ? Number(it[2]) : '' };
  }
  // พิมพ์สั้น "ยกเลิก 1" / "ยกเลิก1 2" = ยกเลิกส่ง (มี / หรือคำอื่นต่อท้าย → ปล่อยให้ MONDAY)
  m = /^ยกเลิก\s*(\d{1,3}(?:[\s,]+\d{1,3})*)(?:\s*(?:ครับ|ค่ะ|คะ))?$/.exec(s);
  if (m) return { type: 'undo', write: true, nums: giftNums_(m[1]).slice(0, 40) };
  m = /^ลงชื่อ\s*(\d{3})(?!\d)\s*(.*)$/.exec(s);
  if (m) {
    const r = /^(.+?)\s*(?:ห้อง\s*)?([มป]\.?\s*\d(?:\s*\/\s*\d{1,2})?|(?:ประถม|ป\.)\s*ดอนจั่น)$/.exec(m[2]);
    if (!r) return bad('ลงชื่อ 901 สามเณรสมชาย ใจดี ม.1/1');
    const k = /^([มป])\.?\s*(\d)(?:\s*\/\s*(\d+))?$/.exec(r[2]);
    return { type: 'reg', write: true, no: Number(m[1]), name: r[1].trim().slice(0, 80), room: k ? k[1] + '.' + k[2] + (k[3] ? '/' + Number(k[3]) : '') : 'ประถมดอนจั่น' };
  }
  return /^(ส่ง|ลงทะเบียน|ลงชื่อ|ยกเลิกส่ง)$/.test(s) ? { type: 'help' } : null;
}

const giftId_ = v => (/\/d\/([\w-]{20,})/.exec(String(v || '')) || /^([\w-]{20,})$/.exec(String(v || '').trim()) || [])[1] || '';
const giftInfo_ = () => ({ sheet: giftId_(settings_().GIFT_SHEET_ID) });
// ตรวจว่าเปิดชีตได้ แท็บ/คอลัมน์ครบ และมีสิทธิ์แก้ (เพิ่มคอลัมน์บันทึกให้ถ้ายังไม่มี)
function giftCheck_(id) {
  giftCols_(giftSheet_(GIFT_TAB, id)); giftColsSp_(giftSheet_(GIFT_TAB_SP, id));
  CacheService.getScriptCache().remove('gift1');
}
function giftSheet_(tab, id) {
  tab = tab || GIFT_TAB;
  id = id || giftId_(settings_().GIFT_SHEET_ID);
  if (!id) throw new Error('ยังไม่ได้ใส่ลิงก์ชีตของขวัญในหน้าแอดมิน');
  const sh = SpreadsheetApp.openById(id).getSheetByName(tab);
  if (!sh) throw new Error('ไม่พบชีต "' + tab + '"');
  return sh;
}
// หาคอลัมน์จากหัวตาราง · add = คอลัมน์ที่ยังไม่มีให้เพิ่มท้ายตาราง
function giftHead_(sh, need, add) {
  const head = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0].map(x => String(x).trim());
  add.forEach(n => {
    if (head.indexOf(n) >= 0) return;
    if (sh.getMaxColumns() <= head.length) sh.insertColumnAfter(sh.getMaxColumns());
    head.push(n); sh.getRange(1, head.length).setValue(n).setFontWeight('bold');
  });
  const c = {};
  need.concat(add).forEach(n => { c[n] = head.indexOf(n); if (c[n] < 0) throw new Error('ไม่พบคอลัมน์ "' + n + '"'); });
  return c;
}
const giftCols_ = sh => giftHead_(sh, ['เลข', 'ห้อง', 'ชื่อเจ้าของ', 'ส่งของ', 'ของที่แจ้ง', 'ราคา', 'เลขผู้รับ', 'ผลตรวจ'], ['ผู้บันทึก', 'เวลาบันทึก', 'ผู้บันทึกผลจับ', 'เวลาจับ', 'จ่ายออก']);
const giftColsSp_ = sh => giftHead_(sh, ['เลข', 'ครูผู้ให้', 'ของขวัญ', 'เลขผู้โชคดี'], ['ผู้บันทึกผลจับ', 'เวลาจับ', 'จ่ายออก']);
const giftSent_ = x => x === true || /^(✓|✔|✅|\/|1|true|ส่งแล้ว|ส่ง)$/i.test(String(x).trim());
const giftSafe_ = t => /^[=+\-@]/.test(t) ? "'" + t : t;

function giftWrite_(q) {
  if (q.type === 'bad') return 'หนูยังไม่ได้บันทึกค่ะ พิมพ์แบบนี้นะคะ\n' + q.help;
  if (q.type === 'draw' && !q.items.length) return 'หนูยังไม่ได้บันทึกค่ะ พิมพ์ คนก่อน ของทีหลัง นะคะ\n31 ได้ 45\n31 ได้ พิเศษ 5';
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(15000)) return '⚠️ มีคนกำลังบันทึกอยู่ ยังไม่ได้บันทึกให้ค่ะ ลองพิมพ์ใหม่อีกครั้งนะคะ';
  try {
    const sh = giftSheet_(), c = giftCols_(sh), v = sh.getDataRange().getValues();
    const by = (typeof VIEWER_ !== 'undefined' && VIEWER_ && VIEWER_.name) || 'ไม่ทราบชื่อ', at = Utilities.formatDate(new Date(), 'Asia/Bangkok', 'dd/MM HH:mm');
    const idx = n => v.findIndex((r, i) => i > 0 && Number(r[c['เลข']]) === n);
    const set = (i, name, val) => { sh.getRange(i + 1, c[name] + 1).setValue(val); v[i][c[name]] = val; };
    const G = (i, name) => String(v[i][c[name]] == null ? '' : v[i][c[name]]).trim();
    const who = i => giftNo_(Number(v[i][c['เลข']])) + ' ' + G(i, 'ชื่อเจ้าของ') + ' (' + G(i, 'ห้อง') + ')';
    const stamp = (i, t) => { set(i, 'ผู้บันทึก', giftSafe_((t || '') + by)); set(i, 'เวลาบันทึก', "'" + at); };
    const done = [], old = [], miss = [];

    if (q.type === 'out') return giftOut_(q, { c, v, by, at, idx, set, G });
    if (q.type === 'draw') return giftDraw_(q, { sh, c, v, by, at, idx, set, G, who });

    if (q.type === 'reg') {
      const i = q.no >= 900 ? idx(q.no) : -1;
      if (i < 0) return 'ลงชื่อได้เฉพาะเลขสำรอง 901–924 ค่ะ';
      if (G(i, 'ชื่อเจ้าของ')) return 'เลขนี้มีเจ้าของแล้วค่ะ\n' + who(i) + '\nเลือกเลขสำรองอื่นนะคะ';
      if (!v.some((r, j) => j > 0 && Number(r[c['เลข']]) < 900 && String(r[c['ห้อง']]).trim() === q.room)) return 'ไม่มีห้อง ' + q.room + ' ในทะเบียนค่ะ ยังไม่ได้บันทึกให้';
      const nz = t => String(t).replace(/\s+/g, '').replace(/^(สามเณร|พระ|ด\.ช\.|เด็กชาย)/, '');
      const dup = v.findIndex((r, j) => j > 0 && nz(r[c['ชื่อเจ้าของ']]) === nz(q.name) && String(r[c['ห้อง']]).trim() === q.room);
      if (dup > 0) return 'มีชื่อนี้ในทะเบียนแล้วค่ะ ใช้เลขเดิมได้เลย\n' + who(dup);
      set(i, 'ชื่อเจ้าของ', giftSafe_(q.name)); set(i, 'ห้อง', q.room); stamp(i, 'ลงชื่อโดย ');
      return { text: '🎁 ลงชื่อแล้วค่ะ\n' + who(i) + '\nยังไม่ได้ลงว่าส่งของ ถ้าส่งแล้วกดปุ่มด้านล่าง', quick: [['ส่งของแล้ว', '?ส่ง ' + q.no]] };
    }

    q.nums.forEach(n => {
      const i = idx(n);
      if (i < 0) return miss.push(giftNo_(n) + ' ไม่มีเลขนี้ในทะเบียน');
      if (!G(i, 'ชื่อเจ้าของ')) return miss.push(giftNo_(n) + ' ยังไม่มีชื่อ พิมพ์ ลงชื่อ ' + n + ' ชื่อ ห้อง ก่อน');
      const has = giftSent_(v[i][c['ส่งของ']]);
      if (q.type === 'undo') {
        if (!has) return miss.push(who(i) + ' ยังไม่ได้ลงว่าส่ง');
        if (giftSent_(v[i][c['จ่ายออก']])) return miss.push(who(i) + ' กล่องนี้จ่ายออกไปแล้ว ต้องยกเลิกออกก่อน (ยกเลิกออก ' + n + ')');
        if (G(i, 'เลขผู้รับ') || v.some((r, j) => j > 0 && r[c['เลขผู้รับ']] !== '' && Number(r[c['เลขผู้รับ']]) === n)) return miss.push(who(i) + ' จับฉลากไปแล้ว ต้องยกเลิกผลจับก่อน (เช่น ยกเลิก 31 ได้ 45)');
        ['ส่งของ', 'ของที่แจ้ง', 'ราคา'].forEach(k => set(i, k, ''));
        stamp(i, 'ยกเลิกโดย '); return done.push(i);
      }
      if (has) {
        if (q.item && !G(i, 'ของที่แจ้ง')) { set(i, 'ของที่แจ้ง', giftSafe_(q.item)); if (q.price !== '') set(i, 'ราคา', q.price); return old.push(who(i) + '\n   ส่งไว้แล้ว เพิ่มของข้างในให้: ' + q.item + (q.price !== '' ? ' ' + q.price + ' บาท' : '')); }
        return old.push(who(i) + '\n   ส่งไว้แล้ว' + (G(i, 'ผู้บันทึก') ? ' (' + G(i, 'ผู้บันทึก') + ' ' + G(i, 'เวลาบันทึก').replace(/^'/, '') + ')' : ''));
      }
      set(i, 'ส่งของ', '✓');
      if (q.item) set(i, 'ของที่แจ้ง', giftSafe_(q.item));
      if (q.item && q.price !== '') set(i, 'ราคา', q.price);
      stamp(i); done.push(i);
    });
    const rooms = done.map(i => G(i, 'ห้อง')).filter((x, i, a) => a.indexOf(x) === i);
    const tally = rooms.map(k => { const L = v.filter((r, j) => j > 0 && String(r[c['ห้อง']]).trim() === k && String(r[c['ชื่อเจ้าของ']]).trim()); return k + ' ส่งแล้ว ' + L.filter(r => giftSent_(r[c['ส่งของ']])).length + '/' + L.length; });
    const part = [];
    if (done.length) part.push((q.type === 'undo' ? '↩️ ยกเลิกแล้ว ' : '✅ ลงทะเบียนแล้ว ') + done.length + '\n' + done.map(who).join('\n') + (q.item && done.length ? '\nของข้างใน: ' + q.item + (q.price !== '' ? ' ' + q.price + ' บาท' : '') : ''));
    if (old.length) part.push('ℹ️ ' + old.join('\n'));
    if (miss.length) part.push('⚠️ ไม่ได้บันทึก\n' + miss.join('\n'));
    if (tally.length) part.push('🎁 ' + tally.join('\n🎁 '));
    const list = done.map(i => Number(v[i][c['เลข']])).join(' ');
    return { text: part.join('\n\n'), quick: (done.length ? [q.type === 'undo' ? ['ลงใหม่', '?ส่ง ' + list] : ['↩️ ยกเลิก', '?ยกเลิกส่ง ' + list]] : []).concat(rooms.slice(0, 3).map(k => ['ดูทั้งห้อง ' + k, '?ข ' + k])) };
  } finally {
    try { SpreadsheetApp.flush(); CacheService.getScriptCache().remove('gift1'); } catch (e) {}
    lock.releaseLock();
  }
}

// นับของ: กล่องที่ลงทะเบียนและไม่ถูกตีคืน · ออก = ติ๊กจ่ายออก หรือมีเลขผู้รับ
function giftCount_(v, c) {
  const L = v.filter((r, j) => j > 0 && giftSent_(r[c['ส่งของ']]) && String(r[c['ผลตรวจ']]).trim() !== 'ไม่ผ่าน');
  const out = L.filter(r => giftSent_(r[c['จ่ายออก']]) || Number(r[c['เลขผู้รับ']]) > 0).length;
  return 'ออกแล้ว ' + out + '/' + L.length + ' เหลือ ' + (L.length - out);
}
// จ่ายของออก (เรียกจาก giftWrite_ ซึ่งล็อกไว้แล้ว)
function giftOut_(q, x) {
  const { c, v, by, at, idx, set, G } = x, ok = [], bad = [];
  let S = null;
  q.items.forEach(it => {
    const lab = it.sp ? giftSp_(it.n) : giftNo_(it.n), no = t => bad.push(lab + ' ' + t);
    let get, put, rcv;
    if (it.sp) {
      if (!S) { const sh = giftSheet_(GIFT_TAB_SP); S = { sh, k: giftColsSp_(sh), v: sh.getDataRange().getValues() }; }
      const i = S.v.findIndex((r, j) => j > 0 && Number((/\d+/.exec(String(r[S.k['เลข']])) || [])[0]) === it.n);
      if (i < 0) return no('ไม่มีเลขนี้');
      get = k => String(S.v[i][S.k[k]] == null ? '' : S.v[i][S.k[k]]).trim();
      put = (k, val) => { S.sh.getRange(i + 1, S.k[k] + 1).setValue(val); S.v[i][S.k[k]] = val; };
      rcv = get('เลขผู้โชคดี');
    } else {
      const i = idx(it.n);
      if (i < 0 || !G(i, 'ชื่อเจ้าของ')) return no('ไม่มีเลขนี้ในทะเบียน');
      if (!q.undo && !giftSent_(v[i][c['ส่งของ']])) return no('ยังไม่ได้ลงทะเบียนว่าส่ง (พิมพ์ ส่ง ' + it.n + ' ก่อน)');
      if (!q.undo && G(i, 'ผลตรวจ') === 'ไม่ผ่าน') return no('ของไม่ผ่าน ใช้แลกไม่ได้');
      get = k => G(i, k); put = (k, val) => set(i, k, val); rcv = get('เลขผู้รับ');
    }
    const was = giftSent_(get('จ่ายออก'));
    if (q.undo && !was) return no(rcv ? 'มีผู้รับคือ ' + giftNo_(Number(rcv)) + ' ให้พิมพ์ ยกเลิก ' + Number(rcv) + ' ได้ ' + (it.sp ? 'พิเศษ ' : '') + it.n : 'ยังไม่ได้ออก');
    if (!q.undo && (was || rcv)) return no('ออกไปแล้ว' + (get('เวลาจับ') ? ' ' + get('เวลาจับ').replace(/^'/, '') : '') + ' เช็กเลขบนกล่องอีกครั้งนะคะ');
    put('จ่ายออก', q.undo ? '' : '✓'); put('ผู้บันทึกผลจับ', giftSafe_((q.undo ? 'ยกเลิกโดย ' : '') + by)); put('เวลาจับ', "'" + at);
    ok.push(it);
  });
  const name = L => L.map(t => t.sp ? giftSp_(t.n) : giftNo_(t.n)).join('  '), a = ok.filter(t => !t.sp).map(t => t.n), b = ok.filter(t => t.sp).map(t => t.n);
  const part = [];
  if (bad.length) part.push('⚠️ ไม่ได้บันทึก ' + bad.length + '\n' + bad.join('\n'));
  if (ok.length) part.push((q.undo ? '↩️ ยกเลิกออกแล้ว ' : '📤 ออกแล้ว ') + ok.length + '\n' + name(ok));
  part.push('🎁 ของแลก ' + giftCount_(v, c));
  const back = (q.undo ? '?ออก ' : '?ยกเลิกออก ') + a.join(' ') + (b.length ? (a.length ? ' ' : '') + 'พิเศษ ' + b.join(' ') : '');
  return { text: part.join('\n\n'), quick: (ok.length ? [[q.undo ? 'ออกใหม่' : '↩️ ยกเลิก', back]] : []).concat([['เหลืออะไรบ้าง', '?เหลือ']]) };
}

// บันทึกผลจับ (เรียกจาก giftWrite_ ซึ่งล็อกไว้แล้ว)
function giftDraw_(q, x) {
  const { c, v, by, at, idx, set, G, who } = x, num = z => z === '' || z == null ? 0 : Number(z) || 0;
  let S = null;                                          // ชีตของขวัญครู เปิดเมื่อมีรางวัลพิเศษเท่านั้น
  const sp = () => { if (!S) { const sh = giftSheet_(GIFT_TAB_SP), k = giftColsSp_(sh); S = { sh, k, v: sh.getDataRange().getValues() }; } return S; };
  const spNo = r => Number((/\d+/.exec(String(r[sp().k['เลข']])) || [])[0] || 0);
  const setSp = (i, name, val) => { S.sh.getRange(i + 1, S.k[name] + 1).setValue(val); S.v[i][S.k[name]] = val; };
  const done = [], undone = [], bad = q.bad.map(t => '"' + t + '" อ่านไม่ออก'), back = [];
  q.items.forEach(it => {
    const lab = giftNo_(it.p) + ' ได้ ' + (it.sp ? giftSp_(it.b) : giftNo_(it.b)), no = t => bad.push(lab + '\n   ' + t);
    const p = idx(it.p);
    if (p < 0 || !G(p, 'ชื่อเจ้าของ')) return no('ไม่พบเลขคูปอง ' + giftNo_(it.p));
    if (it.sp) {
      const t = sp(), i = t.v.findIndex((r, j) => j > 0 && spNo(r) === it.b);
      if (i < 0) return no('ไม่มี ' + giftSp_(it.b));
      const cur = num(t.v[i][t.k['เลขผู้โชคดี']]);
      if (it.undo) {
        if (cur !== it.p) return no('ไม่ได้บันทึกไว้แบบนี้' + (cur ? ' (ผู้ได้คือ ' + giftNo_(cur) + ')' : ''));
        setSp(i, 'เลขผู้โชคดี', ''); setSp(i, 'ผู้บันทึกผลจับ', giftSafe_('ยกเลิกโดย ' + by)); setSp(i, 'เวลาจับ', "'" + at);
        undone.push(who(p) + ' → ' + giftSp_(it.b)); return back.push(lab);
      }
      if (cur === it.p) return no('บันทึกไว้แล้ว');
      if (cur) return no(giftSp_(it.b) + ' มีผู้ได้แล้ว: ' + who(idx(cur)));
      const prev = t.v.filter((r, j) => j > 0 && num(r[t.k['เลขผู้โชคดี']]) === it.p).map(r => giftSp_(spNo(r)));
      setSp(i, 'เลขผู้โชคดี', it.p); setSp(i, 'ผู้บันทึกผลจับ', giftSafe_(by)); setSp(i, 'เวลาจับ', "'" + at);
      const g = String(t.v[i][t.k['ของขวัญ']] || '').trim(), f = String(t.v[i][t.k['ครูผู้ให้']] || '').trim();
      done.push('⭐ ' + who(p) + ' → ' + giftSp_(it.b) + (g ? ' ' + g : '') + (f ? ' จาก ' + f : '') + (prev.length ? '\n   ⚠️ คนนี้เคยได้ ' + prev.join(', ') + ' แล้ว ถ้าผิดให้ยกเลิก' : ''));
      return back.push('ยกเลิก ' + lab);
    }
    const b = idx(it.b);
    if (b < 0 || !G(b, 'ชื่อเจ้าของ')) return no('ไม่มีกล่อง ' + giftNo_(it.b));
    const cur = num(v[b][c['เลขผู้รับ']]);
    if (it.undo) {
      if (cur !== it.p) return no('ไม่ได้บันทึกไว้แบบนี้' + (cur ? ' (ผู้ได้คือ ' + giftNo_(cur) + ')' : ''));
      set(b, 'เลขผู้รับ', ''); set(b, 'ผู้บันทึกผลจับ', giftSafe_('ยกเลิกโดย ' + by)); set(b, 'เวลาจับ', "'" + at);
      undone.push(who(p) + ' → กล่อง ' + giftNo_(it.b)); return back.push(lab);
    }
    if (cur === it.p) return no('บันทึกไว้แล้ว');
    if (it.p === it.b) return no('ได้ของตัวเอง ให้จับใหม่');
    if (!giftSent_(v[p][c['ส่งของ']])) return no(who(p) + ' ไม่ได้ส่งของ ไม่มีสิทธิ์แลก');
    if (G(p, 'ผลตรวจ') === 'ไม่ผ่าน') return no(who(p) + ' ของที่ส่งไม่ผ่าน งดสิทธิ์แลก');
    if (!giftSent_(v[b][c['ส่งของ']])) return no('กล่อง ' + giftNo_(it.b) + ' ยังไม่ได้ลงทะเบียนว่าส่ง');
    if (G(b, 'ผลตรวจ') === 'ไม่ผ่าน') return no('กล่อง ' + giftNo_(it.b) + ' ของไม่ผ่าน ใช้แลกไม่ได้');
    if (cur) return no('กล่อง ' + giftNo_(it.b) + ' มีผู้ได้แล้ว: ' + who(idx(cur)));
    const had = v.find((r, j) => j > 0 && num(r[c['เลขผู้รับ']]) === it.p);
    if (had) return no(who(p) + ' จับไปแล้ว ได้กล่อง ' + giftNo_(Number(had[c['เลข']])));
    set(b, 'เลขผู้รับ', it.p); set(b, 'ผู้บันทึกผลจับ', giftSafe_(by)); set(b, 'เวลาจับ', "'" + at);
    done.push('🎁 ' + who(p) + ' → กล่อง ' + giftNo_(it.b)); back.push('ยกเลิก ' + lab);
  });
  const part = [];
  if (bad.length) part.push('⚠️ ไม่ได้บันทึก ' + bad.length + ' รายการ\n' + bad.join('\n'));
  if (done.length) part.push('✅ บันทึกแล้ว ' + done.length + '\n' + done.join('\n'));
  if (undone.length) part.push('↩️ ยกเลิกแล้ว ' + undone.length + '\n' + undone.join('\n'));
  part.push('🎁 ของแลก ' + giftCount_(v, c));
  const undoText = '?' + back.reverse().join('\n');
  return { text: part.join('\n\n'), quick: (back.length && undoText.length <= 300 ? [[done.length ? '↩️ ยกเลิกชุดนี้' : 'บันทึกกลับ', undoText]] : []).concat([['เหลืออะไรบ้าง', '?เหลือ']]) };
}
function giftSpRows_() {                                // [เลขพิเศษ, ครู, ของ, เลขผู้โชคดี, จ่ายออก 1/0]
  const v = giftSheet_(GIFT_TAB_SP).getDataRange().getValues(), h = v[0].map(x => String(x).trim()), k = n => h.indexOf(n);
  return v.slice(1).map(r => [Number((/\d+/.exec(String(r[k('เลข')])) || [])[0] || 0), String(r[k('ครูผู้ให้')] || '').trim(), String(r[k('ของขวัญ')] || '').trim(), Number(r[k('เลขผู้โชคดี')]) || 0, k('จ่ายออก') >= 0 && giftSent_(r[k('จ่ายออก')]) ? 1 : 0]).filter(r => r[0]);
}

function giftRows_() {
  const c = CacheService.getScriptCache();
  try { const h = c.get('gift1'); if (h) return JSON.parse(h); } catch (e) {}
  const sh = giftSheet_();
  const v = sh.getDataRange().getValues(), head = v[0].map(x => String(x).trim());
  const col = name => { const i = head.indexOf(name); if (i < 0) throw new Error('ไม่พบคอลัมน์ "' + name + '"'); return i; };
  const cN = col('เลข'), cR = col('ห้อง'), cO = col('ชื่อเจ้าของ'), cS = col('ส่งของ'), cC = head.indexOf('ผลตรวจ'), cG = col('เลขผู้รับ'), cI = head.indexOf('ของที่แจ้ง'), cX = head.indexOf('จ่ายออก');
  // แต่ละแถว: [เลข, ห้อง, ชื่อ, ส่งแล้ว 1/0, ไม่ผ่าน 1/0, เลขผู้รับกล่องนี้, ของที่แจ้ง, ออกแล้ว 1/0]
  const rows = v.slice(1).filter(r => Number(r[cN]) > 0).map(r => [Number(r[cN]), String(r[cR] || '').replace(/\s+/g, ''), String(r[cO] || '').trim(),
    giftSent_(r[cS]) ? 1 : 0, cC >= 0 && String(r[cC]).trim() === 'ไม่ผ่าน' ? 1 : 0, Number(r[cG]) || 0, cI >= 0 ? String(r[cI] || '').slice(0, 60) : '',
    (cX >= 0 && giftSent_(r[cX])) || Number(r[cG]) > 0 ? 1 : 0]);
  try { c.put('gift1', JSON.stringify(rows), GIFT_CACHE_SEC); } catch (e) {}
  return rows;
}

const giftNo_ = n => ('00' + n).slice(-3);
const giftMark_ = r => r[4] ? '⚠️ ของไม่ผ่าน ต้องเปลี่ยน' : r[3] ? '✅ ส่งแล้ว' : '❌ ยังไม่ส่ง';
function giftAnswer_(q, rows) {
  const people = rows.filter(r => r[2]), sent = L => L.filter(r => r[3]).length;
  const box = n => rows.find(r => r[5] === n), nm = n => { const r = rows.find(z => z[0] === n); return r && r[2] ? giftNo_(n) + ' ' + r[2] + ' (' + r[1] + ')' : giftNo_(n) + ' ไม่มีในทะเบียน'; };
  if (q.type === 'who' && q.sp) {
    const r = giftSpRows_().find(z => z[0] === q.no);
    return !r ? 'ไม่มี ' + giftSp_(q.no) + ' ค่ะ' : '⭐ ' + giftSp_(q.no) + (r[2] ? ' ' + r[2] : '') + (r[1] ? '\nจาก ' + r[1] : '') + '\nผู้ได้: ' + (r[3] ? nm(r[3]) : 'ยังไม่มี');
  }
  if (q.type === 'who') {
    const r = rows.find(z => z[0] === q.no);
    if (!r || !r[2]) return 'ไม่มีกล่อง ' + giftNo_(q.no) + ' ในทะเบียนค่ะ';
    const o = box(q.no);
    return '🎁 กล่อง ' + giftNo_(q.no) + (r[4] ? ' ⚠️ ของไม่ผ่าน' : '') + '\nเจ้าของ: ' + nm(q.no) + (r[6] ? '\nของที่แจ้ง: ' + r[6] : '') + '\nผู้ได้: ' + (r[5] ? nm(r[5]) : 'ยังไม่มี') + '\nเจ้าของจับได้: ' + (o ? 'กล่อง ' + giftNo_(o[0]) : 'ยังไม่ได้จับ');
  }
  if (q.type === 'got') {
    const o = box(q.no), sp = giftSpRows_().filter(z => z[3] === q.no);
    return '🎯 ' + nm(q.no) + '\nแลกของขวัญ: ' + (o ? 'กล่อง ' + giftNo_(o[0]) : 'ยังไม่ได้จับ') + '\nรางวัลพิเศษ: ' + (sp.map(z => giftSp_(z[0]) + (z[2] ? ' ' + z[2] : '')).join(', ') || 'ยังไม่ได้');
  }
  if (q.type === 'stock') {
    const L = people.filter(r => r[3] && !r[4]), B = L.filter(r => !r[7]);
    const sp = giftSpRows_().filter(z => z[1] || z[2] || z[3] || z[4]), W = sp.filter(z => !z[3] && !z[4]);
    return '🎁 ของแลก ออกแล้ว ' + (L.length - B.length) + '/' + L.length + '\nเหลือ ' + B.length + (B.length ? '\n' + B.map(r => giftNo_(r[0])).join('  ') : ' 🎉') +
      '\n\n⭐ ของพิเศษ ออกแล้ว ' + (sp.length - W.length) + '/' + sp.length + '\nเหลือ ' + W.length + (W.length ? '\n' + W.map(z => giftSp_(z[0]) + (z[2] ? ' ' + z[2] : '')).join('\n') : '') +
      (sp.length ? '' : '\n(นับจากแถวที่ใส่ชื่อครูหรือของขวัญในชีต)');
  }
  if (q.type === 'left') {
    const L = people.filter(r => r[3] && !r[4]), P = L.filter(r => !box(r[0])), B = L.filter(r => !r[7]);
    return '🎯 แลกแล้ว ' + (L.length - B.length) + '/' + L.length + (P.length ? '\n\nยังไม่ได้จับ ' + P.length + ' รูป\n' + P.slice(0, 80).map(r => giftNo_(r[0]) + ' ' + r[2] + ' (' + r[1] + ')').join('\n') + (P.length > 80 ? '\n… อีก ' + (P.length - 80) + ' รูป' : '') : '\n\nจับครบทุกรูปแล้วค่ะ 🎉') +
      (B.length && P.length <= 30 ? '\n\nกล่องที่เหลือ ' + B.length + ': ' + B.map(r => giftNo_(r[0])).join(' ') : '');
  }
  if (q.type === 'num') {
    const hit = q.nums.map(n => rows.find(r => r[0] === n) || [n]);
    const line = r => r.length === 1 ? giftNo_(r[0]) + ' ไม่มีเลขนี้ในทะเบียน'
      : !r[2] ? giftNo_(r[0]) + ' เลขสำรอง ยังไม่มีชื่อ' : giftNo_(r[0]) + ' ' + r[2] + ' (' + r[1] + ')\n' + giftMark_(r) + (r[7] ? ' · 📤 กล่องนี้ออกแล้ว' : '') + (box(r[0]) ? '\n🎯 จับได้กล่อง ' + giftNo_(box(r[0])[0]) : '');
    const rooms = hit.filter(r => r[2] && r[1]).map(r => r[1]).filter((x, i, a) => a.indexOf(x) === i).slice(0, 3);
    return { text: '🎁 ' + hit.map(line).join('\n\n'), quick: rooms.map(x => ['ดูทั้งห้อง ' + x, '?ข ' + x]).concat([['สรุปทุกห้อง', '?ข สรุป']]) };
  }
  if (q.type === 'name') {
    const L = people.filter(r => r[2].replace(/\s+/g, '').indexOf(q.name.replace(/\s+/g, '')) >= 0);
    return '🎁 ค้นหา "' + q.name + '" พบ ' + L.length + ' รายชื่อ\n\n' + (L.slice(0, 15).map(r => giftNo_(r[0]) + ' ' + r[2] + ' (' + r[1] + ') ' + giftMark_(r)).join('\n') || 'ไม่พบค่ะ') + (L.length > 15 ? '\n… พิมพ์ชื่อให้ยาวขึ้น' : '');
  }
  if (q.type === 'room') {
    const L = people.filter(r => r[1] === q.room || (q.room.indexOf('/') < 0 && r[1].indexOf(q.room + '/') === 0));
    if (!L.length) return '🎁 ไม่พบห้อง ' + q.room + ' ในทะเบียนค่ะ';
    const yes = L.filter(r => r[3]), no = L.filter(r => !r[3]), many = L.some(r => r[1] !== q.room);
    const f = r => giftNo_(r[0]) + ' ' + r[2] + (many ? ' (' + r[1] + ')' : '') + (r[4] ? ' ⚠️ ของไม่ผ่าน' : '');
    return '🎁 ' + q.room + ' ส่งแล้ว ' + yes.length + '/' + L.length +
      '\n\n✅ ส่งแล้ว ' + yes.length + '\n' + (yes.map(f).join('\n') || '–') +
      '\n\n━━━━━━━━━━\n\n' + (no.length ? '❌ ยังไม่ส่ง ' + no.length + '\n' + no.map(f).join('\n') : '🎉 ส่งครบทุกรูปแล้วค่ะ');
  }
  if (q.type === 'sum') {
    const by = {}, order = [];
    people.forEach(r => { const k = r[1] || 'ไม่ระบุห้อง'; if (!by[k]) { by[k] = []; order.push(k); } by[k].push(r); });
    return '🎁 ส่งของขวัญแล้ว ' + sent(people) + '/' + people.length + '\n\n' + order.map(k => k + ' : ' + sent(by[k]) + '/' + by[k].length).join('\n');
  }
  return '🎁 ลงทะเบียน\n• ส่ง 31 หรือ ส่ง 31 45 502\n• ส่ง 31 กระบอกน้ำ 120\n• ยกเลิกส่ง 31\n• ลงชื่อ 901 สามเณรสมชาย ม.1/1 (คนที่ไม่มีชื่อ)\n\n🎁 เช็กของขวัญ\n• พิมพ์เลข เช่น 31 หรือ 31 45 502\n• ม.1/1 ดูว่าใครยังไม่ส่ง\n• ข สรุป ดูยอดทุกห้อง\n• ข ตามด้วยชื่อ ค้นหาเลข\n\n📤 จ่ายของออก (เลขบนกล่อง)\n• ออก 34 67\n• ออก พิเศษ 5\n• ยกเลิกออก 34\n• เหลือ (นับของที่เหลือ)\nในกลุ่มให้ใส่ ? นำหน้า เช่น ?31';
}

// กดเรียกใช้ใน Apps Script 1 ครั้ง เพื่ออนุญาตสิทธิ์และทดสอบ (ไม่ส่งข้อความเข้าไลน์)
function giftTest() {
  try { CacheService.getScriptCache().remove('gift1'); } catch (e) {}
  giftCheck_();
  const rows = giftRows_();
  console.log('อ่านได้ ' + rows.length + ' แถว');
  ['1', 'ม.1/1', 'ข สรุป'].forEach(t => { const a = giftAnswer_(giftParse_(t), rows); console.log(t + ' →\n' + (a.text || a)); });
}
