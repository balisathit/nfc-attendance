# เปิดหน้าเว็บจริงกับ Apps Script จำลอง ตรวจว่าไม่มี error และไม่ล้นจอ (ต้องมี playwright)
import subprocess, sys, time, os
from playwright.sync_api import sync_playwright
D = os.path.dirname(os.path.abspath(__file__)); bad = 0
srv = subprocess.Popen(['node', os.path.join(D, 'server.js')], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL); time.sleep(2)
try:
    with sync_playwright() as p:
        b = p.chromium.launch()
        for w in (390, 1100):
            pg = b.new_page(viewport={'width': w, 'height': 800}); err = []
            pg.on('pageerror', lambda e: err.append(str(e)))
            pg.on('dialog', lambda d: d.accept())
            pg.goto('http://localhost:8787/')
            pg.evaluate("localStorage.setItem('nfc_hpw','hr'); localStorage.setItem('nfc_view','hr')")
            pg.goto('http://localhost:8787/'); pg.wait_for_timeout(1500)
            pages = pg.evaluate("[...new Set([...document.querySelectorAll('[data-go]')].map(x=>x.dataset.go))]")
            for name in pages:
                pg.evaluate("n => document.querySelector(`[data-go=\"${n}\"]`).click()", name); pg.wait_for_timeout(900)
                over = pg.evaluate('document.documentElement.scrollWidth - innerWidth')
                ok = not err and over <= 0; bad += not ok
                print('✓' if ok else '✗', f'เว็บ {w}px หน้า {name}', '' if ok else f'ล้น {over}px {err}'); err.clear()
            # ฟอร์มแจ้งลา + หน้าย่อยยอดลา/ประวัติ: กดทุกปุ่มด้วยข้อมูลสมมติ (ต้องส่งคำขอออกไปจริง)
            pg.evaluate("""() => { const g = { from: '2026-12-01', to: '2026-12-02', n: 2, type: 'ลากิจ', part: 'เต็มวัน', note: 'ธุระ', by: '', via: 'MONDAY', self: true, status: 'อนุมัติ', req: '', at: '2026-12-01 08:00', decidedBy: '', warn: '' };
                S.page = 'leave'; S.lvTab = 'form'; S.lvForm = null; nav(); }""")
            pg.evaluate("load()"); pg.wait_for_timeout(900)
            pg.evaluate("""() => { const g = (n, at) => ({ from: '2026-12-01', to: '2026-12-02', n: 2, type: 'ลากิจ', part: 'เต็มวัน', note: 'ธุระ', by: '', via: 'MONDAY', self: true, status: 'อนุมัติ', req: '', at, decidedBy: '', warn: '', people: [{ name: n, days: 2 }] });
                S.data.me = { key: 'T001', name: 'ก', tot: { 'ลาป่วย': 0, 'ลากิจ': 2, 'ลากิจพิเศษ': 0, 'ลาคลอด': 0, 'ไปราชการ': 0 }, biz: 2, groups: [g('ก', '2026-12-01 08:00')] };
                S.data.hist = [...Array(25)].map((_, i) => g(i % 2 ? 'ตัวอย่าง ก' : 'ตัวอย่าง ข', '2026-12-01 08:00')); render(); window.__sent = []; const f0 = window.fetch; window.fetch = (u, o) => { window.__sent.push(String(u) + (o && o.body || '')); return f0(u, o); }; }""")
            pg.click('[data-lft="ลากิจ"]'); pg.click('[data-lfp="ครึ่งเช้า"]'); on = pg.inner_text('[data-lft].on')
            pg.click('[data-lvtab=hist]'); n1 = pg.locator('.lvh').count(); pg.click('#lhMore'); n2 = pg.locator('.lvh').count(); pg.fill('#lhQ', 'ตัวอย่าง ก'); n3 = pg.locator('.lvh').count()
            over = pg.evaluate('document.documentElement.scrollWidth - innerWidth')
            pg.click('[data-lvtab=form]'); pg.click('#lfSave'); pg.wait_for_timeout(500); sent = pg.evaluate("window.__sent.some(x => x.includes('setLeave'))")
            ok = not err and on == 'ลากิจ' and (n1, n2, n3) == (20, 25, 12) and over <= 0 and sent; bad += not ok
            print('✓' if ok else '✗', f'เว็บ {w}px แจ้งลา/ประวัติ', '' if ok else (on, n1, n2, n3, over, sent, err)); err.clear()
            if not pages: bad += 1; print('✗ ไม่พบเมนูหน้าเว็บ')
        # มาจากระบบอื่น (?next=): ล็อกอินแล้วพากลับถูกระบบ · ชื่อแปลกไม่พาไป
        for q, want in (('?next=duty&p=rec', '/duty/#rec'), ('?next=grades&p=find', '/grades/#find'), ('?next=sarabun&p=home', '/sarabun/#home'), ('?next=evil', '')):
            c = b.new_context(); pg = c.new_page(); hit = []
            pg.on('request', lambda r: hit.append(r.url) if r.is_navigation_request() else None)
            pg.goto('http://localhost:8787/' + q); pg.wait_for_timeout(800)
            pg.evaluate("() => { AUTH.me = { key: 'T001', name: 'x', role: 'teacher' }; localStorage.setItem('nfc_sess', 'a'.repeat(48)); goNext(); }"); pg.wait_for_timeout(500)
            last = pg.url.replace('http://localhost:8787', '') if len(hit) > 1 else ''
            ok = last == want; bad += not ok; print(('✓' if ok else '✗') + f' กลับหลังล็อกอิน {q} → {last or "อยู่หน้าเดิม"}'); c.close()
        b.close()
finally: srv.kill()
sys.exit(1 if bad else 0)
