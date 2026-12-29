/*
 * เครื่องลงเวลาด้วยบัตร NFC — โรงเรียนบาลีสาธิตศึกษา มจร วิทยาเขตเชียงใหม่
 * ESP32 + RC522 + E-Paper 2.9" + Active buzzer
 *
 * การทำงาน
 *  - เปิดเครื่อง: ต่อ WiFi → ตั้งนาฬิกา (NTP) → โหลดรายชื่อจาก Google Sheet เก็บไว้ในเครื่อง
 *  - แตะบัตร (บัตรที่มีในรายชื่อเครื่อง): ปี๊บ + จอขึ้นชื่อ "ลงเวลาแล้ว HH:MM น." ทันที (~1 วินาที)
 *    แล้วส่งขึ้นชีตเบื้องหลัง (งาน netTask บนแกน 0) คนถัดไปแตะต่อได้เลย ไม่ต้องรอ Google
 *  - บัตรที่ไม่มีในรายชื่อเครื่อง: รอคำตอบจากชีต (อาจเป็นบัตรที่รอผูก หรือรายชื่อเพิ่งเพิ่ม)
 *  - เน็ตล่ม: การแตะอยู่ในคิว (/queue.txt) ส่งตามให้เองเมื่อเน็ตกลับมา
 *  - โหลดรายชื่อใหม่ทุก 3 นาที · หน้ารอแสดงนาฬิกา อัปเดตทุกนาที
 *  - ไอคอน WiFi มุมขวาบน (ขีดตามความแรงสัญญาณ · หลุด = ขีดจาง + x) อัปเดตพร้อมนาฬิกา
 *  - ส่งสถานะเครื่องขึ้นชีต "สถานะเครื่อง" ทุก 10 นาที (เวอร์ชัน · สัญญาณ · IP · รอส่ง · เวลาเปิดเครื่อง)
 *  - อัปเดตเฟิร์มแวร์ผ่าน WiFi (OTA): เปิด http://nfc-<DEVICE_NAME>.local/update
 *    (หรือ http://<IP>/update) ผู้ใช้ OTA_USER + รหัส OTA_PASS ใน config.h → เลือกไฟล์ .bin → อัปโหลด
 *  - 2.2: หน้ารอเป็นนาฬิกาใหญ่ · หน้าหลังแตะค้าง 10 วินาที (คนต่อไปแตะได้ทันที)
 *         ส่งเหตุการณ์ปัญหาขึ้นแท็บ log (เปิดเครื่อง/สาเหตุ · WiFi ต่อใหม่ · อ่านบัตรไม่สำเร็จ ·
 *         ส่งไม่สำเร็จ+จำนวนครั้ง · ตอบช้า · RC522 เริ่มใหม่) · เช็กสุขภาพ RC522 ทุก 2 นาที · watchdog 60 วินาที
 *  - 2.3: จอบอก "เข้างาน / ออกงาน" ทันที ตามกติกาเดียวกับชีต
 *         แตะแรกของวัน = เข้างาน (ตรงเวลา / สาย N นาที / มาหลังเที่ยง)
 *         หลังเข้างาน: แตะครั้งแรกหลังเวลาตัด (12:00) และห่างจากเวลาเข้า 10 นาทีขึ้นไป = ออกงาน (ตรงเวลา / กลับก่อนเวลา)
 *         แตะอื่นๆ = "ลงเวลาเข้า/ออกไว้แล้ว" (ไม่นับ แต่ยังส่งขึ้นชีตเพื่อเก็บใน log)
 *         เวลาเข้างาน/เลิกงาน/เวลาตัด และเวลาเข้า-ออกของวันนี้ มาจากชีตพร้อมรายชื่อ (ทุก 3 นาที)
 *         เครื่องจำการแตะของวันนี้ไว้ใน /today.txt (ปิดเปิดเครื่องแล้วไม่ลืม)
 *         บัตรที่เครื่องไม่รู้จัก (เช่น บัตรสำรองที่ให้ยืม) ขึ้น "กำลังตรวจสอบบัตร" แล้วแสดงตามคำตอบของชีต
 *  - 2.4: WiFi หลุด → ต่อใหม่เองทุก 30 วินาที · หลุดเกิน 5 นาที → รีสตาร์ท · เลือก Deco ที่สัญญาณแรงที่สุด
 *         (และย้ายเองถ้าสัญญาณอ่อนค้างนาน) · เหตุการณ์ log เก็บในไฟล์ /events.txt ไม่หายตอนเน็ตหลุด/รีสตาร์ท
 *         watchdog ไม่ตัดระหว่างรอชีต (เดิมรีสตาร์ทเองตอนชีตตอบช้า) · ตั้งเวลา connect/timeout ให้สั้นลง
 *         อ่านบัตรพลาด (สัญญาณหลอก) นับอย่างเดียว ไม่ลง log · กำลังรับ RC522 สูงสุด (RC_GAIN ใน config.h)
 *         เวลาเข้างาน/เลิกงานเฉพาะคน และเวลางานรายวัน มาจากชีตพร้อมรายชื่อ · ตั้งนาฬิกา NTP ใหม่ถ้ายังไม่ได้เวลา
 *         หน้าอัปเดตเครื่องมีไอคอน
 *  - 2.5: ตรวจใบรับรอง HTTPS ของ Google (เลิก setInsecure) กัน WiFi ปลอมดักรหัสเครื่อง/ปลอมการแตะ
 *         ถ้าต่อไม่ได้เพราะใบรับรอง การแตะยังเข้าคิวตามเดิม · แก้ปัญหาชั่วคราวได้ด้วย #define TLS_VERIFY 0 ใน config.h
 *  - 2.6: เปิดเครื่องใหม่ตอนเน็ตล่ม (ไม่รู้เวลา) → จำว่าแตะไปแล้วกี่วินาที ส่งเป็น age ให้ชีตคิดเวลาแตะจริง (ต้องใช้คู่กับ Code.gs 29 ธ.ค. 69)
 *         ถ้าไฟดับซ้ำก่อนเน็ตกลับมา คิดไม่ได้ → ชีตขึ้น "รอตรวจสอบเวลา"
 *
 * ไลบรารี: MFRC522 (GithubCommunity 1.4.x) · GxEPD2 · U8g2_for_Adafruit_GFX
 * บอร์ด: ESP32 Dev Module (Partition: Default 4MB with spiffs — ใช้เป็น LittleFS)
 */

#define FW_VERSION "2.6.0"

#include "config.h"
#ifndef OTA_PASS
  #define OTA_PASS ""                // ไม่ได้ตั้ง = ปิดการอัปเดตผ่าน WiFi
#endif
#ifndef TLS_VERIFY
  #define TLS_VERIFY 1               // 1 = ตรวจใบรับรอง HTTPS ของ Google (2.5) · 0 = แบบเดิม ไม่ตรวจ (ใส่ใน config.h เฉพาะตอนแก้ปัญหา)
#endif
#ifndef OTA_USER
  #define OTA_USER "admin"
#endif
#ifndef DISPLAY_FLIP
  #define DISPLAY_FLIP 1          // config.h รุ่นเก่าที่ยังไม่มีค่านี้ → สายอยู่ด้านขวา
#endif
#include <WiFi.h>
#include <WiFiClientSecure.h>
#include <HTTPClient.h>
#include <WebServer.h>
#include <Update.h>
#include <ESPmDNS.h>
#include <esp_system.h>
#include <esp_task_wdt.h>
#include <esp_idf_version.h>
#include <LittleFS.h>
#include <time.h>
#include <vector>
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
MFRC522 rfid(RC_SS, RC_RST);

const char *PEOPLE_FILE = "/people.tsv";
const char *QUEUE_FILE  = "/queue.txt";
const char *TODAY_FILE  = "/today.txt";
const char *EVENT_FILE  = "/events.txt";  // เหตุการณ์รอส่งขึ้นแท็บ log (ไม่หายตอนเน็ตหลุดหรือรีสตาร์ท)
const size_t EVENT_MAX_BYTES = 24000;     // เต็มแล้วไม่เพิ่ม (ราว 200 รายการ)

// ค่ากำลังรับของ RC522 (ใส่ใน config.h ได้) · สูงสุด = อ่านสติกเกอร์บนมือถือง่ายขึ้น · ถ้าอ่านพลาดเยอะขึ้นให้ลดเป็น MFRC522::RxGain_43dB
#ifndef RC_GAIN
#define RC_GAIN MFRC522::RxGain_max
#endif   // การแตะของวันนี้: บรรทัดแรก = วันที่ · ต่อไป uid \t เข้า \t ออก

// เวลาตามชีต (นาทีของวัน) — ได้มาพร้อมรายชื่อ · ค่าเริ่มต้นใช้จนกว่าจะโหลดได้
int onTimeMin = 8 * 60 + 30;              // ตรงเวลา ≤ 08:30
int leaveMin  = 16 * 60 + 30;             // เลิกงาน 16:30 (ก่อนนี้ = กลับก่อนเวลา)
int cutoffMin = 12 * 60;                  // เวลาตัด 12:00 (หลังนี้แตะแล้วเป็นออกงาน)
const int IN_GAP_MIN = 10;                // ออกงานได้เมื่อห่างจากเวลาเข้าอย่างน้อย 10 นาที
String peopleDate;                        // วันที่ของเวลาเข้า-ออกในไฟล์รายชื่อ (ต้องตรงกับวันนี้จึงใช้)

const uint32_t PEOPLE_EVERY_MS = 3UL * 60 * 1000;   // โหลดรายชื่อใหม่ทุก 3 นาที
const uint32_t STATUS_EVERY_MS = 10UL * 60 * 1000;  // ส่งสถานะเครื่องขึ้นชีตทุก 10 นาที
const uint32_t RETRY_MS        = 5000;    // ส่งไม่สำเร็จ รอเท่านี้แล้วลองใหม่
const uint32_t WAIT_UNKNOWN_MS = 15000;   // บัตรที่ไม่มีในเครื่อง รอคำตอบจากชีตได้นานสุด

