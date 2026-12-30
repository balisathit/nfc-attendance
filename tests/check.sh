#!/usr/bin/env bash
# ด่านตรวจก่อนส่งโค้ด — ต้องผ่านทุกข้อก่อน git push:  bash tests/check.sh
cd "$(dirname "$0")/.." || exit 1
fail=0; say() { echo "$1"; }
no() { echo "✗ $1"; fail=1; }

# 1) ทดสอบระบบ 2 ลำดับไฟล์ (Apps Script โหลดไฟล์ลำดับไหนก็ได้)
for o in Code,Login,Bot Bot,Login,Code; do
  out=$(ORDER=$o node -r ./tests/fake-date.js tests/test.js 2>&1); rc=$?
  if [ $rc -eq 0 ]; then echo "✓ ทดสอบระบบ ($o) $(grep -c '^✓' <<<"$out") ข้อ"; else no "ทดสอบระบบ ($o)"; grep -E '^✗|Error' <<<"$out" | head -20; fi
done
# 2) ไวยากรณ์ทุกไฟล์ .gs
for f in apps-script/*.gs; do t=$(mktemp --suffix=.js); cp "$f" "$t"; node --check "$t" 2>/dev/null && echo "✓ ไวยากรณ์ $f" || no "ไวยากรณ์ $f"; rm -f "$t"; done
# 3) รุ่นไฟล์ตรงกัน
v() { grep -oE "const $2 = '[^']+'" "$1" | head -1 | cut -d"'" -f2; }
a=$(v apps-script/Code.gs CODE_VER); b=$(v apps-script/Bot.gs BOT_VER); c=$(v docs/index.html GS_VER)
[ -n "$a" ] && [ "$a" = "$b" ] && [ "$b" = "$c" ] && echo "✓ รุ่นไฟล์ตรงกัน $a" || no "รุ่นไฟล์ไม่ตรงกัน Code=$a Bot=$b เว็บต้องการ=$c"
# 4) ห้ามมีความลับในไฟล์ที่จะส่ง
if git ls-files -co --exclude-standard | grep -E '(^|/)config\.h$|\.(xlsx|csv)$'; then no "มีไฟล์ต้องห้าม"; fi
hit=$(git ls-files -co --exclude-standard | grep -vE '\.(png|jpg|ico|woff2?)$' | xargs -d '\n' grep -lE 'AIza[0-9A-Za-z_-]{30}|\bU[0-9a-f]{32}\b|Bearer [A-Za-z0-9+/=]{40}' 2>/dev/null)
[ -z "$hit" ] && echo "✓ ไม่พบคีย์/โทเคนในไฟล์" || no "พบสิ่งที่คล้ายคีย์/โทเคนใน: $hit"
# 5) หน้าเว็บจริง
if python3 -c 'import playwright' 2>/dev/null; then python3 tests/web.py || fail=1; else no "ยังไม่ได้ตรวจหน้าเว็บ (ติดตั้ง playwright ก่อน)"; fi

[ $fail -eq 0 ] && echo && echo "ผ่านด่านตรวจ — push ได้" || { echo; echo "ไม่ผ่าน — ห้าม push"; }
exit $fail
