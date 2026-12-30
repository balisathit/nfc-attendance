// Login.gs — ล็อกอิน LINE (LIFF) · บทบาท · เลขยืนยันตัวตน · คำขอแก้เวลา
// อยู่ในโปรเจกต์ Apps Script เดียวกับ Code.gs (ใช้ฟังก์ชันร่วมกัน)

/* ========================= ล็อกอิน LINE + บทบาท =========================
 * เว็บ → LIFF → ID token → Apps Script ตรวจกับ LINE (ใช้แค่ Channel ID ไม่มีรหัสลับ) → ออก sess 30 วัน
 * ครั้งแรก: เลือกชื่อตัวเอง + วันเดือนเกิด DDMM (คนที่ตั้งไว้ก่อน 27 ธ.ค. 69 ใช้เลขบัตรประชาชน 4 ตัวท้ายแบบเดิม) (คอลัมน์ L แท็บบุคคล เก็บแค่ 4 ตัว เข้ารหัสทางเดียว · ล็อกอินสำเร็จแล้วลบทิ้ง) · ผิด 5 ครั้ง = ล็อก
 * เฉพาะบุคลากรโรงเรียน (ประเภท ผู้บริหาร/ครู/บุคลากร) · นักศึกษาฝึกสอนและบัตรสำรองล็อกอินไม่ได้
 * รหัส ADMIN_PASSWORD / HR_PASSWORD / TEACHER_PASSWORD ยังใช้ได้เป็นทางสำรองฉุกเฉิน */
const SH_USER = 'ผู้ใช้';
const USER_HEADER = ['LINE userId', 'ชื่อ LINE', 'รหัส', 'ชื่อในระบบ', 'บทบาท', 'สถานะ', 'ใส่เบอร์ผิด', 'ยืนยันเมื่อ', 'ใช้ล่าสุด', 'แก้โดย'];
const ROLES = { 'แอดมิน': 'admin', 'ฝ่ายบุคคล': 'hr', 'ผู้บริหาร': 'exec', 'โทรโข่ง': 'mega', 'ครู': 'teacher' };
const ROLE_TH = { admin: 'แอดมิน', hr: 'ฝ่ายบุคคล', exec: 'ผู้บริหาร', mega: 'โทรโข่ง', teacher: 'ครู' };
const STAFF_TYPES = ['ผู้บริหาร', 'ครู', 'บุคลากร'];
const SESSION_DAYS = 30, PIN_TRIES = 5;
const HR_ROLES = ['admin', 'hr', 'exec'],   // ผู้บริหาร = ฝ่ายบุคคล (ทำแทนกันได้ทุกอย่าง)
      WT_ROLES = ['admin', 'hr', 'exec', 'mega'];