// ---------- ใช้ร่วมกันระหว่าง loop (แกน 1) กับ netTask (แกน 0) ----------
SemaphoreHandle_t fsLock;                 // กันสองงานเปิดไฟล์ LittleFS พร้อมกัน
SemaphoreHandle_t stLock;                 // กันอ่าน/เขียนตัวแปรข้อความด้านล่างพร้อมกัน
String waitUid, waitResp;                 // บัตรที่ loop กำลังรอคำตอบ และคำตอบที่ได้
volatile bool waitDone = false;
volatile bool needPeople = false;         // ขอให้ netTask โหลดรายชื่อใหม่
String serverError;                       // ข้อความ ERR จากเซิร์ฟเวอร์ (ว่าง = ปกติ)
volatile bool otaActive = false;          // กำลังอัปเดตเฟิร์มแวร์ → netTask หยุดส่งชั่วคราว
volatile uint32_t readFailCount = 0;      // อ่านบัตรพลาด (รวมสัญญาณหลอก) ส่งไปกับสถานะเครื่องแล้วเริ่มนับใหม่

#define FS_LOCK()   xSemaphoreTake(fsLock, portMAX_DELAY)
#define FS_UNLOCK() xSemaphoreGive(fsLock)
const uint32_t RESULT_SHOW_MS  = 10000;   // แสดงผลหลังแตะ 10 วินาที (ดูเวลา/เซ็นสมุด) · คนต่อไปแตะได้ทันที
const uint32_t RC_CHECK_MS     = 120000;  // เช็กสุขภาพ RC522 ทุก 2 นาที
const uint32_t WDT_TIMEOUT_MS  = 60000;   // ค้างเกินนี้ → รีสตาร์ทเอง
const uint32_t SLOW_MS         = 5000;    // ส่งนานกว่านี้ = บันทึก "ตอบช้า"
const uint32_t SAME_CARD_MS    = 5000;

// ======================================================================
// เสียง
// ======================================================================
void beep(int ms) { digitalWrite(BUZZER_PIN, HIGH); delay(ms); digitalWrite(BUZZER_PIN, LOW); }
void beepOk()      { beep(70); }
void beepUnknown() { beep(80); delay(90); beep(80); }
void beepError()   { beep(400); }

// ======================================================================
// เวลา
// ======================================================================
bool timeReady() { return time(nullptr) > 1700000000; }

// 2.6: แตะตอนยังไม่รู้เวลา (ไฟดับ/รีเซ็ต + เน็ตล่ม) → จำว่าแตะที่วินาทีไหนนับจากจ่ายไฟ แล้วส่ง "แตะไปแล้วกี่วินาที" (age)
// ตัวนับอยู่ใน RTC memory: รีสตาร์ทด้วยโปรแกรม (WiFi หลุดนาน) ค่ายังอยู่ · ไฟดับ ค่าหาย → bootId เปลี่ยน รายการเก่าจึงไม่ถูกคิดเวลาผิด
RTC_NOINIT_ATTR uint32_t rtcMagic, bootId, upBase, upLast;
uint32_t upSec() { return upLast = upBase + (uint32_t)(esp_timer_get_time() / 1000000); }   // esp_timer ไม่วนกลับเหมือน millis()
void initUptime() {
  esp_reset_reason_t why = esp_reset_reason();
  if (why == ESP_RST_POWERON || why == ESP_RST_BROWNOUT || rtcMagic != 0x4E464336) { rtcMagic = 0x4E464336; bootId = esp_random() | 1; upLast = 0; }
  upBase = upLast;
}

String clean(const String &s) { String o = s; o.replace("\t", " "); o.replace("\n", " "); o.replace("\r", " "); return o; }

// เหตุการณ์ → ต่อท้ายไฟล์ /events.txt (type \t uid \t detail \t ms \t ts) แล้ว netTask ทยอยส่งพร้อมเวลาจริง
void addEvent(const String &type, const String &uid, const String &detail, uint32_t ms) {
  long ts = timeReady() ? (long)time(nullptr) : 0;
  FS_LOCK();
  File chk = LittleFS.open(EVENT_FILE, "r");
  size_t sz = chk ? chk.size() : 0;
  if (chk) chk.close();
  if (sz < EVENT_MAX_BYTES) {
    File f = LittleFS.open(EVENT_FILE, "a");
    if (f) { f.print(clean(type) + "\t" + clean(uid) + "\t" + clean(detail) + "\t" + String(ms) + "\t" + String(ts) + "\n"); f.close(); }
  }
  FS_UNLOCK();
}

String thaiDateTime() {
  if (!timeReady()) return "ยังไม่ได้ตั้งเวลา";
  static const char *DAYS[] = {"อา.", "จ.", "อ.", "พ.", "พฤ.", "ศ.", "ส."};
  static const char *MON[] = {"ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.",
                              "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."};
  time_t now = time(nullptr);
  struct tm t;
  localtime_r(&now, &t);
  char buf[64];
  snprintf(buf, sizeof(buf), "%s %d %s %d · %02d:%02d", DAYS[t.tm_wday], t.tm_mday, MON[t.tm_mon],
           (t.tm_year + 1900 + 543) % 100, t.tm_hour, t.tm_min);
  return String(buf);
}

// ======================================================================
// จอ
// ======================================================================
int updates = 0, sinceFull = 0;

// วันที่อย่างเดียว เช่น "จ. 14 ธ.ค. 69"
String thaiDate() {
  if (!timeReady()) return "ยังไม่ได้ตั้งเวลา";
  String s = thaiDateTime();
  int sp = s.lastIndexOf(' ');            // ตัดเวลา HH:MM ท้ายข้อความออก
  return sp > 0 ? s.substring(0, sp) : s;
}

void printFit(const String &s, int x, int y, int maxW, const uint8_t *big, const uint8_t *small) {
  u8g2Fonts.setFont(big);
  if (thaiWidth(s) > maxW) u8g2Fonts.setFont(small);
  u8g2Fonts.setCursor(x, y);
  printThai(s);
}

// บรรทัดชื่อ: ชื่อ (คำแรก) ตัวใหญ่ 24 + นามสกุล (ที่เหลือ) ตัว 16 ต่อท้ายบรรทัดเดียวกัน
// ถ้านามสกุลยาวจนล้นจอ → ไม่แสดงนามสกุล · ถ้าชื่ออย่างเดียวยังล้น → ย่อเป็นตัว 16
// ข้อความที่ไม่มีช่องว่าง (เช่น "ไม่พบบัตรในระบบ") แสดงตัวใหญ่ทั้งบรรทัดเหมือนเดิม
void printName(const String &s, int x, int y, int maxW) {
  String t = s; t.trim();
  int sp = t.indexOf(' ');
  if (sp < 0) { printFit(t, x, y, maxW, u8g2_font_etl24thai_t, u8g2_font_etl16thai_t); return; }
  String first = t.substring(0, sp), last = t.substring(sp + 1); last.trim();
  u8g2Fonts.setFont(u8g2_font_etl24thai_t);
  int fw = thaiWidth(first);
  if (fw > maxW) { printFit(first, x, y, maxW, u8g2_font_etl24thai_t, u8g2_font_etl16thai_t); return; }
  u8g2Fonts.setCursor(x, y);
  printThai(first);
  u8g2Fonts.setFont(u8g2_font_etl16thai_t);
  const int gap = 8;
  if (last.length() && fw + gap + thaiWidth(last) <= maxW) {
    u8g2Fonts.setCursor(x + fw + gap, y);
    printThai(last);
  }
}

// ระดับสัญญาณ WiFi: -1 = ไม่ได้ต่อ · 0–3 = จำนวนขีด
int wifiLevel() {
  if (WiFi.status() != WL_CONNECTED) return -1;
  int r = WiFi.RSSI();
  if (r >= -60) return 3;
  if (r >= -70) return 2;
  if (r >= -80) return 1;
  return 0;
}

// ไอคอน WiFi แบบรูปพัด (สีขาวบนแถบหัวสีดำ) · ขีดที่ไม่ติด = จุดประจาง · ไม่ได้ต่อ = จางหมด + x
void drawWifiIcon(int cx, int by, int level) {
  const float band[4][2] = {{0, 2.3}, {5, 7.3}, {9.6, 11.9}, {14.2, 16.5}};
  for (int py = by - 17; py <= by; py++) {
    for (int px = cx - 12; px <= cx + 12; px++) {
      int dx = px - cx, dy = by - py;
      if (abs(dx) > dy + 1) continue;                    // นอกพัด 90°
      float r = sqrtf(dx * dx + dy * dy);
      for (int b = 0; b < 4; b++) {
        if (r < band[b][0] || r > band[b][1]) continue;
        bool lit = level >= 0 && b <= level;
        if (lit || ((px + py) & 1) == 0) display.drawPixel(px, py, GxEPD_WHITE);
      }
    }
  }
  if (level < 0) {                                       // x มุมขวาล่างของไอคอน
    for (int k = 0; k < 6; k++) {
      display.drawPixel(cx + 7 + k, by - 6 + k, GxEPD_WHITE); display.drawPixel(cx + 8 + k, by - 6 + k, GxEPD_WHITE);
      display.drawPixel(cx + 12 - k, by - 6 + k, GxEPD_WHITE); display.drawPixel(cx + 13 - k, by - 6 + k, GxEPD_WHITE);
    }
  }
}

