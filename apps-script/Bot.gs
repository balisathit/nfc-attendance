// Bot.gs — บอท MONDAY (LINE Messaging API) · doPost อยู่ที่ไฟล์นี้
// อยู่ในโปรเจกต์ Apps Script เดียวกับ Code.gs (ใช้ฟังก์ชันร่วมกัน)

/* ========================= บอท MONDAY (LINE Messaging API) =========================
 * แชทส่วนตัว + กลุ่มไลน์ (เปิดได้ที่แท็บแอดมิน: MONDAY_GROUP) · Provider เดียวกับช่องล็อกอิน → userId ตรงกับแท็บ "ผู้ใช้" รู้บทบาททันที
 * Webhook: URL ของเว็บแอปนี้ + ?k=<รหัสลับ> (Apps Script อ่าน X-Line-Signature ไม่ได้ จึงใช้รหัสในลิงก์แทน)
 * Channel access token เก็บใน Script Properties (MONDAY_TOKEN) — ตั้งจากแท็บแอดมินบนเว็บ ไม่อยู่ในชีต */
const BOT_VER = '2569-12-30e';   // รุ่นไฟล์นี้ — หน้าสุขภาพระบบใช้เทียบว่าวางครบและ Deploy แล้ว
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
  return { ai: aiInfo_(), richMenu: PropertiesService.getScriptProperties().getProperty('RM_AT') || '', token: !!PropertiesService.getScriptProperties().getProperty('MONDAY_TOKEN'), webhook: url ? url + '?k=' + botHook_() : '',
           gift: typeof giftInfo_ === 'function' ? giftInfo_() : null, morningTime: String(settings_().MORNING_TIME || '09:00'), flags: { GIFT_ON: botFlag_('GIFT_ON'), MONDAY_GROUP: botFlag_('MONDAY_GROUP'), MONDAY_PUSH_MORNING: String(settings_().MONDAY_PUSH_MORNING).toUpperCase() !== 'FALSE', MONDAY_PUSH_SUMMARY: botFlag_('MONDAY_PUSH_SUMMARY'), MONDAY_PUSH_REQ: botFlag_('MONDAY_PUSH_REQ'), MONDAY_PUSH_DECISION: botFlag_('MONDAY_PUSH_DECISION'), MONDAY_PUSH_DEVICE: String(settings_().MONDAY_PUSH_DEVICE).toUpperCase() !== 'FALSE' } };
}
/* ========================= Rich Menu (แถบปุ่มใต้ช่องพิมพ์ไลน์) =========================
 * ครู (ทุกคน · ค่าเริ่มต้น · 6 ปุ่ม) · ฝ่ายบุคคล/ผู้บริหาร/แอดมิน (ผูกรายคน · 2 แท็บ: งานฝ่ายบุคคล / ของฉัน)
 * ภาพอยู่บนเว็บ docs/richmenu/*.png · ติดตั้งจากหน้าแอดมิน → บอท MONDAY → "ติดตั้งเมนู" · การผูกเมนูไม่กินโควตาข้อความ */
const RM_SITE = 'https://balisathit.github.io/nfc-attendance/richmenu/';
function lineCall_(method, url, body, ctype) {
  const tok = PropertiesService.getScriptProperties().getProperty('MONDAY_TOKEN');
  if (!tok) throw new Error('ยังไม่ได้ตั้งโทเคน MONDAY');
  const o = { method, muteHttpExceptions: true, headers: { Authorization: 'Bearer ' + tok } };
  if (body !== undefined) { o.contentType = ctype || 'application/json'; o.payload = ctype ? body : JSON.stringify(body); }
  const r = UrlFetchApp.fetch(url, o), code = r.getResponseCode();
  if (code >= 300) throw new Error('LINE ตอบ ' + code + ': ' + String(r.getContentText() || '').slice(0, 160));
  try { return JSON.parse(r.getContentText() || '{}'); } catch (e) { return {}; }
}
/* ชุดเมนู (แท็บบนสุดสลับเมนู · ชมพู = ลงเวลา · เขียว = สารบรรณ)
 *   ครู (ค่าเริ่มต้นทุกคน): teacher ⇄ sbt · โทรโข่ง: mega ⇄ sbm · ฝ่ายบุคคล/ผู้บริหาร/แอดมิน: hr ⇄ mine ⇄ sbh
 *   ปุ่มสารบรรณแค่เปิดหน้าเว็บสารบรรณ (ผ่าน LIFF = ล็อกอินให้เลย) ไม่มีคำสั่งพิมพ์ปนกับระบบลงเวลา */
const RM_TABS = { teacher: [['teacher', 'ลงเวลา'], ['sbt', 'สารบรรณ']], mega: [['mega', 'ลงเวลา'], ['sbm', 'สารบรรณ']], hr: [['hr', 'งานฝ่ายบุคคล'], ['mine', 'ของฉัน'], ['sbh', 'สารบรรณ']] };
RM_TABS.sbt = RM_TABS.teacher; RM_TABS.sbm = RM_TABS.mega; RM_TABS.mine = RM_TABS.sbh = RM_TABS.hr;
const RM_KINDS = ['teacher', 'hr', 'mine', 'mega', 'sbt', 'sbm', 'sbh'],
      RM_ALIAS = { hr: 'nfc-hr', mine: 'nfc-mine', teacher: 'nfc-teacher', mega: 'nfc-mega', sbt: 'nfc-sbt', sbm: 'nfc-sbm', sbh: 'nfc-sbh' };
const RM_TOP = 250;
// ลิงก์เข้าระบบสารบรรณ (page = หน้าที่จะเปิด) · ผ่าน LIFF ของระบบลงเวลาก่อน เพื่อให้ล็อกอินอัตโนมัติ
function sarabunUrl_(page) {
  const liffId = String(settings_().LIFF_ID || '').trim();
  return liffId ? 'https://liff.line.me/' + liffId + '?next=sarabun&p=' + page : 'https://balisathit.github.io/sarabun/#' + page;
}
function rmDef_(kind) {
  const liffId = String(settings_().LIFF_ID || '').trim(), site = liffId ? 'https://liff.line.me/' + liffId : 'https://balisathit.github.io/nfc-attendance/';
  const SB = [['ขอเลข', 'ask'], ['ถึงฉัน', 'mine'], ['ค้นเอกสาร', 'find'], ['คำสั่ง', 'order'], ['ประกาศ', 'news'], ['เปิดสารบรรณ', 'home']];
  const ACTS = { teacher: ['แจ้งลา', 'เวลาฉัน', 'เดือนนี้ฉัน', 'วันลาฉัน', null, 'ช่วยเหลือ'],
                 hr: ['สรุปวันนี้', 'ใครยังไม่สแกนวันนี้', 'ใครลา', 'คำขอลา', null, 'ช่วยเหลือ'],
                 mine: ['แจ้งลา', 'เวลาฉัน', 'เดือนนี้ฉัน', 'วันลาฉัน', 'ยกเลิกลา', 'วันหยุด'],
                 mega: ['เวลางาน', 'แจ้งลา', 'เวลาฉัน', 'เดือนนี้ฉัน', 'วันลาฉัน', null],      // โทรโข่ง: ปุ่มเวลางานเด่นเป็นปุ่มแรก
                 sbt: SB, sbm: SB, sbh: SB };
  const W = [0, 833, 1667, 2500], H = [RM_TOP, RM_TOP + (1686 - RM_TOP) / 2, 1686];
  const areas = ACTS[kind].map((t, i) => { const c = i % 3, r = Math.floor(i / 3);
    return { bounds: { x: W[c], y: H[r], width: W[c + 1] - W[c], height: H[r + 1] - H[r] },
             action: Array.isArray(t) ? { type: 'uri', label: t[0], uri: sarabunUrl_(t[1]) } : t ? { type: 'message', label: t.slice(0, 20), text: t } : { type: 'uri', label: 'เปิดเว็บ', uri: site } }; });
  const tabs = RM_TABS[kind], X = i => Math.round(2500 * i / tabs.length);
  tabs.forEach(([k, label], i) =>
    areas.push({ bounds: { x: X(i), y: 0, width: X(i + 1) - X(i), height: RM_TOP }, action: { type: 'richmenuswitch', richMenuAliasId: RM_ALIAS[k], data: 'tab=' + k, label } }));
  return { size: { width: 2500, height: 1686 }, selected: false, name: 'MONDAY ' + kind, chatBarText: 'เมนู MONDAY', areas };
}
function richMenuInstall_() {
  const pr = PropertiesService.getScriptProperties(), API = 'https://api.line.me/v2/bot/richmenu', ids = {};
  RM_KINDS.forEach(kind => {
    const old = pr.getProperty('RM_' + kind);
    if (old) { try { lineCall_('delete', API + '/' + old); } catch (e) {} pr.deleteProperty('RM_' + kind); }
  });
  Object.keys(RM_ALIAS).forEach(k => { try { lineCall_('delete', API + '/alias/' + RM_ALIAS[k]); } catch (e) {} });
  RM_KINDS.forEach(kind => {
    const id = lineCall_('post', API, rmDef_(kind)).richMenuId;
    const img = UrlFetchApp.fetch(RM_SITE + kind + '.png?v=' + Date.now(), { muteHttpExceptions: true });
    if (img.getResponseCode() !== 200) throw new Error('โหลดภาพเมนูไม่ได้ (' + kind + '.png)');
    lineCall_('post', 'https://api-data.line.me/v2/bot/richmenu/' + id + '/content', img.getBlob().getBytes(), 'image/png');
    pr.setProperty('RM_' + kind, id); ids[kind] = id;
  });
  Object.keys(RM_ALIAS).forEach(k => lineCall_('post', API + '/alias', { richMenuAliasId: RM_ALIAS[k], richMenuId: ids[k] }));
  lineCall_('post', 'https://api.line.me/v2/bot/user/all/richmenu/' + ids.teacher);
  const act = users_().list.filter(u => u.status === 'ใช้งาน').map(asMode_);
  const link = (role, id) => { const uids = act.filter(role).map(u => u.uid);
    for (let i = 0; i < uids.length; i += 400) lineCall_('post', API + '/bulk/link', { richMenuId: id, userIds: uids.slice(i, i + 400) }); return uids.length; };
  const hr = link(u => HR_ROLES.indexOf(u.role) >= 0, ids.hr), mega = link(u => u.role === 'mega', ids.mega);
  pr.setProperty('RM_AT', nowText_());
  return { ok: true, hr, mega };
}
// เปลี่ยนบทบาทแล้วเปลี่ยนเมนูตาม (ถ้าติดตั้งเมนูแล้ว)
function richMenuFor_(uid, role) {
  const pr = PropertiesService.getScriptProperties(), hr = pr.getProperty('RM_hr'), mega = pr.getProperty('RM_mega');
  if (!hr || !uid) return false;
  const id = HR_ROLES.indexOf(role) >= 0 ? hr : role === 'mega' ? mega : '', U = 'https://api.line.me/v2/bot/user/' + uid + '/richmenu';
  try {
    if (id) lineCall_('post', U + '/' + id); else lineCall_('delete', U);
    if (id) pr.setProperty('RML_' + uid, id); else pr.deleteProperty('RML_' + uid);
    return true;
  } catch (e) {
    if (id || pr.getProperty('RML_' + uid)) logErr_('ตั้งเมนู LINE (' + (ROLE_TH[role] || role) + ')', e);
    return false;
  }
}
// คนที่ต้องใช้เมนูพิเศษแต่ยังไม่เคยตั้งสำเร็จ (เช่น ยืนยันตัวตนก่อนเพิ่มเพื่อน) → ตั้งให้ตอนเพิ่มเพื่อน/ทักบอท · ไม่สำเร็จ ลองใหม่ได้อีกใน 1 ชม.
function richMenuHeal_(u, force) {
  if (!u || u.status !== 'ใช้งาน' || !(HR_ROLES.indexOf(u.role) >= 0 || u.role === 'mega')) return;
  const pr = PropertiesService.getScriptProperties(), id = pr.getProperty(u.role === 'mega' ? 'RM_mega' : 'RM_hr'), c = CacheService.getScriptCache(), k = 'rmh:' + u.uid;
  if (!id || (!force && (pr.getProperty('RML_' + u.uid) === id || c.get(k)))) return;
  if (!richMenuFor_(u.uid, u.role)) c.put(k, '1', 3600);
}
function richMenuRemove_() {
  const pr = PropertiesService.getScriptProperties();
  Object.keys(RM_ALIAS).forEach(k => { try { lineCall_('delete', 'https://api.line.me/v2/bot/richmenu/alias/' + RM_ALIAS[k]); } catch (e) {} });
  RM_KINDS.forEach(k => { const id = pr.getProperty('RM_' + k); if (id) { try { lineCall_('delete', 'https://api.line.me/v2/bot/richmenu/' + id); } catch (e) {} pr.deleteProperty('RM_' + k); } });
  pr.deleteProperty('RM_AT');
  return { ok: true };
}
function botFlag_(k) { return String(settings_()[k] || '').trim().toUpperCase() === 'TRUE'; }
function botApi_(path, body) {
  const tok = PropertiesService.getScriptProperties().getProperty('MONDAY_TOKEN');
  if (!tok) return null;
  return UrlFetchApp.fetch('https://api.line.me/v2/bot/message/' + path, { method: 'post', contentType: 'application/json', muteHttpExceptions: true,
    headers: { Authorization: 'Bearer ' + tok }, payload: JSON.stringify(body) });
}
const botMsg_ = t => ({ type: 'text', text: String(t).slice(0, 4900) });
// ตอบกลับ (ฟรี ไม่นับโควตา) · ans = ข้อความ หรือ { text, quick: ['ปุ่ม', …] } · extra = เรื่องค้างแนบท้าย
// ป้ายปุ่มตอบด่วน LINE ไม่เกิน 20 ตัวอักษร (สระ/วรรณยุกต์นับด้วย) · ยาวเกิน → ตัดแล้วเติม …
function qLabel_(t) { t = String(t); return t.length <= 20 ? t : t.slice(0, 19) + '…'; }
function botReply_(replyToken, ans, extra) {
  try {
    const o = ans && typeof ans === 'object' ? ans : { text: String(ans == null ? '' : ans) };
    const m = botMsg_(o.text + (extra ? '\n\n' + extra : ''));
    const q = (o.quick || []).filter(x => x).slice(0, 13);
    if (q.length) m.quickReply = { items: q.slice(0, 13).map(t => { if (t && t.uri) return { type: 'action', action: { type: 'uri', label: qLabel_(t.label), uri: t.uri } };
      const a = Array.isArray(t) ? t : [t, t];
      return { type: 'action', action: { type: 'message', label: qLabel_(a[0]), text: String(a[1]).slice(0, 300) } }; }) };
    const r = botApi_('reply', { replyToken, messages: [m] });
    if (r && r.getResponseCode() >= 300) logErr_('ตอบแชท LINE', 'LINE ตอบ ' + r.getResponseCode() + ': ' + String(r.getContentText() || '').slice(0, 120));
  } catch (e) { logErr_('ตอบแชท LINE', e); }
}
/* เรื่องค้างของคนที่ทักบอท (แทนการส่งเตือนเอง ซึ่งกินโควตา) — แต่ละเรื่องแสดงครั้งเดียว
 * 1) วันทำงานก่อนหน้า แตะเข้าแต่ไม่แตะออก  2) วันนี้เลยเวลาเข้างานแล้วยังไม่แตะเข้า  3) มีคนแก้/ลงข้อมูลของท่าน (จาก Log) */