// คนที่ฝ่ายบุคคลกด "พ้นสภาพ" (ใช้งาน = ไม่ติ๊ก) ล็อกอินไม่ได้ · แอดมินที่ไม่ผูกชื่อยังเข้าได้
function personActive_(key) {
  if (!key) return true;
  const r = peopleRows_().rows.find(x => personKey_(x) === key);
  return !r || r[P.ACTIVE] !== false;
}
function isStaff_(r) { return r && STAFF_TYPES.indexOf(String(r[P.TYPE]).trim()) >= 0 && r[P.ACTIVE] !== false; }
function isLineOn_() { const s = settings_(); return !!(String(s.LINE_CHANNEL_ID || '').trim() && String(s.LIFF_ID || '').trim()); }
function hex_(bytes) { return bytes.map(b => ('0' + (b & 255).toString(16)).slice(-2)).join(''); }
function pinSalt_() {
  const pr = PropertiesService.getScriptProperties();
  let s = pr.getProperty('PIN_SALT');
  if (!s) { s = Utilities.getUuid() + Utilities.getUuid(); pr.setProperty('PIN_SALT', s); }
  return s;
}
// เลขยืนยันตัวตนครั้งแรก: แบบใหม่ = วันเดือนเกิด DDMM (ค่าเข้ารหัสขึ้นต้น #b) · แบบเดิม = เลขบัตร ปชช. 4 ตัวท้าย (ขึ้นต้น # · ยังใช้ได้)
function birthOk_(d) { if (!/^\d{4}$/.test(d)) return false; const dd = +d.slice(0, 2), mm = +d.slice(2); return mm >= 1 && mm <= 12 && dd >= 1 && dd <= [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][mm - 1]; }
function birthHash_(key, pin) { return '#b' + pinHash_(key, 'b' + pin).slice(1, 32); }
function pinKind_(h) { h = String(h || '').trim(); return !h ? '' : h.indexOf('#b') === 0 ? 'birth' : 'id4'; }
function pinMatch_(key, pin, h) { return (pinKind_(h) === 'birth' && birthHash_(key, pin) === h) || pinHash_(key, pin) === h; }   // เลขบัตรแบบเดิมเข้ารหัสแล้วบังเอิญขึ้นต้น #b ได้ (1 ใน 16) → ตรวจทั้งสองแบบ
function pinHash_(key, pin) { return '#' + hex_(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, pinSalt_() + '|' + key + '|' + pin, Utilities.Charset.UTF_8)).slice(0, 32); }
// แปลงเลข 4 ตัวท้ายที่แอดมินพิมพ์ในคอลัมน์ L เป็นค่าเข้ารหัส (ตัวเลขจริงไม่ค้างในชีต)
function hashPhones_() {
  const { sh, rows } = peopleRows_();
  rows.forEach((r, i) => {
    const raw = String(r[P.PHONE] == null ? '' : r[P.PHONE]).trim();
    if (!raw || raw[0] === '#') return;
    const d = raw.replace(/\D/g, '');
    // พิมพ์ 4 หลักที่เป็นวันเดือนจริง = วันเดือนเกิด · ยาวกว่านั้น = เลขบัตรแบบเดิม (เอา 4 ตัวท้าย)
    const v = !d ? '' : d.length === 4 && birthOk_(d) ? birthHash_(personKey_(r), d) : pinHash_(personKey_(r), d.length >= 4 ? d.slice(-4) : ('0000' + d).slice(-4));
    sh.getRange(i + 2, P.PHONE + 1).setNumberFormat('@').setValue(v);
  });
}
function hashPhones() { hashPhones_(); Logger.log('เข้ารหัสเลข 4 ตัวท้ายแล้ว'); }
function usersSheet_() { return ensureSheet_(SH_USER, USER_HEADER, 'A:C'); }
function users_() {
  const sh = usersSheet_();
  const vals = sh.getLastRow() > 1 ? sh.getRange(2, 1, sh.getLastRow() - 1, USER_HEADER.length).getValues() : [];
  return { sh, list: vals.map((r, i) => ({ row: i + 2, uid: String(r[0]).trim(), lineName: String(r[1]), key: String(r[2]).trim(), name: String(r[3]),
    role: ROLES[String(r[4]).trim()] || 'teacher', status: String(r[5]).trim() || 'ใช้งาน', wrong: Number(r[6]) || 0,
    at: r[7] instanceof Date ? Utilities.formatDate(r[7], TZ, 'yyyy-MM-dd HH:mm') : String(r[7] || ''),
    last: r[8] instanceof Date ? Utilities.formatDate(r[8], TZ, 'yyyy-MM-dd HH:mm') : String(r[8] || ''), by: String(r[9] || '') })).filter(u => u.uid) };
}
// ตรวจ ID token กับ LINE → { sub, name }
function lineVerify_(idToken) {
  const id = String(settings_().LINE_CHANNEL_ID || '').trim();
  if (!id) throw new Error('ยังไม่ได้ตั้ง LINE_CHANNEL_ID');
  if (!idToken) throw new Error('ไม่มีข้อมูลล็อกอิน LINE');
  const r = UrlFetchApp.fetch('https://api.line.me/oauth2/v2.1/verify', { method: 'post', muteHttpExceptions: true, payload: { id_token: String(idToken), client_id: id } });
  const j = JSON.parse(r.getContentText() || '{}');
  if (r.getResponseCode() !== 200 || !j.sub) throw new Error('ล็อกอิน LINE หมดอายุ ลองใหม่อีกครั้ง');
  return { sub: j.sub, name: String(j.name || '') };
}
function newSession_(uid) {
  const tok = Utilities.getUuid().replace(/-/g, '') + Utilities.getUuid().replace(/-/g, '');
  const pr = PropertiesService.getScriptProperties();
  pr.setProperty('ss:' + tok, JSON.stringify({ u: uid, e: Date.now() + SESSION_DAYS * 864e5 }));
  // ล้าง sess ที่หมดอายุ (ไม่ให้ properties เต็ม)
  const all = pr.getProperties(), now = Date.now();
  Object.keys(all).forEach(k => { if (k.indexOf('ss:') === 0) { try { if (JSON.parse(all[k]).e < now) pr.deleteProperty(k); } catch (e) { pr.deleteProperty(k); } } });
  return tok;
}
// session สั้นสำหรับบอทเรียกระบบอื่นแทนผู้ใช้ (เช่น ระบบสารบรรณ ที่ตรวจสิทธิ์ด้วย whoami ของระบบนี้) · อายุ 10 นาที ใช้ซ้ำได้ 8 นาที
function botSess_(uid) {
  const c = CacheService.getScriptCache(), k = 'bs:' + uid, hit = c.get(k);
  if (hit) return hit;
  const tok = Utilities.getUuid().replace(/-/g, '') + Utilities.getUuid().replace(/-/g, '');
  PropertiesService.getScriptProperties().setProperty('ss:' + tok, JSON.stringify({ u: uid, e: Date.now() + 10 * 60000, bot: 1 }));
  c.put(k, tok, 480);
  return tok;
}
function sessUser_(tok) {
  if (!tok) return null;
  const c = CacheService.getScriptCache(), ck = 'su:' + tok;
  let hit = c.get(ck);
  if (hit === 'x') return null;
  if (hit) return asMode_(JSON.parse(hit));
  const raw = PropertiesService.getScriptProperties().getProperty('ss:' + tok);
  let u = null;
  if (raw) {
    const s0 = JSON.parse(raw);
    if (s0.e > Date.now()) u = users_().list.find(x => x.uid === s0.u && x.status === 'ใช้งาน' && personActive_(x.key)) || null;
  }
  c.put(ck, u ? JSON.stringify(u) : 'x', 120);
  return asMode_(u);
}
/* โหมดครู (พักบทบาทแอดมิน) — เฉพาะแอดมิน · ระหว่างพัก หน้าเว็บและบอทถือเป็น "ครู" (เมนูครู · ลาของตัวเองรออนุมัติแบบครู)
 * แต่ยังได้รับแจ้งตามบทบาทจริง (สรุปเช้า / เครื่องสแกนเงียบ) เพราะการส่งแจ้งอ่านบทบาทจากแท็บผู้ใช้โดยตรง
 * รหัส ADMIN_PASSWORD ยังเข้าหน้าแอดมินได้ตามเดิม */