// หน้าจอมาตรฐาน: แถบหัว + บรรทัดใหญ่ + 2 บรรทัดเล็ก
// allowFull = true เฉพาะหน้ารอ: รีเฟรชเต็มจอ (กะพริบ ~2 วินาที) เพื่อล้างเงา จะไม่เกิดตอนแตะบัตร
void beginFrame(bool allowFull) {
  bool full = updates == 0 || (allowFull && sinceFull >= 30);
  if (full) { display.setFullWindow(); sinceFull = 0; }
  else { display.setPartialWindow(0, 0, display.width(), display.height()); sinceFull++; }
  updates++;
}

// แถบหัวสีดำ: ชื่อโรงเรียน + ไอคอน WiFi (เรียกภายใน firstPage/nextPage)
void drawHeader(int W, int wl) {
  display.fillScreen(GxEPD_WHITE);
  display.fillRect(0, 0, W, 24, GxEPD_BLACK);
  u8g2Fonts.setForegroundColor(GxEPD_WHITE);
  u8g2Fonts.setBackgroundColor(GxEPD_BLACK);
  printFit("โรงเรียนบาลีสาธิตศึกษา มจร วข.เชียงใหม่", 6, 18, W - 40, u8g2_font_etl16thai_t, u8g2_font_etl14thai_t);
  drawWifiIcon(W - 18, 20, wl);
  u8g2Fonts.setForegroundColor(GxEPD_BLACK);
  u8g2Fonts.setBackgroundColor(GxEPD_WHITE);
}

// หน้าจอมาตรฐาน: ชื่อตัวใหญ่ + บรรทัดเล็ก + บรรทัดล่าง (bigLast = บรรทัดล่างตัวใหญ่ 24 เท่าชื่อ)
void drawScreenEx(const String &big, const String &l2, const String &l3, bool allowFull, bool bigLast) {
  beginFrame(allowFull);
  const int W = display.width();
  const int wl = wifiLevel();
  display.firstPage();
  do {
    drawHeader(W, wl);
    if (bigLast) {
      printName(big, 6, 56, W - 12);
      printFit(l2, 6, 82, W - 12, u8g2_font_etl16thai_t, u8g2_font_etl14thai_t);
      printFit(l3, 6, 118, W - 12, u8g2_font_etl24thai_t, u8g2_font_etl16thai_t);
    } else {
      printName(big, 6, 62, W - 12);
      printFit(l2, 6, 92, W - 12, u8g2_font_etl16thai_t, u8g2_font_etl14thai_t);
      printFit(l3, 6, 118, W - 12, u8g2_font_etl16thai_t, u8g2_font_etl14thai_t);
    }
  } while (display.nextPage());
}

void drawScreen(const String &big, const String &l2, const String &l3) { drawScreenEx(big, l2, l3, false, false); }
void drawResult(const String &name, const String &group, const String &timeLine) { drawScreenEx(name, group, timeLine, false, true); }

int queueCount();

void drawIdle() {
  String net = WiFi.status() == WL_CONNECTED ? "ออนไลน์" : "ออฟไลน์";
  int q = queueCount();
  if (q > 0) net += " · รอส่ง " + String(q);
  xSemaphoreTake(stLock, portMAX_DELAY);
  if (serverError.length()) net = "ระบบขัดข้อง · " + serverError;
  xSemaphoreGive(stLock);
  String clock = "--:--";
  if (timeReady()) { time_t t = time(nullptr); struct tm tm; localtime_r(&t, &tm); char b[8]; snprintf(b, sizeof(b), "%02d:%02d", tm.tm_hour, tm.tm_min); clock = b; }

  // หน้ารอแบบ ข: นาฬิกาใหญ่ซ้าย · วันที่/สถานะขวา · "แตะบัตรเพื่อลงเวลา" ด้านล่าง
  beginFrame(true);
  const int W = display.width();
  const int wl = wifiLevel();
  display.firstPage();
  do {
    drawHeader(W, wl);
    u8g2Fonts.setFont(u8g2_font_logisoso42_tn);
    u8g2Fonts.setCursor(6, 76);
    u8g2Fonts.print(clock);
    int rx = max(6 + (int)u8g2Fonts.getUTF8Width(clock.c_str()) + 14, 128);
    printFit(thaiDate(), rx, 48, W - rx - 4, u8g2_font_etl16thai_t, u8g2_font_etl14thai_t);
    printFit(net, rx, 72, W - rx - 4, u8g2_font_etl16thai_t, u8g2_font_etl14thai_t);
    printFit("แตะบัตรเพื่อลงเวลา", 6, 116, W - 12, u8g2_font_etl24thai_t, u8g2_font_etl16thai_t);
  } while (display.nextPage());
}

// ======================================================================
// HTTP → Apps Script
// ======================================================================
// 2.5: ตรวจใบรับรอง HTTPS — script.google.com และ script.googleusercontent.com ใช้ใบรับรองจาก
// Google Trust Services · ใส่ราก 2 ใบ (GTS Root R1 = RSA · R4 = ECDSA · หมดอายุ 22 มิ.ย. 2579) กัน WiFi ปลอมดักรหัสเครื่อง
static const char GOOGLE_ROOTS[] PROGMEM =
"-----BEGIN CERTIFICATE-----\n"
"MIIFVzCCAz+gAwIBAgINAgPlk28xsBNJiGuiFzANBgkqhkiG9w0BAQwFADBHMQsw\n"
"CQYDVQQGEwJVUzEiMCAGA1UEChMZR29vZ2xlIFRydXN0IFNlcnZpY2VzIExMQzEU\n"
"MBIGA1UEAxMLR1RTIFJvb3QgUjEwHhcNMTYwNjIyMDAwMDAwWhcNMzYwNjIyMDAw\n"
"MDAwWjBHMQswCQYDVQQGEwJVUzEiMCAGA1UEChMZR29vZ2xlIFRydXN0IFNlcnZp\n"
"Y2VzIExMQzEUMBIGA1UEAxMLR1RTIFJvb3QgUjEwggIiMA0GCSqGSIb3DQEBAQUA\n"
"A4ICDwAwggIKAoICAQC2EQKLHuOhd5s73L+UPreVp0A8of2C+X0yBoJx9vaMf/vo\n"
"27xqLpeXo4xL+Sv2sfnOhB2x+cWX3u+58qPpvBKJXqeqUqv4IyfLpLGcY9vXmX7w\n"
"Cl7raKb0xlpHDU0QM+NOsROjyBhsS+z8CZDfnWQpJSMHobTSPS5g4M/SCYe7zUjw\n"
"TcLCeoiKu7rPWRnWr4+wB7CeMfGCwcDfLqZtbBkOtdh+JhpFAz2weaSUKK0Pfybl\n"
"qAj+lug8aJRT7oM6iCsVlgmy4HqMLnXWnOunVmSPlk9orj2XwoSPwLxAwAtcvfaH\n"
"szVsrBhQf4TgTM2S0yDpM7xSma8ytSmzJSq0SPly4cpk9+aCEI3oncKKiPo4Zor8\n"
"Y/kB+Xj9e1x3+naH+uzfsQ55lVe0vSbv1gHR6xYKu44LtcXFilWr06zqkUspzBmk\n"
"MiVOKvFlRNACzqrOSbTqn3yDsEB750Orp2yjj32JgfpMpf/VjsPOS+C12LOORc92\n"
"wO1AK/1TD7Cn1TsNsYqiA94xrcx36m97PtbfkSIS5r762DL8EGMUUXLeXdYWk70p\n"
"aDPvOmbsB4om3xPXV2V4J95eSRQAogB/mqghtqmxlbCluQ0WEdrHbEg8QOB+DVrN\n"
"VjzRlwW5y0vtOUucxD/SVRNuJLDWcfr0wbrM7Rv1/oFB2ACYPTrIrnqYNxgFlQID\n"
"AQABo0IwQDAOBgNVHQ8BAf8EBAMCAYYwDwYDVR0TAQH/BAUwAwEB/zAdBgNVHQ4E\n"
"FgQU5K8rJnEaK0gnhS9SZizv8IkTcT4wDQYJKoZIhvcNAQEMBQADggIBAJ+qQibb\n"
"C5u+/x6Wki4+omVKapi6Ist9wTrYggoGxval3sBOh2Z5ofmmWJyq+bXmYOfg6LEe\n"
"QkEzCzc9zolwFcq1JKjPa7XSQCGYzyI0zzvFIoTgxQ6KfF2I5DUkzps+GlQebtuy\n"
"h6f88/qBVRRiClmpIgUxPoLW7ttXNLwzldMXG+gnoot7TiYaelpkttGsN/H9oPM4\n"
"7HLwEXWdyzRSjeZ2axfG34arJ45JK3VmgRAhpuo+9K4l/3wV3s6MJT/KYnAK9y8J\n"
"ZgfIPxz88NtFMN9iiMG1D53Dn0reWVlHxYciNuaCp+0KueIHoI17eko8cdLiA6Ef\n"
"MgfdG+RCzgwARWGAtQsgWSl4vflVy2PFPEz0tv/bal8xa5meLMFrUKTX5hgUvYU/\n"
"Z6tGn6D/Qqc6f1zLXbBwHSs09dR2CQzreExZBfMzQsNhFRAbd03OIozUhfJFfbdT\n"
"6u9AWpQKXCBfTkBdYiJ23//OYb2MI3jSNwLgjt7RETeJ9r/tSQdirpLsQBqvFAnZ\n"
"0E6yove+7u7Y/9waLd64NnHi/Hm3lCXRSHNboTXns5lndcEZOitHTtNCjv0xyBZm\n"
"2tIMPNuzjsmhDYAPexZ3FL//2wmUspO8IFgV6dtxQ/PeEMMA3KgqlbbC1j+Qa3bb\n"
"bP6MvPJwNQzcmRk13NfIRmPVNnGuV/u3gm3c\n"
"-----END CERTIFICATE-----\n"
"-----BEGIN CERTIFICATE-----\n"
"MIICCTCCAY6gAwIBAgINAgPlwGjvYxqccpBQUjAKBggqhkjOPQQDAzBHMQswCQYD\n"
"VQQGEwJVUzEiMCAGA1UEChMZR29vZ2xlIFRydXN0IFNlcnZpY2VzIExMQzEUMBIG\n"
"A1UEAxMLR1RTIFJvb3QgUjQwHhcNMTYwNjIyMDAwMDAwWhcNMzYwNjIyMDAwMDAw\n"
"WjBHMQswCQYDVQQGEwJVUzEiMCAGA1UEChMZR29vZ2xlIFRydXN0IFNlcnZpY2Vz\n"
"IExMQzEUMBIGA1UEAxMLR1RTIFJvb3QgUjQwdjAQBgcqhkjOPQIBBgUrgQQAIgNi\n"
"AATzdHOnaItgrkO4NcWBMHtLSZ37wWHO5t5GvWvVYRg1rkDdc/eJkTBa6zzuhXyi\n"
"QHY7qca4R9gq55KRanPpsXI5nymfopjTX15YhmUPoYRlBtHci8nHc8iMai/lxKvR\n"
"HYqjQjBAMA4GA1UdDwEB/wQEAwIBhjAPBgNVHRMBAf8EBTADAQH/MB0GA1UdDgQW\n"
"BBSATNbrdP9JNqPV2Py1PsVq8JQdjDAKBggqhkjOPQQDAwNpADBmAjEA6ED/g94D\n"
"9J+uHXqnLrmvT/aDHQ4thQEd0dlq7A/Cr8deVl5c1RxYIigL9zC2L7F8AjEA8GE8\n"
"p/SgguMh1YQdc4acLa/KNJvxn7kjNuK8YAOdgLOaVsjh4rsUecrNIdSUtUlD\n"
"-----END CERTIFICATE-----\n";
uint32_t tlsFailCount = 0;                // ต่อ HTTPS ไม่ผ่าน (ใบรับรองไม่ตรง/เน็ตตัด) นับไว้ดูใน Serial
// เรียกจาก netTask เท่านั้น · ระหว่างรอชีตตอบ ถอดงานนี้ออกจาก watchdog ชั่วคราว
// (เดิมชีตตอบช้า + redirect 2 ทอด เกิน 60 วินาที → watchdog รีสตาร์ทเครื่อง)
bool httpGet(const String &url, String &body) {
  if (WiFi.status() != WL_CONNECTED) return false;
  bool watched = esp_task_wdt_status(NULL) == ESP_OK;
  if (watched) esp_task_wdt_delete(NULL);
  bool ok = false;
  {
    WiFiClientSecure client;
#if TLS_VERIFY
    client.setCACert(GOOGLE_ROOTS);                   // ตรวจว่าเป็นเซิร์ฟเวอร์ Google จริง
#else
    client.setInsecure();                             // ไม่ตรวจใบรับรอง (โหมดแก้ปัญหา)
#endif
    client.setHandshakeTimeout(12);                   // วินาที
    HTTPClient http;
    http.setFollowRedirects(HTTPC_STRICT_FOLLOW_REDIRECTS);   // Apps Script จะ redirect 1 ครั้ง
    http.setConnectTimeout(8000);
    http.setTimeout(12000);
    if (http.begin(client, url)) {
      int code = http.GET();
      ok = code == 200;
      if (ok) body = http.getString();
      else {
        Serial.printf("HTTP %d\n", code);
        if (code < 0) {                               // ต่อไม่ติด/จับมือ TLS ไม่ผ่าน
          tlsFailCount++;
          char err[100] = "";
          client.lastError(err, sizeof(err));
          if (err[0]) Serial.printf("TLS: %s (ครั้งที่ %u)\n", err, tlsFailCount);
        }
      }
      http.end();
    }
  }
  if (watched) { esp_task_wdt_add(NULL); esp_task_wdt_reset(); }
  return ok;
}