// ---------- คำเรียกผู้ใช้ ----------
// ผอ. → "พระอาจารย์ ผอ." (เป็นพระ) / "ผอ." · ครูพระ → "พระอาจารย์" · ครูฆราวาส → "ครู" + ชื่อเล่น (ไม่มี = ชื่อจริง)
function callName_(u) {
  if (!u) return 'ท่าน';
  const c = CacheService.getScriptCache();
  let map = null; try { map = JSON.parse(c.get('cname') || 'null'); } catch (e) {}
  if (!map) {
    map = {};
    try { peopleRows_().rows.forEach(r => { const k = personKey_(r); if (k) map[k] = callOf_(String(r[P.NAME] || ''), String(r[P.NICK] || ''), String(r[P.GROUP] || '')); }); } catch (e) {}
    try { c.put('cname', JSON.stringify(map), 1800); } catch (e) {}
  }
  return map[u.key] || callOf_(String(u.name || ''), '', '');
}
function callOf_(name, nick, pos) {
  name = name.trim(); nick = nick.trim().replace(/^(คุณ)?ครู\s*/, '');
  const monk = /^พระ/.test(name);
  const dir = (/ผู้อำนวยการ|^ผอ/.test(pos.trim()) && !/รอง/.test(pos)) || /^ผอ\.?\s*[^ก-๙]*[ก-๙]/.test(name) && !/^รอง/.test(name);
  if (dir) return monk ? 'พระอาจารย์ ผอ.' : 'ผอ.';
  if (monk) return 'พระอาจารย์';
  const first = name.replace(/^(นางสาว|นาง|นาย|น\.ส\.|ครู|ดร\.|ว่าที่\s*ร\.?ต\.?)\s*/g, '').split(/\s+/)[0];
  return 'ครู' + (nick || first || '');
}
// เปลี่ยน "ท่าน" ในคำตอบเป็นคำเรียกของคนนั้น
function callYou_(ans, u) {
  const n = callName_(u), f = t => String(t).replace(/ท่าน/g, n);
  if (!ans) return ans;
  if (typeof ans === 'string') return f(ans);
  if (ans.text) ans.text = f(ans.text);
  return ans;
}
function botNotices_(u) {
  if (!u || !u.key) return '';
  const pr = PropertiesService.getScriptProperties(), pk = 'bn:' + u.uid;
  let st = {}; try { st = JSON.parse(pr.getProperty(pk) || '{}'); } catch (e) {}
  const now = new Date(), today = Utilities.formatDate(now, TZ, 'yyyy-MM-dd'), hm = Utilities.formatDate(now, TZ, 'HH:mm');
  if (st.d !== today) { st.d = today; st.k = []; st.t = 0; }
  const checkDay = !st.t || now.getTime() - st.t > 30 * 60000;   // ตรวจลืมแตะ/ยังไม่แตะ คนละครั้งต่อ 30 นาที
  if (checkDay) st.t = now.getTime();
  const out = [], once = (k, t) => { if (st.k.indexOf(k) < 0) { st.k.push(k); out.push(t); } };
  // 1) วันทำงานก่อนหน้า
  const hmap = checkDay ? readHolidays_(addDays_(today, -10), today) : {};
  let prev = '';
  for (let i = 1; i <= 7 && !prev && checkDay; i++) { const d = addDays_(today, -i); if (dayInfo_(d, hmap).work) prev = d; }
  if (prev) {
    const x = dayCached_(prev).people.find(q => q.key === u.key);
    if (x && !x.exempt && !x.offDuty && !x.act && x.in && !x.out && !(x.leave && x.leave.part !== 'ครึ่งเช้า'))
      once('out:' + prev, '⚠️ ' + thDate_(prev) + ' มีแตะเข้า ' + x.in + ' แต่ไม่มีแตะออก — ถ้าลืมแตะ ยื่นขอแก้เวลาบนเว็บได้');
  }
  // 2) วันนี้
  if (checkDay && dayInfo_(today, hmap).work && hm < '16:30') {
    const x = dayCached_(today).people.find(q => q.key === u.key);
    if (x && !x.exempt && !x.offDuty && !x.act && !x.in && !x.leave && hm > x.onTime)
      once('in:' + today, 'ℹ️ วันนี้ยังไม่เห็นท่านแตะบัตรเข้า (ถ้ามาแล้วแต่ลืมแตะ แตะได้เลย / ถ้าลา พิมพ์ ลาป่วย วันนี้)');
  }
  // 3) มีคนอื่นแก้ข้อมูลของท่าน — จำเลขแถวล่าสุดของแท็บ log ที่เคยดู (ครั้งแรกเริ่มนับจากตอนนี้)
  const sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SH_EVT), last = sh ? sh.getLastRow() : 0;
  if (st.row && last > st.row) {
    const from = Math.max(st.row + 1, last - 299);
    sh.getRange(from, 1, last - from + 1, 7).getValues().forEach(r => {
      if (WEB_DEVS.indexOf(String(r[2])) < 0 || String(r[5]) !== u.name) return;
      const det = String(r[6] || '');
      if (det.indexOf('โดย ' + u.name) >= 0) return;
      out.push('📌 ' + r[3] + ': ' + det.replace(/^\s*·\s*/, '').slice(0, 160));
    });
  }
  st.row = last;
  pr.setProperty(pk, JSON.stringify(st));
  return out.slice(0, 4).join('\n');
}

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
    if (r && r.getResponseCode() >= 300) { logErr_('ส่งแจ้งเตือน LINE', 'LINE ตอบ ' + r.getResponseCode() + ': ' + String(r.getContentText() || '').slice(0, 120)); return false; }
    return true;
  } catch (e) { logErr_('ส่งแจ้งเตือน LINE', e); return false; }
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
    (body.events || []).forEach(ev => { try { botEvent_(ev); } catch (er) { logErr_('บอทรับข้อความ', er); if (ev.replyToken) botReply_(ev.replyToken, '⚠️ ' + er.message); } });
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
      ? 'สวัสดีค่ะ หนู MONDAY ผู้ช่วยระบบลงเวลา 🕘\nพิมพ์ ?ช่วยเหลือ เพื่อดูคำสั่ง (ตอบเฉพาะบุคลากรที่เข้าสู่ระบบเว็บแล้ว)'
      : 'สวัสดีค่ะ หนู MONDAY — ตอนนี้ยังไม่เปิดให้ใช้ในกลุ่ม คุยกับหนูในแชทส่วนตัวได้ค่ะ');
    if (!botFlag_('MONDAY_GROUP')) return;                        // ยังไม่เปิดใช้ในกลุ่ม → เงียบ
    if (!ev.source.userId) return;
  } else if (ev.source.type !== 'user') return;
  const t0 = Date.now();
  const u = asMode_(usersBot_().find(x => x.uid === ev.source.userId));
  if (ev.type === 'follow') { botReply_(ev.replyToken, u && u.status === 'ใช้งาน'
    ? 'สวัสดีค่ะ ' + callName_(u) + ' หนู MONDAY ผู้ช่วยระบบลงเวลา 🕘\nพิมพ์ ?ช่วยเหลือ เพื่อดูคำสั่ง'
    : 'สวัสดีค่ะ หนู MONDAY ผู้ช่วยระบบลงเวลา โรงเรียนบาลีสาธิตศึกษา 🕘\n\nก่อนใช้งาน กดลิงก์นี้เพื่อยืนยันตัวตน 1 ครั้ง (เลือกชื่อ + วันเดือนเกิด 4 หลัก เช่น 14 เม.ย. = 1404)\n' + site + '\n\nเสร็จแล้วกลับมาพิมพ์ ช่วยเหลือ ได้เลยค่ะ'); richMenuHeal_(u, true); return; }
  if (ev.type !== 'message' || !ev.message || ev.message.type !== 'text') return;
  const text = String(ev.message.text || '').trim();
  const hasQ = text[0] === '?' || text[0] === '？';
  if (inGroup && !hasQ) return;                                   // ในกลุ่มต้องขึ้นต้นด้วย ? · แชทส่วนตัวไม่ต้อง
  if (!u || u.status !== 'ใช้งาน') return botReply_(ev.replyToken, 'ยังไม่รู้จักท่านค่ะ — กดลิงก์นี้เพื่อยืนยันตัวตน 1 ครั้ง (เฉพาะบุคลากรโรงเรียน)\n' + site);
  VIEWER_ = { role: u.role, key: u.key, name: u.name, uid: u.uid, via: 'line' };
  let ans;
  BOT_STAT_ = { uid: inGroup ? '' : u.uid };
  try { const q = (hasQ ? text.slice(1) : text).trim(); ans = (typeof giftCmd_ === 'function' && giftCmd_(q)) || botCommand_(q, u); } catch (e) { ans = '⚠️ ' + e.message; BOT_STAT_.err = true; }
  let extra = '';
  if (!inGroup) { try { extra = botNotices_(u); } catch (e) {} }     // เรื่องค้างของคนนี้ แนบท้ายคำตอบ (ไม่กินโควตา)
  try { ans = callYou_(ans, u); extra = callYou_(extra, u); } catch (e) {}
  botReply_(ev.replyToken, ans, extra);
  // ตอบไปแล้ว ค่อยทำงานหลังบ้าน (ไม่ให้ครูรอ)
  const ms = Date.now() - t0;
  try { users_().sh.getRange(u.row, 9).setValue(nowText_()); } catch (e) {}
  try { richMenuHeal_(u); } catch (e) {}
  try { botStatAdd_(u, inGroup, hasQ ? text.slice(1).trim() : text, ms); } catch (e) {}
}

// ---------- สถิติการใช้บอท (ดูได้เฉพาะแอดมิน · แท็บ บอท MONDAY) ----------
// 1 ข้อความ = 1 แถว: เวลา · รหัส · ชื่อ · คำสั่ง · ช่องทาง · ผล · ข้อความ (เก็บเฉพาะที่บอทไม่เข้าใจ 30 ตัวอักษร · ลบทิ้งหลัง 30 วัน)
const SH_BSTAT = 'สถิติบอท', BSTAT_HEADER = ['เวลา', 'รหัส', 'ชื่อ', 'คำสั่ง', 'ช่องทาง', 'ผล', 'ข้อความที่ไม่เข้าใจ', 'ใช้เวลา (ms)', 'AI'];
let BOT_STAT_ = {};
const BOT_ALIAS = { 'help': 'ช่วยเหลือ', 'monday': 'ช่วยเหลือ', 'คำสั่ง': 'ช่วยเหลือ', '': 'ช่วยเหลือ', 'ลิงค์': 'ลิงก์', 'ใครยังไม่สแกน': 'ใครยังไม่สแกนวันนี้',
  'ใครยังไม่มา': 'ใครยังไม่สแกนวันนี้', 'ใครยังไม่แตะ': 'ใครยังไม่สแกนวันนี้', 'วันลา': 'วันลาฉัน', 'ฉัน': 'เวลาฉัน', 'คำขอค้าง': 'คำขอลา', 'สรุป': 'สรุปวันนี้' };
function botStatAdd_(u, inGroup, text, ms) {
  let c = BOT_STAT_.cmd || '';
  if (/^(ขอ)?(ลิงก์|ลิงค์|ลิ้งค์|ลิ้งก์|link|เว็บ|เวบ|url)/.test(c)) c = 'ลิงก์';
  c = BOT_ALIAS[c] !== undefined ? BOT_ALIAS[c] : c;
  const unk = !!BOT_STAT_.unk;
  if (unk) c = '(ไม่เข้าใจ)';
  const sh = ensureSheet_(SH_BSTAT, BSTAT_HEADER, 'A:B');
  if (sh.getLastColumn() < BSTAT_HEADER.length) sh.getRange(1, 1, 1, BSTAT_HEADER.length).setValues([BSTAT_HEADER]).setFontWeight('bold');
  sh.appendRow([nowText_(), u.key || '', u.name || '', c, inGroup ? 'กลุ่ม' : 'ส่วนตัว', unk ? 'ไม่เข้าใจ' : BOT_STAT_.err ? 'ผิดพลาด' : 'ตอบได้',
                unk || BOT_STAT_.ai ? cellSafe_(String(text).slice(0, 30)) : '', Number(ms) || '', BOT_STAT_.ai || '']);
}
// ลบข้อความที่ไม่เข้าใจที่เก่ากว่า 30 วัน (เหลือแค่จำนวน) — เรียกจาก backupNightly
function botStatPrune_() {
  const sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SH_BSTAT);
  if (!sh || sh.getLastRow() < 2) return 0;
  const cut = addDays_(Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd'), -30);
  const rg = sh.getRange(2, 1, sh.getLastRow() - 1, 7), v = rg.getValues();
  let n = 0;
  v.forEach(r => { if (r[6] && dstr_(r[0]) < cut) { r[6] = ''; n++; } });
  if (n) sh.getRange(2, 7, v.length, 1).setValues(v.map(r => [r[6]]));
  return n;
}
const avg_ = a => a && a.length ? Math.round(a.reduce((x, y) => x + y, 0) / a.length) : 0;
const med_ = a => { if (!a || !a.length) return 0; const b = a.slice().sort((x, y) => x - y); return b[Math.floor(b.length / 2)]; };
const dm_ = t => { t = t instanceof Date ? Utilities.formatDate(t, TZ, 'yyyy-MM-dd HH:mm') : String(t); return +t.slice(8, 10) + '/' + +t.slice(5, 7) + ' ' + t.slice(11, 16); };   // 2026-12-26 10:41:02 → 26/12 10:41
// สรุปรายเดือน month = 'yyyy-MM'
function botStats_(month) {
  const today = Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd');
  month = /^\d{4}-\d{2}$/.test(String(month || '')) ? String(month) : today.slice(0, 7);
  const sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SH_BSTAT);
  const rows = sh && sh.getLastRow() > 1 ? sh.getRange(2, 1, sh.getLastRow() - 1, 9).getValues() : [];
  const cmd = {}, ppl = {}, day = {}, unk = [], months = {}, cms = {}, msAll = [], msAi = [], msNo = [];
  let total = 0, nUnk = 0, nGrp = 0; const aiN = { all: 0, ok: 0, fail: 0, cap: 0 };
  rows.forEach(r => {
    const d = dstr_(r[0]); if (!d) return;
    months[d.slice(0, 7)] = 1;
    if (d.slice(0, 7) !== month) return;
    total++; day[d] = (day[d] || 0) + 1;
    const c = String(r[3] || '-'); cmd[c] = (cmd[c] || 0) + 1;
    const ms = Number(r[7]); if (ms > 0) { msAll.push(ms); (cms[c] = cms[c] || []).push(ms); (r[8] === 'gemini' ? msAi : !r[8] ? msNo : []).push(ms); }
    const k = String(r[1] || r[2]); if (!ppl[k]) ppl[k] = { name: String(r[2] || r[1]), n: 0, last: '' }; ppl[k].n++; ppl[k].last = dm_(r[0]);
    if (r[5] === 'ไม่เข้าใจ') { nUnk++; if (r[6]) unk.push({ at: dm_(r[0]), name: String(r[2]), text: String(r[6]) }); }
    if (r[4] === 'กลุ่ม') nGrp++;
    if (r[8]) { const a = String(r[8]); aiN.all++; if (a === 'gemini') aiN.ok++; else if (/fail/.test(a)) aiN.fail++; else if (a === 'cap') aiN.cap++; }
  });
  const sortN = o => Object.keys(o).map(k => ({ k, n: o[k] })).sort((a, b) => b.n - a.n);
  aiN.ms = avg_(msAi); aiN.msNo = avg_(msNo);
  return { ok: true, ai: aiN, month, months: Object.keys(months).sort().reverse(), total, unknown: nUnk, group: nGrp,
           people: Object.keys(ppl).map(k => ppl[k]).sort((a, b) => b.n - a.n),
           cmds: sortN(cmd).map(x => ({ cmd: x.k, n: x.n, ms: avg_(cms[x.k]) })), msAvg: avg_(msAll), msMed: med_(msAll), msMax: msAll.length ? Math.max(...msAll) : 0,
           slow: Object.keys(cms).map(k => ({ cmd: k, ms: avg_(cms[k]), n: cms[k].length })).sort((a, b) => b.ms - a.ms).slice(0, 5), days: Object.keys(day).sort().map(d => ({ d, n: day[d] })),
           unk: unk.reverse().slice(0, 50), since: rows.length ? dstr_(rows[0][0]) : '' };
}

// ---------- สารบรรณ (คนละระบบ · บอทถามเซิร์ฟเวอร์สารบรรณแทนผู้ใช้ ด้วย session สั้นของผู้ใช้คนนั้น) ----------
const SARABUN_API_DEF = 'https://script.google.com/macros/s/AKfycby3yyIVyQxAxgoCT7fEcNhlTK9M8CcIko9XzEIEUPEEfK5yazLv5vvNQa4wphAgAIZ7rA/exec';
const SB_PAGES = [['ขอเลข', 'ask', /ขอเลข|ออกเลข/], ['ถึงฉัน', 'mine', /ถึงฉัน|ของฉัน/], ['ค้นเอกสาร', 'find', /ค้น/], ['คำสั่ง', 'order', /คำสั่ง/], ['ประกาศ', 'news', /ประกาศ/], ['หน้าแรก', 'home', /หน้าแรก|เปิด/]];
function sbBtn_(lab, page) { return { label: lab, uri: sarabunUrl_(page) }; }
function sarabunDocs_(u) {
  const c = CacheService.getScriptCache(), k = 'sbd:' + u.uid, hit = c.get(k);
  if (hit) return JSON.parse(hit);
  const api = String(settings_().SARABUN_API || '').trim() || SARABUN_API_DEF;
  const r = UrlFetchApp.fetch(api, { method: 'post', contentType: 'text/plain', muteHttpExceptions: true, followRedirects: true, payload: JSON.stringify({ action: 'boot', sess: botSess_(u.uid) }) });
  let j; try { j = JSON.parse(r.getContentText()); } catch (e) { throw new Error('ติดต่อระบบสารบรรณไม่ได้ค่ะ ลองใหม่อีกครั้งนะคะ'); }
  if (!j.ok) throw new Error('ระบบสารบรรณตอบว่า: ' + (j.error || 'ไม่ทราบสาเหตุ'));
  const docs = (j.docs || []).slice(0, 400).map(d => ({ no: d.no, t: d.t, s: String(d.s || '').slice(0, 120), by: d.by, rd: d.rd, d: d.d, can: d.can, mine: d.mine, un: d.un, file: d.file }));
  try { const s = JSON.stringify(docs); if (s.length < 95000) c.put(k, s, 120); } catch (e) {}
  return docs;
}
function sbLine_(d, i) { return (i + 1) + '. ' + d.t + ' ' + d.no + ' · ' + d.s + (d.by ? '\n   ขอโดย ' + d.by : '') + (d.un ? ' · 🆕' : '') + (d.can && d.file ? ' · 📄' : ''); }
function sarabunCmd_(low, rest, u, today) {
  const w = low.replace(/\s+/g, '');
  // ปุ่มทางลัด: "สารบรรณ ขอเลข" · "ขอเลขหนังสือ" · "เปิดหน้าคำสั่ง"
  if (/^สารบรรณ/.test(w) && w !== 'สารบรรณ' || /^(ขอเลข|ออกเลข)/.test(w)) {
    const pg = SB_PAGES.find(p => p[2].test(w.replace(/^สารบรรณ/, ''))) || SB_PAGES[5];
    return { text: '📄 ระบบสารบรรณ · ' + pg[0] + '\nกดปุ่มด้านล่างเพื่อเปิดหน้า' + pg[0] + 'ได้เลยค่ะ (เข้าสู่ระบบให้อัตโนมัติ)' + (pg[1] === 'ask' ? '\nการออกเลขทำในหน้าเว็บสารบรรณนะคะ' : ''),
             quick: [sbBtn_('เปิด' + pg[0], pg[1])].concat(SB_PAGES.filter(p => p !== pg).slice(0, 4).map(p => sbBtn_(p[0], p[1]))) };
  }
  const isToday = /^หนังสือ(วันนี้|ออกวันนี้|ที่ออกวันนี้)?$|^หนังสือ(ออก)?(วันนี้|เมื่อวาน|\d)/.test(w) || /^(เลขหนังสือ|หนังสือออก)/.test(w);
  const isFind = /^(หา|ค้น)(หา)?(หนังสือ|เอกสาร)/.test(w);
  const isOrd = /^(คำสั่ง|ประกาศ)(ล่าสุด|ใหม่)/.test(w);
  const isMine = /^หนังสือถึงฉัน|^หนังสือของฉัน/.test(w);
  if (!isToday && !isFind && !isOrd && !isMine) return null;
  if (!u.uid) return 'ใช้คำสั่งนี้ได้ในแชทกับ MONDAY ค่ะ';
  let docs;
  try { docs = sarabunDocs_(u); } catch (e) { return { text: '⚠️ ' + e.message, quick: [sbBtn_('เปิดสารบรรณ', 'home')] }; }
  if (isMine) {
    const L = docs.filter(d => d.mine).sort((a, b) => (b.un ? 1 : 0) - (a.un ? 1 : 0)).slice(0, 8);
    return { text: '📥 หนังสือถึงท่าน' + (L.some(d => d.un) ? ' (🆕 = ยังไม่เปิดอ่าน)' : '') + '\n\n' + (L.map(sbLine_).join('\n') || 'ไม่มีหนังสือที่ระบุท่านเป็นผู้รับผิดชอบค่ะ'), quick: [sbBtn_('เปิดหน้าถึงฉัน', 'mine')] };
  }
  if (isOrd) {
    const T = /^ประกาศ/.test(w) ? 'ประกาศ' : 'คำสั่ง', L = docs.filter(d => d.t === T).slice(0, 6);
    return { text: '📜 ' + T + 'ล่าสุด\n\n' + (L.map(sbLine_).join('\n') || 'ยังไม่มี' + T + 'ค่ะ'), quick: [sbBtn_('เปิดหน้า' + T, T === 'คำสั่ง' ? 'order' : 'news')] };
  }
  if (isFind) {
    const q = rest.join(' ').replace(/^(หนังสือ|เอกสาร)\s*/, '').trim() || low.replace(/^(หา|ค้น)(หา)?(หนังสือ|เอกสาร)/, '').trim();
    if (q.length < 2) return { text: 'จะให้หนูหาหนังสือเรื่องอะไรคะ เช่น หาหนังสือ วันเด็ก', quick: [sbBtn_('เปิดหน้าค้นเอกสาร', 'find')] };
    const ws = q.split(/\s+/).filter(x => x);
    const L = docs.filter(d => ws.every(x => (d.s + ' ' + d.no + ' ' + d.by + ' ' + d.t).indexOf(x) >= 0)).slice(0, 8);
    return { text: '🔎 หนังสือที่มีคำว่า "' + q + '" · ' + L.length + (L.length === 8 ? '+' : '') + ' ฉบับ\n\n' + (L.map(sbLine_).join('\n') || 'ไม่พบค่ะ'), quick: [sbBtn_('เปิดหน้าค้นเอกสาร', 'find')] };
  }
  const date = botRange_(rest.join(' ') + ' ' + low.replace(/^หนังสือ(ที่)?(ออก)?/, '')).from || today;
  const L = docs.filter(d => d.rd === date);
  return { text: '📄 หนังสือที่ออกเลขวันที่ ' + thDate_(date) + ' · ' + L.length + ' ฉบับ\n\n' + (L.slice(0, 12).map(sbLine_).join('\n') || 'ยังไม่มีการออกเลขค่ะ') + (L.length > 12 ? '\n… อีก ' + (L.length - 12) + ' ฉบับ' : ''),
           quick: [sbBtn_('เปิดสารบรรณ', 'home'), sbBtn_('ขอเลข', 'ask')] };
}