function tmodeOn_(uid) { return !!uid && PropertiesService.getScriptProperties().getProperty('TMODE_' + uid) === '1'; }
function asMode_(u) {
  if (!u || u.role !== 'admin' || !tmodeOn_(u.uid)) return u;
  return Object.assign({}, u, { role: 'teacher', realRole: 'admin', tmode: true });
}
function setMode_(u, mode, via) {
  if (!u || (u.realRole || u.role) !== 'admin') throw new Error('สลับโหมดได้เฉพาะแอดมิน');
  const on = mode === 'teacher', pr = PropertiesService.getScriptProperties();
  if (on) pr.setProperty('TMODE_' + u.uid, '1'); else pr.deleteProperty('TMODE_' + u.uid);
  try { richMenuFor_(u.uid, on ? 'teacher' : 'admin'); } catch (e) {}
  act_('setMode', { __via: via || 'หน้าเว็บ', by: u.name, mode: on ? 'โหมดครู' : 'โหมดแอดมิน' }, { ok: true });
  return { ok: true, mode: on ? 'teacher' : 'admin', me: me_(Object.assign({}, u, { role: 'admin', realRole: undefined, tmode: false })) };
}
function setModeApi_(p) {
  const u = sessUser_(String(p.sess || ''));
  if (!u) throw new Error('ยังไม่ได้เข้าสู่ระบบ');
  return setMode_(u, p.mode === 'teacher' ? 'teacher' : 'admin', 'หน้าเว็บ');
}
/* กันเดารหัสสำรอง: ใส่รหัสผิด (คนละค่ากัน) เกิน PW_TRIES ครั้งใน 15 นาที → พักรหัสสำรองทั้งหมด 15 นาที (ล็อกอิน LINE ยังใช้ได้)
 * นับเฉพาะค่าที่ผิดแล้ว "ไม่ซ้ำ" — หน้าเว็บที่จำรหัสเก่าไว้แล้วส่งซ้ำ ๆ จะไม่ทำให้ล็อก · ไม่เก็บรหัสที่ใส่ (เก็บแค่ค่า hash) */