String baseUrl(const char *action) {
  return String(SCRIPT_URL) + "?action=" + action + "&key=" + DEVICE_KEY;
}

// แยกข้อความด้วย \t
std::vector<String> splitTab(const String &s) {
  std::vector<String> out;
  int from = 0;
  while (true) {
    int i = s.indexOf('\t', from);
    if (i < 0) { out.push_back(s.substring(from)); break; }
    out.push_back(s.substring(from, i));
    from = i + 1;
  }
  return out;
}

// ======================================================================
// รายชื่อในเครื่อง
// ======================================================================
int peopleCount = 0;

// "08:30" → 510 นาที (รูปแบบผิด = -1)
int hmToMin(const String &s) {
  int c = s.indexOf(':');
  if (c < 1) return -1;
  int h = s.substring(0, c).toInt(), m = s.substring(c + 1).toInt();
  if (h < 0 || h > 23 || m < 0 || m > 59) return -1;
  return h * 60 + m;
}

// บรรทัดหัวของรายชื่อ: PEOPLE \t จำนวน \t ตรงเวลา \t เลิกงาน \t เวลาตัด \t วันที่ (ชีตรุ่นเก่ามีแค่ 2 ช่องแรก)
void parsePeopleHeader(const String &head) {
  std::vector<String> h = splitTab(head);
  if (h.size() > 1) peopleCount = h[1].toInt();
  if (h.size() > 4) {
    int a = hmToMin(h[2]), b = hmToMin(h[3]), c = hmToMin(h[4]);
    if (a >= 0) onTimeMin = a;
    if (b >= 0) leaveMin = b;
    if (c >= 0) cutoffMin = c;
  }
  String d = h.size() > 5 ? h[5] : "";
  d.trim();
  xSemaphoreTake(stLock, portMAX_DELAY);
  peopleDate = d;
  xSemaphoreGive(stLock);
}

bool refreshPeople() {
  String body;
  if (!httpGet(baseUrl("people") + "&dev=" + DEVICE_NAME + "&fw=" + FW_VERSION, body)) return false;
  if (!body.startsWith("PEOPLE\t")) { Serial.println("people: " + body.substring(0, 60)); return false; }
  int nl = body.indexOf('\n');
  FS_LOCK();
  File f = LittleFS.open(PEOPLE_FILE, "w");
  if (!f) { FS_UNLOCK(); return false; }
  f.print(body);                          // เก็บทั้งบรรทัดหัว (เวลา) ไว้ด้วย เปิดเครื่องตอนเน็ตล่มก็ยังใช้ได้
  f.close();
  FS_UNLOCK();
  parsePeopleHeader(nl > 0 ? body.substring(0, nl) : body);
  return true;
}

// เปิดเครื่อง: อ่านบรรทัดหัวจากไฟล์รายชื่อเดิม (ใช้ได้แม้ยังไม่มีเน็ต)
void loadPeopleHeader() {
  FS_LOCK();
  File f = LittleFS.open(PEOPLE_FILE, "r");
  String head = f ? f.readStringUntil('\n') : "";
  if (f) f.close();
  FS_UNLOCK();
  if (head.startsWith("PEOPLE\t")) parsePeopleHeader(head);
}

// srvIn/srvOut = เวลาเข้า-ออกของวันนี้ตามชีต (ตอนโหลดรายชื่อครั้งล่าสุด)
// pOn/pLeave = เวลาตรงเวลา/เลิกงานของคนนี้วันนี้ (เวลางานรายวัน + เวลาเฉพาะคน) · ชีตรุ่นเก่าไม่มี = ว่าง
bool lookupPerson(const String &uid, String &name, String &group, String &srvIn, String &srvOut, String &pOn, String &pLeave) {
  bool found = false;
  FS_LOCK();
  File f = LittleFS.open(PEOPLE_FILE, "r");
  if (f) {
    while (f.available()) {
      String line = f.readStringUntil('\n');
      if (!line.startsWith(uid + "\t")) continue;
      line.trim();
      std::vector<String> c = splitTab(line);
      name = c.size() > 1 ? c[1] : "";
      group = c.size() > 2 ? c[2] : "";
      srvIn = c.size() > 4 ? c[4] : "";
      srvOut = c.size() > 5 ? c[5] : "";
      pOn = c.size() > 6 ? c[6] : "";
      pLeave = c.size() > 7 ? c[7] : "";
      found = true;
      break;
    }
    f.close();
  }
  FS_UNLOCK();
  return found;
}

// ======================================================================
// การแตะของวันนี้ในเครื่อง (/today.txt) — ใช้ตัดสินเข้างาน/ออกงานบนจอทันที
// ======================================================================
String todayIso() {
  if (!timeReady()) return "";
  time_t t = time(nullptr); struct tm tm; localtime_r(&t, &tm);
  char b[24]; snprintf(b, sizeof(b), "%04d-%02d-%02d", tm.tm_year + 1900, tm.tm_mon + 1, tm.tm_mday);
  return String(b);
}

void todayGet(const String &uid, String &in, String &out) {
  in = ""; out = "";
  String today = todayIso();
  FS_LOCK();
  File f = LittleFS.open(TODAY_FILE, "r");
  if (f) {
    String d = f.readStringUntil('\n'); d.trim();
    if (d == today) {
      while (f.available()) {
        String line = f.readStringUntil('\n'); line.trim();
        if (!line.startsWith(uid + "\t")) continue;
        std::vector<String> c = splitTab(line);
        in = c.size() > 1 ? c[1] : "";
        out = c.size() > 2 ? c[2] : "";
        break;
      }
    }
    f.close();
  }
  FS_UNLOCK();
}

