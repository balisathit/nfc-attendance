// ขั้นที่ 5: รวมทุกชิ้น — แตะบัตร → จอขึ้นชื่อ + เสียงปี๊บ (ยังไม่ต่อ WiFi / Google Sheet)
// ต่อสายครบตามขั้น 2–4 (บอร์ดม่วง: RC522 ใช้ P18/P19/P23, จอใช้ P14/P13 แยกกัน)
// ไลบรารี: MFRC522, GxEPD2, U8g2_for_Adafruit_GFX (เหมือนขั้น 2–3)
//
// วิธีใช้:
//  1) อัปโหลด แล้วแตะบัตรใหม่ จอจะขึ้น "ไม่พบบัตรในระบบ" พร้อมเลข UID (ดูใน Serial Monitor ก็ได้)
//  2) คัดลอกเลข UID มาใส่ในรายชื่อ TEACHERS ด้านล่าง แล้วอัปโหลดใหม่
//  3) แตะอีกครั้ง จอจะขึ้นชื่อครู
//  (ตอนต่อ Google Sheet แล้ว รายชื่อจะย้ายไปอยู่ในชีตแทน ไม่ต้องแก้โค้ด)

#define EPD_MODEL 1     // ใช้เลขเดียวกับที่ผ่านในขั้นที่ 3

#include <SPI.h>
#include <MFRC522.h>
#include <GxEPD2_BW.h>
#include <U8g2_for_Adafruit_GFX.h>

// ---------- ขา ----------
#define RC_SS      5
#define RC_RST     27
#define EP_CS      32
#define EP_DC      33
#define EP_RST     25
#define EP_BUSY    34
#define BUZZER_PIN 26

#if EPD_MODEL == 1
  #define EPD_CLASS GxEPD2_290_BS
#elif EPD_MODEL == 2
  #define EPD_CLASS GxEPD2_290_T94_V2
#else
  #define EPD_CLASS GxEPD2_290_T94
#endif

GxEPD2_BW<EPD_CLASS, EPD_CLASS::HEIGHT> display(EPD_CLASS(EP_CS, EP_DC, EP_RST, EP_BUSY));
SPIClass hspi(HSPI);                   // จอใช้ SPI ชุดที่ 2 (HSPI): SCL→P14  SDA→P13 ไม่แชร์สายกับ RC522
U8G2_FOR_ADAFRUIT_GFX u8g2Fonts;
MFRC522 rfid(RC_SS, RC_RST);

// ---------- รายชื่อทดลอง (แก้ตรงนี้) ----------
struct Person { const char *uid; const char *name; const char *role; };
const Person TEACHERS[] = {
  { "A1B2C3D4", "ชื่อ นามสกุล", "ครู · กลุ่มสาระฯ" },   // ← ใส่ UID บัตรจริงที่อ่านได้จากขั้น 2
  // { "XXXXXXXX", "ชื่อ นามสกุล", "ครู · กลุ่มสาระฯ" },
};
const int TEACHER_COUNT = sizeof(TEACHERS) / sizeof(TEACHERS[0]);

// ---------- พิมพ์ภาษาไทยบนจอ ----------
// U8g2 นับสระบน/ล่างและวรรณยุกต์เป็นตัวที่กินที่ ทำให้ลอยแยกออกมา (เช่น "เร ียน")
// printThai() วาดทีละตัว: ถ้าเป็นสระบน/ล่าง/วรรณยุกต์ จะวางซ้อนบนพยัญชนะตัวก่อนหน้า
// ฟอนต์ etl วาดวรรณยุกต์ไว้สูงเผื่อซ้อนบนสระบนอยู่แล้ว ถ้าไม่มีสระบน (เช่น "ถ้า" "ได้") จะกดลงมาให้ชิดพยัญชนะ
// ตัวที่ฟอนต์ไม่มี: "·" "•" → "-"   "×" → "x"
bool thaiIsMark(uint16_t c) {
  return c == 0x0E31 || (c >= 0x0E34 && c <= 0x0E3A) || (c >= 0x0E47 && c <= 0x0E4E);
}
bool thaiIsUpperVowel(uint16_t c) { return c == 0x0E31 || (c >= 0x0E34 && c <= 0x0E37) || c == 0x0E47; }
bool thaiIsTone(uint16_t c)       { return c >= 0x0E48 && c <= 0x0E4C; }