const PW_TRIES = 10, PW_WIN = 900;
function pwLocked_() { return CacheService.getScriptCache().get('pwlock') === '1'; }
function pwOk_(given, real, p) {
  given = String(given || '');
  if (!given || !real) return false;
  if (p && p.__internal) return given === String(real);
  if (pwLocked_()) throw new Error('ใส่รหัสผิดหลายครั้ง ระบบพักการใช้รหัสสำรอง 15 นาที · ใช้ล็อกอิน LINE ได้ตามปกติ');
  if (given === String(real)) return true;
  const c = CacheService.getScriptCache();
  const h = 'pwx:' + hex_(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, pinSalt_() + '|pw|' + given, Utilities.Charset.UTF_8)).slice(0, 24);
  if (!c.get(h)) {
    c.put(h, '1', PW_WIN);
    const n = Number(c.get('pwfail') || 0) + 1;
    c.put('pwfail', String(n), PW_WIN);
    if (n >= PW_TRIES) { c.put('pwlock', '1', PW_WIN); try { act_('pwlock', { __via: 'หน้าเว็บ', by: 'ระบบ' }, { ok: true }); } catch (e) {} }
  }
  return false;
}
// ผู้ใช้ของคำขอนี้: { role, key, name, via: line|pw, viewAs }
let VIEWER_ = undefined;
function viewer_(p) {
  if (VIEWER_ !== undefined) return VIEWER_;
  const set = settings_();
  let v = null;
  const u = sessUser_(String(p.sess || ''));
  if (u) v = { role: u.role, key: u.key, name: u.name, uid: u.uid, via: 'line' };
  if (u && u.tmode && p.apw && pwOk_(p.apw, set.ADMIN_PASSWORD, p)) v.role = 'admin';   // โหมดครูแต่ใส่รหัสแอดมินสำรอง = แอดมิน
  else if (pwOk_(p.apw, set.ADMIN_PASSWORD, p)) v = { role: 'admin', key: '', name: 'แอดมิน (รหัส)', via: 'pw' };
  else if (pwOk_(p.hpw, set.HR_PASSWORD, p)) v = { role: 'hr', key: '', name: 'ฝ่ายบุคคล (รหัส)', via: 'pw' };
  else if (pwOk_(p.pw, set.TEACHER_PASSWORD, p)) v = { role: 'teacher', key: '', name: '', via: 'pw' };
  // แอดมิน "ดูในมุมมองของ…" (ดูอย่างเดียว)
  if (v && v.role === 'admin' && ROLE_TH[p.as] && p.as !== 'admin') v = Object.assign({}, v, { role: p.as, viewAs: true });
  VIEWER_ = v;
  return v;
}
// สิทธิ์เขียน: โหมดทดสอบที่ยังไม่เปิด LINE = ใครก็แก้ได้ (เหมือนเดิม) · นอกนั้นต้องมีบทบาทตรง
function checkHr_(p, roles) {
  roles = roles || HR_ROLES;
  if (p.__internal) return;
  const v = viewer_(p);
  if (v && v.viewAs) throw new Error('กำลังดูในมุมมองของคนอื่น แก้ไขไม่ได้');
  if (v && v.name && v.via) p.by = v.name;        // ผู้บันทึก = คนที่ล็อกอินจริง / "ฝ่ายบุคคล (รหัส)" — ไม่เชื่อชื่อที่หน้าเว็บส่งมา
  if (isOpen_() && !isLineOn_()) return;
  if (!v || roles.indexOf(v.role) < 0) throw new Error(v ? 'บทบาท "' + ROLE_TH[v.role] + '" ไม่มีสิทธิ์ทำรายการนี้' : (isLineOn_() ? 'กรุณาเข้าสู่ระบบด้วย LINE' : 'รหัสผ่านฝ่ายบุคคลไม่ถูกต้อง'));
}