void todaySet(const String &uid, const String &in, const String &out) {
  String today = todayIso();
  if (!today.length()) return;
  FS_LOCK();
  std::vector<String> lines;
  File f = LittleFS.open(TODAY_FILE, "r");
  if (f) {
    String d = f.readStringUntil('\n'); d.trim();
    if (d == today) {                     // วันใหม่ → เริ่มไฟล์ใหม่
      while (f.available()) {
        String l = f.readStringUntil('\n'); l.trim();
        if (l.length() > 3 && !l.startsWith(uid + "\t")) lines.push_back(l);
      }
    }
    f.close();
  }
  lines.push_back(uid + "\t" + in + "\t" + out);
  File w = LittleFS.open(TODAY_FILE, "w");
  if (w) { w.println(today); for (auto &l : lines) w.println(l); w.close(); }
  FS_UNLOCK();
}

// ======================================================================
// คิวการแตะ (กันข้อมูลหายตอนเน็ตล่ม)
// ======================================================================
int queueCount() {
  int n = 0;
  FS_LOCK();
  File f = LittleFS.open(QUEUE_FILE, "r");
  if (f) {
    while (f.available()) { if (f.readStringUntil('\n').length() > 3) n++; }
    f.close();
  }
  FS_UNLOCK();
  return n;
}

void queueAdd(const String &uid, time_t ts) {
  FS_LOCK();
  File f = LittleFS.open(QUEUE_FILE, "a");
  if (f) {
    if (ts > 0) f.printf("%s\t%ld\n", uid.c_str(), (long)ts);
    else f.printf("%s\t0\t%u\t%u\n", uid.c_str(), (unsigned)upSec(), (unsigned)bootId);
    f.close();
  }
  FS_UNLOCK();
}

// อ่านรายการแรกของไฟล์คิว (ยังไม่ลบ) — ใช้ทั้งคิวการแตะ และคิวเหตุการณ์
bool filePeek(const char *path, String &line) {
  bool got = false;
  FS_LOCK();
  File f = LittleFS.open(path, "r");
  if (f) {
    while (f.available()) {
      line = f.readStringUntil('\n');
      line.trim();
      if (line.length() > 3) { got = true; break; }
    }
    f.close();
  }
  FS_UNLOCK();
  return got;
}

// ลบรายการแรกของไฟล์คิว หลังส่งสำเร็จ (งานอื่นเพิ่มได้แค่ท้ายไฟล์ จึงลบหัวไฟล์ได้ปลอดภัยภายใต้ล็อก)
void filePop(const char *path) {
  FS_LOCK();
  std::vector<String> lines;
  File f = LittleFS.open(path, "r");
  if (f) {
    while (f.available()) { String l = f.readStringUntil('\n'); l.trim(); if (l.length() > 3) lines.push_back(l); }
    f.close();
  }
  File w = LittleFS.open(path, "w");
  if (w) { for (size_t i = 1; i < lines.size(); i++) w.println(lines[i]); w.close(); }
  FS_UNLOCK();
}
bool queuePeek(String &line) { return filePeek(QUEUE_FILE, line); }
void queuePop() { filePop(QUEUE_FILE); }

// ======================================================================
// สถานะเครื่อง → ชีต "สถานะเครื่อง"
// ======================================================================
const char *resetReasonText() {
  switch (esp_reset_reason()) {
    case ESP_RST_POWERON:  return "power-on";
    case ESP_RST_SW:       return "restart";
    case ESP_RST_PANIC:    return "crash";
    case ESP_RST_INT_WDT:
    case ESP_RST_TASK_WDT:
    case ESP_RST_WDT:      return "watchdog";
    case ESP_RST_BROWNOUT: return "brownout";
    case ESP_RST_EXT:      return "reset-button";
    default:               return "other";
  }
}

String urlEncode(const String &s) {
  String o; const char *hex = "0123456789ABCDEF";
  for (size_t i = 0; i < s.length(); i++) {
    uint8_t c = s[i];
    if (isalnum(c) || c == '-' || c == '_' || c == '.') o += (char)c;
    else { o += '%'; o += hex[c >> 4]; o += hex[c & 15]; }
  }
  return o;
}

uint32_t rttSum = 0, rttN = 0;            // เวลาตอบกลับเฉลี่ยของการแตะ (รีเซ็ตทุกครั้งที่ส่งสถานะ)

// (ไม่ใช้ struct ในพารามิเตอร์ — Arduino สร้าง prototype ไว้บนสุดก่อน struct จะถูกประกาศ)
bool sendEvent(const String &type, const String &uid, const String &detail, uint32_t ms, long ts) {
  String url = baseUrl("event") + "&dev=" + DEVICE_NAME + "&type=" + urlEncode(type) + "&uid=" + uid +
               "&detail=" + urlEncode(detail) + "&ms=" + String(ms) + "&ts=" + String(ts);
  String resp;
  return httpGet(url, resp) && !resp.startsWith("ERR");
}

bool sendStatus() {
  int rssi = WiFi.RSSI();
  String url = baseUrl("status") + "&dev=" + DEVICE_NAME + "&fw=" + FW_VERSION + "&rssi=" + String(rssi) +
               "&ip=" + WiFi.localIP().toString() + "&q=" + String(queueCount()) + "&up=" + String(millis() / 60000) +
               "&rr=" + resetReasonText() + "&ppl=" + String(peopleCount) + "&heap=" + String(ESP.getFreeHeap() / 1024) +
               "&ota=" + (strlen(OTA_PASS) ? "1" : "0") + "&ssid=" + urlEncode(WiFi.SSID()) +
               "&rtt=" + String(rttN ? rttSum / rttN : 0) + "&rf=" + String(readFailCount);
  rttSum = 0; rttN = 0; readFailCount = 0;
  String resp;
  bool ok = httpGet(url, resp);
  return ok;
}

// ======================================================================
// งานเบื้องหลัง (แกน 0): ส่งคิวขึ้นชีตทีละรายการ + โหลดรายชื่อใหม่ตามรอบ
// ======================================================================
void netTask(void *arg) {
  uint32_t lastPeople = millis();
  uint32_t lastStatus = 0;
  bool statusSent = false;
  int retries = 0;                                    // จำนวนครั้งที่ส่งรายการแรกในคิวไม่สำเร็จ
  esp_task_wdt_add(NULL);
  for (;;) {
    esp_task_wdt_reset();
    if (otaActive || WiFi.status() != WL_CONNECTED) { vTaskDelay(pdMS_TO_TICKS(1000)); continue; }

    if (!statusSent || millis() - lastStatus > STATUS_EVERY_MS) {
      sendStatus();                                   // ส่งไม่สำเร็จก็ไม่เป็นไร รอรอบหน้า
      statusSent = true;
      lastStatus = millis();
    }

    if (needPeople || millis() - lastPeople > PEOPLE_EVERY_MS) {
      if (refreshPeople()) needPeople = false;
      lastPeople = millis();
    }

    // ส่งเหตุการณ์ทีละ 1 รายการ (คิวการแตะสำคัญกว่า จึงส่งเหตุการณ์เฉพาะตอนคิวว่าง)
    if (queueCount() == 0) {
      String ev;
      if (filePeek(EVENT_FILE, ev)) {
        std::vector<String> e = splitTab(ev);
        while (e.size() < 5) e.push_back("");
        if (sendEvent(e[0], e[1], e[2], (uint32_t)e[3].toInt(), e[4].toInt())) filePop(EVENT_FILE);
        else vTaskDelay(pdMS_TO_TICKS(RETRY_MS));
        continue;
      }
    }

    String line;
    if (!queuePeek(line)) { vTaskDelay(pdMS_TO_TICKS(100)); continue; }

    std::vector<String> c = splitTab(line);
    String url = baseUrl("tap") + "&uid=" + c[0] + "&ts=" + (c.size() > 1 ? c[1] : "0") + "&dev=" + DEVICE_NAME;
    if (c.size() > 3 && strtoul(c[3].c_str(), nullptr, 10) == bootId) url += "&age=" + String(upSec() - (uint32_t)strtoul(c[2].c_str(), nullptr, 10));
    String resp;
    uint32_t t0 = millis();
    esp_task_wdt_reset();
    if (!httpGet(url, resp)) { retries++; vTaskDelay(pdMS_TO_TICKS(RETRY_MS)); continue; }   // เน็ตหลุด → เก็บไว้ ลองใหม่
    uint32_t ms = millis() - t0;
    resp.trim();
    rttSum += ms; rttN++;
    if (retries > 0) addEvent("ส่งไม่สำเร็จ", c[0], "ลองใหม่ " + String(retries) + " ครั้ง แล้วส่งได้", ms);
    else if (ms > SLOW_MS) addEvent("ตอบช้า", c[0], "", ms);
    retries = 0;

    bool isErr = resp.startsWith("ERR");
    xSemaphoreTake(stLock, portMAX_DELAY);
    serverError = isErr ? resp.substring(4) : "";
    if (c[0] == waitUid && !waitDone) { waitResp = resp; waitDone = true; }
    xSemaphoreGive(stLock);

    if (isErr) { vTaskDelay(pdMS_TO_TICKS(30000)); continue; }   // เช่น key ไม่ตรง — เก็บคิวไว้ก่อน
    queuePop();
    if (resp.startsWith("BOUND") || resp.startsWith("OK")) {
      // บัตรที่เครื่องยังไม่รู้จักแต่ชีตรู้จัก → โหลดรายชื่อใหม่ จะได้เร็วในครั้งหน้า
      String n, g, i, o, a, b;
      if (!lookupPerson(c[0], n, g, i, o, a, b)) needPeople = true;
    }
  }
}

// ======================================================================
// แตะบัตร
// ======================================================================
String uidToString(const MFRC522::Uid &u) {
  String s;
  for (byte i = 0; i < u.size; i++) { if (u.uidByte[i] < 0x10) s += "0"; s += String(u.uidByte[i], HEX); }
  s.toUpperCase();
  return s;
}

bool showingResult = false;
uint32_t resultAt = 0;

