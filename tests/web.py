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
            pg.goto('http://localhost:8787/')
            pg.evaluate("localStorage.setItem('nfc_hpw','hr'); localStorage.setItem('nfc_view','hr')")
            pg.goto('http://localhost:8787/'); pg.wait_for_timeout(1500)
            pages = pg.evaluate("[...new Set([...document.querySelectorAll('[data-go]')].map(x=>x.dataset.go))]")
            for name in pages:
                pg.evaluate("n => document.querySelector(`[data-go=\"${n}\"]`).click()", name); pg.wait_for_timeout(900)
                over = pg.evaluate('document.documentElement.scrollWidth - innerWidth')
                ok = not err and over <= 0; bad += not ok
                print('✓' if ok else '✗', f'เว็บ {w}px หน้า {name}', '' if ok else f'ล้น {over}px {err}'); err.clear()
            if not pages: bad += 1; print('✗ ไม่พบเมนูหน้าเว็บ')
        b.close()
finally: srv.kill()
sys.exit(1 if bad else 0)
