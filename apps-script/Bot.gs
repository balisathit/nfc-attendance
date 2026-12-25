// Bot.gs — บอท MONDAY (LINE Messaging API) · doPost อยู่ที่ไฟล์นี้
// อยู่ในโปรเจกต์ Apps Script เดียวกับ Code.gs (ใช้ฟังก์ชันร่วมกัน)

/* ========================= บอท MONDAY (LINE Messaging API) =========================
 * แชทส่วนตัว + กลุ่มไลน์ (เปิดได้ที่แท็บแอดมิน: MONDAY_GROUP) · Provider เดียวกับช่องล็อกอิน → userId ตรงกับแท็บ "ผู้ใช้" รู้บทบาททันที
 * Webhook: URL ของเว็บแอปนี้ + ?k=<รหัสลับ> (Apps Script อ่าน X-Line-Signature ไม่ได้ จึงใช้รหัสในลิงก์แทน)
 * Channel access token เก็บใน Script Properties (MONDAY_TOKEN) — ตั้งจากแท็บแอดมินบนเว็บ ไม่อยู่ในชีต */
const MONTH_TH = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
function thDate_(iso) { const [y, m, d] = iso.split('-').map(Number); return d + ' ' + MONTH_TH[m - 1] + ' ' + String(y + 543).slice(2); }
function botHook_() {
  const pr = PropertiesService.getScriptProperties();
  let k = pr.getProperty('MONDAY_HOOK');
  if (!k) { k = Utilities.getUuid().replace(/-/g, ''); pr.setProperty('MONDAY_HOOK', k); }
  return k;
}
function botInfo_() {
  let url = '';
  try { url = ScriptApp.getService().getUrl() || ''; } catch (e) {}
  const s = settings_();
  return { token: !!PropertiesService.getScriptProperties().getProperty('MONDAY_TOKEN'), webhook: url ? url + '?k=' + botHook_() : '',
           morningTime: String(settings_().MORNING_TIME || '09:00'), flags: { MONDAY_GROUP: botFlag_('MONDAY_GROUP'), MONDAY_PUSH_MORNING: String(settings_().MONDAY_PUSH_MORNING).toUpperCase() !== 'FALSE', MONDAY_PUSH_SUMMARY: botFlag_('MONDAY_PUSH_SUMMARY'), MONDAY_PUSH_REQ: botFlag_('MONDAY_PUSH_REQ'), MONDAY_PUSH_DECISION: botFlag_('MONDAY_PUSH_DECISION'), MONDAY_PUSH_DEVICE: String(settings_().MONDAY_PUSH_DEVICE).toUpperCase() !== 'FALSE' } };
}
function botFlag_(k) { return String(settings_()[k] || '').trim().toUpperCase() === 'TRUE'; }
function botApi_(path, body) {
  const tok = PropertiesService.getScriptProperties().getProperty('MONDAY_TOKEN');
  if (!tok) return null;
  return UrlFetchApp.fetch('https://api.line.me/v2/bot/message/' + path, { method: 'post', contentType: 'application/json', muteHttpExceptions: true,
    headers: { Authorization: 'Bearer ' + tok }, payload: JSON.stringify(body) });
}
const botMsg_ = t => ({ type: 'text', text: String(t).slice(0, 4900) });
function botReply_(replyToken, text) { try { botApi_('reply', { replyToken, messages: [botMsg_(text)] }); } catch (e) {} }

/* โควตาข้อความ LINE OA (นับเฉพาะที่บอทส่งเอง · การตอบกลับไม่นับ) — ถามยอดจาก LINE แล้วเก็บแคช 20 นาที
 * ใช้ถึง QUOTA_STOP (90%) → หยุดส่งเองอัตโนมัติ เหลือไว้เฉพาะเรื่องด่วน (เครื่องสแกนเงียบ) */