/* ========================= ล็อกอิน: actions ========================= */
function me_(u) { u = asMode_(u); return { uid: u.uid, key: u.key, name: u.name, role: u.role, roleTh: ROLE_TH[u.role], lineName: u.lineName, realRole: u.realRole || u.role, tmode: !!u.tmode }; }
function config_() {
  const s = settings_();
  return { ok: true, line: isLineOn_(), liffId: String(s.LIFF_ID || '').trim(), open: isOpen_(), logHr: String(s.LOG_FOR_HR).toUpperCase() === 'TRUE' };
}
/* ส่งต่อการล็อกอินให้ไอคอนบนหน้าจอโฮม (iPhone/iPad แยกข้อมูลไอคอนกับ Safari, LINE ส่งกลับมาที่ Safari เสมอ)
 * ไอคอนสร้างรหัสสุ่ม ho → ไปล็อกอิน LINE → จบที่ Safari → Safari ล็อกอินพร้อม ho → ฝาก sess ใหม่ไว้ 10 นาที
 * → ไอคอนเรียก claim ด้วย ho เดิมรับ sess ไป (ใช้ได้ครั้งเดียว · ho อยู่แค่ในไอคอนเครื่องนั้น) */
const HO_RE = /^[a-f0-9]{32}$/;
function handoff_(r, p) {
  if (!r || !r.sess || !HO_RE.test(String(p.ho || ''))) return r;
  try {
    const s = JSON.parse(PropertiesService.getScriptProperties().getProperty('ss:' + r.sess) || '{}');
    if (s.u) CacheService.getScriptCache().put('ho:' + p.ho, JSON.stringify({ sess: newSession_(s.u), me: r.me }), 600);
    r.handoff = true;
  } catch (e) {}
  return r;
}
function claim_(p) {
  if (!HO_RE.test(String(p.ho || ''))) throw new Error('รหัสไม่ถูกต้อง');
  const c = CacheService.getScriptCache(), k = 'ho:' + p.ho, v = c.get(k);
  if (!v) return { ok: true, wait: true };
  c.remove(k);
  const o = JSON.parse(v);
  return { ok: true, sess: o.sess, me: o.me };
}
// รายชื่อผู้ใช้ LINE สำหรับบอท เก็บแคช 2 นาที (ล้างทันทีเมื่อมีล็อกอิน/ยืนยันตัวตน/แอดมินแก้ผู้ใช้)
function usersBot_() {
  const c = CacheService.getScriptCache();
  try { const h = c.get('ubot'); if (h) return JSON.parse(h); } catch (e) {}
  const list = users_().list;
  try { const j = JSON.stringify(list); if (j.length < 95000) c.put('ubot', j, 120); } catch (e) {}
  return list;
}
function usersDirty_() { try { CacheService.getScriptCache().remove('ubot'); CacheService.getScriptCache().remove('cname'); } catch (e) {} }
function login_(p) {
  usersDirty_();
  const L = lineVerify_(p.idToken);
  const { sh, list } = users_();
  const u = list.find(x => x.uid === L.sub);
  if (u && u.status === 'ใช้งาน' && !personActive_(u.key)) throw new Error('ชื่อของท่านพ้นสภาพแล้วในระบบ ติดต่อฝ่ายบุคคล');
  if (u && u.status === 'ใช้งาน') {
    sh.getRange(u.row, 2).setValue(L.name); sh.getRange(u.row, 9).setValue(nowText_());
    return { ok: true, sess: newSession_(u.uid), me: me_(u) };
  }
  if (u && u.status === 'ระงับ') throw new Error('บัญชีนี้ถูกระงับ ติดต่อแอดมิน');
  if (u && u.status === 'ล็อก') throw new Error('ใส่เลขผิดเกิน ' + PIN_TRIES + ' ครั้ง ระบบล็อกไว้ ติดต่อแอดมินให้ปลดล็อก');
  const taken = {};
  list.filter(x => x.status === 'ใช้งาน').forEach(x => taken[x.key] = 1);
  const admins = String(settings_().ADMIN_LINE_IDS || '').split(/[,\s]+/).filter(x => x);
  return { ok: true, need: 'verify', lineName: L.name, firstAdmin: admins.indexOf(L.sub) >= 0,
           people: peopleRows_().rows.filter(r => isStaff_(r) && !taken[personKey_(r)]).map(r => ({ key: personKey_(r), name: String(r[P.NAME]), kind: pinKind_(r[P.PHONE]) })) };
}
function verify_(p) {
  const L = lineVerify_(p.idToken);
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    hashPhones_(); usersDirty_();
    const { sh, list } = users_();
    let u = list.find(x => x.uid === L.sub);
    if (u && u.status === 'ใช้งาน') return { ok: true, sess: newSession_(u.uid), me: me_(u) };
    if (u && u.status !== 'รอยืนยัน') throw new Error(u.status === 'ระงับ' ? 'บัญชีนี้ถูกระงับ ติดต่อแอดมิน' : 'ระบบล็อกไว้ ติดต่อแอดมินให้ปลดล็อก');
    const rows = peopleRows_().rows;
    const r = rows.find(x => personKey_(x) === String(p.key || '').trim());
    if (!r || !isStaff_(r)) throw new Error('เลือกชื่อของตัวเองจากรายการ (เฉพาะบุคลากรโรงเรียน)');
    const key = personKey_(r);
    if (list.some(x => x.key === key && x.status === 'ใช้งาน' && x.uid !== L.sub)) throw new Error('ชื่อนี้ผูกกับ LINE อื่นแล้ว ติดต่อแอดมิน');
    const admins = String(settings_().ADMIN_LINE_IDS || '').split(/[,\s]+/).filter(x => x);
    const isAdmin = admins.indexOf(L.sub) >= 0;
    if (!isAdmin) {
      const h = String(r[P.PHONE] || '').trim();
      if (!h) throw new Error('ยังไม่ได้ลงเลขยืนยันตัวตนของท่านในระบบ ติดต่อฝ่ายบุคคล/แอดมิน');
      const pin = String(p.pin || '').replace(/\D/g, '');
      const kind = pinKind_(h);
      if (pin.length !== 4 || !pinMatch_(key, pin, h)) {
        const wrong = (u ? u.wrong : 0) + 1;
        const st = wrong >= PIN_TRIES ? 'ล็อก' : 'รอยืนยัน';
        if (u) sh.getRange(u.row, 2, 1, 6).setValues([[L.name, key, r[P.NAME], 'ครู', st, wrong]]);
        else sh.appendRow([L.sub, L.name, key, r[P.NAME], 'ครู', st, wrong, '', nowText_(), '']);
        throw new Error(st === 'ล็อก' ? 'ใส่ผิดครบ ' + PIN_TRIES + ' ครั้ง ระบบล็อกไว้ ติดต่อแอดมินให้ปลดล็อก' : (kind === 'birth' ? 'วันเดือนเกิดไม่ตรง (พิมพ์วัน 2 หลัก + เดือน 2 หลัก เช่น 14 เม.ย. = 1404)' : 'เลขบัตรประชาชน 4 ตัวท้ายไม่ตรง') + ' (เหลืออีก ' + (PIN_TRIES - wrong) + ' ครั้ง)');
      }
    }
    // บทบาทเริ่มต้น: แอดมินคนแรก / ประเภท "ผู้บริหาร" / นอกนั้นครู — แอดมินปรับภายหลัง
    const role = isAdmin ? 'แอดมิน' : String(r[P.TYPE]).trim() === 'ผู้บริหาร' ? 'ผู้บริหาร' : 'ครู';
    const vals = [L.sub, L.name, key, r[P.NAME], role, 'ใช้งาน', 0, nowText_(), nowText_(), isAdmin ? 'ADMIN_LINE_IDS' : pinKind_(r[P.PHONE]) === 'birth' ? 'ยืนยันด้วยวันเดือนเกิด' : 'ยืนยันด้วยเลขบัตร 4 ตัวท้าย'];
    if (u) sh.getRange(u.row, 1, 1, vals.length).setValues([vals]); else sh.appendRow(vals);
    sh.getRange('A:C').setNumberFormat('@');
    if (role !== 'ครู') { try { richMenuFor_(L.sub, ROLES[role]); } catch (e) {} }
    // ล็อกอินสำเร็จ → ลบเลข 4 ตัวท้ายของคนนี้ทิ้ง (ไม่ต้องใช้อีกแล้ว)
    const pr = peopleRows_(), pi = rowOf_(key, pr.rows);
    pr.sh.getRange(pi + 2, P.PHONE + 1).setValue('');
  } finally { lock.releaseLock(); }
  const nu = users_().list.find(x => x.uid === L.sub);
  return { ok: true, sess: newSession_(nu.uid), me: me_(nu) };
}
function whoami_(p) {
  const u = sessUser_(String(p.sess || ''));
  const v = viewer_(p);
  return { ok: true, me: u ? me_(u) : null, role: v ? v.role : '', viewAs: !!(v && v.viewAs), line: isLineOn_(), open: isOpen_() };
}
// ออกจากระบบทุกเครื่อง (ของตัวเอง) — เช่น มือถือหาย ให้กดจากอีกเครื่อง
function logoutAll_(p) {
  const u = sessUser_(String(p.sess || ''));
  if (!u) throw new Error('ยังไม่ได้เข้าสู่ระบบ');
  dropSessions_(u.uid);
  act_('logoutAll', { __via: 'หน้าเว็บ', by: u.name }, { ok: true });
  return { ok: true };
}
function logout_(p) {
  const t = String(p.sess || '');
  if (t) { PropertiesService.getScriptProperties().deleteProperty('ss:' + t); CacheService.getScriptCache().remove('su:' + t); }
  return { ok: true };
}