String hhmm(time_t ts) {
  if (ts <= 0) return "";
  struct tm t;
  localtime_r(&ts, &t);
  char b[8];
  snprintf(b, sizeof(b), "%02d:%02d", t.tm_hour, t.tm_min);
  return String(b);
}

// ตัดสินเข้างาน/ออกงานในเครื่องทันที (กติกาเดียวกับชีต · ชีตยืนยัน/แก้ทีหลัง)
// big = บรรทัดล่างตัวใหญ่ เช่น "เข้างาน 08:12 น." · note = สถานะ เช่น "ตรงเวลา" "สาย 12 นาที"
void decideTap(const String &uid, time_t ts, const String &srvIn, const String &srvOut, const String &pOn, const String &pLeave, String &big, String &note) {
  String now = hhmm(ts);
  int nowM = hmToMin(now);
  // เวลาของคนนี้วันนี้ (ถ้าชีตส่งมาและเป็นของวันนี้) ไม่งั้นใช้เวลารวมจากบรรทัดหัว
  int onM = onTimeMin, leaveM = leaveMin;
  String locIn, locOut;
  todayGet(uid, locIn, locOut);
  // ชีตเป็นหลัก (รวมที่ฝ่ายบุคคลแก้) ถ้าชีตยังไม่มี (เพิ่งแตะ ยังส่งไม่ถึง) ใช้ของเครื่อง
  xSemaphoreTake(stLock, portMAX_DELAY);
  bool srvToday = peopleDate.length() && peopleDate == todayIso();
  xSemaphoreGive(stLock);
  if (srvToday) { int a = hmToMin(pOn), b = hmToMin(pLeave); if (a >= 0) onM = a; if (b >= 0) leaveM = b; }
  String in = srvToday && srvIn.length() ? srvIn : locIn;
  String out = srvToday && srvOut.length() ? srvOut : locOut;
  int inM = hmToMin(in);

  if (!in.length() || inM < 0) {                                   // แตะแรกของวัน = เข้างาน
    big = "เข้างาน " + now + " น.";
    if (nowM <= onM) note = "ตรงเวลา";
    else if (nowM <= cutoffMin) note = "สาย " + String(nowM - onM) + " นาที";
    else note = "มาหลังเที่ยง";
    todaySet(uid, now, "");
  } else if (out.length()) {                                       // ออกงานไปแล้ว
    big = "ออกงาน " + out + " น.";
    note = "ลงเวลาออกไว้แล้ว";
  } else if (nowM < cutoffMin || nowM - inM < IN_GAP_MIN) {        // ยังไม่ถึงเวลาตัด = แตะซ้ำตอนเช้า
    big = "เข้างาน " + in + " น.";
    note = "ลงเวลาเข้าไว้แล้ว";
  } else {                                                         // แตะครั้งแรกหลังเวลาตัด = ออกงาน
    big = "ออกงาน " + now + " น.";
    note = nowM < leaveM ? "กลับก่อนเวลา" : "ตรงเวลา";
    todaySet(uid, in, now);
  }
}

bool waitingUnknown = false;              // กำลังรอชีตตอบเรื่องบัตรที่เครื่องไม่รู้จัก
uint32_t unknownAt = 0;

void handleTap(const String &uid) {
  String name, group, srvIn, srvOut, pOn, pLeave;
  bool known = lookupPerson(uid, name, group, srvIn, srvOut, pOn, pLeave);
  time_t ts = timeReady() ? time(nullptr) : 0;
  Serial.printf("แตะ %s %s\n", uid.c_str(), known ? name.c_str() : "(ไม่มีในเครื่อง)");

  if (known) {
    // บัตรที่รู้จัก: ปี๊บ + ขึ้นผลทันที แล้วให้ netTask ส่งขึ้นชีตเบื้องหลัง (ทุกครั้ง ชีตเก็บแตะซ้ำไว้ใน log)
    waitingUnknown = false;               // ถ้ากำลังรอบัตรก่อนหน้า ไม่ต้องแสดงผลนั้นทับแล้ว
    beepOk();
    queueAdd(uid, ts);
    if (ts > 0) {
      String big, note;
      decideTap(uid, ts, srvIn, srvOut, pOn, pLeave, big, note);
      String line2 = note;
      if (group.length()) line2 += " - " + group;
      drawResult(name, line2, big);
    } else {
      drawResult(name, group, "ลงเวลาแล้ว");                     // ยังไม่ได้ตั้งเวลา (ชีตใช้เวลาที่ได้รับแทน)
    }
  } else {
    // บัตรที่เครื่องไม่รู้จัก: ส่งไปถามชีต (อาจเป็นบัตรสำรองที่ให้ยืม · บัตรรอผูก · รายชื่อในเครื่องยังเก่า)
    beep(40);
    xSemaphoreTake(stLock, portMAX_DELAY);
    waitUid = uid;
    waitResp = "";
    waitDone = false;
    xSemaphoreGive(stLock);
    queueAdd(uid, ts);
    waitingUnknown = true;
    unknownAt = millis();
    drawScreen("กำลังตรวจสอบบัตร...", "UID " + uid, "รอสักครู่");
  }
  showingResult = true;
  resultAt = millis();
}

// เรียกจาก loop: คำตอบของบัตรที่เครื่องไม่รู้จักกลับมาแล้ว → ขึ้นจอตามคำตอบ · ไม่ตอบใน 15 วินาที → แจ้งว่าเก็บไว้ส่งทีหลัง
void checkUnknownResult() {
  if (!waitingUnknown) return;
  if (!waitDone) {
    if (millis() - unknownAt > WAIT_UNKNOWN_MS) {
      waitingUnknown = false;
      xSemaphoreTake(stLock, portMAX_DELAY);
      waitUid = "";
      xSemaphoreGive(stLock);
      beepUnknown();
      drawScreen("ยังตรวจสอบบัตรไม่ได้", "บันทึกการแตะไว้แล้ว จะส่งเมื่อเน็ตกลับมา", "ถ้าเป็นบัตรใหม่ แจ้งผู้ดูแลระบบ");
      showingResult = true;
      resultAt = millis();
    }
    return;
  }
  waitingUnknown = false;
  xSemaphoreTake(stLock, portMAX_DELAY);
  String resp = waitResp;
  waitDone = false;
  waitUid = "";
  xSemaphoreGive(stLock);

  std::vector<String> c = splitTab(resp);
  while (c.size() < 6) c.push_back("");
  String big, note;
  if (c[0] == "BOUND") {                 // BOUND name group
    beepOk();
    big = "ผูกบัตรสำเร็จ";
    note = c[2];
  } else if (c[0] == "OK") {             // OK name group สถานะ หมายเหตุ HH:MM
    beepOk();
    String t = c[5];
    if (t.length()) t += " น.";
    String n = c[4];
    if (n == "ปกติ") n = "ตรงเวลา";
    if (c[3] == "มา") { big = "เข้างาน " + t; note = n; }
    else if (c[3] == "กลับ") { big = "ออกงาน " + t; note = n; }
    else if (c[3] == "เข้าแล้ว") { big = "เข้างาน " + t; note = "ลงเวลาเข้าไว้แล้ว"; }
    else if (c[3] == "ออกแล้ว") { big = "ออกงาน " + t; note = "ลงเวลาออกไว้แล้ว"; }
    else { big = "ลงเวลา " + t; note = c[4]; }
    if (c[2].length()) note += " - " + c[2];
  } else if (c[0] == "DUP") {
    big = "ลงเวลาไว้แล้ว";
    note = c[2];
  } else {                               // UNKNOWN / ERR
    beepUnknown();
    String why = "แจ้งผู้ดูแลระบบเพื่อลงทะเบียนบัตร";
    if (c[0] == "UNKNOWN" && c[2].length()) why = c[2];
    String uidLine = "UID ";
    uidLine += c[0] == "UNKNOWN" ? c[1] : String("-");
    drawScreen("ไม่พบบัตรในระบบ", why, uidLine);
    showingResult = true;
    resultAt = millis();
    return;
  }
  drawResult(c[1], note, big);
  showingResult = true;
  resultAt = millis();
}

// ======================================================================
// อัปเดตเฟิร์มแวร์ผ่าน WiFi (OTA) — หน้าเว็บเล็กๆ บนเครื่อง
// ======================================================================
WebServer server(80);
bool mdnsStarted = false;
bool otaOk = false;
String otaErr;

bool otaAuth() {
  if (!strlen(OTA_PASS)) return false;
  if (!server.authenticate(OTA_USER, OTA_PASS)) { server.requestAuthentication(BASIC_AUTH, "NFC", "ต้องใช้รหัส"); return false; }
  return true;
}

// ไอคอนโหลดจากหน้าเว็บรายงานบน GitHub (มือถือที่เปิดหน้านี้ต่อเน็ตอยู่แล้ว) — ไม่กินที่ในเครื่อง
#define ICON_URL "https://balisathit.github.io/nfc-attendance/"
String pageHead(const String &title) {
  return "<!DOCTYPE html><html lang=th><meta charset=utf-8><meta name=viewport content='width=device-width,initial-scale=1'>"
         "<link rel=icon href=" ICON_URL "favicon.png><link rel=apple-touch-icon href=" ICON_URL "apple-touch-icon.png>"
         "<title>" + title + "</title><style>body{font-family:sans-serif;max-width:480px;margin:24px auto;padding:0 16px;color:#2b2430}"
         ".top{display:flex;align-items:center;gap:12px;margin-bottom:8px}.top img{width:56px;height:56px;border-radius:14px}"
         ".top b{font-size:18px}.top small{display:block;color:#777}"
         "h2{background:#DE5C8E;color:#fff;padding:8px 12px;border-radius:10px}td{padding:4px 8px}"
         ".btn{display:inline-block;background:#DE5C8E;color:#fff;border:0;border-radius:10px;padding:10px 18px;font-size:16px;text-decoration:none}"
         "input[type=file]{margin:12px 0;font-size:16px}</style>"
         "<div class=top><img src=" ICON_URL "icon-192.png alt=''><div><b>ระบบลงเวลาด้วยบัตร</b><small>โรงเรียนบาลีสาธิตศึกษา มจร วข.เชียงใหม่</small></div></div>"
         "<h2>" + title + "</h2>";
}