uint16_t utf8Next(const char *s, int &i) {             // อ่านอักขระ UTF-8 ทีละตัว
  uint8_t b = (uint8_t)s[i];
  if (b < 0x80) { i += 1; return b; }
  if ((b & 0xE0) == 0xC0 && s[i + 1]) {
    uint16_t c = ((b & 0x1F) << 6) | ((uint8_t)s[i + 1] & 0x3F); i += 2; return c;
  }
  if ((b & 0xF0) == 0xE0 && s[i + 1] && s[i + 2]) {
    uint16_t c = ((b & 0x0F) << 12) | (((uint8_t)s[i + 1] & 0x3F) << 6) | ((uint8_t)s[i + 2] & 0x3F);
    i += 3; return c;
  }
  i += 1; return '?';
}

uint16_t thaiFixSymbol(uint16_t c) {
  if (c == 0x00B7 || c == 0x2022) return '-';
  if (c == 0x00D7) return 'x';
  return c;
}

void printThai(const String &str) {
  const char *s = str.c_str();
  int16_t x = u8g2Fonts.getCursorX(), y = u8g2Fonts.getCursorY();
  int16_t baseX = -1;                                   // ตำแหน่งพยัญชนะตัวล่าสุด
  bool afterUpper = false;
  int16_t drop = u8g2Fonts.getFontAscent() / 3;         // ระยะกดวรรณยุกต์ลงเมื่อไม่มีสระบน
  if (drop < 3) drop = 3;
  int i = 0;
  while (s[i]) {
    uint16_t c = thaiFixSymbol(utf8Next(s, i));
    if (thaiIsMark(c) && baseX >= 0) {
      int16_t yy = (thaiIsTone(c) && !afterUpper) ? y + drop : y;
      u8g2Fonts.drawGlyph(baseX, yy, c);                // วางซ้อน ไม่เลื่อนเคอร์เซอร์
      if (thaiIsUpperVowel(c)) afterUpper = true;
    } else {
      baseX = x;
      x += u8g2Fonts.drawGlyph(x, y, c);
      afterUpper = false;
    }
  }
  u8g2Fonts.setCursor(x, y);
}

// ความกว้างจริงของข้อความ (ไม่นับสระบน/ล่าง/วรรณยุกต์) ใช้เช็กว่าล้นจอไหม
int16_t thaiWidth(const String &str) {
  const char *s = str.c_str();
  String base;
  int i = 0;
  while (s[i]) {
    int start = i;
    uint16_t c = thaiFixSymbol(utf8Next(s, i));
    if (thaiIsMark(c)) continue;
    if (c == '-' || c == 'x') { if ((uint8_t)s[start] >= 0x80) { base += (char)c; continue; } }
    for (int k = start; k < i; k++) base += s[k];
  }
  return u8g2Fonts.getUTF8Width(base.c_str());
}

// ---------- ตัวช่วย ----------
void beep(int ms) { digitalWrite(BUZZER_PIN, HIGH); delay(ms); digitalWrite(BUZZER_PIN, LOW); }

String uidToString(const MFRC522::Uid &u) {
  String s;
  for (byte i = 0; i < u.size; i++) { if (u.uidByte[i] < 0x10) s += "0"; s += String(u.uidByte[i], HEX); }
  s.toUpperCase();
  return s;
}

const Person *findPerson(const String &uid) {
  for (int i = 0; i < TEACHER_COUNT; i++) if (uid.equalsIgnoreCase(TEACHERS[i].uid)) return &TEACHERS[i];
  return nullptr;
}

int updates = 0;