/* ========================= คำขอแก้เวลา (ครูขอ → ฝ่ายบุคคลอนุมัติ) ========================= */
const SH_REQ = 'คำขอแก้เวลา';
const REQ_HEADER = ['เลขที่', 'ส่งเมื่อ', 'รหัส', 'ชื่อ', 'วันที่', 'เวลาเข้า', 'เวลาออก', 'เหตุผล', 'สถานะ', 'พิจารณาโดย', 'พิจารณาเมื่อ', 'หมายเหตุผู้พิจารณา'];
function readReq_() {
  const sh = ensureSheet_(SH_REQ, REQ_HEADER, 'A:G');
  const vals = sh.getLastRow() > 1 ? sh.getRange(2, 1, sh.getLastRow() - 1, REQ_HEADER.length).getValues() : [];
  return { sh, list: vals.map((r, i) => ({ row: i + 2, id: String(r[0]), at: String(r[1]), key: String(r[2]), name: String(r[3]), date: dstr_(r[4]),
    tin: hm_(r[5]) || (String(r[5]) === '-' ? '-' : ''), tout: hm_(r[6]) || (String(r[6]) === '-' ? '-' : ''), reason: String(r[7]), status: String(r[8]),
    by: String(r[9]), byAt: String(r[10]), note: String(r[11]) })).filter(x => x.id) };
}
function requestEdit_(p) {
  const v = viewer_(p);
  if (!v || v.via !== 'line' || !v.key || v.viewAs) throw new Error('กรุณาเข้าสู่ระบบด้วย LINE ก่อนส่งคำขอ');
  const date = isoDate_(p.date), today = Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd');
  if (!date || date > today) throw new Error('วันที่ไม่ถูกต้อง');
  const val = x => String(x || '').trim() === '-' ? '-' : hm_(x);
  const tin = val(p.tin), tout = val(p.tout);
  if (!tin && !tout) throw new Error('ใส่เวลาเข้าหรือเวลาออกอย่างน้อย 1 ช่อง');
  if (tin && tout && tin !== '-' && tout !== '-' && tout <= tin) throw new Error('เวลาออกต้องหลังเวลาเข้า');
  const reason = String(p.reason || '').trim();
  if (reason.length < 3) throw new Error('กรุณาใส่เหตุผล');
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const { sh, list } = readReq_();
    if (list.some(x => x.key === v.key && x.date === date && x.status === 'รอพิจารณา')) throw new Error('มีคำขอของวันนี้รอพิจารณาอยู่แล้ว');
    const id = 'R' + Utilities.formatDate(new Date(), TZ, 'yyMMddHHmmss');
    sh.appendRow([id, nowText_(), v.key, v.name, date, tin, tout, reason.slice(0, 200), 'รอพิจารณา', '', '', '']);
  } finally { lock.releaseLock(); }
  if (botFlag_('MONDAY_PUSH_REQ')) botPushRoles_(['hr', 'exec', 'admin'], '📝 คำขอแก้เวลาใหม่\n' + v.name + ' · ' + thDate_(date) +
    (tin ? ' · เข้า ' + tin : '') + (tout ? ' · ออก ' + tout : '') + '\nเหตุผล: ' + reason + '\nพิจารณาได้ที่หน้าเว็บ (โหมดฝ่ายบุคคล)');
  return { ok: true };
}
function requests_(p) {
  const v = viewer_(p);
  if (!v) throw new Error(isLineOn_() ? 'กรุณาเข้าสู่ระบบด้วย LINE' : 'ไม่มีสิทธิ์');
  const all = HR_ROLES.indexOf(v.role) >= 0;
  const since = addDays_(Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd'), -45);
  const list = readReq_().list.filter(x => (all || x.key === v.key) && (x.status === 'รอพิจารณา' || x.date >= since))
    .map(x => { delete x.row; return x; }).reverse();
  return { ok: true, all, list };
}
function decideRequest_(p) {
  checkHr_(p);
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  let x;
  try {
    const r = readReq_();
    x = r.list.find(q => q.id === String(p.id || '') && q.status === 'รอพิจารณา') || r.list.find(q => q.id === String(p.id || ''));
    if (!x) throw new Error('ไม่พบคำขอ');
    if (x.status !== 'รอพิจารณา') throw new Error('คำขอนี้พิจารณาไปแล้ว');
    const ok = p.ok === '1';
    r.sh.getRange(x.row, 9, 1, 4).setValues([[ok ? 'อนุมัติ' : 'ไม่อนุมัติ', String(p.by || ''), nowText_(), String(p.note || '').slice(0, 200)]]);
  } finally { lock.releaseLock(); }
  if (p.ok === '1') setAdjust_({ __internal: true, date: x.date, key: x.key, tin: x.tin, tout: x.tout, note: 'คำขอ ' + x.id + ': ' + x.reason, by: String(p.by || '') });
  if (botFlag_('MONDAY_PUSH_DECISION')) {
    const u = users_().list.find(q => q.key === x.key && q.status === 'ใช้งาน');
    if (u) botPush_(u.uid, (p.ok === '1' ? '✅ อนุมัติ' : '❌ ไม่อนุมัติ') + ' คำขอแก้เวลา ' + thDate_(x.date) + '\nโดย ' + String(p.by || '') + (p.note ? '\nหมายเหตุ: ' + p.note : ''));
  }
  return { ok: true };
}
