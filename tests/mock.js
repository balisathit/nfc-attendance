// จำลอง Google Apps Script แบบย่อ สำหรับทดสอบ Code.gs ด้วย Node
const fs = require('fs'), vm = require('vm');

function pad(n, w = 2) { return String(n).padStart(w, '0'); }
function fmt(d, tz, f) {
  const t = new Date(d.getTime() + 7 * 3600e3);
  const map = { yyyy: t.getUTCFullYear(), MM: pad(t.getUTCMonth() + 1), dd: pad(t.getUTCDate()), HH: pad(t.getUTCHours()), mm: pad(t.getUTCMinutes()), ss: pad(t.getUTCSeconds()) };
  return f.replace(/yyyy|MM|dd|HH|mm|ss/g, k => map[k]);
}
const empty = v => v === '' || v === null || v === undefined;

class Range {
  constructor(sh, r, c, nr, nc) { Object.assign(this, { sh, r, c, nr, nc }); }
  getValues() { const o = []; for (let i = 0; i < this.nr; i++) { const row = []; for (let j = 0; j < this.nc; j++) { const v = (this.sh.d[this.r - 1 + i] || [])[this.c - 1 + j]; row.push(empty(v) ? '' : v); } o.push(row); } return o; }
  getValue() { return this.getValues()[0][0]; }
  setValues(v) { v.forEach((row, i) => row.forEach((x, j) => this.sh.set(this.r + i, this.c + j, x))); return this; }
  setValue(x) { for (let i = 0; i < this.nr; i++) for (let j = 0; j < this.nc; j++) this.sh.set(this.r + i, this.c + j, x); return this; }
  setNumberFormat() { return this; } setFontWeight() { return this; } setBackground() { return this; }
  insertCheckboxes() { for (let i = 0; i < this.nr; i++) if (empty((this.sh.d[this.r - 1 + i] || [])[this.c - 1])) this.sh.set(this.r + i, this.c, false); return this; }
}
class Sheet {
  constructor(name, data) { this.name = name; this.d = data || []; }
  set(r, c, v) { while (this.d.length < r) this.d.push([]); const row = this.d[r - 1]; while (row.length < c) row.push(''); row[c - 1] = v; }
  getLastRow() { for (let i = this.d.length - 1; i >= 0; i--) if (this.d[i].some(v => !empty(v))) return i + 1; return 0; }
  getLastColumn() { return Math.max(1, ...this.d.map(r => r.length)); }
  getRange(r, c, nr, nc) {
    if (typeof r === 'string') return new Range(this, 1, 1, 1, 1);
    return new Range(this, r, c, nr || 1, nc || 1);
  }
  getDataRange() { return new Range(this, 1, 1, this.getLastRow(), this.getLastColumn()); }
  appendRow(row) { const r = this.getLastRow() + 1; row.forEach((x, j) => this.set(r, j + 1, x)); }
  deleteRow(r) { this.d.splice(r - 1, 1); }
  insertRowBefore(r) { this.d.splice(r - 1, 0, []); }
  setFrozenRows() {} autoResizeColumns() {}
  getName() { return this.name; } getMaxRows() { return Math.max(1000, this.d.length); } getMaxColumns() { return Math.max(26, this.getLastColumn()); }
}
function makeEnv(sheets) {
  const ss = {
    sheets,
    getSheetByName: n => sheets[n] || null,
    insertSheet: n => (sheets[n] = new Sheet(n)),
    setSpreadsheetTimeZone() {},
    getSheets: () => Object.values(sheets), getName: () => 'ระบบลงเวลา', getId: () => 'SS1',
  };
  const cache = {}, props = {};
  const ctx = {
    console, Date, Math, JSON, String, Number, Object, Array, Map, RegExp, Error, isNaN,
    SpreadsheetApp: { getActiveSpreadsheet: () => ss, openById: () => ({ getSheetByName: n => (global.EXT || {})[n] || null, getName: () => 'ext' }) },
    Utilities: { sleep: () => {},  formatDate: fmt, getUuid: () => require('crypto').randomUUID(), DigestAlgorithm: { SHA_256: 'sha256' }, Charset: { UTF_8: 'utf8' },
      computeDigest: (a, str) => Array.from(require('crypto').createHash('sha256').update(str, 'utf8').digest()).map(b => b > 127 ? b - 256 : b) },
    UrlFetchApp: { fetch: (url, o) => { if (url.indexOf('AKfycby3yy') >= 0) { const p = JSON.parse(o.payload); (global.SBLOG = global.SBLOG || []).push(p); const fn = global.SB_FN; return { getResponseCode: () => 200, getContentText: () => JSON.stringify(fn ? fn(p) : { ok: false, error: 'no mock' }) }; } if (url.indexOf('generativelanguage.googleapis.com') >= 0) { (global.AILOG = global.AILOG || []).push({ url, body: o && o.payload }); if (/models\?/.test(url)) return { getResponseCode: () => 200, getContentText: () => JSON.stringify({ models: (global.AI_MODELS || ['gemini-9-flash']).map(n => ({ name: 'models/' + n, supportedGenerationMethods: ['generateContent'] })) }) }; if (global.AI_503 && /gemini-flash-latest/.test(url)) return { getResponseCode: () => 503, getContentText: () => JSON.stringify({ error: { message: 'The model is overloaded.' } }) }; if (global.AI_404 && /gemini-flash-latest/.test(url)) return { getResponseCode: () => 404, getContentText: () => '{}' }; if (global.AI_NOTHINK && /thinkingConfig/.test(o.payload)) return { getResponseCode: () => 400, getContentText: () => JSON.stringify({ error: { message: 'Unknown name thinkingConfig' } }) }; if (global.AI_CODE) return { getResponseCode: () => global.AI_CODE, getContentText: () => '{}' }; return { getResponseCode: () => 200, getContentText: () => JSON.stringify({ candidates: [{ content: { parts: [{ text: global.AI_OUT || '{"type":"answer","say":"สวัสดีครับ"}' }] } }] }) }; } if (url.indexOf('/v2/bot/message/quota/consumption') >= 0) return { getResponseCode: () => 200, getContentText: () => JSON.stringify({ totalUsage: global.QUSED || 0 }) }; if (url.indexOf('/v2/bot/message/quota') >= 0) return { getResponseCode: () => 200, getContentText: () => JSON.stringify({ type: 'limited', value: 300 }) }; if (url.indexOf('/chat/loading/') >= 0) { (global.LOADLOG = global.LOADLOG || []).push(o.payload); return { getResponseCode: () => 202, getContentText: () => '{}' }; } if (url.indexOf('/v2/bot/') >= 0) { (global.BOTLOG = global.BOTLOG || []).push(JSON.parse(o.payload)); return { getResponseCode: () => 200, getContentText: () => '{}' }; } const t = o && o.payload && o.payload.id_token; const m = /^tok:(.+?):(.*)$/.exec(t || '');
      return { getResponseCode: () => m ? 200 : 400, getContentText: () => JSON.stringify(m ? { sub: m[1], name: m[2] } : { error: 'invalid' }) }; } },
    LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
    CacheService: { getScriptCache: () => ({ get: k => cache[k] || null, put: (k, v) => { cache[k] = v; }, remove: k => { delete cache[k]; } }) },
    PropertiesService: { getScriptProperties: () => ({ getProperty: k => props[k] || null, setProperty: (k, v) => { props[k] = v; }, deleteProperty: k => { delete props[k]; }, getProperties: () => Object.assign({}, props) }) },
    ContentService: { createTextOutput: s => ({ s, setMimeType() { return this; } }), MimeType: { TEXT: 't', JSON: 'j' } },
    Logger: { log: () => {} },
    ScriptApp: { getService: () => ({ getUrl: () => 'https://script.google.com/macros/s/X/exec' }) },
  };
  vm.createContext(ctx);
  vm.runInContext((process.env.ORDER || 'Code,Login,Bot').split(',').map(f => fs.readFileSync(__dirname + '/../apps-script/' + f + '.gs', 'utf8')).join('\n') + '\n;this.__ = {doGet, doPost, settings_: () => { SET_ = null; return settings_(); }};', ctx);
  return { ctx, ss, cache, props, get: p => { vm.runInContext('SET_ = null', ctx); const o = ctx.__.doGet({ parameter: p }); return o.s; },
    post: p => { vm.runInContext('SET_ = null', ctx); const o = ctx.__.doPost({ parameter: {}, postData: { contents: JSON.stringify(p) } }); return o.s; } };
}
module.exports = { makeEnv, Sheet, fmt };