void handleRoot() {
  String h = pageHead("เครื่องลงเวลา " + String(DEVICE_NAME));
  h += "<table><tr><td>เวอร์ชัน</td><td>" FW_VERSION "</td></tr>";
  h += "<tr><td>WiFi</td><td>" + WiFi.SSID() + " · " + String(WiFi.RSSI()) + " dBm</td></tr>";
  h += "<tr><td>IP</td><td>" + WiFi.localIP().toString() + "</td></tr>";
  h += "<tr><td>รายชื่อในเครื่อง</td><td>" + String(peopleCount) + " คน</td></tr>";
  h += "<tr><td>รอส่ง</td><td>" + String(queueCount()) + " รายการ</td></tr>";
  h += "<tr><td>เปิดเครื่องมาแล้ว</td><td>" + String(millis() / 60000) + " นาที</td></tr></table><p>";
  h += strlen(OTA_PASS) ? "<a class=btn href=/update>อัปเดตเฟิร์มแวร์</a>" : "การอัปเดตผ่าน WiFi ปิดอยู่ (ยังไม่ได้ใส่ OTA_PASS ใน config.h)";
  server.send(200, "text/html; charset=utf-8", h);
}

void handleUpdatePage() {
  if (!otaAuth()) { if (!strlen(OTA_PASS)) server.send(403, "text/plain; charset=utf-8", "OTA ปิดอยู่"); return; }
  String h = pageHead("อัปเดตเฟิร์มแวร์");
  h += "<p>เวอร์ชันตอนนี้: <b>" FW_VERSION "</b></p>"
       "<p>เลือกไฟล์ <b>.bin</b> (Arduino IDE → Sketch → Export Compiled Binary → ใช้ไฟล์ nfc_attendance.ino.bin)</p>"
       "<form method=POST action=/update enctype=multipart/form-data onsubmit=\"b.disabled=true;b.value='กำลังอัปโหลด อย่าปิดหน้านี้...'\">"
       "<input type=file name=fw accept=.bin required><br><input id=b class=btn type=submit value='อัปโหลดและติดตั้ง'></form>"
       "<p style=color:#777>ระหว่างอัปเดต เครื่องจะหยุดรับบัตรประมาณ 1 นาที แล้วรีสตาร์ทเอง</p>";
  server.send(200, "text/html; charset=utf-8", h);
}

void handleUpdateUpload() {
  HTTPUpload &up = server.upload();
  if (up.status == UPLOAD_FILE_START) {
    otaOk = false; otaErr = "";
    if (!strlen(OTA_PASS) || !server.authenticate(OTA_USER, OTA_PASS)) { otaErr = "รหัสไม่ถูกต้อง"; return; }
    if (!up.filename.endsWith(".bin")) { otaErr = "ต้องเป็นไฟล์ .bin"; return; }
    otaActive = true;
    Serial.printf("OTA เริ่ม: %s\n", up.filename.c_str());
    drawScreen("กำลังอัปเดตเฟิร์มแวร์", "อย่าถอดปลั๊ก", "ประมาณ 1 นาที เครื่องจะรีสตาร์ทเอง");
    if (!Update.begin(UPDATE_SIZE_UNKNOWN)) otaErr = Update.errorString();
  } else if (up.status == UPLOAD_FILE_WRITE) {
    esp_task_wdt_reset();                    // อัปโหลดทั้งไฟล์ใช้เวลานาน กัน watchdog รีสตาร์ทกลางทาง
    if (otaErr.length() || !otaActive) return;
    if (Update.write(up.buf, up.currentSize) != up.currentSize) otaErr = Update.errorString();
  } else if (up.status == UPLOAD_FILE_END) {
    if (otaErr.length() || !otaActive) { if (otaActive) Update.abort(); return; }
    if (Update.end(true)) { otaOk = true; Serial.printf("OTA สำเร็จ %u bytes\n", up.totalSize); }
    else otaErr = Update.errorString();
  } else if (up.status == UPLOAD_FILE_ABORTED) {
    if (otaActive) Update.abort();
    otaErr = "การอัปโหลดถูกยกเลิก";
  }
}

void handleUpdateDone() {
  if (otaOk) {
    server.send(200, "text/html; charset=utf-8", pageHead("อัปเดตสำเร็จ") + "<p>เครื่องกำลังรีสตาร์ท รอประมาณ 20 วินาที แล้วเปิด <a href=/>หน้าแรก</a> เพื่อดูเวอร์ชันใหม่</p>");
    drawScreen("อัปเดตสำเร็จ", "กำลังรีสตาร์ท...", "");
    delay(1500);
    ESP.restart();
  }
  bool wasActive = otaActive;
  otaActive = false;
  String msg = otaErr.length() ? otaErr : "ไม่ได้รับไฟล์";
  Serial.println("OTA ล้มเหลว: " + msg);
  server.send(otaErr == "รหัสไม่ถูกต้อง" ? 401 : 500, "text/html; charset=utf-8",
              pageHead("อัปเดตไม่สำเร็จ") + "<p>" + msg + "</p><p>เฟิร์มแวร์เดิมยังใช้งานได้ตามปกติ</p><a class=btn href=/update>ลองใหม่</a>");
  if (wasActive) drawIdle();
}

void startWebServer() {
  server.on("/", HTTP_GET, handleRoot);
  server.on("/update", HTTP_GET, handleUpdatePage);
  server.on("/update", HTTP_POST, handleUpdateDone, handleUpdateUpload);
  server.onNotFound([]() { server.sendHeader("Location", "/"); server.send(302); });
  const char *hdrs[] = {"Authorization"};
  server.collectHeaders(hdrs, 1);
  server.begin();
}

void startMdnsIfReady() {
  if (mdnsStarted || WiFi.status() != WL_CONNECTED) return;
  String host = "nfc-" + String(DEVICE_NAME);
  if (MDNS.begin(host.c_str())) {
    MDNS.addService("http", "tcp", 80);
    mdnsStarted = true;
    Serial.printf("เปิดหน้าเครื่องได้ที่ http://%s.local หรือ http://%s\n", host.c_str(), WiFi.localIP().toString().c_str());
  }
}

// ======================================================================
// setup / loop
// ======================================================================
// ======================================================================
// สุขภาพ RC522 + watchdog
// ======================================================================
bool rcFault = false;                     // RC522 ไม่ตอบ (จอขึ้นข้อความเตือน)

bool rcAlive() {
  byte v = rfid.PCD_ReadRegister(MFRC522::VersionReg);
  return !(v == 0x00 || v == 0xFF);
}

// เรียกทุก 2 นาที: ชิปไม่ตอบ หรือเสาอากาศถูกปิด → เริ่ม RC522 ใหม่ แล้วบันทึกเหตุการณ์
void checkRc522() {
  byte v = rfid.PCD_ReadRegister(MFRC522::VersionReg);
  byte tx = rfid.PCD_ReadRegister(MFRC522::TxControlReg);
  bool chipOk = !(v == 0x00 || v == 0xFF);
  bool antOk = (tx & 0x03) == 0x03;
  if (chipOk && antOk) {
    if (rcFault) { rcFault = false; addEvent("RC522 กลับมาใช้ได้", "", "", 0); drawIdle(); }
    return;
  }
  rfid.PCD_Init();
  rfid.PCD_SetAntennaGain(RC_GAIN);
  bool okNow = rcAlive();
  char d[64];
  snprintf(d, sizeof(d), "%s (Version 0x%02X, Tx 0x%02X) → %s", chipOk ? "เสาอากาศปิด" : "ชิปไม่ตอบ", v, tx, okNow ? "ใช้ได้แล้ว" : "ยังไม่ได้");
  addEvent("RC522 เริ่มใหม่", "", d, 0);
  if (!okNow && !rcFault) {
    rcFault = true;
    beepError();
    drawScreen("เครื่องอ่านบัตรขัดข้อง", "กำลังลองเริ่มใหม่ทุก 2 นาที", "ถ้าไม่หาย เช็กสาย RC522 / แจ้งผู้ดูแล");
  } else if (okNow && rcFault) {
    rcFault = false;
    drawIdle();
  }
}

void setupWatchdog() {
#if ESP_IDF_VERSION_MAJOR >= 5
  esp_task_wdt_config_t cfg = { .timeout_ms = WDT_TIMEOUT_MS, .idle_core_mask = 0, .trigger_panic = true };
  if (esp_task_wdt_init(&cfg) == ESP_ERR_INVALID_STATE) esp_task_wdt_reconfigure(&cfg);
#else
  esp_task_wdt_init(WDT_TIMEOUT_MS / 1000, true);
#endif
  esp_task_wdt_add(NULL);                 // เฝ้า loop (งานบนแกน 1)
}

// เริ่มต่อ WiFi โดยสแกนทุกช่อง แล้วเลือกจุดกระจายสัญญาณ (Deco) ที่แรงที่สุด — ใช้ทุกครั้งที่ต่อใหม่
void beginWiFi() {
  WiFi.setScanMethod(WIFI_ALL_CHANNEL_SCAN);
  WiFi.setSortMethod(WIFI_CONNECT_AP_BY_SIGNAL);
  WiFi.begin(WIFI_SSID, WIFI_PASS);
}