// วาดหน้าจอ: line1 ตัวใหญ่, line2/line3 ตัวเล็ก
void drawScreen(const char *line1, const String &line2, const String &line3) {
  // รีเฟรชเต็มจอทุก 20 ครั้ง เพื่อล้างเงาภาพเก่า ที่เหลือใช้ partial (เร็ว ไม่กะพริบ)
  if (updates % 20 == 0) display.setFullWindow();
  else display.setPartialWindow(0, 0, display.width(), display.height());
  updates++;

  display.firstPage();
  do {
    display.fillScreen(GxEPD_WHITE);
    display.fillRect(0, 0, display.width(), 24, GxEPD_BLACK);
    u8g2Fonts.setForegroundColor(GxEPD_WHITE);
    u8g2Fonts.setBackgroundColor(GxEPD_BLACK);
    u8g2Fonts.setFont(u8g2_font_etl16thai_t);
    u8g2Fonts.setCursor(6, 18);
    printThai("โรงเรียนบาลีสาธิตศึกษา มจร");

    u8g2Fonts.setForegroundColor(GxEPD_BLACK);
    u8g2Fonts.setBackgroundColor(GxEPD_WHITE);
    u8g2Fonts.setFont(u8g2_font_etl24thai_t);
    u8g2Fonts.setCursor(6, 62);
    printThai(line1);
    u8g2Fonts.setFont(u8g2_font_etl16thai_t);
    u8g2Fonts.setCursor(6, 92);
    printThai(line2);
    u8g2Fonts.setCursor(6, 118);
    printThai(line3);
  } while (display.nextPage());
}

void showIdle() { drawScreen("แตะบัตรเพื่อลงเวลา", "ทดลองระบบ (ยังไม่บันทึกลงชีต)", "พร้อมใช้งาน"); }

// ---------- โปรแกรมหลัก ----------
void setup() {
  Serial.begin(115200);
  delay(500);
  pinMode(BUZZER_PIN, OUTPUT);
  digitalWrite(BUZZER_PIN, LOW);
  pinMode(RC_SS, OUTPUT);
  digitalWrite(RC_SS, HIGH);             // ปิด RC522 ไว้ก่อน ระหว่างจอเริ่มทำงาน

  SPI.begin(18, 19, 23);                 // VSPI สำหรับ RC522 เท่านั้น
  hspi.begin(14, -1, 13, EP_CS);          // SCK=P14, MISO ไม่ใช้, MOSI=P13
  display.epd2.selectSPI(hspi, SPISettings(4000000, MSBFIRST, SPI_MODE0));
  display.init(115200, true, 2, false);
  display.setRotation(1);
  u8g2Fonts.begin(display);
  u8g2Fonts.setFontMode(1);

  rfid.PCD_Init();
  byte v = rfid.PCD_ReadRegister(MFRC522::VersionReg);
  Serial.printf("RC522 version: 0x%02X %s\n", v, (v == 0x00 || v == 0xFF) ? "❌ ไม่เจอ" : "✅");

  showIdle();
  beep(60);
  Serial.println("พร้อม — แตะบัตรได้เลย");
}

String lastUid;
uint32_t lastTapMs = 0, lastShowMs = 0;
bool showingResult = false;

void loop() {
  // กลับหน้ารอหลังแสดงผล 8 วินาที
  if (showingResult && millis() - lastShowMs > 8000) { showIdle(); showingResult = false; }

  if (!rfid.PICC_IsNewCardPresent() || !rfid.PICC_ReadCardSerial()) return;
  String uid = uidToString(rfid.uid);
  rfid.PICC_HaltA();
  rfid.PCD_StopCrypto1();

  // กันแตะซ้ำบัตรเดิมภายใน 5 วินาที
  if (uid == lastUid && millis() - lastTapMs < 5000) return;
  lastUid = uid;
  lastTapMs = millis();

  const Person *p = findPerson(uid);
  uint32_t sec = millis() / 1000;
  String t = "เวลาเปิดเครื่อง " + String(sec / 3600) + ":" + (sec / 60 % 60 < 10 ? "0" : "") + String(sec / 60 % 60);

  if (p) {
    Serial.printf("✅ %s  %s  (%s)\n", uid.c_str(), p->name, p->role);
    beep(80);
    drawScreen(p->name, String(p->role), "ลงเวลาแล้ว · " + t);
  } else {
    Serial.printf("❓ ไม่พบบัตร UID: %s  ← คัดลอกไปใส่ใน TEACHERS\n", uid.c_str());
    beep(80); delay(100); beep(80);
    drawScreen("ไม่พบบัตรในระบบ", "UID: " + uid, "แจ้งฝ่ายวิชาการเพื่อลงทะเบียน");
  }
  showingResult = true;
  lastShowMs = millis();
}
