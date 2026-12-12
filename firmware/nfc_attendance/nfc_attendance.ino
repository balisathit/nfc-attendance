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
 *
 * ไลบรารี: MFRC522 (GithubCommunity 1.4.x) · GxEPD2 · U8g2_for_Adafruit_GFX
 * บอร์ด: ESP32 Dev Module (Partition: Default 4MB with spiffs — ใช้เป็น LittleFS)
 */

#include "config.h"
#ifndef DISPLAY_FLIP
  #define DISPLAY_FLIP 1          // config.h รุ่นเก่าที่ยังไม่มีค่านี้ → สายอยู่ด้านขวา
#endif
#include <WiFi.h>
#include <WiFiClientSecure.h>
#include <HTTPClient.h>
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

const uint32_t PEOPLE_EVERY_MS = 3UL * 60 * 1000;   // โหลดรายชื่อใหม่ทุก 3 นาที
const uint32_t RETRY_MS        = 5000;    // ส่งไม่สำเร็จ รอเท่านี้แล้วลองใหม่
const uint32_t WAIT_UNKNOWN_MS = 15000;   // บัตรที่ไม่มีในเครื่อง รอคำตอบจากชีตได้นานสุด

// ---------- ใช้ร่วมกันระหว่าง loop (แกน 1) กับ netTask (แกน 0) ----------
SemaphoreHandle_t fsLock;                 // กันสองงานเปิดไฟล์ LittleFS พร้อมกัน
SemaphoreHandle_t stLock;                 // กันอ่าน/เขียนตัวแปรข้อความด้านล่างพร้อมกัน
String waitUid, waitResp;                 // บัตรที่ loop กำลังรอคำตอบ และคำตอบที่ได้
volatile bool waitDone = false;
volatile bool needPeople = false;         // ขอให้ netTask โหลดรายชื่อใหม่
String serverError;                       // ข้อความ ERR จากเซิร์ฟเวอร์ (ว่าง = ปกติ)
#define FS_LOCK()   xSemaphoreTake(fsLock, portMAX_DELAY)
#define FS_UNLOCK() xSemaphoreGive(fsLock)
const uint32_t RESULT_SHOW_MS  = 4000;    // แสดงผลหลังแตะ แล้วกลับหน้ารอ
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

// หน้าจอมาตรฐาน: แถบหัว + บรรทัดใหญ่ + 2 บรรทัดเล็ก
// allowFull = true เฉพาะหน้ารอ: รีเฟรชเต็มจอ (กะพริบ ~2 วินาที) เพื่อล้างเงา จะไม่เกิดตอนแตะบัตร
void drawScreenEx(const String &big, const String &l2, const String &l3, bool allowFull) {
  bool full = updates == 0 || (allowFull && sinceFull >= 30);
  if (full) { display.setFullWindow(); sinceFull = 0; }
  else { display.setPartialWindow(0, 0, display.width(), display.height()); sinceFull++; }
  updates++;

  const int W = display.width();
  display.firstPage();
  do {
    display.fillScreen(GxEPD_WHITE);
    display.fillRect(0, 0, W, 24, GxEPD_BLACK);
    u8g2Fonts.setForegroundColor(GxEPD_WHITE);
    u8g2Fonts.setBackgroundColor(GxEPD_BLACK);
    printFit("โรงเรียนบาลีสาธิตศึกษา มจร วข.เชียงใหม่", 6, 18, W - 12, u8g2_font_etl16thai_t, u8g2_font_etl14thai_t);

    u8g2Fonts.setForegroundColor(GxEPD_BLACK);
    u8g2Fonts.setBackgroundColor(GxEPD_WHITE);
    printName(big, 6, 62, W - 12);
    printFit(l2, 6, 92, W - 12, u8g2_font_etl16thai_t, u8g2_font_etl14thai_t);
    printFit(l3, 6, 118, W - 12, u8g2_font_etl16thai_t, u8g2_font_etl14thai_t);
  } while (display.nextPage());
}

void drawScreen(const String &big, const String &l2, const String &l3) { drawScreenEx(big, l2, l3, false); }

int queueCount();

void drawIdle() {
  String net = WiFi.status() == WL_CONNECTED ? "ออนไลน์" : "ออฟไลน์";
  int q = queueCount();
  if (q > 0) net += " · รอส่ง " + String(q);
  xSemaphoreTake(stLock, portMAX_DELAY);
  if (serverError.length()) net = "ระบบขัดข้อง · " + serverError;
  xSemaphoreGive(stLock);
  drawScreenEx("แตะบัตรเพื่อลงเวลา", thaiDateTime(), net, true);
}