const QUOTA_STOP = 0.9;
function lineQuota_(fresh) {
  const c = CacheService.getScriptCache();
  if (!fresh) { const h = c.get('lquota'); if (h) return JSON.parse(h); }
  const tok = PropertiesService.getScriptProperties().getProperty('MONDAY_TOKEN');
  if (!tok) return null;
  const get = path => { const r = UrlFetchApp.fetch('https://api.line.me/v2/bot/message/' + path, { muteHttpExceptions: true, headers: { Authorization: 'Bearer ' + tok } });
    return r.getResponseCode() === 200 ? JSON.parse(r.getContentText() || '{}') : null; };
  const q = get('quota'), u = get('quota/consumption');
  if (!q || !u) return null;
  const pr = PropertiesService.getScriptProperties(), mk = 'qheld:' + Utilities.formatDate(new Date(), TZ, 'yyyy-MM');
  const o = { limit: q.type === 'limited' ? Number(q.value) || 0 : 0, used: Number(u.totalUsage) || 0, held: Number(pr.getProperty(mk) || 0), at: nowText_() };
  o.stop = !!(o.limit && o.used >= o.limit * QUOTA_STOP);
  c.put('lquota', JSON.stringify(o), 1200);
  return o;
}
function botPush_(to, text, urgent) {
  try {
    const q = lineQuota_();
    if (q && q.limit && (q.used >= q.limit || (!urgent && q.stop))) {   // ใกล้หมด → ไม่ส่ง (นับไว้ให้แอดมินเห็น)
      const pr = PropertiesService.getScriptProperties(), mk = 'qheld:' + Utilities.formatDate(new Date(), TZ, 'yyyy-MM');
      pr.setProperty(mk, String(Number(pr.getProperty(mk) || 0) + 1));
      return false;
    }
    const r = botApi_('push', { to, messages: [botMsg_(text)] });
    if (q && r && r.getResponseCode() === 200) { q.used++; q.stop = !!(q.limit && q.used >= q.limit * QUOTA_STOP); CacheService.getScriptCache().put('lquota', JSON.stringify(q), 1200); }
    return true;
  } catch (e) { return false; }
}
function botPushRoles_(roles, text, urgent) {
  try { users_().list.filter(u => u.status === 'ใช้งาน' && roles.indexOf(u.role) >= 0).forEach(u => botPush_(u.uid, text, urgent)); } catch (e) {}
}

function doPost(e) {
  VIEWER_ = undefined;
  // หน้าเว็บส่งคำขอแบบ POST (รหัส/session อยู่ในเนื้อคำขอ ไม่อยู่ในลิงก์) → ใช้ตัวจัดการเดียวกับ GET
  if (e && e.parameter && !e.parameter.k && e.postData && e.postData.contents) {
    let body = null;
    try { body = JSON.parse(e.postData.contents); } catch (x) {}
    if (body && typeof body === 'object' && !body.events && body.action) {
      const prm = {};
      Object.keys(body).forEach(k => { if (body[k] != null) prm[k] = String(body[k]); });
      return doGet({ parameter: prm });
    }
  }
  const out = ContentService.createTextOutput('OK');
  try {
    if (!e || !e.parameter || e.parameter.k !== botHook_()) return out;
    const body = JSON.parse((e.postData && e.postData.contents) || '{}');
    (body.events || []).forEach(ev => { try { botEvent_(ev); } catch (er) { if (ev.replyToken) botReply_(ev.replyToken, '⚠️ ' + er.message); } });
  } catch (err) {}
  return out;
}
function botEvent_(ev) {
  if (!ev.source) return;
  // ลิงก์ LIFF: กดในไลน์แล้วเปิดหน้าเว็บพร้อมล็อกอิน LINE ให้เลย (ไม่มี LIFF_ID → ใช้ลิงก์เว็บปกติ)
  const liffId = String(settings_().LIFF_ID || '').trim();
  const site = liffId ? 'https://liff.line.me/' + liffId : 'https://balisathit.github.io/nfc-attendance/';
  const inGroup = ev.source.type === 'group' || ev.source.type === 'room';
  if (inGroup) {
    if (ev.type === 'join') return botReply_(ev.replyToken, botFlag_('MONDAY_GROUP')
      ? 'สวัสดีครับ ผม MONDAY ผู้ช่วยระบบลงเวลา 🕘\nพิมพ์ ?ช่วยเหลือ เพื่อดูคำสั่ง (ตอบเฉพาะบุคลากรที่เข้าสู่ระบบเว็บแล้ว)'
      : 'สวัสดีครับ ผม MONDAY — ตอนนี้ยังไม่เปิดให้ใช้ในกลุ่ม คุยกับผมในแชทส่วนตัวได้ครับ');
    if (!botFlag_('MONDAY_GROUP')) return;                        // ยังไม่เปิดใช้ในกลุ่ม → เงียบ
    if (!ev.source.userId) return;
  } else if (ev.source.type !== 'user') return;
  const u = users_().list.find(x => x.uid === ev.source.userId);
  if (ev.type === 'follow') return botReply_(ev.replyToken, u && u.status === 'ใช้งาน'
    ? 'สวัสดีครับ ' + u.name + ' ผม MONDAY ผู้ช่วยระบบลงเวลา 🕘\nพิมพ์ ?ช่วยเหลือ เพื่อดูคำสั่ง'
    : 'สวัสดีครับ ผม MONDAY ผู้ช่วยระบบลงเวลา โรงเรียนบาลีสาธิตศึกษา 🕘\n\nก่อนใช้งาน กดลิงก์นี้เพื่อยืนยันตัวตน 1 ครั้ง (เลือกชื่อ + เลขบัตรประชาชน 4 ตัวท้าย)\n' + site + '\n\nเสร็จแล้วกลับมาพิมพ์ ช่วยเหลือ ได้เลยครับ');
  if (ev.type !== 'message' || !ev.message || ev.message.type !== 'text') return;
  const text = String(ev.message.text || '').trim();
  const hasQ = text[0] === '?' || text[0] === '？';
  if (inGroup && !hasQ) return;                                   // ในกลุ่มต้องขึ้นต้นด้วย ? · แชทส่วนตัวไม่ต้อง
  if (!u || u.status !== 'ใช้งาน') return botReply_(ev.replyToken, 'ยังไม่รู้จักท่านครับ — กดลิงก์นี้เพื่อยืนยันตัวตน 1 ครั้ง (เฉพาะบุคลากรโรงเรียน)\n' + site);
  VIEWER_ = { role: u.role, key: u.key, name: u.name, uid: u.uid, via: 'line' };
  try { users_().sh.getRange(u.row, 9).setValue(nowText_()); } catch (e) {}
  botReply_(ev.replyToken, botCommand_((hasQ ? text.slice(1) : text).trim(), u));
}