// ---------- แยกคำ ----------
// fwd = วันที่แบบ d/m ไม่ใส่ปี ที่ย้อนไปเกิน 60 วัน → ถือเป็นปีหน้า (ใช้กับการลา เช่น "ลากิจ 4/1" ตอนปลายธันวา)
// "วันจันทร์" "จันทร์หน้า" "วันศุกร์นี้" "วันอาทิตย์หน้า" → วันที่ถัดไปของวันนั้น · ("อาทิตย์หน้า" เฉย ๆ = สัปดาห์หน้า ไม่ใช่วันอาทิตย์)
const TH_DOW = [['อาทิตย์', 0], ['จันทร์', 1], ['อังคาร', 2], ['พุธ', 3], ['พฤหัสบดี', 4], ['พฤหัส', 4], ['ศุกร์', 5], ['เสาร์', 6]];
function botWeekday_(s) {
  s = String(s || '');
  const today = Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd'), dow = new Date(today + 'T12:00:00Z').getUTCDay();
  for (const [w, n] of TH_DOW) {
    // ต้องมี "วัน" นำหน้า หรือ "หน้า/นี้" ตามหลัง — กันชื่อคน เช่น "จันทร์จิรา" ถูกอ่านเป็นวันจันทร์
    const m = new RegExp('วัน' + w + '\\s*(หน้า|นี้)?(?![ก-๙])').exec(s) || (n ? new RegExp('(?:^|\\s)' + w + '\\s*(หน้า|นี้)(?![ก-๙])').exec(s) : null);
    if (!m) continue;
    let add = (n - dow + 7) % 7;
    if (m[1] === 'หน้า' && add <= (7 - dow) % 7) add += 7;          // "…หน้า" = ของสัปดาห์ถัดไป (สัปดาห์ = จ.–อา.) · ศุกร์พูด "จันทร์หน้า" = จันทร์ที่จะถึง · "อาทิตย์หน้า" = อาทิตย์ถัดไปอีก
    return { date: addDays_(today, add), used: m[0] };
  }
  return null;
}
// "สัปดาห์หน้า" / "อาทิตย์หน้า" (ไม่มีคำว่า วัน) → จ.–ส. สัปดาห์หน้า · "สัปดาห์นี้" → วันนี้–ส.
function botWeek_(s) {
  const today = Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd'), dow = new Date(today + 'T12:00:00Z').getUTCDay();
  let m = /(?:^|[^น])(สัปดาห์หน้า|อาทิตย์หน้า)/.exec(String(s || ''));
  if (m) { const mon = addDays_(today, ((8 - dow) % 7) || 7); return { from: mon, to: addDays_(mon, 5), used: m[1] }; }
  m = /(สัปดาห์นี้|อาทิตย์นี้)/.exec(String(s || ''));
  if (m && !/วันอาทิตย์นี้/.test(s)) return { from: today, to: addDays_(today, (6 - dow + 7) % 7), used: m[1] };
  return null;
}
function botDate_(s, fwd) {
  const today = Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd');
  if (/วันนี้/.test(s)) return today;
  if (/เมื่อวาน/.test(s)) return addDays_(today, -1);
  if (/พรุ่งนี้/.test(s)) return addDays_(today, 1);
  if (/มะรืน/.test(s)) return addDays_(today, 2);
  const wd = botWeekday_(s); if (wd) return wd.date;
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
const TH_MON_RE = '(ม\\.?ค\\.?|ก\\.?พ\\.?|มี\\.?ค\\.?|เม\\.?ย\\.?|พ\\.?ค\\.?|มิ\\.?ย\\.?|ก\\.?ค\\.?|ส\\.?ค\\.?|ก\\.?ย\\.?|ต\\.?ค\\.?|พ\\.?ย\\.?|ธ\\.?ค\\.?)';
const TH_MON_BOT = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
function botRange_(s) {
  s = String(s || '');
  const o = botRangeRaw_(s);
  if (!o.used) return o;
  const i = s.indexOf(o.used), pre = i > 0 ? /(?:ตั้งแต่\s*)?(?:วันที่\s*)?$/.exec(s.slice(0, i))[0] : '';   // "วันที่ 5/1" → ตัดคำว่า วันที่ ออกจากเหตุผลด้วย
  if (pre) o.used = pre + o.used;
  return o;
}
// "จนถึงวันที่ 29" "ถึงวันศุกร์" "ถึง 29 ธ.ค." → { to, i, used } · เลขเปล่าต้องมี "จนถึง" หรือ "วันที่" กำกับ (กัน "ถึง 5 โมง")
function botUntil_(s) {
  const m = /(จน\s*ถึง|จน|ถึง)\s*(วันที่\s*)?/.exec(s);
  if (!m) return null;
  const tail = s.slice(m.index + m[0].length);
  let d = '', len = 0;
  const n = /^(\d{1,2})(?![\d\/.:])(?!\s*(?:-|โมง|ทุ่ม|น\.|นาที|คน|บาท|วัน|ครั้ง|ชั่วโมง|ชม))/.exec(tail);
  const o = botRangeRaw_(tail);
  if (o.used && tail.indexOf(o.used) === 0) { d = o.to; len = o.used.length; }
  else if (n && (m[2] || /จน/.test(m[1]))) { d = botDayNum_(n[1]); len = n[0].length; }
  return d ? { to: d, i: m.index, used: m[0] + tail.slice(0, len) } : null;
}
// เลขวันอย่างเดียว → วันที่ที่จะถึงเร็วที่สุด (ผ่านไปแล้วในเดือนนี้ = เดือนหน้า)
function botDayNum_(n) {
  const today = Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd');
  let y = +today.slice(0, 4), m = +today.slice(5, 7);
  for (let i = 0; i < 3; i++) { const x = isoDate_(y + '-' + ('0' + m).slice(-2) + '-' + ('0' + n).slice(-2)); if (x && x >= today) return x; if (++m > 12) { m = 1; y++; } }
  return '';
}
function botRangeRaw_(s) {
  const today = Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd');
  const mk = (d, m, y) => {
    let yy = y ? Number(y) : Number(today.slice(0, 4));
    if (yy < 100) yy += 2500; if (yy > 2400) yy -= 543;
    let iso = isoDate_(yy + '-' + ('0' + m).slice(-2) + '-' + ('0' + d).slice(-2));
    if (iso && !y && iso < addDays_(today, -60)) iso = isoDate_((yy + 1) + iso.slice(4));   // "5 ม.ค." ตอนปลายธันวา = ปีหน้า
    return iso;
  };
  const mon = t => TH_MON_BOT.findIndex(x => x.replace(/\./g, '') === String(t || '').replace(/\./g, '')) + 1;
  let m = /(\d{1,2})\s*(?:-|–|ถึง)\s*(?:วันที่\s*)?(\d{1,2})\s*(ม\.?ค\.?|ก\.?พ\.?|มี\.?ค\.?|เม\.?ย\.?|พ\.?ค\.?|มิ\.?ย\.?|ก\.?ค\.?|ส\.?ค\.?|ก\.?ย\.?|ต\.?ค\.?|พ\.?ย\.?|ธ\.?ค\.?)\s*(\d{2,4})?/.exec(s);
  if (m) { const mo = mon(m[3]); return { from: mk(m[1], mo, m[4]), to: mk(m[2], mo, m[4]), used: m[0] }; }
  m = /(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\s*(?:-|–|ถึง)\s*(?:วันที่\s*)?(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?/.exec(s);
  if (m) return { from: mk(m[1], m[2], m[3]), to: mk(m[4], m[5], m[6] || m[3]), used: m[0] };
  m = new RegExp('(\\d{1,2})\\s*' + TH_MON_RE + '\\s*(\\d{2,4})?\\s*(?:-|–|ถึง)\\s*(?:วันที่\\s*)?(\\d{1,2})\\s*' + TH_MON_RE + '\\s*(\\d{2,4})?').exec(s);   // 28 ธ.ค. - 2 ม.ค.
  if (m) return { from: mk(m[1], mon(m[2]), m[3]), to: mk(m[4], mon(m[5]), m[6]), used: m[0] };
  m = /วันที่\s*(\d{1,2})\s*(?:-|–|ถึง)\s*(?:วันที่\s*)?(\d{1,2})(?![\d\/.:])/.exec(s);                                          // วันที่ 28-29 (ไม่บอกเดือน)
  if (m) { const f = botDayNum_(m[1]); let t = f && isoDate_(f.slice(0, 8) + ('0' + m[2]).slice(-2)); if (f && t && t >= f) return { from: f, to: t, used: m[0] }; }
  const un = botUntil_(s);
  if (un) {
    const pre = s.slice(0, un.i), a = botRangeRaw_(pre);
    if (!a.used) { if (un.to >= today) return { from: today, to: un.to, used: un.used, until: true }; }
    else if (/^\s*$/.test(pre.slice(pre.indexOf(a.used) + a.used.length)) && un.to >= a.from) return { from: a.from, to: un.to, used: s.slice(s.indexOf(a.used), un.i) + un.used };
  }
  m = /(\d{1,2})\s*(ม\.?ค\.?|ก\.?พ\.?|มี\.?ค\.?|เม\.?ย\.?|พ\.?ค\.?|มิ\.?ย\.?|ก\.?ค\.?|ส\.?ค\.?|ก\.?ย\.?|ต\.?ค\.?|พ\.?ย\.?|ธ\.?ค\.?)\s*(\d{2,4})?/.exec(s);
  if (m) { const d = mk(m[1], mon(m[2]), m[3]); if (d) return { from: d, to: d, used: m[0] }; }
  const wk = botWeek_(s); if (wk) return wk;
  const wd = botWeekday_(s); if (wd) return { from: wd.date, to: wd.date, used: wd.used };
  const one = botDate_(s, true);
  if (one) { const u = (/วันนี้|เมื่อวาน|พรุ่งนี้|มะรืน/.exec(s) || /\d{4}-\d{2}-\d{2}/.exec(s) || /\d{1,2}\/\d{1,2}(?:\/\d{2,4})?/.exec(s) || [''])[0]; return { from: one, to: one, used: u }; }
  m = /วันที่\s*(\d{1,2})(?![\d\/.:])/.exec(s);
  if (m && botDayNum_(m[1])) { const d = botDayNum_(m[1]); return { from: d, to: d, used: m[0] }; }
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
// หาแบบตรงตัว (รหัส/ชื่อเล่น/ชื่อจริง/ชื่อเต็ม) ไม่หาแบบบางส่วน — ใช้แยก "ชื่อคน" ออกจาก "เหตุผล"
function botFindStrict_(q) {
  const norm = x => String(x || '').replace(/\s+/g, '').toLowerCase();
  const strip = x => { let t = String(x || '').trim(), p; do { p = t; t = t.replace(NAME_PREFIX, ''); } while (t !== p); return t; };
  const qq = norm(strip(q));
  if (!qq || qq.length < 2) return [];
  const rows = peopleRows_().rows.filter(r => r[P.NAME] && !isSpare_(r[P.TYPE]) && r[P.ACTIVE] !== false);
  for (const f of [r => norm(r[P.CODE]) === qq, r => String(r[P.NICK] || '').split(',').some(n => norm(strip(n)) === qq),
                   r => norm(strip(firstName_(r[P.NAME]))) === qq || norm(strip(r[P.NAME])) === qq]) {
    const hit = rows.filter(f);
    if (hit.length) return hit;
  }
  return [];
}
// คำต้น ๆ ของ ws เป็นชื่อคน (ตรงตัว คนเดียว)? → { who, n } (n = จำนวนคำที่เป็นชื่อ)
function botLeadName_(ws) {
  for (let k = Math.min(3, ws.length); k > 0; k--) { const f = botFindStrict_(ws.slice(0, k).join(' ')); if (f.length === 1) return { who: f[0], n: k }; }
  return null;
}
function botOne_(q) {
  const f = botFind_(q);
  if (!f.length) throw new Error('ไม่พบชื่อ "' + q + '" — ลองชื่อจริง ชื่อเล่น หรือรหัส เช่น T019');
  if (f.length > 1) throw new Error('"' + q + '" ตรงหลายคน: ' + f.slice(0, 6).map(r => r[P.NAME] + ' (' + r[P.CODE] + ')').join(', ') + ' — ระบุให้ชัดขึ้น');
  return f[0];
}
function botNeed_(u, roles) { if (roles.indexOf(u.role) < 0) throw new Error('คำสั่งนี้สำหรับ ' + roles.map(r => ROLE_TH[r]).join('/') + ' เท่านั้น'); }
const BOT_SEE = ['exec', 'hr', 'admin'];
let EARLY_REQ_ON = false;   // แจ้งขอกลับก่อนผ่านบอท — ปิดไว้ก่อน (ผู้ใช้สั่ง 26 ธ.ค. 2569) · เปิด = true

const BOT_CMDS = ['ลิงก์', 'ลิงค์', 'ช่วยเหลือ', 'help', 'monday', 'คำสั่ง', 'เวลาฉัน', 'ยกเลิกเวลางาน', 'เวลางาน', 'ใครยังไม่สแกนวันนี้', 'ใครยังไม่สแกน',
  'ใครยังไม่มา', 'ใครยังไม่แตะ', 'ใครมาสาย', 'ลงเวลาแทน', 'ยืมบัตร', 'คืนบัตร', 'ฉัน',
  'ลาป่วย', 'ลากิจพิเศษ', 'ลากิจ', 'ลาคลอด', 'ยกเลิกลา', 'วันลาฉัน', 'วันลา',
  'ลาของ', 'แจ้งลา', 'เดือนนี้ฉัน', 'ขอกลับก่อน', 'วันหยุด', 'สรุปวันนี้', 'ใครลา', 'ใครกลับก่อน', 'ใครอยู่ตอนนี้', 'ลาแทน', 'ไปราชการ', 'ค่าปรับเดือนนี้', 'คำขอค้าง', 'คำขอลา',
  'ไม่อนุมัติ', 'อนุมัติ', 'ยกเลิกวันกิจกรรม', 'วันกิจกรรม', 'สถานะเครื่อง', 'โหมดครู', 'โหมดแอดมิน', 'สารบรรณ', 'หนังสือวันนี้', 'หาหนังสือ', 'คำสั่งล่าสุด', 'ประกาศล่าสุด', 'หนังสือถึงฉัน', 'ขอเลข', 'สารบรรณ'];
// ฝ่ายบุคคล/ผู้บริหาร/แอดมิน ลงลาให้คนอื่น (อนุมัติทันที)
function botLeaveFor_(u, who, ltype, rg, part, note) {
  let r;
  try { r = setLeave_({ action: 'setLeave', key: personKey_(who), ltype, from: rg.from, to: rg.to, part, note, __via: 'MONDAY' }); }
  catch (e) { return '❌ ' + e.message; }
  bump_(); act_('setLeave', { __via: 'MONDAY', key: personKey_(who), ltype, from: rg.from, to: rg.to, part, note, by: u.name }, r);
  const span = r.from === r.to ? botShort_(r.from) : botShort_(r.from) + '-' + botShort_(r.to);
  return { text: '📝 ลงให้แล้ว: ' + who[P.NAME] + ' · ' + ltype + (part !== 'เต็มวัน' ? ' (' + part + ')' : '') + '\n' + thDate_(r.from) + (r.to !== r.from ? ' – ' + thDate_(r.to) : '') + ' · ' + r.days + ' วันทำงาน' +
      (note ? '\nเหตุผล: ' + note : '') + (r.warn && r.warn.length ? '\n\n⚠ ' + r.warn.join('\n⚠ ') : '') + '\nลงโดย ' + u.name,
    quick: [['↩️ ยกเลิกรายการนี้', 'ยกเลิกลา ' + String(who[P.CODE] || who[P.NAME]).split(/\s+/)[0] + ' ' + span]] };
}
/* ---------- เรื่องลาแบบพิมพ์ธรรมชาติ ----------
 * ถาม: "ครูสมชายลาถึงวันไหน" · "ลาของ สมชาย" · "ลาถึงวันไหน" (ของตัวเอง) — ฝ่ายบุคคล/ผู้บริหาร/แอดมินดูได้ทุกคน ครูดูได้แค่ของตัวเอง
 * สั่ง: "ครูสมชาย ลากิจ จนถึงวันที่ 29" (ชื่อขึ้นก่อน) → ขึ้นปุ่มยืนยันก่อนลงเสมอ
 * คืน null = ไม่ใช่เรื่องนี้ ให้คำสั่งปกติทำต่อ */
const ME_WORD = /^(ผม|ฉัน|ดิฉัน|หนู|เรา|อาตมา|ตัวเอง|ของฉัน|ของผม)$/;
function botNatural_(raw, u, kw) {
  const s = String(raw).replace(/\s+/g, ' ').replace(/\s*(ค่ะ|คะ|ครับ|คับ|ครับผม|นะ|จ้า|หรอ|เหรอ|\?|？)+\s*$/, '').trim();
  const name = t => String(t || '').replace(/^(แล้ว|ของ)\s*/, '').trim();
  // ----- ถาม -----
  let m = /^(?:วัน|การ)?ลาของ\s*(.+)$/.exec(s) || /^(?:วันลา|การลา)\s+(.+)$/.exec(s), q = null;
  if (m) q = name(m[1]).replace(/\s*(ถึง)?(วันไหน|เมื่อไร|เมื่อไหร่)(บ้าง)?$/, '');
  else {
    m = /^(.*?)\s*(?:ขอ)?(ลา|ยา|ไปราชการ)\s*(ป่วย|กิจ\s*พิเศษ|กิจ|คลอด)?\s*(จนถึง|ถึง|อยู่ถึง)?\s*(วันไหน|เมื่อไร|เมื่อไหร่|วันที่เท่าไร|วันที่เท่าไหร่|กี่วัน)(บ้าง)?$/.exec(s);
    if (m && (m[1] ? !/^ใคร|^วัน/.test(m[1]) : m[2] !== 'ยา' && m[5] !== 'กี่วัน')) q = name(m[1]);
  }
  if (q !== null) {
    if (!q || ME_WORD.test(q)) return u.key ? botLeaveOf_(peopleRows_().rows.find(r => personKey_(r) === u.key), u, true) : 'บัญชีของท่านไม่ได้ผูกกับรายชื่อ';
    const f = botFind_(q);
    if (!f.length) return null;
    if (f.length === 1 && personKey_(f[0]) === u.key) return botLeaveOf_(f[0], u, true);
    if (BOT_SEE.indexOf(u.role) < 0) return 'ดูได้เฉพาะการลาของท่านเองค่ะ (พิมพ์ วันลาฉัน) — เรื่องการลาของคนอื่น ถามฝ่ายบุคคลได้ค่ะ';
    if (f.length > 1) return { text: '"' + q + '" ตรงหลายคน — เลือกคนที่ต้องการดูการลา 👇', quick: f.slice(0, 8).map(r => [String(r[P.NICK] || '').split(',')[0].trim() || firstName_(r[P.NAME]), botPre_() + 'ลาของ ' + (r[P.CODE] || r[P.NAME])]) };
    return botLeaveOf_(f[0], u, false);
  }
  // ----- สั่ง: ชื่อขึ้นก่อนประเภท -----
  if (kw) return null;
  m = /^(.+?)\s*(?:จะ)?\s*(?:ขอ)?\s*(ลาป่วย|ลากิจ\s*พิเศษ|ลากิจ|ลาคลอด|ไปราชการ|ลา(?=\s|\d|วัน|พรุ่งนี้|มะรืน|ถึง|จนถึง|$))\s*(.*)$/.exec(s);
  if (!m || /กี่|ไหม|มั้ย|ยังไง|อย่างไร|เท่าไ|หรือเปล่า|รึเปล่า|หรือยัง|รึยัง|วันไหน|เมื่อไ|ทำไม/.test(m[3])) return null;
  const nm = name(m[1]), tail = m[3].trim(), type = m[2] === 'ลา' ? '' : m[2].replace(/\s+/g, '');
  if (/^ขอ$/.test(nm) || ME_WORD.test(nm)) return type && type !== 'ไปราชการ' ? botCommand_(type + ' ' + (tail || 'วันนี้'), u, true) : null;
  let f = botFindStrict_(nm);
  if (!f.length && /^(ครู|คุณครู|พระ|พม|อาจารย์|นาย|นาง|ผอ)/.test(nm)) f = botFind_(nm);
  if (!f.length) return null;
  if (f.length > 1) return { text: '"' + nm + '" ตรงหลายคน — เลือกคนที่จะลา 👇', quick: f.slice(0, 8).map(r => [String(r[P.NICK] || '').split(',')[0].trim() || firstName_(r[P.NAME]), (botPre_() + (r[P.CODE] || r[P.NAME]) + ' ' + (type || 'ลา') + ' ' + tail).trim()]) };
  const who = f[0], self = personKey_(who) === u.key;
  if (self) return type && type !== 'ไปราชการ' ? botCommand_(type + ' ' + (tail || 'วันนี้'), u, true) : null;
  if (HR_ROLES.indexOf(u.role) < 0) return 'ลงลาได้เฉพาะของตัวเองค่ะ — ถ้าจะลาให้ ' + who[P.NAME] + ' ติดต่อฝ่ายบุคคล';
  return botAskLeave_(who, type, tail, u);
}
// สรุปให้ดูก่อน แล้วให้กดยืนยัน · ขาดวันที่/ประเภท → ถามต่อ และจำไว้ 5 นาที (พิมพ์แค่ "28-29 ธ.ค." ต่อได้)
function botAskLeave_(who, type, tail, u) {
  const code = String(who[P.CODE] || firstName_(who[P.NAME])), today = Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd'), pre = botPre_();
  const rg = botRange_(tail), PART = /ครึ่ง\s*(เช้า|บ่าย)|(?:^|\s)(เช้า|บ่าย)(?=\s|$)/, pm = PART.exec(tail), part = pm ? 'ครึ่ง' + (pm[1] || pm[2]) : '';
  const note = tail.replace(rg.used, ' ').replace(PART, ' ').replace(/\s+/g, ' ').trim(), base = { who: code, type, part, note };
  const head = who[P.NAME] + (type ? ' · ' + type : '') + (part ? ' (' + part + ')' : '');
  if (!rg.used) {
    botCtx_({ leave: base });
    const go = d => (pre + 'ลาแทน ' + [code, type, d, part, note].filter(x => x).join(' '));
    return { text: '📝 ' + head + '\nลาวันไหนคะ — พิมพ์แค่วันที่ก็ได้ เช่น 28-29 ธ.ค. / ถึงวันที่ 29 หรือกดปุ่มด้านล่าง' + (note ? '\nเหตุผล: ' + note : ''), quick: [['วันนี้', go('วันนี้')], ['พรุ่งนี้', go('พรุ่งนี้')]] };
  }
  const days = personWorkdays_(who, rg.from, rg.to);
  if (!days.length) { botCtx_({ leave: base }); return head + '\n' + thDate_(rg.from) + (rg.to !== rg.from ? ' – ' + thDate_(rg.to) : '') + ' ไม่มีวันทำงานค่ะ — พิมพ์วันที่ใหม่ได้เลย เช่น 28-29 ธ.ค.'; }
  const a = days[0], b = days[days.length - 1], span = a === b ? botShort_(a) : botShort_(a) + '-' + botShort_(b);
  const full = t => 'ลาแทน ' + [code, t, span, part, note].filter(x => x).join(' ');
  const old = readLeave_(a, b), clash = days.filter(d => old[d + '|' + personKey_(who)]);
  const info = '\n' + thDate_(a) + (a !== b ? ' – ' + thDate_(b) : '') + ' · ' + days.length + ' วันทำงาน' + (note ? '\nเหตุผล: ' + note : '') +
    (clash.length ? '\n\n⚠ มีการลาอยู่แล้ว ' + clash.slice(0, 4).map(d => thDate_(d) + ' (' + old[d + '|' + personKey_(who)].type + ')').join(', ') + (clash.length > 4 ? ' …' : '') + ' — ยืนยันแล้วจะแทนที่ของเดิม' : '');
  if (!type) { botCtx_({ leave: Object.assign(base, { span }) }); return { text: '📝 ' + head + info + '\n\nลาประเภทไหนคะ 👇', quick: ['ลาป่วย', 'ลากิจ', 'ลากิจพิเศษ', 'ไปราชการ', 'ลาคลอด'].map(t => [t, pre + full(t)]) }; }
  botCtx_({ leave: base, full: full(type) });
  return { text: '📝 ' + head + info + '\n\nยังไม่ได้ลงนะคะ — ถูกต้องกด ✅ ยืนยัน · ถ้าวันไม่ตรง พิมพ์วันที่ใหม่ได้เลย', quick: [['✅ ยืนยัน', pre + full(type)]] };
}
// การลาที่ยังไม่สิ้นสุดของคนหนึ่งคน (รวมที่กำลังลาอยู่)
function botLeaveOf_(who, u, self) {
  if (!who) return 'ไม่พบรายชื่อของท่าน';
  const today = Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd'), all = upcomingLeave_(personKey_(who), addDays_(today, -45)), L = all.filter(g => g.to >= today);
  const n = self ? 'ท่าน' : who[P.NAME], fmt = g => g.type + (g.part !== 'เต็มวัน' ? ' (' + g.part + ')' : '') + ' ' + thDate_(g.from) + (g.to !== g.from ? ' – ' + thDate_(g.to) : '') + ' · ' + g.n + ' วัน' + (g.status === LEAVE_PENDING ? ' · ⏳ รออนุมัติ' : '');
  if (!L.length) { const p = all[all.length - 1]; return '📝 ' + n + ' ไม่มีการลาที่ยังไม่สิ้นสุดค่ะ' + (p ? '\nล่าสุด: ' + fmt(p) : ''); }
  const g = L[0], on = g.from <= today;
  return '📝 ' + n + (on ? ' ลาอยู่ ถึง ' + thDate_(g.to) : ' จะลา ' + thDate_(g.from) + (g.to !== g.from ? ' ถึง ' + thDate_(g.to) : '')) + '\n\n' + L.slice(0, 8).map(x => '• ' + fmt(x)).join('\n');
}
// ปุ่มในกลุ่มต้องขึ้นต้นด้วย ?
function botPre_() { return BOT_STAT_.uid ? '' : '?'; }
/* จำเรื่องที่ค้างถามของแต่ละคน 5 นาที (เฉพาะแชทส่วนตัว · ใช้ได้กับข้อความถัดไปข้อความเดียว)
 * { leave, full } = คำสั่งลาที่รอวันที่/รอยืนยัน · { ai: [ข้อความผู้ใช้, คำถามกลับของ AI] } = ส่งให้ AI ครั้งถัดไป */
let CTX_PREV_ = null;
function botCtx_(o) { if (BOT_STAT_.uid) { try { CacheService.getScriptCache().put('bctx:' + BOT_STAT_.uid, JSON.stringify(o), 300); } catch (e) {} } }
function botCtxTake_() {
  if (!BOT_STAT_.uid) return null;
  try { const c = CacheService.getScriptCache(), k = 'bctx:' + BOT_STAT_.uid, h = c.get(k); if (!h) return null; c.remove(k); return JSON.parse(h); } catch (e) { return null; }
}
function botResume_(cx, raw, u) {
  if (!cx) return null;
  const s = String(raw).replace(/\s*(ค่ะ|คะ|ครับ|คับ|จ้า|นะ)+\s*$/, '').trim();
  if (cx.full && /^(ใช่|ใช่เลย|ยืนยัน|ตกลง|โอเค|โอเคร|ok|okay|ถูกต้อง|ลงเลย|ได้เลย)$/i.test(s)) return botCommand_(cx.full, u, true);
  if (!cx.leave) return null;
  if (/^(ไม่|ไม่ใช่|ยกเลิก|ไม่เอา|ไม่ต้อง)$/.test(s)) return 'ไม่ลงให้แล้วค่ะ';
  const rg = botRange_(s), T = { 'ป่วย': 'ลาป่วย', 'กิจ': 'ลากิจ', 'กิจพิเศษ': 'ลากิจพิเศษ', 'คลอด': 'ลาคลอด', 'ราชการ': 'ไปราชการ' };
  const left = s.replace(rg.used, ' ').replace(/ครึ่ง\s*(เช้า|บ่าย)|(^|\s)(เช้า|บ่าย)(?=\s|$)/g, ' ').replace(/\s+/g, ' ').trim();
  const t = T[left.replace(/^ลา|^ไป/, '').replace(/\s+/g, '')] || '';
  if ((!rg.used && !t) || (left && !t)) return null;                // ไม่ใช่แค่วันที่/ประเภท → เป็นเรื่องใหม่
  const f = botFind_(cx.leave.who); if (f.length !== 1 || HR_ROLES.indexOf(u.role) < 0) return null;
  const pm = /(เช้า|บ่าย)/.exec(s);
  return botAskLeave_(f[0], t || cx.leave.type, [rg.used || cx.leave.span || '', pm ? 'ครึ่ง' + pm[1] : cx.leave.part, cx.leave.note].filter(x => x).join(' '), u);
}
/* ข้อความช่วยเหลือ: หน้าแรกสั้น (ครูเห็นเท่านี้) · รายละเอียดแยกเป็นหัวข้อ "ช่วยเหลือ ลา / เวลา / ฝ่ายบุคคล / แอดมิน / สารบรรณ"
 * ปุ่มขึ้นต้นด้วย ? เพื่อให้กดในกลุ่มได้ด้วย · เรื่องสารบรรณไม่ขึ้นหน้าแรกของครู (มีในเมนูแล้ว · ผู้ใช้สั่ง 30 ธ.ค. 2569) */
function botHelp_(u, topic) {
  const see = BOT_SEE.indexOf(u.role) >= 0, hr = HR_ROLES.indexOf(u.role) >= 0, wt = WT_ROLES.indexOf(u.role) >= 0, adm = u.role === 'admin';
  const t = String(topic || '').replace(/\s+/g, ''), back = ['↩️ กลับ', '?ช่วยเหลือ'], h = x => ['📖 ' + x, '?ช่วยเหลือ ' + x];
  const WT = ['เวลางาน [วันที่] เข้า 9.00 กลับ 15.30 [เหตุผล]', 'ยกเลิกเวลางาน [วันที่]'], END = ['', 'วันที่: วันนี้ / เมื่อวาน / 25/12', 'ในกลุ่มใส่ ? นำหน้า'];
  const page = (title, L, quick) => ({ text: [title, ''].concat(L).join('\n'), quick: (quick || []).concat([back]) });
  if (/^(การ)?ลา/.test(t)) return page('📝 การลา', ['ลาป่วย วันนี้', 'ลาป่วย พรุ่งนี้ ครึ่งเช้า', 'ลากิจ 5-7 ม.ค. เหตุผล', 'ลากิจพิเศษ 5 ม.ค. เหตุผล', 'วันลาฉัน — ดูวันลาของท่าน', 'ยกเลิกลา [วันที่]'].concat(END), [['แจ้งลา', '?แจ้งลา'], ['วันลาฉัน', '?วันลาฉัน']]);
  if (/^(ลง)?เวลา/.test(t)) return page('🕘 เวลาและบัตร', ['เวลาฉัน [วันที่] — เวลาเข้า-ออกของท่าน', 'เดือนนี้ฉัน — มา/สาย/ลา/กลับก่อน', 'เวลางาน — เวลางานวันนี้', 'วันหยุด — วันหยุดที่ใกล้จะถึง', 'ยืมบัตร สำรอง1 — ลืมบัตร หยิบบัตรสำรองไปแตะ'].concat(EARLY_REQ_ON ? ['ขอกลับก่อน 14.30 เหตุผล'] : [], wt && !hr ? WT : [], END), [['เวลาฉัน', '?เวลาฉัน'], ['เดือนนี้ฉัน', '?เดือนนี้ฉัน']]);
  if (/^สารบรรณ|^หนังสือ/.test(t)) return page('📄 สารบรรณ', ['สารบรรณ ขอเลข / ถึงฉัน / ค้นเอกสาร / คำสั่ง / ประกาศ — เปิดหน้านั้น', 'หนังสือวันนี้ [วันที่] — หนังสือที่ออกเลขวันนั้น', 'หาหนังสือ คำค้น', 'คำสั่งล่าสุด · ประกาศล่าสุด', 'หนังสือถึงฉัน'].concat(END), [['หนังสือวันนี้', '?หนังสือวันนี้'], ['คำสั่งล่าสุด', '?คำสั่งล่าสุด']]);
  if (/^(ฝ่าย)?บุคคล|^ผู้บริหาร/.test(t) && see) return page('👥 ฝ่ายบุคคล / ผู้บริหาร', ['— ดูข้อมูล —', 'สรุปวันนี้ · ใครยังไม่สแกนวันนี้ · ใครอยู่ตอนนี้', 'ใครมาสาย / ใครลา / ใครกลับก่อน [วันที่]', 'ลาของ สมชาย — ลาถึงวันไหน (ถามว่า สมชายลาถึงวันไหน ก็ได้)'].concat(hr ? ['ค่าปรับเดือนนี้', '', '— ทำแทน —', 'ลงเวลาแทน ชื่อ เข้า 8.10 [ออก 16.30] [วันที่] เหตุผล', 'ลาแทน ชื่อ ลาป่วย [วันที่]', 'สมชาย ลากิจ ถึงวันที่ 29 — พิมพ์แบบนี้ก็ได้ (กดยืนยันก่อนลง)', 'ไปราชการ ชื่อ 5-7 ม.ค. อบรม', 'ยืมบัตร สำรอง1 ชื่อ [วันที่] · คืนบัตร สำรอง1', '', '— อนุมัติ —', 'คำขอลา · อนุมัติ L3 · ไม่อนุมัติ L3 เหตุผล'] : [], wt ? ['', '— ตั้งเวลา —'].concat(WT) : [], hr ? ['วันกิจกรรม 23/12 ชื่องาน · ยกเลิกวันกิจกรรม 23/12'] : [], ['', 'ชื่อ: ชื่อจริง ชื่อเล่น หรือรหัส'], END.slice(1)), [['สรุปวันนี้', '?สรุปวันนี้'], ['ใครลา', '?ใครลา'], ['คำขอลา', '?คำขอลา']]);
  if (/^แอดมิน/.test(t) && adm) return page('⚙️ แอดมิน', ['สถานะเครื่อง', 'โหมดครู — พักบทบาทแอดมิน ใช้งานแบบครู', 'โหมดแอดมิน — กลับมาเป็นแอดมิน'], [['สถานะเครื่อง', '?สถานะเครื่อง'], ['โหมดครู', '?โหมดครู']]);
  const L = ['MONDAY ช่วยอะไรได้บ้าง 🕘', '', '🕘 เวลาฉัน · เดือนนี้ฉัน · วันหยุด', '📝 ลาป่วย วันนี้ · ลากิจ 5-7 ม.ค. เหตุผล', '      วันลาฉัน · ยกเลิกลา', '💳 ยืมบัตร สำรอง1 (ลืมบัตร)', '🔗 ลิงก์ (เข้าเว็บ)'];
  if (wt && !hr) L.push('⏰ เวลางาน กลับ 15.30 เหตุผล');
  if (see) L.push('👥 สรุปวันนี้ · ใครลา · คำขอลา');
  L.push('', 'ในกลุ่มใส่ ? นำหน้า · กดปุ่มด้านล่างดูวิธีละเอียด');
  if (u.tmode) L.push('', '👤 ตอนนี้อยู่ในโหมดครู · พิมพ์ โหมดแอดมิน เพื่อกลับ');
  return { text: L.join('\n'), quick: [h('ลา'), h('เวลา')].concat(see ? [h('ฝ่ายบุคคล')] : [], adm ? [h('สารบรรณ'), h('แอดมิน')] : [], u.tmode ? [['กลับโหมดแอดมิน', '?โหมดแอดมิน']] : [], [['เวลาฉัน', '?เวลาฉัน'], ['ลิงก์', '?ลิงก์']]) };
}
// รายการคำสั่งเต็ม (ส่งให้ AI ใช้แปลคำพูดเป็นคำสั่ง — ไม่ได้แสดงให้ผู้ใช้)
function botHelpLines_(u) {
    const L = ['MONDAY · ผู้ช่วยระบบลงเวลา 🕘', 'แชทส่วนตัวพิมพ์ได้เลย · ในกลุ่มขึ้นต้นด้วย ?', '', '?เวลาฉัน [วันที่] — เวลาเข้า-ออกของท่าน', '?เวลางาน — เวลางานวันนี้', '?ยืมบัตร สำรอง1 — หยิบบัตรสำรองไปแตะ แจ้งว่าเป็นของท่าน',
      '?ลิงก์ — ขอลิงก์เข้าระบบ · ?สารบรรณ — ลิงก์ระบบสารบรรณ', '?สารบรรณ ขอเลข · ?สารบรรณ ถึงฉัน · ?สารบรรณ ค้นเอกสาร · ?สารบรรณ คำสั่ง · ?สารบรรณ ประกาศ — ปุ่มเปิดหน้านั้นในระบบสารบรรณ',
      '?หนังสือวันนี้ [วันที่] — หนังสือที่ออกเลขวันนั้น · ?หาหนังสือ คำค้น · ?คำสั่งล่าสุด · ?ประกาศล่าสุด · ?หนังสือถึงฉัน', '?ลาป่วย วันนี้ · ?ลากิจ 5-7 ม.ค. เหตุผล · ?ลากิจพิเศษ … · ?ลาป่วย พรุ่งนี้ ครึ่งเช้า', '?ยกเลิกลา [วันที่] · ?วันลาฉัน'];
    L.push('?เดือนนี้ฉัน — สรุปเดือนนี้ (มา/สาย/ลา/กลับก่อน)', '?วันหยุด — วันหยุดที่ใกล้จะถึง');
    if (EARLY_REQ_ON) L.push('?ขอกลับก่อน 14.30 เหตุผล');
    if (BOT_SEE.indexOf(u.role) >= 0) L.push('', '— ฝ่ายบุคคล / ผู้บริหาร —', '?สรุปวันนี้ · ?ใครยังไม่สแกนวันนี้ · ?ใครมาสาย [วันที่]', '?ใครลา [วันที่] · ?ใครกลับก่อน [วันที่] · ?ใครอยู่ตอนนี้', '?ลาของ ชื่อ — คนนั้นลาอยู่/จะลาถึงวันไหน');
    if (WT_ROLES.indexOf(u.role) >= 0) L.push('?เวลางาน [วันที่] เข้า 9.00 กลับ 15.30 [เหตุผล]', '?ยกเลิกเวลางาน [วันที่]');
    if (HR_ROLES.indexOf(u.role) >= 0) L.push('?ลงเวลาแทน ชื่อ เข้า 8.10 [ออก 16.30] [วันที่] เหตุผล', '?ลาแทน ชื่อ ลาป่วย [วันที่] · ?ไปราชการ ชื่อ 5-7 ม.ค. อบรม',
      '?คำขอลา — อนุมัติคำขอลา/แก้เวลา · ?อนุมัติ L3 · ?ไม่อนุมัติ L3 เหตุผล', '?ค่าปรับเดือนนี้', '?วันกิจกรรม 23/12 ชื่องาน · ?ยกเลิกวันกิจกรรม 23/12', '?ยืมบัตร สำรอง1 ชื่อ [วันที่] (แจ้งแทนคนอื่น)', '?คืนบัตร สำรอง1');
    if (u.role === 'admin') L.push('?สถานะเครื่อง', '?โหมดครู — พักบทบาทแอดมิน ใช้งานแบบครู');
    if (u.tmode) L.push('', '👤 ตอนนี้อยู่ในโหมดครู · พิมพ์ ?โหมดแอดมิน เพื่อกลับ');
    L.push('', 'วันที่: วันนี้ / เมื่อวาน / 25/12 · ชื่อ: ชื่อจริง ชื่อเล่น หรือรหัส · บทบาทท่าน: ' + ROLE_TH[u.role]);
    return L;
}
function botCommand_(cmd, u, inner) {
  cmd = String(cmd).split(/(\s+)/).map(w => cellSafe_(w)).join('');   // กันข้อความกลายเป็นสูตรในชีต
  // แยกคำสั่งที่พิมพ์ติดกัน เช่น "เวลางานวันนี้ กลับ15.30" → เวลางาน | วันนี้ กลับ 15.30
  cmd = cmd.replace(/([ก-๙])(\d)/g, '$1 $2').replace(/(\d)([ก-๙])/g, '$1 $2');
  const low = cmd.toLowerCase();
  const kw = BOT_CMDS.filter(k => low.indexOf(k) === 0).sort((a, b) => b.length - a.length)[0];
  // ต่อเรื่องที่ค้างถาม → คำถาม/คำสั่งลาแบบพิมพ์ธรรมชาติ → คำสั่งปกติ
  if (!inner) {
    if (!AI_DEPTH_) { CTX_PREV_ = botCtxTake_(); const c = botResume_(CTX_PREV_, cmd, u); if (c) { BOT_STAT_.cmd = 'ลาแทน'; return c; } }
    const nt = botNatural_(cmd, u, kw);
    if (nt) { if (!BOT_STAT_.cmd) BOT_STAT_.cmd = 'ลาของ'; return nt; }
  }
  if (kw) cmd = kw + ' ' + cmd.slice(kw.length);
  cmd = cmd.replace(/^(\S+?)(วันนี้|เมื่อวาน|พรุ่งนี้)(?=\s|$)/, '$1 $2');
  const words = cmd.split(/\s+/).filter(x => x);
  const head = (words[0] || '').toLowerCase();
  BOT_STAT_.cmd = head;
  const rest = words.slice(1).flatMap(w => /^(วันนี้|เมื่อวาน|พรุ่งนี้).+/.test(w) ? [w.match(/^(วันนี้|เมื่อวาน|พรุ่งนี้)/)[0], w.replace(/^(วันนี้|เมื่อวาน|พรุ่งนี้)/, '')] : [w]);
  const by = u.name + ' (บอท MONDAY)';
  const today = Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd');

  // ระบบสารบรรณ: ปุ่มทางลัด ("สารบรรณ ขอเลข") + ดูข้อมูลอย่างเดียว (หนังสือวันนี้ · หาหนังสือ · คำสั่งล่าสุด · หนังสือถึงฉัน) — สิทธิ์ตามระบบสารบรรณ
  const sb = sarabunCmd_(low, rest, u, today);
  if (sb) return sb;
  if (/^(ขอ)?(ลิงก์|ลิงค์|เว็บ)?สารบรรณ$/.test(low.replace(/\s+/g, ''))) return '📄 ระบบสารบรรณ (ขอเลข · ค้นเอกสาร · หนังสือถึงฉัน)\n' + sarabunUrl_('home') + '\n\nเปิดในเบราว์เซอร์/คอม:\nhttps://balisathit.github.io/sarabun/';

  // ขอลิงก์ระบบ: "ลิงก์" · "ขอลิงค์ระบบ" · "เว็บ" · "link"
  if (/^(ขอ)?(ลิงก์|ลิงค์|ลิ้งค์|ลิ้งก์|link|เว็บ|เวบ|url)/.test(low) && words.length <= 3) {
    const liffId = String(settings_().LIFF_ID || '').trim();
    return '🔗 ลิงก์ระบบลงเวลา\n' + (liffId ? 'https://liff.line.me/' + liffId + '\n(กดในไลน์ = เข้าสู่ระบบให้อัตโนมัติ)\n\nเปิดในเบราว์เซอร์/คอม:\n' : '') +
      'https://balisathit.github.io/nfc-attendance/';
  }

  if (head === 'โหมดครู' || head === 'โหมดแอดมิน') {
    if ((u.realRole || u.role) !== 'admin') return 'คำสั่งนี้สำหรับแอดมินเท่านั้น';
    const toT = head === 'โหมดครู';
    if (!!u.tmode === toT) return { text: 'ตอนนี้อยู่ใน' + head + 'อยู่แล้วค่ะ', quick: [toT ? ['กลับโหมดแอดมิน', 'โหมดแอดมิน'] : ['พักเป็นโหมดครู', 'โหมดครู']] };
    setMode_(u, toT ? 'teacher' : 'admin', 'MONDAY');
    return { text: toT ? '👤 เปลี่ยนเป็นโหมดครูแล้ว\nบอทและหน้าเว็บถือว่าท่านเป็นครู (เมนูครู · ลาของตัวเองรออนุมัติ) · ยังได้รับสรุปเช้าและแจ้งเครื่องสแกนตามปกติ\nกลับ: พิมพ์ โหมดแอดมิน'
                       : '🛠 กลับเป็นโหมดแอดมินแล้ว · เมนูและสิทธิ์แอดมินกลับมาครบ',
             quick: [toT ? ['กลับโหมดแอดมิน', 'โหมดแอดมิน'] : ['พักเป็นโหมดครู', 'โหมดครู'], ['ช่วยเหลือ', 'ช่วยเหลือ']] };
  }
  if (!head || ['ช่วยเหลือ', 'help', 'monday', 'คำสั่ง'].indexOf(head) >= 0) {
    return botHelp_(u, rest.join(''));
  }

  // ลงลาของตัวเอง: "ลาป่วย วันนี้" · "ลากิจ 5-7 ม.ค. ไปงานบวช" · "ลาป่วย พรุ่งนี้ ครึ่งเช้า"
  const LT = { 'ลาป่วย': 'ลาป่วย', 'ลากิจ': 'ลากิจ', 'ลากิจพิเศษ': 'ลากิจพิเศษ', 'ลาคลอด': 'ลาคลอด' };
  if (LT[head]) {
    const text = rest.join(' ');
    // เป็นคำถาม ไม่ใช่การลา เช่น "ลากิจได้กี่ครั้งต่อเดือน" "ลาป่วยต้องมีใบรับรองไหม" → ไม่ลงลา ถาม AI / บอกวิธี
    if (/กี่|ไหม|มั้ย|ยังไง|อย่างไร|เท่าไ|คืออะไร|หรือเปล่า|รึเปล่า|ได้หรือ|\?$/.test(text) && !/\d/.test(text)) {
      let a = null;
      if (!AI_DEPTH_) { try { a = aiAssist_(cmd, u); } catch (e) { BOT_STAT_.ai = 'gemini:fail'; } }
      if (a) { BOT_STAT_.cmd = '(AI) ' + (a.kind || ''); return a.ans; }
      return { text: 'ดูเหมือนเป็นคำถามค่ะ หนูจึงยังไม่ได้ลงลาให้\nถ้าจะลา พิมพ์พร้อมวันที่ เช่น ' + head + ' วันนี้ / ' + head + ' 5-7 ม.ค. เหตุผล\nเรื่องระเบียบการลา ถามฝ่ายบุคคลได้ค่ะ', quick: [[head + ' วันนี้', head + ' วันนี้'], ['แจ้งลา', 'แจ้งลา']] };
    }
    const rg = botRange_(text);
    let part = 'เต็มวัน';
    if (/ครึ่ง\s*เช้า|(^|\s)เช้า(\s|$)/.test(text)) part = 'ครึ่งเช้า';
    else if (/ครึ่ง\s*บ่าย|(^|\s)บ่าย(\s|$)/.test(text)) part = 'ครึ่งบ่าย';
    let note = text.replace(rg.used, ' ').replace(/ครึ่ง\s*(เช้า|บ่าย)|(^|\s)(เช้า|บ่าย)(?=\s|$)|(^|\s)(วันนี้|พรุ่งนี้|เมื่อวาน)(?=\s|$)/g, ' ').replace(/\s+/g, ' ').trim();
    // "ลากิจ สมชาย 26/12-29/12" → คำแรกเป็นชื่อคน
    const nm = note ? botLeadName_(note.split(' ')) : null;
    if (nm && personKey_(nm.who) !== u.key) {
      if (HR_ROLES.indexOf(u.role) < 0) return 'ลงลาได้เฉพาะของตัวเองค่ะ — ถ้าจะลาให้ ' + nm.who[P.NAME] + ' ติดต่อฝ่ายบุคคล\n(ถ้า "' + note.split(' ').slice(0, nm.n).join(' ') + '" คือเหตุผล พิมพ์วันที่ก่อน เช่น ' + head + ' วันนี้ ' + note + ')';
      return botLeaveFor_(u, nm.who, LT[head], rg, part, note.split(' ').slice(nm.n).join(' '));
    }
    if (nm) note = note.split(' ').slice(nm.n).join(' ');          // พิมพ์ชื่อตัวเอง → ตัดออก
    if (!u.key) return 'บัญชีของท่านไม่ได้ผูกกับรายชื่อ จึงลงลาไม่ได้';
    let r;
    try { r = setLeave_({ action: 'setLeave', key: u.key, ltype: LT[head], from: rg.from, to: rg.to, part, note, __via: 'MONDAY' }); }
    catch (e) { return '❌ ' + e.message; }
    bump_(); act_('setLeave', { __via: 'MONDAY', key: u.key, ltype: LT[head], from: rg.from, to: rg.to, part, note, by: u.name }, r);
    const selfOk = r.pending && HR_ROLES.indexOf(u.role) >= 0;
    const msg = (r.pending ? '📝 ส่งคำขอลาแล้ว (' + r.req + ' · ⏳ รออนุมัติ): ' : '📝 ลงแล้ว: ') + LT[head] + (part !== 'เต็มวัน' ? ' (' + part + ')' : '') + '\n' + thDate_(r.from) + (r.to !== r.from ? ' – ' + thDate_(r.to) : '') + ' · ' + r.days + ' วันทำงาน' +
      (note ? '\nเหตุผล: ' + note : '') + (r.warn && r.warn.length ? '\n\n⚠ ' + r.warn.join('\n⚠ ') : '') + '\n\nยกเลิก: พิมพ์ ยกเลิกลา ' + (r.from === r.to ? botShort_(r.from) : botShort_(r.from) + '-' + botShort_(r.to)) +
      (selfOk ? '\nระบบนับเป็นลาไปก่อน · ท่านอนุมัติเองได้ (กดปุ่มด้านล่าง) หรือให้ฝ่ายบุคคล/ผู้บริหารคนอื่นอนุมัติ'
              : r.pending ? '\nระบบนับเป็นลาไปก่อน ฝ่ายบุคคล/ผู้บริหารจะอนุมัติ · ผลแจ้งเมื่อท่านทักบอทครั้งถัดไป' : '') +
      '\n(ใบลากระดาษยังยื่นตามระเบียบโรงเรียน)';
    const cancel = 'ยกเลิกลา ' + (r.from === r.to ? botShort_(r.from) : botShort_(r.from) + '-' + botShort_(r.to));
    return { text: msg, quick: (selfOk ? [['✅ อนุมัติ ' + r.req, 'อนุมัติ ' + r.req]] : []).concat([['↩️ ยกเลิกรายการนี้', cancel], ['วันลาฉัน', 'วันลาฉัน']]) };
  }
  if (head === 'ยกเลิกลา') {
    // "ยกเลิกลา" · "ยกเลิกลา 26/12" · "ยกเลิกลากิจ สมชาย" · "ยกเลิกลา สมชาย 26/12-29/12" (ฝ่ายบุคคล)
    const isHr = HR_ROLES.indexOf(u.role) >= 0;
    const TF = { 'ป่วย': 'ลาป่วย', 'กิจ': 'ลากิจ', 'กิจพิเศษ': 'ลากิจพิเศษ', 'คลอด': 'ลาคลอด', 'ราชการ': 'ไปราชการ', 'ไปราชการ': 'ไปราชการ' };
    let ws = rest.slice(), tf = '';
    if (ws.length && TF[ws[0]]) tf = TF[ws.shift()];
    if (ws.length > 1 && ws[0] === 'กิจ' && ws[1] === 'พิเศษ') { tf = 'ลากิจพิเศษ'; ws.splice(0, 2); }
    let rg = botRange_(ws.join(' '));
    const others = ws.join(' ').replace(rg.used, ' ').replace(/(^|\s)(วันนี้|พรุ่งนี้|เมื่อวาน)(?=\s|$)/g, ' ').split(/\s+/).filter(x => x);
    let who = null;
    if (others.length) {
      const nm = botLeadName_(others);
      if (nm) who = nm.who;
      else if (isHr) { const f = botFind_(others.join(' ')); if (f.length === 1) who = f[0]; else return f.length ? 'ชื่อ "' + others.join(' ') + '" ตรงหลายคน: ' + f.slice(0, 6).map(r => r[P.NAME]).join(', ') : 'ไม่พบชื่อ "' + others.join(' ') + '"'; }
    }
    if (who && personKey_(who) !== u.key && !isHr) return 'ยกเลิกได้เฉพาะการลาของตัวเองค่ะ';
    const key = who ? personKey_(who) : u.key, name = who ? who[P.NAME] : '';
    if (!key) return 'บัญชีของท่านไม่ได้ผูกกับรายชื่อ';
    const forOther = who && key !== u.key;
    if (!rg.used) {                                                // ไม่ใส่วัน → ดูรายการลาที่ยังไม่ถึงวัน
      let up = upcomingLeave_(key, isHr ? today : addDays_(today, 1));
      if (tf) up = up.filter(g => g.type === tf);
      const span = g => g.from === g.to ? botShort_(g.from) : botShort_(g.from) + '-' + botShort_(g.to);
      const fmt = g => g.type + (g.part !== 'เต็มวัน' ? ' (' + g.part + ')' : '') + ' ' + thDate_(g.from) + (g.to !== g.from ? ' – ' + thDate_(g.to) : '') + ' · ' + g.n + ' วัน';
      const cmd = g => 'ยกเลิกลา ' + (forOther ? String(who[P.CODE] || name.split(/\s+/)[0]) + ' ' : '') + span(g);
      if (!up.length) return 'ไม่มี' + (tf || 'การลา') + 'ที่ยังไม่ถึงวัน' + (forOther ? 'ของ ' + name : '') + 'ค่ะ' + (isHr ? '' : '\n(วันที่ผ่านมาแล้ว ยกเลิกได้ที่ฝ่ายบุคคล)');
      if (up.length > 1) return { text: (forOther ? name + ' มี' : 'มี') + 'การลาที่ยังไม่ถึงวัน ' + up.length + ' รายการ — กดปุ่มรายการที่จะยกเลิก\n\n' + up.slice(0, 8).map((g, i) => (i + 1) + '. ' + fmt(g)).join('\n'),
                                  quick: up.slice(0, 8).map((g, i) => [(i + 1) + '. ยกเลิก ' + span(g), cmd(g)]) };
      rg = { from: up[0].from, to: up[0].to, used: 'auto' };
    }
    let n;
    try { n = clearLeave_({ action: 'clearLeave', key, from: rg.from, to: rg.to }); }
    catch (e) { return '❌ ' + e.message; }
    bump_(); act_('clearLeave', { __via: 'MONDAY', key, from: rg.from, to: rg.to, by: u.name }, {});
    return '↩️ ยกเลิกการลา' + (forOther ? 'ของ ' + name + ' ' : ' ') + thDate_(rg.from) + (rg.to !== rg.from ? ' – ' + thDate_(rg.to) : '') + ' แล้ว' + (n && n.n ? ' (' + n.n + ' วัน)' : '') + (forOther ? '\nยกเลิกโดย ' + u.name : '');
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
    const d = dayCached_(date);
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
      const d = dayCached_(date);
      const t = '⏰ เวลางาน ' + thDate_(date) + '\nตรงเวลาถึง ' + d.dayTimes.on + ' · เลิกงาน ' + d.dayTimes.leave +
        (d.dayTimes.custom ? '\n(ตั้งเฉพาะวันนี้' + (d.dayTimes.note ? ': ' + d.dayTimes.note : '') + ')' : '\n(เวลาปกติ)') + (d.workday ? '' : '\nไม่ใช่วันทำงาน');
      if (WT_ROLES.indexOf(u.role) < 0) return t;
      const ds = date === today ? 'วันนี้' : botShort_(date);
      return { text: t + '\n\nเปลี่ยนเวลา: กดปุ่ม หรือพิมพ์\nเวลางาน ' + ds + ' กลับ 15.30 [เหตุผล]\nเวลางาน พรุ่งนี้ เข้า 9.00 กลับ 15.30 ประชุม',
               quick: [['เลิก 15.00', 'เวลางาน ' + ds + ' กลับ 15.00'], ['เลิก 15.30', 'เวลางาน ' + ds + ' กลับ 15.30'], ['เลิก 16.00', 'เวลางาน ' + ds + ' กลับ 16.00'],
                       ['ตรงเวลา 09.00', 'เวลางาน ' + ds + ' เข้า 9.00'], ['↩️ เวลาปกติ', 'ยกเลิกเวลางาน ' + ds], ['พรุ่งนี้', 'เวลางาน พรุ่งนี้']] };
    }
    botNeed_(u, WT_ROLES);
    const cur = readWT_(date, date)[date] || {};
    const wtp = { __internal: true, __via: 'MONDAY', date, on: on || cur.on || '', leave: leave || cur.leave || '', note: note.join(' '), by };
    setWorkTime_(wtp); act_('setWorkTime', wtp, {});
    bump_();
    const d = dayCached_(date);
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
    const d = dayCached_(today);
    if (!d.workday) return 'วันนี้ไม่ใช่วันทำงาน' + (d.holiday ? ' (' + d.holiday + ')' : '');
    const miss = d.people.filter(x => !x.in && !x.leave && !x.offDuty && !x.exempt), lv = d.people.filter(x => !x.in && x.leave);
    return '🔎 ยังไม่สแกน ' + thDate_(today) + ' · ' + miss.length + ' คน\n' + (miss.map((x, i) => (i + 1) + '. ' + x.name).join('\n') || 'มาครบแล้ว 🎉') +
      (lv.length ? '\n\nลา/ราชการ ' + lv.length + ' คน\n' + lv.map(x => '· ' + x.name + ' (' + x.leave.type + ')').join('\n') : '');
  }

  if (/^ใครมาสาย/.test(head)) {
    botNeed_(u, BOT_SEE);
    const date = botDate_(rest.join(' ')) || today;
    const d = dayCached_(date);
    const uns = d.people.filter(x => x.inNote === UNSURE).length;
    const late = d.people.filter(x => x.in && x.inNote !== 'ตรงเวลา' && x.inNote !== UNSURE).sort((a, b) => a.in.localeCompare(b.in));
    return '⏱ มาสาย ' + thDate_(date) + ' · ' + late.length + ' คน (ตรงเวลาถึง ' + d.dayTimes.on + ')\n' +
      (late.map((x, i) => (i + 1) + '. ' + x.name + ' ' + x.in + (x.inNote === 'มาหลังเที่ยง' ? ' (หลังเที่ยง)' : '')).join('\n') || 'ไม่มีใครสาย 👍') + (uns ? '\n\n🕒 รอตรวจสอบเวลา ' + uns + ' คน (เครื่องไม่มีเวลาตอนแตะ ยังไม่นับสาย)' : '');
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


  // ========== ครูทุกคน ==========
  if (head === 'แจ้งลา') {
    const hr = HR_ROLES.indexOf(u.role) >= 0;
    return { text: '📝 แจ้งลา — พิมพ์ หรือกดปุ่มด้านล่าง\n\nลาของท่านเอง\n• ลาป่วย วันนี้\n• ลาป่วย พรุ่งนี้ ครึ่งเช้า\n• ลากิจ 5-7 ม.ค. ไปงานบวช\n• ลากิจพิเศษ 12/1 เหตุผล' +
      (hr ? '\n\nลาให้คนอื่น (ฝ่ายบุคคล/ผู้บริหาร)\n• ลาแทน สมชาย ลาป่วย วันนี้\n• ลากิจ สมชาย 5-7 ม.ค. (ใส่ชื่อหลังประเภทก็ได้)\n• ไปราชการ สมชาย 12/1 อบรม\n• ยกเลิกลา สมชาย' +
            '\n\nลาของท่านเองจะขึ้น ⏳ รออนุมัติ — ท่านกดอนุมัติเองได้' : '') +
      '\n\nยกเลิก: ยกเลิกลา · ดูยอด: วันลาฉัน\n(ใบลากระดาษยังยื่นตามระเบียบโรงเรียน)',
      quick: [['ป่วย วันนี้', 'ลาป่วย วันนี้'], ['ป่วย พรุ่งนี้', 'ลาป่วย พรุ่งนี้'], ['ป่วย ครึ่งเช้า', 'ลาป่วย วันนี้ ครึ่งเช้า'], ['ป่วย ครึ่งบ่าย', 'ลาป่วย วันนี้ ครึ่งบ่าย'],
              ['กิจ พรุ่งนี้', 'ลากิจ พรุ่งนี้']].concat(hr ? [['ลาให้คนอื่น', 'ลาแทน']] : [], [['ยกเลิกลา', 'ยกเลิกลา'], ['วันลาฉัน', 'วันลาฉัน']]) };
  }
  if (head === 'เดือนนี้ฉัน' || head === 'เดือนนี้') {
    if (!u.key) return 'บัญชีของท่านไม่ได้ผูกกับรายชื่อ';
    const month = today.slice(0, 7);
    const m = month_({ action: 'month', type: 'teacher', month });
    const x = (m.people || []).find(q => q.key === u.key);
    if (!x) return 'ไม่พบข้อมูลของท่านในเดือนนี้';
    let forgot = 0;
    try { const f = fines_({ month }).people.find(q => q.key === u.key); if (f) forgot = f.forgotIn + f.forgotOut; } catch (e) {}
    const n = v => Number(v) || 0;
    const lv = [['ลาป่วย', x.sick], ['ลากิจ', x.personal], ['กิจพิเศษ/อื่น', x.otherLeave], ['ลาคลอด', x.maternity], ['ไปราชการ', x.duty]].filter(a => n(a[1]));
    const left = Math.max(0, FINE.earlyFree - n(x.early));
    return '📊 เดือน ' + MONTH_TH[+month.slice(5) - 1] + ' ' + String(+month.slice(0, 4) + 543).slice(2) + ' · ' + u.name +
      '\nวันทำงานถึงวันนี้ ' + n(x.days) + ' วัน\nมา ' + n(x.present) + ' · สาย ' + n(x.late) + (n(x.afterNoon) ? ' (หลังเที่ยง ' + n(x.afterNoon) + ')' : '') + (n(x.absent) ? ' · ไม่มีข้อมูล ' + n(x.absent) : '') +
      (lv.length ? '\n' + lv.map(a => a[0] + ' ' + n(a[1])).join(' · ') : '') +
      '\nกลับก่อน ' + n(x.early) + ' ครั้ง' + (left ? ' (ไม่ปรับอีก ' + left + ' ครั้ง)' : ' (เกิน ' + FINE.earlyFree + ' ครั้งแล้ว ครั้งต่อไปปรับ ' + FINE.early + ' บาท)') +
      (forgot ? '\nลืมลงเวลา ' + forgot + ' ครั้ง' : '') + '\n\nรายละเอียด: เปิดเว็บ หน้า "ประจำเดือน"';
  }

  if (head === 'ขอกลับก่อน' || head === 'กลับก่อน') {
    if (!EARLY_REQ_ON) return 'ยังไม่เปิดใช้การแจ้งขอกลับก่อนผ่านบอทค่ะ — เขียนสมุดขออนุญาตตามระเบียบโรงเรียน';
    if (!u.key) return 'บัญชีของท่านไม่ได้ผูกกับรายชื่อ';
    if (rest[0] === 'ยกเลิก') {
      const c = clearEarly_({ key: u.key, date: today });
      if (!c.n) return 'วันนี้ท่านยังไม่ได้แจ้งขอกลับก่อนค่ะ';
      bump_(); act_('clearEarly', { __via: 'MONDAY', key: u.key, date: today, by: u.name }, {});
      return '↩️ ยกเลิกแจ้งกลับก่อนวันนี้แล้ว';
    }
    let time = '';
    const note = rest.filter(w => { if (!time && botTime_(w.replace(/น\.?$/, ''))) { time = botTime_(w.replace(/น\.?$/, '')); return false; } return !/^(วันนี้|เวลา|ตอน)$/.test(w); });
    if (!time) return 'รูปแบบ: ขอกลับก่อน 14.30 เหตุผล\nเช่น ขอกลับก่อน 14.30 ไปหาหมอ\nยกเลิก: ขอกลับก่อน ยกเลิก';
    const d = dayCached_(today);
    const me = d.people.find(q => q.key === u.key);
    if (!d.workday || (me && me.offDuty)) return 'วันนี้ไม่ใช่วันทำงานของท่าน ไม่ต้องแจ้งค่ะ';
    if (me && time >= me.leaveTime) return 'เวลา ' + time + ' ไม่ก่อนเวลาเลิกงาน (' + me.leaveTime + ') ไม่ต้องแจ้งค่ะ';
    const ep = { key: u.key, date: today, time, note: note.join(' '), by: u.name, via: 'MONDAY' };
    const r = setEarly_(ep);
    bump_(); act_('setEarly', Object.assign({ __via: 'MONDAY' }, ep), r);
    return '🏃 แจ้งกลับก่อนแล้ว: วันนี้ ' + time + (note.length ? '\nเหตุผล: ' + note.join(' ') : '') +
      '\nเดือนนี้แจ้งแล้ว ' + r.n + ' ครั้ง (ระเบียบ: ไม่ปรับ ' + FINE.earlyFree + ' ครั้งแรกต่อเดือน)\nฝ่ายบุคคลเห็นในสรุปเย็น · อย่าลืมแตะบัตรออกตอนกลับ\n(สมุดขออนุญาตกลับก่อนยังเขียนตามระเบียบ)\nยกเลิก: ขอกลับก่อน ยกเลิก';
  }

  if (head === 'วันหยุด' || head === 'วันหยุดเร็วๆนี้') {
    const end = addDays_(today, 60);
    const h = readHolidays_(today, end, true);
    const items = Object.keys(h).sort().map(d => ({ d, t: h[d] }));
    // รวมวันติดกันชื่อเดียวกัน
    const g = [];
    items.forEach(x => { const l = g[g.length - 1]; if (l && l.t === x.t && addDays_(l.to, 1) === x.d) l.to = x.d; else g.push({ from: x.d, to: x.d, t: x.t }); });
    const brk = ayRows_().filter(a => a.type === 'ปิดภาค' && a.to >= today && a.from <= addDays_(today, 120));
    const fmt = x => (x.from === x.to ? thDate_(x.from) : thDate_(x.from) + ' – ' + thDate_(x.to));
    return '📅 วันหยุด/วันพิเศษ 60 วันข้างหน้า\n' + (g.slice(0, 12).map(x => '• ' + fmt(x) + ' ' + x.t).join('\n') || 'ไม่มี (นอกจากวันอาทิตย์)') +
      (brk.length ? '\n\nปิดภาคของครู\n' + brk.map(a => '• ' + fmt(a) + (a.note ? ' (' + a.note + ')' : '')).join('\n') : '') + '\n\nดูทั้งหมด: เว็บ หน้า "วันหยุด"';
  }

  // ========== ฝ่ายบุคคล / ผู้บริหาร ==========
  if (head === 'สรุปวันนี้' || head === 'สรุป') {
    botNeed_(u, BOT_SEE);
    const date = botDate_(rest.join(' ')) || today;
    const d = dayCached_(date);
    if (!d.workday) return thDate_(date) + ' ไม่ใช่วันทำงาน' + (d.holiday ? ' (' + d.holiday + ')' : '');
    const hm = Utilities.formatDate(new Date(), TZ, 'HH:mm');
    return attendText_(d, date, date < today || hm >= '15:00' ? 'evening' : 'morning');
  }

  if (/^ใครลา/.test(head)) {
    botNeed_(u, BOT_SEE);
    const rgL = botRange_(rest.join(' '));
    if (rgL.used && rgL.to > rgL.from) {                          // ช่วงหลายวัน เช่น "ใครลาสัปดาห์หน้า" "ใครลา 4-9 ม.ค."
      const to = rgL.to > addDays_(rgL.from, 20) ? addDays_(rgL.from, 20) : rgL.to, by = {};
      for (let x = rgL.from; x <= to; x = addDays_(x, 1)) {
        dayCached_(x).people.filter(p => p.leave).forEach(p => { (by[p.key] = by[p.key] || { name: p.name, items: [] }).items.push(botShort_(x) + ' ' + p.leave.type + (p.leave.part !== 'เต็มวัน' ? '(' + p.leave.part.replace('ครึ่ง', '') + ')' : '') + (p.leave.status === LEAVE_PENDING ? '⏳' : '')); });
      }
      const ks = Object.keys(by);
      return '📝 ลา/ไปราชการ ' + thDate_(rgL.from) + ' – ' + thDate_(to) + ' · ' + ks.length + ' คน\n' + (ks.map((k, i) => (i + 1) + '. ' + by[k].name + '\n   ' + by[k].items.join(' · ')).join('\n') || 'ไม่มีใครลา');
    }
    const date = rgL.used ? rgL.from : botDate_(rest.join(' ')) || today;
    const d = dayCached_(date);
    const lv = d.people.filter(x => x.leave);
    const via = l => l.self ? 'ลงเอง' + (l.via ? ' ผ่าน ' + l.via : '') : (l.by ? 'ลงโดย ' + l.by : '');
    return '📝 ลา/ไปราชการ ' + thDate_(date) + ' · ' + lv.length + ' คน\n' +
      (lv.map((x, i) => (i + 1) + '. ' + x.name + ' · ' + x.leave.type + (x.leave.part !== 'เต็มวัน' ? ' ' + x.leave.part : '') +
        (x.leave.status === LEAVE_PENDING ? ' · ⏳ รออนุมัติ ' + x.leave.req : '') + (x.leave.order ? ' · คำสั่งที่ ' + x.leave.order : '') + (x.leave.note ? ' · ' + x.leave.note : '') + (via(x.leave) ? '\n   (' + via(x.leave) + ')' : '') + (x.leave.warn ? '\n   ⚠ ' + x.leave.warn : '')).join('\n') || 'ไม่มีใครลา');
  }

  if (/^ใครกลับก่อน/.test(head)) {
    botNeed_(u, BOT_SEE);
    const date = botDate_(rest.join(' ')) || today;
    const d = dayCached_(date);
    const er = readEarly_(date, date);
    const out = d.people.filter(x => x.out && x.outNote === 'กลับก่อนเวลา');
    const asked = d.people.filter(x => er[date + '|' + x.key] && out.indexOf(x) < 0);
    const note = x => { const e = er[date + '|' + x.key]; return e ? ' (แจ้งไว้ ' + e.time + (e.note ? ' · ' + e.note : '') + ')' : ''; };
    return '🏃 กลับก่อน ' + thDate_(date) + ' · ' + out.length + ' คน\n' + (out.map((x, i) => (i + 1) + '. ' + x.name + ' ' + x.out + note(x)).join('\n') || 'ไม่มี') +
      (asked.length ? '\n\nแจ้งไว้ว่าจะกลับก่อน (ยังไม่แตะออก)\n' + asked.map(x => '• ' + x.name + note(x)).join('\n') : '');
  }

  if (/^ใครอยู่/.test(head)) {
    botNeed_(u, BOT_SEE);
    const d = dayCached_(today);
    const inn = d.people.filter(x => x.in && !x.out && !x.act);
    return '🏫 อยู่โรงเรียนตอนนี้ (แตะเข้าแล้ว ยังไม่แตะออก) · ' + inn.length + ' คน\n' + (inn.map((x, i) => (i + 1) + '. ' + x.name + ' (เข้า ' + x.in + ')').join('\n') || 'ไม่มี') +
      '\n\n* นับจากการแตะบัตร คนที่ออกไปโดยไม่แตะยังนับว่าอยู่';
  }

  if (head === 'ลาแทน' || head === 'ไปราชการ') {
    botNeed_(u, HR_ROLES);
    const LT2 = { 'ลาป่วย': 'ลาป่วย', 'ป่วย': 'ลาป่วย', 'ลากิจ': 'ลากิจ', 'กิจ': 'ลากิจ', 'ลากิจพิเศษ': 'ลากิจพิเศษ', 'กิจพิเศษ': 'ลากิจพิเศษ', 'ลาคลอด': 'ลาคลอด', 'ไปราชการ': 'ไปราชการ', 'ราชการ': 'ไปราชการ' };
    const text = rest.join(' ');
    if (!text) return { text: '👥 ลาให้คนอื่น — พิมพ์\nลาแทน ชื่อ ประเภท [วันที่] [ครึ่งเช้า/บ่าย] [เหตุผล]\n\nตัวอย่าง\n• ลาแทน สมชาย ลาป่วย วันนี้\n• ลาแทน สมชาย ลากิจ 5-7 ม.ค. ไปงานบวช\n• ไปราชการ สมชาย 12/1 อบรม\n\nชื่อ: ชื่อจริง ชื่อเล่น หรือรหัส · ลาให้คนอื่นอนุมัติทันที' };
    const rg = botRange_(text);
    let part = 'เต็มวัน';
    if (/ครึ่ง\s*เช้า|(^|\s)เช้า(\s|$)/.test(text)) part = 'ครึ่งเช้า';
    else if (/ครึ่ง\s*บ่าย|(^|\s)บ่าย(\s|$)/.test(text)) part = 'ครึ่งบ่าย';
    let ws = text.replace(rg.used, ' ').replace(/ครึ่ง\s*(เช้า|บ่าย)|(^|\s)(เช้า|บ่าย)(?=\s|$)|(^|\s)(วันนี้|พรุ่งนี้|เมื่อวาน)(?=\s|$)/g, ' ').split(/\s+/).filter(x => x);
    let ltype = head === 'ไปราชการ' ? 'ไปราชการ' : '';
    if (!ltype) { const i = ws.findIndex(w => LT2[w]); if (i >= 0) { ltype = LT2[ws[i]]; ws.splice(i, 1); } }
    // ชื่อ = คำแรก ๆ ที่หาเจอคนเดียว · ที่เหลือ = เหตุผล
    let who = null, k = ws.length;
    for (; k > 0; k--) { const f = botFind_(ws.slice(0, k).join(' ')); if (f.length === 1) { who = f[0]; break; } }
    if (!who) { if (!ws.length) throw new Error('ระบุชื่อด้วย เช่น ' + head + ' สมชาย ' + (head === 'ลาแทน' ? 'ลาป่วย ' : '') + 'พรุ่งนี้'); botOne_(ws[0]); throw new Error('ไม่พบชื่อ'); }
    if (!ltype) return { text: 'ลาให้ ' + who[P.NAME] + ' · ' + thDate_(rg.from) + (rg.to !== rg.from ? ' – ' + thDate_(rg.to) : '') + (part !== 'เต็มวัน' ? ' (' + part + ')' : '') + '\nเลือกประเภทการลา 👇',
                         quick: ['ลาป่วย', 'ลากิจ', 'ลากิจพิเศษ', 'ไปราชการ', 'ลาคลอด'].map(t => [t, 'ลาแทน ' + text + ' ' + t]) };
    return botLeaveFor_(u, who, ltype, rg, part, ws.slice(k).join(' '));
  }

  if (/^ค่าปรับ/.test(head)) {
    botNeed_(u, HR_ROLES);
    const month = today.slice(0, 7);
    const f = fines_({ month });
    const ps = f.people.filter(x => x.total > 0 || x.bizSalary > 0).sort((a, b) => b.total - a.total);
    const sum = ps.reduce((a, x) => a + x.total, 0);
    return '💰 ค่าปรับเดือน ' + MONTH_TH[+month.slice(5) - 1] + ' (ถึงวันนี้ · รายงานภายใน)\nรวม ' + sum.toLocaleString() + ' บาท · ' + ps.length + ' คน\n' +
      (ps.slice(0, 20).map((x, i) => (i + 1) + '. ' + x.name + ' ' + x.total + ' บาท' + [x.lateAmt ? 'สาย ' + x.lateAmt : '', x.forgotAmt ? 'ลืมลงเวลา ' + x.forgotAmt : '', x.earlyAmt ? 'กลับก่อน ' + x.earlyAmt : '', x.bizAmt ? 'ลากิจ ' + x.bizAmt : '', x.bizSalary ? 'ลากิจเกิน ' + x.bizSalary + ' ครั้ง (ตามเงินเดือน)' : ''].filter(t => t).map((t, j) => (j ? ' · ' : ' (') + t).join('') + (x.total || x.bizSalary ? ')' : '')).join('\n') || 'ยังไม่มีค่าปรับ 👍') +
      '\n\nรายละเอียดรายวัน: เว็บ หน้า "ประจำเดือน" → 💰';
  }

  if (/^คำขอ(ลา|ค้าง)?$/.test(head)) {
    botNeed_(u, HR_ROLES);
    const L = pendingLeave_(), R = readReq_().list.filter(x => x.status === 'รอพิจารณา');
    if (!L.length && !R.length) return '✅ ไม่มีคำขอลาหรือคำขอแก้เวลาที่รออนุมัติ';
    const fd = x => thDate_(x.from) + (x.to !== x.from ? ' – ' + thDate_(x.to) + ' (' + x.days + ' วัน)' : '');
    const t = (L.length ? '⏳ คำขอลารออนุมัติ ' + L.length + ' รายการ\n\n' + L.slice(0, 10).map(x => x.id + ' · ' + x.name + '\n   ' + x.type + (x.part !== 'เต็มวัน' ? ' ' + x.part : '') + ' ' + fd(x) +
        (x.note ? '\n   เหตุผล: ' + x.note : '') + (x.via ? '\n   ผ่าน ' + x.via + (x.at ? ' ' + x.at.slice(5, 16) : '') : '') + (x.warn ? '\n   ⚠ ' + x.warn : '')).join('\n\n') : '') +
      (R.length ? (L.length ? '\n\n' : '') + '📥 คำขอแก้เวลา ' + R.length + ' รายการ\n' + R.slice(0, 8).map(x => '#' + x.id + ' ' + x.name + ' · ' + thDate_(x.date) +
        '\n   เข้า ' + (x.tin || '–') + ' ออก ' + (x.tout || '–') + (x.reason ? ' · ' + x.reason : '')).join('\n') : '') +
      '\n\nกดปุ่มด้านล่าง หรือพิมพ์ อนุมัติ <เลขที่> / ไม่อนุมัติ <เลขที่> เหตุผล';
    return { text: t, quick: L.slice(0, 6).map(x => 'อนุมัติ ' + x.id).concat(L.slice(0, 3).map(x => 'ไม่อนุมัติ ' + x.id), R.slice(0, 3).map(x => 'อนุมัติ ' + x.id)) };
  }
  if (head === 'อนุมัติ' || head === 'ไม่อนุมัติ') {
    botNeed_(u, HR_ROLES);
    const id = String(rest[0] || '').replace(/^#/, '');
    if (!id) return 'ระบุเลขที่คำขอ เช่น ' + head + ' L3 · ดูรายการ: คำขอลา';
    const note = rest.slice(1).join(' ');
    if (/^L\d+$/i.test(id) || /^\?/.test(id)) {
      const dp = { action: 'decideLeave', id, ok: head === 'อนุมัติ' ? '1' : '0', note, by: u.name, __via: 'MONDAY' };
      let r; try { r = decideLeave_(dp); } catch (e) { return '❌ ' + e.message; }
      bump_(); act_('decideLeave', dp, r);
      const left = pendingLeave_().length;
      return (r.approved ? '✅ อนุมัติ' : '❌ ไม่อนุมัติ (ลบออกแล้ว)') + ' คำขอ ' + r.id + ' ของ ' + r.name + '\n' + r.type + (r.part !== 'เต็มวัน' ? ' ' + r.part : '') + ' ' + thDate_(r.from) + (r.to !== r.from ? ' – ' + thDate_(r.to) : '') +
        (note ? '\nหมายเหตุ: ' + note : '') + '\nโดย ' + u.name + (left ? '\n\nยังรออีก ' + left + ' รายการ' : '\n\nไม่มีคำขอลาค้างแล้ว 👍');
    }
    const all = readReq_().list.filter(q => q.id.toLowerCase() === id.toLowerCase());
    const x = all.find(q => q.status === 'รอพิจารณา') || all[0];
    if (!x) return 'ไม่พบคำขอ ' + id;
    const dp = { action: 'decideRequest', id: x.id, ok: head === 'อนุมัติ' ? '1' : '0', note, by: u.name, __via: 'MONDAY' };
    decideRequest_(dp); bump_(); act_('decideRequest', dp, {});
    return (head === 'อนุมัติ' ? '✅ อนุมัติ' : '❌ ไม่อนุมัติ') + ' คำขอแก้เวลา #' + x.id + ' ของ ' + x.name + ' (' + thDate_(x.date) + ')' + (note ? '\nหมายเหตุ: ' + note : '') + '\nโดย ' + u.name;
  }

  if (head === 'วันกิจกรรม' || head === 'ยกเลิกวันกิจกรรม') {
    botNeed_(u, HR_ROLES);
    const text = rest.join(' '), rg = botRange_(text);
    if (head === 'ยกเลิกวันกิจกรรม') {
      const h = readHolidays_(rg.from, rg.from, true)[rg.from];
      if (!h || !isActDay_(h)) return thDate_(rg.from) + ' ไม่ได้ตั้งเป็นวันกิจกรรม';
      clearHoliday_({ date: rg.from }); bump_(); act_('clearHoliday', { __via: 'MONDAY', date: rg.from, by: u.name }, {});
      return '↩️ ยกเลิกวันกิจกรรม ' + thDate_(rg.from) + ' แล้ว (กลับเป็นวันทำงานปกติ)';
    }
    if (!rg.used) return 'ระบุวันที่ด้วย เช่น วันกิจกรรม 23/12 แข่งกีฬาสี';
    const name = text.replace(rg.used, ' ').replace(/\s+/g, ' ').trim();
    const hp = { from: rg.from, to: rg.to, name: ACT_MARK + (name ? ' · ' + name : ''), by: u.name };
    const r = setHoliday_(hp); bump_(); act_('setHoliday', Object.assign({ __via: 'MONDAY' }, hp), r);
    return '🎌 ตั้งวันกิจกรรมแล้ว: ' + thDate_(rg.from) + (rg.to !== rg.from ? ' – ' + thDate_(rg.to) : '') + (name ? ' · ' + name : '') +
      '\nทุกคนนับว่ามา (คนที่ลาเต็มวันยังนับเป็นลา)\nยกเลิก: ยกเลิกวันกิจกรรม ' + botShort_(rg.from);
  }

  // ========== แอดมิน ==========
  if (/^สถานะเครื่อง/.test(head) || head === 'เครื่อง') {
    botNeed_(u, ['admin']);
    const now = Date.now(), ds = devices_();
    if (!ds.length) return 'ยังไม่มีเครื่องส่งสถานะเข้ามา';
    let q = null; try { q = lineQuota_(); } catch (e) {}
    return '📟 สถานะเครื่องสแกน\n' + ds.map(d => { const mins = d.at ? Math.round((now - d.at) / 60000) : -1;
      return (mins >= 0 && mins < DEV_SILENT_MIN ? '🟢 ' : '🔴 ') + d.name + ' · ล่าสุด ' + d.atText + (mins >= 0 ? ' (' + (mins < 60 ? mins + ' นาที' : Math.round(mins / 60) + ' ชม.') + 'ก่อน)' : '') +
        '\n   สัญญาณ ' + (d.level || '-') + ' (' + d.rssi + ' dBm) · เฟิร์มแวร์ ' + (d.fw || '-'); }).join('\n') +
      (q && q.limit ? '\n\nโควตาข้อความ LINE เดือนนี้ ' + q.used + '/' + q.limit + (q.stop ? ' ⛔ หยุดส่งเองแล้ว' : '') : '');
  }

  // ไม่รู้จักคำสั่ง → เดาคำที่ใกล้เคียง → ถาม AI (ถ้าเปิดไว้) → ข้อความเดิม
  BOT_STAT_.unk = true;
  const guess = botGuess_(head);
  if (!guess && !AI_DEPTH_) { let a = null; try { a = aiAssist_(cmd, u); } catch (e) { BOT_STAT_.ai = 'gemini:fail'; console.log('AI: ' + e.message); } if (a) { BOT_STAT_.unk = false; BOT_STAT_.cmd = '(AI) ' + (a.kind || ''); return a.ans; } }
  if (guess) return { text: 'หมายถึง "' + guess + '" ไหมคะ? กดปุ่มด้านล่าง หรือพิมพ์ ช่วยเหลือ เพื่อดูคำสั่งทั้งหมด', quick: [(guess + ' ' + rest.join(' ')).trim()] };
  return { text: 'ยังไม่เข้าใจ "' + cmd.slice(0, 40) + '" ค่ะ — พิมพ์ ช่วยเหลือ เพื่อดูคำสั่งที่ใช้ได้', quick: ['ช่วยเหลือ'] };
}
// เดาคำสั่งจากคำที่พิมพ์ผิดเล็กน้อย (ระยะแก้ไข ≤ 1–2 ตัวอักษร)
function botGuess_(w) {
  w = String(w || '').toLowerCase();
  if (w.length < 3) return '';
  const lev = (a, b) => { const d = []; for (let i = 0; i <= a.length; i++) { d[i] = [i]; for (let j = 1; j <= b.length; j++) d[i][j] = i ? Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)) : j; } return d[a.length][b.length]; };
  let best = '', bd = 99;
  BOT_CMDS.forEach(c => { const x = lev(w, c); if (x < bd) { bd = x; best = c; } });
  return bd <= (best.length >= 6 ? 2 : 1) ? best : '';
}

/* ========================= AI ช่วยบอท (Gemini) =========================
 * ใช้เฉพาะตอนที่คำสั่งแบบเดิมไม่เข้าใจ · AI แค่ "แปลภาษา" เป็นคำสั่งของระบบ หรือตอบเรื่องระเบียบ/วิธีใช้
 * ไม่ส่งข้อมูลการลงเวลา/การลาของใครไปให้ AI — ส่งแค่ข้อความที่พิมพ์ + บทบาท + รายการคำสั่ง + ความรู้ (แท็บ "ความรู้บอท")
 * คำสั่งที่แก้ข้อมูล (ลา ยกเลิก อนุมัติ ฯลฯ) → ขึ้นปุ่มให้คนพิมพ์กดยืนยันเอง · คำสั่งดูข้อมูล → ทำให้เลย (ผ่านการตรวจสิทธิ์เดิมทุกครั้ง)
 * ตั้งค่า (Script Properties): GEMINI_API_KEY (ผู้ดูแลใส่เอง) · GEMINI_MODEL (ไม่ใส่ = gemini-flash-latest) · AI_CAP ครั้ง/วัน (ไม่ใส่ = 300) · AI_OFF = 1 ปิด
 * ออกแบบให้เพิ่มผู้ให้บริการอื่นภายหลัง (AI_PROVIDERS) — ตอนนี้มี Gemini ตัวเดียว */
let AI_DEPTH_ = 0;
const SH_KB = 'ความรู้บอท';
const AI_SAFE = ['หนังสือวันนี้', 'หาหนังสือ', 'คำสั่งล่าสุด', 'ประกาศล่าสุด', 'หนังสือถึงฉัน', 'เวลาฉัน', 'เดือนนี้ฉัน', 'วันลาฉัน', 'วันหยุด', 'ลิงก์', 'สารบรรณ', 'ช่วยเหลือ', 'แจ้งลา', 'ลาของ', 'สรุปวันนี้', 'ใครยังไม่สแกนวันนี้', 'ใครมาสาย', 'ใครลา',
  'ใครกลับก่อน', 'ใครอยู่ตอนนี้', 'ค่าปรับเดือนนี้', 'คำขอลา', 'สถานะเครื่อง', 'เวลางาน'];
const KB_DEFAULT = [
  'เวลาทำงาน: ตรงเวลาถ้ามาถึงไม่เกิน 08:30 · 08:31–12:00 = สาย · หลัง 12:00 = มาหลังเที่ยง · เลิกงาน 16:30 (ก่อนนั้น = กลับก่อน) · แตะบัตรเข้าได้ตั้งแต่ 06:30 แตะออก 16:30–18:00',
  'วันทำงาน: จันทร์–ศุกร์ · วันอาทิตย์หยุด · วันเสาร์เป็นวันเรียนชดเชยถ้าในสัปดาห์นั้นมีวันพระ · วันกิจกรรมนับว่ามาทุกคน',
  'ครึ่งวัน: ครึ่งเช้า 08:30–12:00 · ครึ่งบ่าย 12:00–16:30',
  'ประเภทการลา: ลาป่วย · ลากิจ · ลากิจพิเศษ · ลาคลอด · ไปราชการ (ไปราชการ ฝ่ายบุคคลลงให้เท่านั้น ส่วนใหญ่ตามคำสั่งโรงเรียน)',
  'ลากิจครั้งละไม่เกิน 2 วันทำการ · ลากิจพิเศษครั้งละไม่เกิน 5 วันทำการ · ลากิจกับลากิจพิเศษรวมกันได้ไม่เกิน 2 ครั้งต่อเดือนโดยไม่ถูกปรับ (ครั้งที่ 3 ปรับ 200 บาท · ครั้งที่ 4 ขึ้นไปปรับตามเงินเดือน÷30×จำนวนวัน ขั้นต่ำ 200)',
  'ลงลาย้อนหลังได้ไม่เกิน 3 วันทำการ · ครูลงลาเองแล้วขึ้น "รออนุมัติ" (นับเป็นลาไปก่อน ไม่ขึ้นขาด) ฝ่ายบุคคล/ผู้บริหารอนุมัติ · ใบลากระดาษยังต้องยื่นตามระเบียบโรงเรียน',
  'โควตาต่อปีการศึกษา (16 พ.ค.–31 มี.ค.): ลากิจ+ลากิจพิเศษ 45 วันทำการ · ลาป่วย 120 วันทำการ · ช่วงปิดภาคไม่นับ',
  'ค่าปรับมาสาย: 08:31–09:00 = 20 · 09:01–10:00 = 30 · 10:01–11:00 = 40 · 11:01–12:00 = 50 บาท · ลืมลงเวลา 20 บาท · กลับก่อนได้ 4 ครั้งต่อเดือน ครั้งที่ 5 ขึ้นไปครั้งละ 20 บาท',
  'ลืมบัตร: หยิบบัตรสำรองที่ธุรการไปแตะ แล้วพิมพ์ ยืมบัตร สำรอง1 · แตะบัตรผิด/ลืมแตะ: ขอแก้เวลาในหน้าเว็บ ฝ่ายบุคคลอนุมัติ',
  'หน้าเว็บ: พิมพ์ ลิงก์ เพื่อเปิด · ดูเวลา การลา สรุป และปฏิทินของตัวเองได้ · ข้อมูลของคนอื่น ครูเห็นแค่ว่ามาหรือลา'
];
function kbText_() {
  const cc = CacheService.getScriptCache();
  try { const h = cc.get('kb'); if (h !== null) return h; } catch (e) {}
  const t = kbRead_();
  try { cc.put('kb', t, 600); } catch (e) {}                       // แก้แท็บแล้วมีผลภายใน 10 นาที
  return t;
}
function kbRead_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sh = ss.getSheetByName(SH_KB);
  if (!sh) {                                       // สร้างครั้งแรกพร้อมความรู้พื้นฐาน · แอดมินแก้/เพิ่มได้ (1 แถว = 1 เรื่อง)
    sh = ss.insertSheet(SH_KB);
    sh.getRange(1, 1, 1, 2).setValues([['ความรู้ให้บอทตอบ (1 แถว = 1 เรื่อง · แก้/เพิ่มได้ · ห้ามใส่ข้อมูลส่วนตัว)', 'หมายเหตุ']]).setFontWeight('bold');
    sh.getRange(2, 1, KB_DEFAULT.length, 1).setValues(KB_DEFAULT.map(x => [x]));
    try { sh.setColumnWidth(1, 900); } catch (e) {}
  }
  return sh.getLastRow() < 2 ? '' : sh.getRange(2, 1, sh.getLastRow() - 1, 1).getValues().map(r => String(r[0] || '').trim()).filter(x => x).join('\n').slice(0, 12000);
}
function aiCfg_() {
  const pr = PropertiesService.getScriptProperties();
  return { key: String(pr.getProperty('GEMINI_API_KEY') || '').trim(), model: String(pr.getProperty('GEMINI_MODEL') || '').trim() || 'gemini-flash-latest',
           cap: Number(pr.getProperty('AI_CAP')) || 300, off: pr.getProperty('AI_OFF') === '1' };
}
function aiUse_(peek) {                            // นับครั้งต่อวัน · peek = ดูอย่างเดียว
  const pr = PropertiesService.getScriptProperties(), d = Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd');
  const [dd, n] = String(pr.getProperty('AI_DAY') || '').split('|');
  const cur = dd === d ? Number(n) || 0 : 0;
  if (!peek) pr.setProperty('AI_DAY', d + '|' + (cur + 1));
  return cur;
}
// เรียก Gemini → ข้อความ (JSON) · ไม่พบรุ่น → ลองหารุ่น flash ที่ใช้ได้ครั้งเดียวแล้วจำไว้
function geminiCall_(sys, user, cfg) {
  const pr = PropertiesService.getScriptProperties();
  // ลดการ "คิด" ของรุ่น (งานแปลคำสั่งไม่ต้องคิดลึก) · รุ่นไหนไม่รับ → ส่งแบบไม่ตั้ง แล้วจำไว้
  const think = model => pr.getProperty('AI_NOTHINK_' + model) ? null : /gemini-[3-9]/.test(model) ? { thinkingLevel: 'minimal' } : /gemini-2\.5/.test(model) ? { thinkingBudget: 0 } : null;
  const req = (model, tc) => UrlFetchApp.fetch('https://generativelanguage.googleapis.com/v1beta/models/' + encodeURIComponent(model) + ':generateContent', {
    method: 'post', contentType: 'application/json', muteHttpExceptions: true, headers: { 'x-goog-api-key': cfg.key },
    payload: JSON.stringify({ systemInstruction: { parts: [{ text: sys }] }, contents: [{ role: 'user', parts: [{ text: user }] }],
      generationConfig: Object.assign({ temperature: 0.2, maxOutputTokens: 1024, responseMimeType: 'application/json' }, tc ? { thinkingConfig: tc } : {}) }) });
  const call = model => {
    const tc = think(model); let r = req(model, tc);
    if (tc && r.getResponseCode() === 400 && /think/i.test(r.getContentText())) { pr.setProperty('AI_NOTHINK_' + model, '1'); r = req(model, null); }
    return r;
  };
  const list = () => {                               // รุ่น flash ที่ key นี้ใช้ได้ (จำไว้ 6 ชม.)
    const c = CacheService.getScriptCache(), h = c.get('ai_models');
    if (h) return JSON.parse(h);
    const ls = UrlFetchApp.fetch('https://generativelanguage.googleapis.com/v1beta/models?pageSize=200', { muteHttpExceptions: true, headers: { 'x-goog-api-key': cfg.key } });
    const ms = ls.getResponseCode() === 200 ? (JSON.parse(ls.getContentText()).models || []) : [];
    const ok = ms.filter(m => /flash/.test(m.name) && !/image|tts|audio|live|embed|preview|exp/.test(m.name) && (m.supportedGenerationMethods || []).indexOf('generateContent') >= 0).map(m => m.name.replace(/^models\//, ''));
    try { c.put('ai_models', JSON.stringify(ok), 21600); } catch (e) {}
    return ok;
  };
  const errMsg = r => { try { return String((JSON.parse(r.getContentText()).error || {}).message || '').slice(0, 120); } catch (e) { return ''; } };
  if (!pr.getProperty('AI_V2')) { pr.deleteProperty('AI_MODEL_OK'); pr.setProperty('AI_V2', '1'); }   // อัปเดตรอบนี้: เลือกรุ่นใหม่ (เน้นเร็ว) 1 ครั้ง
  // ครั้งแรก: เลือกรุ่น Flash-Lite ถ้า key ใช้ได้ (เร็วกว่า เหมาะกับงานสั้น) · ตั้ง GEMINI_MODEL เองได้
  if (!pr.getProperty('AI_MODEL_OK') && !pr.getProperty('GEMINI_MODEL') && !cfg.prefer) { const lite = list().filter(m => /lite/.test(m)); if (lite.length) pr.setProperty('AI_MODEL_OK', lite[0]); }
  let model = cfg.prefer || pr.getProperty('AI_MODEL_OK') || cfg.model, res = call(model), code = res.getResponseCode();
  // 503/500 = เซิร์ฟเวอร์ Gemini รุ่นนี้ยุ่ง → รอแป๊บลองใหม่ 1 ครั้ง · ยังไม่ได้/ไม่พบรุ่น → ลองรุ่น flash อื่นที่ใช้ได้
  if (code === 503 || code === 500) { Utilities.sleep(700); res = call(model); code = res.getResponseCode(); }
  if (code === 404 || code === 503 || code === 500) {
    const alt = list().filter(m => m !== model).sort((a, b) => (/lite/.test(b) ? 1 : 0) - (/lite/.test(a) ? 1 : 0));
    for (let i = 0; i < alt.length && i < 3; i++) {
      res = call(alt[i]); code = res.getResponseCode();
      if (code === 200) { model = alt[i]; if (!cfg.prefer) pr.setProperty('AI_MODEL_OK', model); break; }
    }
  }
  if (code !== 200) throw new Error((code === 429 ? 'โควตา Gemini หมด' : code === 503 ? 'Gemini ไม่ว่าง (503) ลองใหม่อีกครั้ง' : 'Gemini ตอบ ' + code) + (errMsg(res) ? ' · ' + errMsg(res) : ''));
  if (!cfg.prefer && model !== (pr.getProperty('AI_MODEL_OK') || cfg.model)) pr.setProperty('AI_MODEL_OK', model);
  const j = JSON.parse(res.getContentText());
  const t = (((j.candidates || [])[0] || {}).content || {}).parts || [];
  return { text: t.filter(x => !x.thought).map(x => x.text || '').join(''), model };
}
// แปลข้อความที่บอทไม่เข้าใจ → { ans, kind } หรือ null (ใช้ข้อความเดิม)
function aiAssist_(text, u) {
  const cfg = aiCfg_();
  if (!cfg.key || cfg.off || !text || text.length > 500) return null;
  if (aiUse_(true) >= cfg.cap) { BOT_STAT_.ai = 'cap'; return null; }
  aiUse_();
  const today = Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd EEEE');
  const sys = [
    'คุณคือ MONDAY ผู้ช่วยในไลน์ของโรงเรียนบาลีสาธิตศึกษา มจร วข.เชียงใหม่ (โรงเรียนพระปริยัติธรรม ผู้ใช้มีทั้งพระสงฆ์และฆราวาส) ดูแลระบบลงเวลาและช่วยเปิด/ค้นหนังสือในระบบสารบรรณ',
    'บุคลิก: เด็กผู้หญิง สุภาพ อ่อนน้อม แทนตัวเองว่า "หนู" ลงท้าย "ค่ะ" (คำถามลงท้าย "คะ") ห้ามใช้ ครับ/ผม/ครับผม · เรียกผู้ใช้ว่า "' + callName_(u) + '" (ครูพระเรียก พระอาจารย์ · ผอ. เรียก ผอ. · ครูฆราวาสเรียก ครู+ชื่อ) — เรียกได้ไม่เกินครั้งเดียวต่อคำตอบ ไม่ต้องเรียกทุกประโยค · ตอบกระชับ',
    'ในแชทส่วนตัวไม่ต้องให้ผู้ใช้พิมพ์ ? นำหน้า · ถ้าจะแนะนำคำสั่ง ให้ตอบเป็น type command (ระบบจะขึ้นปุ่มให้กดเอง) ไม่ต้องเขียนคำสั่งในข้อความ',
    'เรื่องสารบรรณ: ทำได้แค่ ดูหนังสือที่ออกเลข/ค้นหนังสือ/คำสั่งล่าสุด/หนังสือถึงฉัน และเปิดหน้าในระบบสารบรรณ (ขอเลข ถึงฉัน ค้นเอกสาร คำสั่ง ประกาศ) — การออกเลขทำในหน้าเว็บสารบรรณเท่านั้น ให้ใช้คำสั่ง "สารบรรณ ขอเลข" เพื่อขึ้นปุ่มเปิดหน้าขอเลข',
    'หน้าที่: แปลข้อความของผู้ใช้เป็น "คำสั่ง" ของบอทจากรายการด้านล่าง หรือถ้าเป็นคำถามเรื่องระเบียบ/วิธีใช้ ให้ตอบจาก "ความรู้" เท่านั้น',
    'ตอบเป็น JSON อย่างเดียว: {"type":"command","command":"<คำสั่งเต็ม ไม่มี ?>","say":"<อธิบายสั้นๆ ว่าเข้าใจว่าอะไร>"} หรือ {"type":"answer","say":"<คำตอบ>"}',
    'กติกา: ใช้เฉพาะคำสั่งที่มีในรายการ · ใส่ค่าที่ผู้ใช้บอกเท่านั้น ห้ามเดาชื่อคนหรือวันที่ · วันที่ใช้ วันนี้/พรุ่งนี้/เมื่อวาน หรือ วัน/เดือน เช่น 5/1 หรือช่วง 5-7 ม.ค. · ถ้าข้อมูลไม่พอ ให้ type answer แล้วถามกลับสั้นๆ',
    'ห้ามบอกว่าทำรายการให้แล้ว (ระบบจะทำเองหลังผู้ใช้กดยืนยัน) · ห้ามแต่งตัวเลข ระเบียบ หรือข้อมูลที่ไม่มีในความรู้ ถ้าไม่รู้ให้บอกว่าให้ถามฝ่ายบุคคล',
    'ถ้าเป็นเรื่องทั่วไปนอกงาน ตอบสั้นๆ ไม่เกิน 2 ประโยค แล้วชวนกลับมาเรื่องงานลงเวลา · say ยาวไม่เกิน 400 ตัวอักษร',
    'วันนี้: ' + today + ' · บทบาทผู้ใช้: ' + (ROLE_TH[u.role] || u.role),
    'ปฏิทิน 21 วันข้างหน้า (ใช้คำนวณวันที่): ' + (() => { const t0 = Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd'), D = ['อา.', 'จ.', 'อ.', 'พ.', 'พฤ.', 'ศ.', 'ส.'], o = [];
      for (let i = 0; i < 21; i++) { const x = addDays_(t0, i); o.push(D[new Date(x + 'T12:00:00Z').getUTCDay()] + ' ' + (+x.slice(8)) + '/' + (+x.slice(5, 7))); } return o.join(', '); })(),
    'วันที่ในคำสั่ง: แปลงคำอย่าง "อาทิตย์หน้า/สัปดาห์หน้า" (= จ.–ส. ของสัปดาห์ถัดไป) "วันจันทร์หน้า" "มะรืน" เป็นวันที่จริงแบบ วัน/เดือน หรือช่วง วัน/เดือน-วัน/เดือน จากปฏิทินด้านบนเสมอ (ยกเว้น วันนี้/พรุ่งนี้/เมื่อวาน ใช้คำเดิมได้) · ถ้ากำกวมว่าหมายถึงวันอาทิตย์หรือทั้งสัปดาห์ ให้ถือว่าเป็นทั้งสัปดาห์',
    'ผู้ใช้อาจพิมพ์ผิดเล็กน้อย เช่น "ยา" หมายถึง "ลา" · ชื่อคนอาจอยู่ก่อนประเภทการลา เช่น "ครูสมชาย ลากิจ 5/1" = ลาแทน สมชาย ลากิจ 5/1',
    '— รายการคำสั่งที่ผู้ใช้คนนี้ใช้ได้ —', botHelpLines_(u).filter(x => /^\?/.test(x)).join('\n'),
    '— ความรู้ —', kbText_()
  ].concat(CTX_PREV_ && CTX_PREV_.ai ? ['— ข้อความก่อนหน้านี้ (ใช้ต่อเรื่องได้ถ้าข้อความใหม่ตอบคำถามที่ค้าง) —', 'ผู้ใช้: ' + CTX_PREV_.ai[0], 'หนูถามกลับ: ' + CTX_PREV_.ai[1]] : []).join('\n');
  if (BOT_STAT_.uid) { try { lineCall_('post', 'https://api.line.me/v2/bot/chat/loading/start', { chatId: BOT_STAT_.uid, loadingSeconds: 20 }); } catch (e) {} }   // ขึ้น "กำลังพิมพ์…" (ไม่นับโควตา · เฉพาะแชทส่วนตัว)
  const parse = t => JSON.parse(String(t).replace(/^```(json)?|```$/g, '').trim());
  let out, model = '';
  try {
    const r = geminiCall_(sys, String(text).slice(0, 500), cfg); model = r.model;
    try { out = parse(r.text); }
    catch (e) {                                                    // รุ่น Lite ตอบไม่เป็น JSON → ลองรุ่น Flash ปกติอีกครั้ง
      if (!/lite/.test(model)) throw e;
      const full = (JSON.parse(CacheService.getScriptCache().get('ai_models') || '[]')).filter(m => !/lite/.test(m))[0] || 'gemini-flash-latest';
      out = parse(geminiCall_(sys, String(text).slice(0, 500), Object.assign({}, cfg, { prefer: full })).text);
    }
  }
  catch (e) { BOT_STAT_.ai = 'gemini:fail'; console.log('AI: ' + e.message); return null; }
  BOT_STAT_.ai = 'gemini';
  const say = String(out && out.say || '').slice(0, 600);
  if (out && out.type === 'command' && out.command) {
    const c = String(out.command).replace(/^\?/, '').trim().slice(0, 200), h = c.split(/\s+/)[0];
    if (!BOT_CMDS.some(k => h.indexOf(k) === 0) && !/^(ลิงก์|ลิงค์|link)/.test(h)) return say ? { ans: { text: '🤖 ' + say, quick: ['ช่วยเหลือ'] }, kind: 'ตอบ' } : null;
    const readOnly = AI_SAFE.indexOf(h) >= 0 && !(h === 'เวลางาน' && /เข้า|กลับ|ออก/.test(c));
    if (readOnly) {                                               // ดูข้อมูลอย่างเดียว → ทำให้เลย
      AI_DEPTH_++;
      let a; try { a = botCommand_(c, u); } catch (e) { a = '⚠️ ' + e.message; } finally { AI_DEPTH_--; }
      const t = typeof a === 'string' ? a : a && a.text || '';
      return { ans: Object.assign({}, typeof a === 'object' ? a : {}, { text: '🤖 เข้าใจว่า: ' + c + '\n\n' + t }), kind: 'ดูข้อมูล' };
    }
    return { ans: { text: '🤖 ' + (say || 'เข้าใจว่าท่านต้องการ') + '\n\nคำสั่ง: ' + c + '\nกดปุ่มด้านล่างเพื่อยืนยัน (หรือพิมพ์ใหม่ถ้าไม่ใช่)', quick: [['✅ ยืนยัน', c], ['ช่วยเหลือ', 'ช่วยเหลือ']] }, kind: 'ขอยืนยัน' };
  }
  if (say && /คะ|ไหม|\?|ไหน|เท่าไ/.test(say)) botCtx_({ ai: [(CTX_PREV_ && CTX_PREV_.ai ? CTX_PREV_.ai[0] + ' / ' : '') + String(text).slice(0, 200), say.slice(0, 200)] });   // AI ถามกลับ → จำไว้ให้ตอบต่อได้
  return say ? { ans: { text: '🤖 ' + say }, kind: 'ตอบ' } : null;
}
// หน้าเว็บแอดมิน: สถานะ / เปิดปิด / ทดสอบ
function aiInfo_() {
  const c = aiCfg_(), pr = PropertiesService.getScriptProperties();
  return { key: !!c.key, off: c.off, model: pr.getProperty('AI_MODEL_OK') || c.model, cap: c.cap, today: aiUse_(true) };
}
function aiAdmin_(p) {
  const pr = PropertiesService.getScriptProperties();
  if (p.value === 'off') pr.setProperty('AI_OFF', '1');
  else if (p.value === 'on') pr.deleteProperty('AI_OFF');
  else if (p.value === 'test') {
    const cfg = aiCfg_();
    if (!cfg.key) throw new Error('ยังไม่ได้ใส่ GEMINI_API_KEY ใน Script Properties');
    const r = geminiCall_('ตอบเป็น JSON {"say":"..."} สั้นๆ', 'ทดสอบ ตอบว่า พร้อมใช้งาน', cfg);
    return { ok: true, model: r.model, reply: String(r.text).slice(0, 200) };
  }
  return { ok: true, ai: aiInfo_() };
}
