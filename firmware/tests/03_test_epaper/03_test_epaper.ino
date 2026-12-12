// ขั้นที่ 3: ทดสอบจอ E-Paper 2.9" (SSD1680, 296×128) + ภาษาไทย
// ต่อสาย (บอร์ดม่วง): SCL→P14  SDA→P13  CS→P32  DC→P33  RES→P25  BUSY→P34  VCC→3V3  GND→GND
// ไลบรารี: "GxEPD2" by Jean-Marc Zingg (จะถามให้ติดตั้ง Adafruit GFX ด้วย กด Install All)
//          "U8g2_for_Adafruit_GFX" by olikraus
// ผ่านเมื่อ: จอกะพริบดำ-ขาวสักพัก แล้วขึ้นข้อความไทย 3 บรรทัด
//
// ถ้าจอไม่ขึ้น / ขึ้นเพี้ยน / ภาพเลื่อน: เปลี่ยน EPD_MODEL ด้านล่างทีละแบบ (1 → 2 → 3) แล้วอัปโหลดใหม่
#define EPD_MODEL 1

#include <SPI.h>
#include <GxEPD2_BW.h>
#include <U8g2_for_Adafruit_GFX.h>

#define EP_CS   32
#define EP_DC   33
#define EP_RST  25
#define EP_BUSY 34

#if EPD_MODEL == 1
  #define EPD_CLASS GxEPD2_290_BS        // SSD1680 รุ่นทั่วไป (DEPG0290BS) — ลองตัวนี้ก่อน
#elif EPD_MODEL == 2
  #define EPD_CLASS GxEPD2_290_T94_V2    // SSD1680 GDEM029T94 รุ่นใหม่
#else
  #define EPD_CLASS GxEPD2_290_T94       // SSD1680 GDEM029T94
#endif

GxEPD2_BW<EPD_CLASS, EPD_CLASS::HEIGHT> display(EPD_CLASS(EP_CS, EP_DC, EP_RST, EP_BUSY));
SPIClass hspi(HSPI);                   // จอใช้ SPI ชุดที่ 2 (HSPI): SCL→P14  SDA→P13 ไม่แชร์สายกับ RC522
U8G2_FOR_ADAFRUIT_GFX u8g2Fonts;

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

void setup() {
  Serial.begin(115200);
  delay(500);
  Serial.println();
  Serial.printf("=== ทดสอบ E-Paper (EPD_MODEL %d) ===\n", EPD_MODEL);

  hspi.begin(14, -1, 13, EP_CS);          // SCK=P14, MISO ไม่ใช้, MOSI=P13

  display.epd2.selectSPI(hspi, SPISettings(4000000, MSBFIRST, SPI_MODE0));

  display.init(115200, true, 2, false);
  display.setRotation(1);                 // แนวนอน 296×128 (ขาจออยู่ด้านขวา)
  u8g2Fonts.begin(display);
  u8g2Fonts.setFontMode(1);
  u8g2Fonts.setForegroundColor(GxEPD_BLACK);
  u8g2Fonts.setBackgroundColor(GxEPD_WHITE);

  display.setFullWindow();
  display.firstPage();
  do {
    display.fillScreen(GxEPD_WHITE);
    display.fillRect(0, 0, display.width(), 24, GxEPD_BLACK);      // แถบหัวสีดำ
    u8g2Fonts.setForegroundColor(GxEPD_WHITE);
    u8g2Fonts.setBackgroundColor(GxEPD_BLACK);
    u8g2Fonts.setFont(u8g2_font_etl16thai_t);
    u8g2Fonts.setCursor(6, 18);
    printThai("โรงเรียนบาลีสาธิตศึกษา มจร");

    u8g2Fonts.setForegroundColor(GxEPD_BLACK);
    u8g2Fonts.setBackgroundColor(GxEPD_WHITE);
    u8g2Fonts.setFont(u8g2_font_etl24thai_t);
    u8g2Fonts.setCursor(6, 62);
    printThai("ทดสอบจอภาษาไทย");
    u8g2Fonts.setFont(u8g2_font_etl16thai_t);
    u8g2Fonts.setCursor(6, 92);
    printThai("ถ้าอ่านออก แปลว่าจอใช้ได้แล้ว");
    u8g2Fonts.setCursor(6, 118);
    printThai("ชื่อ กุสลินฺธโร · ที่นี่ · 296×128");
  } while (display.nextPage());

  display.hibernate();   // ภาพค้างบนจอได้โดยไม่ใช้ไฟ
  Serial.println("✅ วาดเสร็จ ดูที่จอได้เลย");
}

void loop() {}