// ---------- แยกคำ ----------
// fwd = วันที่แบบ d/m ไม่ใส่ปี ที่ย้อนไปเกิน 60 วัน → ถือเป็นปีหน้า (ใช้กับการลา เช่น "ลากิจ 4/1" ตอนปลายธันวา)
function botDate_(s, fwd) {
  const today = Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd');
  if (/วันนี้/.test(s)) return today;
  if (/เมื่อวาน/.test(s)) return addDays_(today, -1);
  if (/พรุ่งนี้/.test(s)) return addDays_(today, 1);
  let m = /(\d{4})-(\d{2})-(\d{2})/.exec(s);
  if (m) return m[0];
  m = /(?:^|\s)(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?(?=\s|$)/.exec(s);
  if (!m) return '';
  let y = m[3] ? Number(m[3]) : Number(today.slice(0, 4));
  if (y < 100) y += 2500;              // 69 → 2569
  if (y > 2400) y -= 543;              // พ.ศ. → ค.ศ.
  let iso = isoDate_(y + '-' + ('0' + m[2]).slice(-2) + '-' + ('0' + m[1]).slice(-2));
  if (iso && fwd && !m[3] && iso < addDays_(today, -60)) iso = isoDate_((y + 1) + iso.slice(4));
  return iso;
}
function botShort_(iso) { return +iso.slice(8) + '/' + +iso.slice(5, 7); }
// ช่วงวันที่: "วันนี้" "พรุ่งนี้" "25/12" "5-7 ม.ค." "5 ม.ค. - 7 ม.ค." "5/1-7/1" → { from, to }
const TH_MON_BOT = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
function botRange_(s) {
  const today = Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd');
  const mk = (d, m, y) => {
    let yy = y ? Number(y) : Number(today.slice(0, 4));
    if (yy < 100) yy += 2500; if (yy > 2400) yy -= 543;
    let iso = isoDate_(yy + '-' + ('0' + m).slice(-2) + '-' + ('0' + d).slice(-2));
    if (iso && !y && iso < addDays_(today, -60)) iso = isoDate_((yy + 1) + iso.slice(4));   // "5 ม.ค." ตอนปลายธันวา = ปีหน้า
    return iso;
  };
  const mon = t => TH_MON_BOT.findIndex(x => x.replace(/\./g, '') === String(t || '').replace(/\./g, '')) + 1;
  let m = /(\d{1,2})\s*(?:-|ถึง)\s*(\d{1,2})\s*(ม\.?ค\.?|ก\.?พ\.?|มี\.?ค\.?|เม\.?ย\.?|พ\.?ค\.?|มิ\.?ย\.?|ก\.?ค\.?|ส\.?ค\.?|ก\.?ย\.?|ต\.?ค\.?|พ\.?ย\.?|ธ\.?ค\.?)\s*(\d{2,4})?/.exec(s);
  if (m) { const mo = mon(m[3]); return { from: mk(m[1], mo, m[4]), to: mk(m[2], mo, m[4]), used: m[0] }; }
  m = /(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\s*(?:-|ถึง)\s*(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?/.exec(s);
  if (m) return { from: mk(m[1], m[2], m[3]), to: mk(m[4], m[5], m[6] || m[3]), used: m[0] };
  m = /(\d{1,2})\s*(ม\.?ค\.?|ก\.?พ\.?|มี\.?ค\.?|เม\.?ย\.?|พ\.?ค\.?|มิ\.?ย\.?|ก\.?ค\.?|ส\.?ค\.?|ก\.?ย\.?|ต\.?ค\.?|พ\.?ย\.?|ธ\.?ค\.?)\s*(\d{2,4})?/.exec(s);
  if (m) { const d = mk(m[1], mon(m[2]), m[3]); return { from: d, to: d, used: m[0] }; }
  const one = botDate_(s, true);
  if (one) { const u = (/วันนี้|เมื่อวาน|พรุ่งนี้/.exec(s) || /\d{4}-\d{2}-\d{2}/.exec(s) || /\d{1,2}\/\d{1,2}(?:\/\d{2,4})?/.exec(s) || [''])[0]; return { from: one, to: one, used: u }; }
  return { from: today, to: today, used: '' };
}
function botTime_(s) {
  const m = /^(\d{1,2})[.:](\d{2})$/.exec(s) || /^(\d{1,2})(\d{2})$/.exec(s) || /^(\d{1,2})$/.exec(s);
  if (!m) return '';
  const h = Number(m[1]), mi = Number(m[2] || 0);
  return h < 24 && mi < 60 ? ('0' + h).slice(-2) + ':' + ('0' + mi).slice(-2) : '';
}
// หาคนจากชื่อ/ชื่อเล่น/รหัส → [แถว]
function botFind_(q) {
  const norm = x => String(x || '').replace(/\s+/g, '').toLowerCase();
  const strip = x => { let t = String(x || '').trim(), p; do { p = t; t = t.replace(NAME_PREFIX, ''); } while (t !== p); return t; };
  const qq = norm(strip(q));
  if (!qq) return [];
  const rows = peopleRows_().rows.filter(r => r[P.NAME] && !isSpare_(r[P.TYPE]) && r[P.ACTIVE] !== false);
  const code = rows.filter(r => norm(r[P.CODE]) === qq);
  if (code.length) return code;
  const nickHit = rows.filter(r => String(r[P.NICK] || '').split(',').some(n => norm(strip(n)) === qq));
  if (nickHit.length) return nickHit;
  const exact = rows.filter(r => norm(strip(firstName_(r[P.NAME]))) === qq || norm(strip(r[P.NAME])) === qq);
  if (exact.length) return exact;
  return rows.filter(r => norm(strip(r[P.NAME])).indexOf(qq) >= 0 || String(r[P.NICK] || '').split(',').some(n => norm(n).indexOf(qq) >= 0));
}
function botOne_(q) {
  const f = botFind_(q);
  if (!f.length) throw new Error('ไม่พบชื่อ "' + q + '" — ลองชื่อจริง ชื่อเล่น หรือรหัส เช่น T019');
  if (f.length > 1) throw new Error('"' + q + '" ตรงหลายคน: ' + f.slice(0, 6).map(r => r[P.NAME] + ' (' + r[P.CODE] + ')').join(', ') + ' — ระบุให้ชัดขึ้น');
  return f[0];
}
function botNeed_(u, roles) { if (roles.indexOf(u.role) < 0) throw new Error('คำสั่งนี้สำหรับ ' + roles.map(r => ROLE_TH[r]).join('/') + ' เท่านั้น'); }
const BOT_SEE = ['exec', 'hr', 'admin'];

const BOT_CMDS = ['ลิงก์', 'ลิงค์', 'ช่วยเหลือ', 'help', 'monday', 'คำสั่ง', 'เวลาฉัน', 'ยกเลิกเวลางาน', 'เวลางาน', 'ใครยังไม่สแกนวันนี้', 'ใครยังไม่สแกน',
  'ใครยังไม่มา', 'ใครยังไม่แตะ', 'ใครมาสาย', 'ลงเวลาแทน', 'ยืมบัตร', 'คืนบัตร', 'ฉัน',
  'ลาป่วย', 'ลากิจพิเศษ', 'ลากิจ', 'ลาคลอด', 'ยกเลิกลา', 'วันลาฉัน', 'วันลา'];
function botCommand_(cmd, u) {
  cmd = String(cmd).split(/(\s+)/).map(w => cellSafe_(w)).join('');   // กันข้อความกลายเป็นสูตรในชีต
  // แยกคำสั่งที่พิมพ์ติดกัน เช่น "เวลางานวันนี้ กลับ15.30" → เวลางาน | วันนี้ กลับ 15.30
  cmd = cmd.replace(/([ก-๙])(\d)/g, '$1 $2').replace(/(\d)([ก-๙])/g, '$1 $2');
  const low = cmd.toLowerCase();
  const kw = BOT_CMDS.filter(k => low.indexOf(k) === 0).sort((a, b) => b.length - a.length)[0];
  if (kw) cmd = kw + ' ' + cmd.slice(kw.length);
  cmd = cmd.replace(/^(\S+?)(วันนี้|เมื่อวาน|พรุ่งนี้)(?=\s|$)/, '$1 $2');
  const words = cmd.split(/\s+/).filter(x => x);
  const head = (words[0] || '').toLowerCase();
  const rest = words.slice(1).flatMap(w => /^(วันนี้|เมื่อวาน|พรุ่งนี้).+/.test(w) ? [w.match(/^(วันนี้|เมื่อวาน|พรุ่งนี้)/)[0], w.replace(/^(วันนี้|เมื่อวาน|พรุ่งนี้)/, '')] : [w]);
  const by = u.name + ' (บอท MONDAY)';
  const today = Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd');

  // ขอลิงก์ระบบ: "ลิงก์" · "ขอลิงค์ระบบ" · "เว็บ" · "link"
  if (/^(ขอ)?(ลิงก์|ลิงค์|ลิ้งค์|ลิ้งก์|link|เว็บ|เวบ|url)/.test(low) && words.length <= 3) {
    const liffId = String(settings_().LIFF_ID || '').trim();
    return '🔗 ลิงก์ระบบลงเวลา\n' + (liffId ? 'https://liff.line.me/' + liffId + '\n(กดในไลน์ = เข้าสู่ระบบให้อัตโนมัติ)\n\nเปิดในเบราว์เซอร์/คอม:\n' : '') +
      'https://balisathit.github.io/nfc-attendance/';
  }

  if (!head || ['ช่วยเหลือ', 'help', 'monday', 'คำสั่ง'].indexOf(head) >= 0) {
    const L = ['MONDAY · ผู้ช่วยระบบลงเวลา 🕘', 'แชทส่วนตัวพิมพ์ได้เลย · ในกลุ่มขึ้นต้นด้วย ?', '', '?เวลาฉัน [วันที่] — เวลาเข้า-ออกของท่าน', '?เวลางาน — เวลางานวันนี้', '?ยืมบัตร สำรอง1 — หยิบบัตรสำรองไปแตะ แจ้งว่าเป็นของท่าน',
      '?ลิงก์ — ขอลิงก์เข้าระบบ', '?ลาป่วย วันนี้ · ?ลากิจ 5-7 ม.ค. เหตุผล · ?ลากิจพิเศษ … · ?ลาป่วย พรุ่งนี้ ครึ่งเช้า', '?ยกเลิกลา [วันที่] · ?วันลาฉัน'];
    if (BOT_SEE.indexOf(u.role) >= 0) L.push('?ใครยังไม่สแกนวันนี้', '?ใครมาสาย [วันที่]');
    if (WT_ROLES.indexOf(u.role) >= 0) L.push('?เวลางาน [วันที่] เข้า 9.00 กลับ 15.30 [เหตุผล]', '?ยกเลิกเวลางาน [วันที่]');
    if (HR_ROLES.indexOf(u.role) >= 0) L.push('?ลงเวลาแทน ชื่อ เข้า 8.10 [ออก 16.30] [วันที่] เหตุผล', '?ยืมบัตร สำรอง1 ชื่อ [วันที่] (แจ้งแทนคนอื่น)', '?คืนบัตร สำรอง1');
    L.push('', 'วันที่: วันนี้ / เมื่อวาน / 25/12 · ชื่อ: ชื่อจริง ชื่อเล่น หรือรหัส · บทบาทท่าน: ' + ROLE_TH[u.role]);
    return L.join('\n');
  }

  // ลงลาของตัวเอง: "ลาป่วย วันนี้" · "ลากิจ 5-7 ม.ค. ไปงานบวช" · "ลาป่วย พรุ่งนี้ ครึ่งเช้า"
  const LT = { 'ลาป่วย': 'ลาป่วย', 'ลากิจ': 'ลากิจ', 'ลากิจพิเศษ': 'ลากิจพิเศษ', 'ลาคลอด': 'ลาคลอด' };
  if (LT[head]) {
    const text = rest.join(' ');
    const rg = botRange_(text);
    let part = 'เต็มวัน';
    if (/ครึ่ง\s*เช้า|(^|\s)เช้า(\s|$)/.test(text)) part = 'ครึ่งเช้า';
    else if (/ครึ่ง\s*บ่าย|(^|\s)บ่าย(\s|$)/.test(text)) part = 'ครึ่งบ่าย';
    const note = text.replace(rg.used, ' ').replace(/ครึ่ง\s*(เช้า|บ่าย)|(^|\s)(เช้า|บ่าย)(?=\s|$)|(^|\s)(วันนี้|พรุ่งนี้|เมื่อวาน)(?=\s|$)/g, ' ').replace(/\s+/g, ' ').trim();
    if (!u.key) return 'บัญชีของท่านไม่ได้ผูกกับรายชื่อ จึงลงลาไม่ได้';
    let r;
    try { r = setLeave_({ action: 'setLeave', key: u.key, ltype: LT[head], from: rg.from, to: rg.to, part, note, __via: 'MONDAY' }); }
    catch (e) { return '❌ ' + e.message; }
    bump_(); act_('setLeave', { __via: 'MONDAY', key: u.key, ltype: LT[head], from: rg.from, to: rg.to, part, note, by: u.name }, r);
    return '📝 ลงแล้ว: ' + LT[head] + (part !== 'เต็มวัน' ? ' (' + part + ')' : '') + '\n' + thDate_(r.from) + (r.to !== r.from ? ' – ' + thDate_(r.to) : '') + ' · ' + r.days + ' วันทำงาน' +
      (note ? '\nเหตุผล: ' + note : '') + (r.warn && r.warn.length ? '\n\n⚠ ' + r.warn.join('\n⚠ ') : '') + '\n\nยกเลิก: พิมพ์ ยกเลิกลา ' + (r.from === r.to ? botShort_(r.from) : botShort_(r.from) + '-' + botShort_(r.to)) +
      '\n(ใบลากระดาษยังยื่นตามระเบียบโรงเรียน)';
  }
  if (head === 'ยกเลิกลา') {
    if (!u.key) return 'บัญชีของท่านไม่ได้ผูกกับรายชื่อ';
    let rg = botRange_(rest.join(' '));
    if (!rg.used) {                                                // ไม่ใส่วัน → ดูรายการลาที่ยังไม่ถึงวัน
      const isHr = HR_ROLES.indexOf(u.role) >= 0;
      const up = upcomingLeave_(u.key, isHr ? today : addDays_(today, 1));
      const fmt = g => g.type + (g.part !== 'เต็มวัน' ? ' (' + g.part + ')' : '') + ' ' + thDate_(g.from) + (g.to !== g.from ? ' – ' + thDate_(g.to) : '');
      const cmd = g => '?ยกเลิกลา ' + (g.from === g.to ? botShort_(g.from) : botShort_(g.from) + '-' + botShort_(g.to));
      if (!up.length) return 'ไม่มีการลาที่ยังไม่ถึงวันครับ' + (isHr ? '' : '\n(วันที่ผ่านมาแล้ว ยกเลิกได้ที่ฝ่ายบุคคล)');
      if (up.length > 1) return 'มีการลาที่ยังไม่ถึงวัน ' + up.length + ' รายการ — พิมพ์วันที่จะยกเลิก\n\n' + up.slice(0, 8).map(g => '• ' + fmt(g) + '\n   ' + cmd(g)).join('\n');
      rg = { from: up[0].from, to: up[0].to, used: 'auto' };
    }
    try { clearLeave_({ action: 'clearLeave', key: u.key, from: rg.from, to: rg.to }); }
    catch (e) { return '❌ ' + e.message; }
    bump_(); act_('clearLeave', { __via: 'MONDAY', key: u.key, from: rg.from, to: rg.to, by: u.name }, {});
    return '↩️ ยกเลิกการลา ' + thDate_(rg.from) + (rg.to !== rg.from ? ' – ' + thDate_(rg.to) : '') + ' แล้ว';
  }
  if (head === 'วันลาฉัน' || head === 'วันลา') {
    const m = myLeave_({ action: 'myLeave' });
    if (!m.me) return 'ไม่พบรายชื่อของท่าน';
    const t = m.me.tot;
    return '📊 วันลา ' + u.name + (m.year ? ' · ปีการศึกษา ' + m.year.year : '') +
      '\nลาป่วย ' + t['ลาป่วย'] + '/' + m.quota.sick + ' วัน\nลากิจ+ลากิจพิเศษ ' + m.me.biz + '/' + m.quota.biz + ' วัน (กิจ ' + t['ลากิจ'] + ' · กิจพิเศษ ' + t['ลากิจพิเศษ'] + ')' +
      (t['ลาคลอด'] ? '\nลาคลอด ' + t['ลาคลอด'] + ' วัน' : '') + (t['ไปราชการ'] ? '\nไปราชการ ' + t['ไปราชการ'] + ' วัน' : '') +
      (m.me.groups.length ? '\n\nล่าสุด\n' + m.me.groups.slice(0, 5).map(g => '· ' + g.type + ' ' + thDate_(g.from) + (g.to !== g.from ? '–' + thDate_(g.to) : '') + (g.part !== 'เต็มวัน' ? ' ' + g.part : '')).join('\n') : '');
  }

  if (head === 'เวลาฉัน' || head === 'ฉัน') {
    const date = botDate_(rest.join(' ')) || today;
    const d = day_({ action: 'day', type: 'teacher', date });
    const x = d.people.find(q => q.key === u.key);
    if (!x) return 'ไม่พบข้อมูลของท่านในวันที่ ' + thDate_(date);
    return '🕘 ' + u.name + ' · ' + thDate_(date) + '\nเข้า ' + (x.in || '–') + (x.inNote ? ' (' + x.inNote + ')' : '') +
      '\nออก ' + (x.out || '–') + (x.outNote ? ' (' + x.outNote + ')' : '') + (x.leave ? '\n' + x.leave.type + ' ' + x.leave.part : '') +
      '\nเวลางาน ' + x.onTime + '–' + x.leaveTime + (d.workday ? '' : '\n(ไม่ใช่วันทำงาน)');
  }

  if (head === 'เวลางาน') {
    const date = botDate_(rest.join(' ')) || today;
    let on = '', leave = '';
    const note = [];
    for (let i = 0; i < rest.length; i++) {
      const w = rest[i];
      if (/^(เข้า|ตรงเวลา|มา)$/.test(w) && botTime_(rest[i + 1] || '')) { on = botTime_(rest[++i]); continue; }
      if (/^(กลับ|เลิก|ออก)$/.test(w) && botTime_(rest[i + 1] || '')) { leave = botTime_(rest[++i]); continue; }
      if (botDate_(w) || /^(วันนี้|เมื่อวาน|พรุ่งนี้)$/.test(w)) continue;
      note.push(w);
    }
    if (!on && !leave) {
      const d = day_({ action: 'day', type: 'teacher', date });
      return '⏰ เวลางาน ' + thDate_(date) + '\nตรงเวลาถึง ' + d.dayTimes.on + ' · เลิกงาน ' + d.dayTimes.leave +
        (d.dayTimes.custom ? '\n(ตั้งเฉพาะวันนี้' + (d.dayTimes.note ? ': ' + d.dayTimes.note : '') + ')' : '\n(เวลาปกติ)') + (d.workday ? '' : '\nไม่ใช่วันทำงาน');
    }
    botNeed_(u, WT_ROLES);
    const cur = readWT_(date, date)[date] || {};
    const wtp = { __internal: true, __via: 'MONDAY', date, on: on || cur.on || '', leave: leave || cur.leave || '', note: note.join(' '), by };
    setWorkTime_(wtp); act_('setWorkTime', wtp, {});
    bump_();
    const d = day_({ action: 'day', type: 'teacher', date });
    return '✅ ตั้งเวลางาน ' + thDate_(date) + '\nตรงเวลาถึง ' + d.dayTimes.on + ' · เลิกงาน ' + d.dayTimes.leave + (note.length ? '\nเหตุผล: ' + note.join(' ') : '') + '\nสั่งโดย ' + u.name;
  }

  if (head === 'ยกเลิกเวลางาน') {
    botNeed_(u, WT_ROLES);
    const date = botDate_(rest.join(' ')) || today;
    clearWorkTime_({ __internal: true, date }); act_('clearWorkTime', { __via: 'MONDAY', date, by: u.name }, {});
    bump_();
    return '↩️ ' + thDate_(date) + ' กลับไปใช้เวลางานปกติ\nสั่งโดย ' + u.name;
  }

  if (/^ใครยังไม่(สแกน|มา|แตะ)/.test(head) || head === 'ใครยังไม่สแกนวันนี้') {
    botNeed_(u, BOT_SEE);
    const d = day_({ action: 'day', type: 'teacher', date: today });
    if (!d.workday) return 'วันนี้ไม่ใช่วันทำงาน' + (d.holiday ? ' (' + d.holiday + ')' : '');
    const miss = d.people.filter(x => !x.in && !x.leave && !x.offDuty && !x.exempt), lv = d.people.filter(x => !x.in && x.leave);
    return '🔎 ยังไม่สแกน ' + thDate_(today) + ' · ' + miss.length + ' คน\n' + (miss.map((x, i) => (i + 1) + '. ' + x.name).join('\n') || 'มาครบแล้ว 🎉') +
      (lv.length ? '\n\nลา/ราชการ ' + lv.length + ' คน\n' + lv.map(x => '· ' + x.name + ' (' + x.leave.type + ')').join('\n') : '');
  }

  if (/^ใครมาสาย/.test(head)) {
    botNeed_(u, BOT_SEE);
    const date = botDate_(rest.join(' ')) || today;
    const d = day_({ action: 'day', type: 'teacher', date });
    const late = d.people.filter(x => x.in && x.inNote !== 'ตรงเวลา').sort((a, b) => a.in.localeCompare(b.in));
    return '⏱ มาสาย ' + thDate_(date) + ' · ' + late.length + ' คน (ตรงเวลาถึง ' + d.dayTimes.on + ')\n' +
      (late.map((x, i) => (i + 1) + '. ' + x.name + ' ' + x.in + (x.inNote === 'มาหลังเที่ยง' ? ' (หลังเที่ยง)' : '')).join('\n') || 'ไม่มีใครสาย 👍');
  }

  if (head === 'ลงเวลาแทน') {
    botNeed_(u, HR_ROLES);
    let tin = '', tout = '', date = '';
    const nameW = [], note = [];
    for (let i = 0; i < rest.length; i++) {
      const w = rest[i];
      if (/^(เข้า|มา)$/.test(w) && botTime_(rest[i + 1] || '')) { tin = botTime_(rest[++i]); continue; }
      if (/^(ออก|กลับ)$/.test(w) && botTime_(rest[i + 1] || '')) { tout = botTime_(rest[++i]); continue; }
      if (!date && (botDate_(w) || /^(วันนี้|เมื่อวาน)$/.test(w))) { date = botDate_(w); continue; }
      (tin || tout ? note : nameW).push(w);
    }
    if (!nameW.length || (!tin && !tout)) throw new Error('รูปแบบ: ?ลงเวลาแทน ชื่อ เข้า 8.10 [ออก 16.30] [วันที่] เหตุผล');
    const r = botOne_(nameW.join(' '));
    date = date || today;
    const adp = { __internal: true, __via: 'MONDAY', date, key: personKey_(r), tin, tout, note: note.join(' ') || 'ลงเวลาแทนผ่านบอท', by };
    setAdjust_(adp); act_('setAdjust', adp, {});
    return '✅ ลงเวลาแทน ' + r[P.NAME] + '\n' + thDate_(date) + (tin ? ' · เข้า ' + tin : '') + (tout ? ' · ออก ' + tout : '') +
      (note.length ? '\nเหตุผล: ' + note.join(' ') : '') + '\nสั่งโดย ' + u.name;
  }

  if (head === 'ยืมบัตร' || head === 'คืนบัตร') {
    if (head === 'คืนบัตร') botNeed_(u, HR_ROLES);
    const rows = peopleRows_().rows;
    const spares = rows.filter(r => isSpare_(r[P.TYPE]));
    // "สำรอง1" / "สำรอง 1" / "1" → เลขบัตรสำรอง · คำที่เหลือคือชื่อ/วันที่
    const ni = rest.findIndex(w => /^\d+$/.test(w) || /^สำรอง\d+$/.test(w));
    const num = ni >= 0 ? (/(\d+)/.exec(rest[ni]) || [])[1] : '';
    const after = ni >= 0 ? rest.slice(ni + 1) : [];
    const sp = spares.find(r => num && Number(String(r[P.CODE]).replace(/\D/g, '')) === Number(num));
    if (!sp) throw new Error('ระบุบัตรสำรอง เช่น สำรอง1 (มี ' + spares.map(r => r[P.NAME]).join(', ') + ')');
    if (head === 'คืนบัตร') {
      returnLoan_({ __internal: true, spareKey: personKey_(sp) }); act_('returnLoan', { __via: 'MONDAY', spareKey: personKey_(sp), by: u.name }, {});
      return '↩️ คืน' + sp[P.NAME] + ' แล้ว\nสั่งโดย ' + u.name;
    }
    let date = '';
    const nameW = after.filter(w => { if (!date && (botDate_(w) || /^(วันนี้|เมื่อวาน)$/.test(w))) { date = botDate_(w); return false; } return true; });
    // ไม่ใส่ชื่อ = ยืมในชื่อตัวเอง (ทุกคน) · ใส่ชื่อคนอื่น = ฝ่ายบุคคล/แอดมินเท่านั้น
    const t = nameW.length ? botOne_(nameW.join(' ')) : rows.find(r => personKey_(r) === u.key);
    if (!t) throw new Error('ไม่พบชื่อของท่านในแท็บบุคคล');
    if (personKey_(t) !== u.key) botNeed_(u, HR_ROLES);
    date = date || today;
    const taken = loansOf_(date, rows).find(l => l.spareKey === personKey_(sp) && !l.returned);
    if (taken && taken.teacherKey === personKey_(t)) return '🎫 ' + sp[P.NAME] + ' บันทึกเป็นของ ' + t[P.NAME] + ' ไว้แล้ว (' + thDate_(date) + ')';
    if (taken) {
      const busy = loansOf_(date, rows).filter(l => !l.returned).map(l => l.spareKey);
      const free = spares.filter(r => normUid_(r[P.UID]) && busy.indexOf(personKey_(r)) < 0).map(r => r[P.NAME]);
      throw new Error(sp[P.NAME] + ' ถูกยืมไปแล้วโดย ' + taken.teacherName + ' วันนี้\n' + (free.length ? 'ใบที่ยังว่าง: ' + free.join(', ') : 'บัตรสำรองถูกยืมหมดแล้ว ติดต่อฝ่ายบุคคล'));
    }
    setLoan_({ __internal: true, spareKey: personKey_(sp), teacherKey: personKey_(t), date, note: 'แจ้งผ่านบอท' + (personKey_(t) === u.key ? '' : ' โดย ' + u.name) });
    act_('setLoan', { __via: 'MONDAY', spareKey: personKey_(sp), teacherKey: personKey_(t), date, by: u.name }, {});
    return '🎫 ' + t[P.NAME] + ' ยืม' + sp[P.NAME] + ' · ' + thDate_(date) + '\nการแตะบัตรสำรองวันนั้นจะนับเป็นของ ' + t[P.NAME] + '\nสั่งโดย ' + u.name;
  }

  return 'ยังไม่เข้าใจ "' + cmd.slice(0, 40) + '" ครับ — พิมพ์ ช่วยเหลือ เพื่อดูคำสั่งที่ใช้ได้';
}