// ======================================================================
// HTTP → Apps Script
// ======================================================================
bool httpGet(const String &url, String &body) {
  if (WiFi.status() != WL_CONNECTED) return false;
  WiFiClientSecure client;
  client.setInsecure();                               // ไม่ตรวจใบรับรอง (เครื่องใช้ภายในโรงเรียน)
  HTTPClient http;
  http.setFollowRedirects(HTTPC_STRICT_FOLLOW_REDIRECTS);   // Apps Script จะ redirect 1 ครั้ง
  http.setTimeout(15000);
  if (!http.begin(client, url)) return false;
  int code = http.GET();
  bool ok = code == 200;
  if (ok) body = http.getString();
  else Serial.printf("HTTP %d\n", code);
  http.end();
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

bool refreshPeople() {
  String body;
  if (!httpGet(baseUrl("people"), body)) return false;
  if (!body.startsWith("PEOPLE\t")) { Serial.println("people: " + body.substring(0, 60)); return false; }
  int nl = body.indexOf('\n');
  FS_LOCK();
  File f = LittleFS.open(PEOPLE_FILE, "w");
  if (!f) { FS_UNLOCK(); return false; }
  if (nl > 0) f.print(body.substring(nl + 1));
  f.close();
  FS_UNLOCK();
  peopleCount = body.substring(7, nl > 0 ? nl : body.length()).toInt();
  Serial.printf("โหลดรายชื่อ %d คน\n", peopleCount);
  return true;
}

bool lookupPerson(const String &uid, String &name, String &group) {
  bool found = false;
  FS_LOCK();
  File f = LittleFS.open(PEOPLE_FILE, "r");
  if (f) {
    while (f.available()) {
      String line = f.readStringUntil('\n');
      if (!line.startsWith(uid + "\t")) continue;
      std::vector<String> c = splitTab(line);
      name = c.size() > 1 ? c[1] : "";
      group = c.size() > 2 ? c[2] : "";
      found = true;
      break;
    }
    f.close();
  }
  FS_UNLOCK();
  return found;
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
  if (f) { f.printf("%s\t%ld\n", uid.c_str(), (long)ts); f.close(); }
  FS_UNLOCK();
}

// อ่านรายการแรกของคิว (ยังไม่ลบ)
bool queuePeek(String &line) {
  bool got = false;
  FS_LOCK();
  File f = LittleFS.open(QUEUE_FILE, "r");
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

// ลบรายการแรกของคิว หลังส่งสำเร็จ (loop เพิ่มได้แค่ท้ายไฟล์ จึงลบหัวไฟล์ได้ปลอดภัยภายใต้ล็อก)
void queuePop() {
  FS_LOCK();
  std::vector<String> lines;
  File f = LittleFS.open(QUEUE_FILE, "r");
  if (f) {
    while (f.available()) { String l = f.readStringUntil('\n'); l.trim(); if (l.length() > 3) lines.push_back(l); }
    f.close();
  }
  File w = LittleFS.open(QUEUE_FILE, "w");
  if (w) { for (size_t i = 1; i < lines.size(); i++) w.println(lines[i]); w.close(); }
  FS_UNLOCK();
}

// ======================================================================
// งานเบื้องหลัง (แกน 0): ส่งคิวขึ้นชีตทีละรายการ + โหลดรายชื่อใหม่ตามรอบ
// ======================================================================
void netTask(void *arg) {
  uint32_t lastPeople = millis();
  for (;;) {
    if (WiFi.status() != WL_CONNECTED) { vTaskDelay(pdMS_TO_TICKS(1000)); continue; }

    if (needPeople || millis() - lastPeople > PEOPLE_EVERY_MS) {
      if (refreshPeople()) needPeople = false;
      lastPeople = millis();
    }

    String line;
    if (!queuePeek(line)) { vTaskDelay(pdMS_TO_TICKS(100)); continue; }

    std::vector<String> c = splitTab(line);
    String url = baseUrl("tap") + "&uid=" + c[0] + "&ts=" + (c.size() > 1 ? c[1] : "0") + "&dev=" + DEVICE_NAME;
    String resp;
    uint32_t t0 = millis();
    if (!httpGet(url, resp)) { vTaskDelay(pdMS_TO_TICKS(RETRY_MS)); continue; }   // เน็ตหลุด → เก็บไว้ ลองใหม่
    resp.trim();
    Serial.printf("ส่ง %s → %s (%lu ms)\n", c[0].c_str(), resp.substring(0, 40).c_str(), (unsigned long)(millis() - t0));

    bool isErr = resp.startsWith("ERR");
    xSemaphoreTake(stLock, portMAX_DELAY);
    serverError = isErr ? resp.substring(4) : "";
    if (c[0] == waitUid && !waitDone) { waitResp = resp; waitDone = true; }
    xSemaphoreGive(stLock);

    if (isErr) { vTaskDelay(pdMS_TO_TICKS(30000)); continue; }   // เช่น key ไม่ตรง — เก็บคิวไว้ก่อน
    queuePop();
    if (resp.startsWith("BOUND") || resp.startsWith("OK")) {
      // บัตรที่เครื่องยังไม่รู้จักแต่ชีตรู้จัก → โหลดรายชื่อใหม่ จะได้เร็วในครั้งหน้า
      String n, g;
      if (!lookupPerson(c[0], n, g)) needPeople = true;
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

void handleTap(const String &uid) {
  String name, group;
  bool known = lookupPerson(uid, name, group);
  time_t ts = timeReady() ? time(nullptr) : 0;
  Serial.printf("แตะ %s %s\n", uid.c_str(), known ? name.c_str() : "(ไม่มีในเครื่อง)");

  if (known) {
    // บัตรที่รู้จัก: ปี๊บ + ขึ้นผลทันที แล้วให้ netTask ส่งขึ้นชีตเบื้องหลัง
    beepOk();
    queueAdd(uid, ts);
    String t = hhmm(ts);
    drawScreen(name, group, t.length() ? "ลงเวลาแล้ว " + t + " น." : "ลงเวลาแล้ว");
  } else {
    // บัตรที่ไม่รู้จัก: แจ้งทันที แล้วส่งไปเช็กเบื้องหลัง (อาจเป็นบัตรรอผูก หรือรายชื่อในเครื่องยังเก่า)
    beepUnknown();
    xSemaphoreTake(stLock, portMAX_DELAY);
    waitUid = uid;
    waitResp = "";
    waitDone = false;
    xSemaphoreGive(stLock);
    queueAdd(uid, ts);
    drawScreen("ไม่พบบัตรในระบบ", "UID " + uid, "แจ้งฝ่ายวิชาการเพื่อลงทะเบียนบัตร");
  }
  showingResult = true;
  resultAt = millis();
}

// เรียกจาก loop: ถ้าคำตอบของบัตรที่ไม่รู้จักกลับมาแล้ว และเป็นการผูกบัตร → ขึ้นจอแจ้ง
void checkUnknownResult() {
  if (!waitDone) return;
  xSemaphoreTake(stLock, portMAX_DELAY);
  String resp = waitResp;
  waitDone = false;
  waitUid = "";
  xSemaphoreGive(stLock);

  std::vector<String> c = splitTab(resp);
  while (c.size() < 3) c.push_back("");
  if (c[0] == "BOUND") {                 // BOUND name group
    beepOk();
    drawScreen(c[1], "ผูกบัตรสำเร็จ", c[2]);
    showingResult = true;
    resultAt = millis();
  } else if (c[0] == "OK" || c[0] == "DUP") {   // ชีตรู้จักบัตรนี้ (รายชื่อในเครื่องเก่า) — ชีตบันทึกให้แล้ว
    beepOk();
    drawScreen(c[1], c[2], "ลงเวลาแล้ว (โหลดรายชื่อใหม่)");
    showingResult = true;
    resultAt = millis();
  }
  // UNKNOWN / ERR: จอขึ้น "ไม่พบบัตร" ไปแล้ว ไม่ต้องทำอะไรเพิ่ม
}

// ======================================================================
// setup / loop
// ======================================================================
void connectWiFi(uint32_t waitMs) {
  WiFi.mode(WIFI_STA);
  WiFi.setAutoReconnect(true);
  WiFi.begin(WIFI_SSID, WIFI_PASS);
  uint32_t t0 = millis();
  while (WiFi.status() != WL_CONNECTED && millis() - t0 < waitMs) delay(250);
  Serial.println(WiFi.status() == WL_CONNECTED ? "WiFi OK " + WiFi.localIP().toString() : "WiFi ยังไม่ติด");
}

void setup() {
  fsLock = xSemaphoreCreateMutex();
  stLock = xSemaphoreCreateMutex();
  Serial.begin(115200);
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
  rfid.PCD_Init();
  byte v = rfid.PCD_ReadRegister(MFRC522::VersionReg);
  bool rcOk = !(v == 0x00 || v == 0xFF);
  Serial.printf("RC522 0x%02X\n", v);

  connectWiFi(15000);
  configTzTime("ICT-7", "pool.ntp.org", "time.google.com");   // เวลาไทย UTC+7
  for (int i = 0; i < 20 && !timeReady(); i++) delay(250);

  if (WiFi.status() == WL_CONNECTED) refreshPeople();

  // เริ่มงานส่งข้อมูลเบื้องหลังบนแกน 0 (loop ทำงานบนแกน 1)
  xTaskCreatePinnedToCore(netTask, "net", 16384, nullptr, 1, nullptr, 0);

  if (!rcOk) {
    beepError();
    drawScreen("ไม่พบเครื่องอ่านบัตร", "เช็กสาย RC522 (SDA MISO 3V3)", "แล้วกดปุ่ม EN เพื่อเริ่มใหม่");
    while (true) delay(1000);
  }
  beepOk();
  drawIdle();
}

String lastUid;
uint32_t lastTapMs = 0, lastClockMin = 99;

void loop() {
  uint32_t now = millis();

  // แตะบัตร
  if (rfid.PICC_IsNewCardPresent() && rfid.PICC_ReadCardSerial()) {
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
  if (showingResult && now - resultAt > RESULT_SHOW_MS) {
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