void connectWiFi(uint32_t waitMs) {
  WiFi.mode(WIFI_STA);
  WiFi.setAutoReconnect(true);
  beginWiFi();
  uint32_t t0 = millis();
  while (WiFi.status() != WL_CONNECTED && millis() - t0 < waitMs) delay(250);
  Serial.println(WiFi.status() == WL_CONNECTED ? "WiFi OK " + WiFi.localIP().toString() : "WiFi ยังไม่ติด");
}

void setup() {
  fsLock = xSemaphoreCreateMutex();
  stLock = xSemaphoreCreateMutex();
  Serial.begin(115200);
  initUptime();
  delay(300);
  pinMode(BUZZER_PIN, OUTPUT);
  digitalWrite(BUZZER_PIN, LOW);
  pinMode(RC_SS, OUTPUT);
  digitalWrite(RC_SS, HIGH);

  SPI.begin(18, 19, 23);
  hspi.begin(14, -1, 13, EP_CS);          // SCK=P14, MISO ไม่ใช้, MOSI=P13
  display.epd2.selectSPI(hspi, SPISettings(4000000, MSBFIRST, SPI_MODE0));
  display.init(0, true, 2, false);        // 0 = ปิดข้อความดีบักของจอ
  display.setRotation(DISPLAY_FLIP ? 3 : 1);   // ดู DISPLAY_FLIP ใน config.h
  u8g2Fonts.begin(display);
  u8g2Fonts.setFontMode(1);

  drawScreen("กำลังเริ่มระบบ...", "เชื่อมต่อ WiFi", WIFI_SSID);

  if (!LittleFS.begin(true)) Serial.println("LittleFS ใช้ไม่ได้");
  loadPeopleHeader();                     // เวลาเข้างาน/เลิกงาน/เวลาตัด จากรายชื่อที่โหลดไว้ครั้งก่อน
  rfid.PCD_Init();
  rfid.PCD_SetAntennaGain(RC_GAIN);
  byte v = rfid.PCD_ReadRegister(MFRC522::VersionReg);
  bool rcOk = !(v == 0x00 || v == 0xFF);
  Serial.printf("RC522 0x%02X\n", v);

  connectWiFi(15000);
  configTzTime("ICT-7", "pool.ntp.org", "time.google.com");   // เวลาไทย UTC+7
  for (int i = 0; i < 20 && !timeReady(); i++) delay(250);

  if (WiFi.status() == WL_CONNECTED) refreshPeople();
  addEvent("เปิดเครื่อง", "", String("เฟิร์มแวร์ ") + FW_VERSION + " · สาเหตุ " + resetReasonText(), 0);
  startWebServer();
  startMdnsIfReady();
  Serial.printf("เฟิร์มแวร์ %s · OTA %s\n", FW_VERSION, strlen(OTA_PASS) ? "เปิด" : "ปิด (ไม่มี OTA_PASS)");

  setupWatchdog();
  // เริ่มงานส่งข้อมูลเบื้องหลังบนแกน 0 (loop ทำงานบนแกน 1)
  xTaskCreatePinnedToCore(netTask, "net", 16384, nullptr, 1, nullptr, 0);

  if (!rcOk) {
    // ไม่ค้างเครื่องแล้ว: เตือนบนจอ บันทึกเหตุการณ์ แล้วให้ checkRc522() ลองเริ่มใหม่ทุก 2 นาที
    rcFault = true;
    beepError();
    addEvent("RC522 เริ่มใหม่", "", "ไม่พบตอนเปิดเครื่อง", 0);
    drawScreen("ไม่พบเครื่องอ่านบัตร", "เช็กสาย RC522 (SDA MISO 3V3)", "จะลองเริ่มใหม่เองทุก 2 นาที");
    return;
  }
  beepOk();
  drawIdle();
}

String lastUid;
uint32_t lastTapMs = 0, lastClockMin = 99;
uint32_t lastRcCheck = 0, lastReadFail = 0;
bool wifiWasUp = true;
uint32_t wifiDownAt = 0;
uint32_t lastWifiCheck = 0, lastReconnect = 0, weakSince = 0, lastRoam = 0, lastNtp = 0;
const uint32_t WIFI_CHECK_MS    = 10000;            // เช็ก WiFi ทุก 10 วินาที
const uint32_t WIFI_RETRY_MS    = 30000;            // หลุดเกิน 30 วินาที → สั่งต่อใหม่ (ซ้ำทุก 30 วินาที)
const uint32_t WIFI_RESTART_MS  = 5UL * 60 * 1000;  // หลุดเกิน 5 นาที → รีสตาร์ทเครื่อง (คิวการแตะ/เหตุการณ์อยู่ในไฟล์ ไม่หาย)
const int      ROAM_RSSI        = -75;              // สัญญาณอ่อนกว่านี้ค้าง 10 นาที → ลองย้ายไป Deco ที่แรงกว่า
const uint32_t ROAM_AFTER_MS    = 10UL * 60 * 1000;
const uint32_t ROAM_GAP_MS      = 30UL * 60 * 1000; // ย้ายได้ไม่เกินครึ่งชั่วโมงครั้ง

void wifiWatch(uint32_t now) {
  if (now - lastWifiCheck < WIFI_CHECK_MS) return;
  lastWifiCheck = now;
  bool up = WiFi.status() == WL_CONNECTED;
  if (!up) {
    uint32_t down = now - wifiDownAt;
    if (down > WIFI_RESTART_MS) {
      addEvent("WiFi หลุดนาน รีสตาร์ท", "", "หลุดไป " + String(down / 1000) + " วินาที", 0);
      delay(200);
      ESP.restart();
    }
    if (down > WIFI_RETRY_MS && now - lastReconnect > WIFI_RETRY_MS) {
      lastReconnect = now;
      Serial.println("WiFi หลุด → ต่อใหม่");
      WiFi.disconnect();
      delay(100);
      beginWiFi();
    }
    return;
  }
  // ต่ออยู่ แต่สัญญาณอ่อนค้างนาน → ลองหา Deco ที่แรงกว่า (เฉพาะตอนไม่มีงานค้างส่ง)
  int rssi = WiFi.RSSI();
  if (rssi < ROAM_RSSI) { if (!weakSince) weakSince = now; } else weakSince = 0;
  if (weakSince && now - weakSince > ROAM_AFTER_MS && now - lastRoam > ROAM_GAP_MS && !showingResult && queueCount() == 0) {
    lastRoam = now; weakSince = 0;
    addEvent("WiFi ย้ายจุด", "", "สัญญาณอ่อน " + String(rssi) + " dBm นานเกิน 10 นาที → หา Deco ที่แรงกว่า", 0);
    WiFi.disconnect();
    delay(100);
    beginWiFi();
  }
  // ยังไม่ได้เวลาจาก NTP (เช่น เปิดเครื่องตอนเน็ตล่ม) → ขอใหม่ทุก 1 นาที
  if (!timeReady() && now - lastNtp > 60000) {
    lastNtp = now;
    configTzTime("ICT-7", "pool.ntp.org", "time.google.com");
  }
}

void loop() {
  esp_task_wdt_reset();
  uint32_t now = millis();
  upSec();                                  // จดเวลานับไว้ใน RTC เผื่อรีสตาร์ท
  server.handleClient();
  startMdnsIfReady();
  if (otaActive) return;                    // ระหว่างอัปเดต ไม่รับบัตร ไม่วาดจอ

  // WiFi หลุด/ต่อใหม่ → บันทึกเหตุการณ์ตอนต่อกลับมาได้
  bool up = WiFi.status() == WL_CONNECTED;
  if (wifiWasUp && !up) wifiDownAt = now;
  if (!wifiWasUp && up) addEvent("WiFi ต่อใหม่", "", "หลุดไป " + String((now - wifiDownAt) / 1000) + " วินาที · สัญญาณ " + String(WiFi.RSSI()) + " dBm", 0);
  wifiWasUp = up;
  wifiWatch(now);

  // เช็กสุขภาพ RC522 ทุก 2 นาที (ตอนไม่ได้แสดงผลการแตะ)
  if (now - lastRcCheck > RC_CHECK_MS && !showingResult) {
    lastRcCheck = now;
    checkRc522();
  }
  if (rcFault) { delay(20); return; }

  // แตะบัตร
  if (rfid.PICC_IsNewCardPresent()) {
    if (!rfid.PICC_ReadCardSerial()) {
      // RC522 มีสัญญาณหลอกเป็นครั้งคราว (ไม่มีบัตรก็เกิดได้ ~950 ครั้ง/วัน) → นับอย่างเดียว ส่งไปกับสถานะเครื่อง
      // (2.4: เลิกลง log ทีละบรรทัด — log เต็มเปล่าๆ · ดูยอดได้ที่แท็บสถานะเครื่อง คอลัมน์ "อ่านบัตรพลาด")
      readFailCount++;
      return;
    }
    String uid = uidToString(rfid.uid);
    rfid.PICC_HaltA();
    rfid.PCD_StopCrypto1();
    if (!(uid == lastUid && now - lastTapMs < SAME_CARD_MS)) {
      lastUid = uid;
      lastTapMs = now;
      handleTap(uid);
    }
    return;
  }

  // กลับหน้ารอ
  if (showingResult && !waitingUnknown && now - resultAt > RESULT_SHOW_MS) {
    showingResult = false;
    drawIdle();
    lastClockMin = 99;
  }

  // คำตอบของบัตรที่ไม่รู้จัก (ผูกบัตร / รายชื่อเก่า)
  checkUnknownResult();

  // อัปเดตนาฬิกาหน้ารอ ทุกนาที
  if (!showingResult && timeReady()) {
    time_t t = time(nullptr);
    struct tm tm;
    localtime_r(&t, &tm);
    if (tm.tm_min != (int)lastClockMin) {
      if (lastClockMin != 99) drawIdle();
      lastClockMin = tm.tm_min;
    }
  }
}
