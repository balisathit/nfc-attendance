// คัดลอกไฟล์นี้เป็น config.h (โฟลเดอร์เดียวกัน) แล้วแก้ค่าด้านล่าง
// config.h ไม่ขึ้น Git (อยู่ใน .gitignore) เพราะมีรหัส WiFi และรหัสลับ

#pragma once

// ---- WiFi (ต้องเป็นคลื่น 2.4 GHz และ WPA2) ----
#define WIFI_SSID     "ชื่อWiFi"
#define WIFI_PASS     "รหัสWiFi"

// ---- Google Apps Script ----
// URL ที่ได้ตอน Deploy → Web app (ลงท้ายด้วย /exec)
#define SCRIPT_URL    "https://script.google.com/macros/s/XXXXXXXXXXXX/exec"
// ค่า DEVICE_KEY จากชีต "ตั้งค่า" (ต้องตรงกัน)
#define DEVICE_KEY    "ใส่DEVICE_KEYจากชีต"

// ---- เครื่องนี้ ----
#define DEVICE_NAME   "front-1"   // ชื่อเครื่อง (ภาษาอังกฤษ ไม่มีเว้นวรรค) ใช้แยกว่าแตะที่เครื่องไหน
#define EPD_MODEL     1           // เลขที่ผ่านในโค้ดทดสอบขั้นที่ 3 (1, 2 หรือ 3)
#define DISPLAY_FLIP  1           // 1 = ขาจอ/สายอยู่ด้านขวา (หมุนภาพ 180°) · 0 = ขาจออยู่ด้านซ้าย (แบบเดิม)

// ---- อัปเดตเฟิร์มแวร์ผ่าน WiFi (OTA) ----
// หน้า http://nfc-<DEVICE_NAME>.local/update · เว้นรหัสว่าง "" = ปิด OTA
#define OTA_USER      "ตั้งชื่อผู้ใช้"
#define OTA_PASS      "ตั้งรหัสอย่างน้อย8ตัว"

// (ไม่บังคับ) กำลังรับของเครื่องอ่าน RC522 · ค่าเริ่มต้น = สูงสุด (อ่านสติกเกอร์บนมือถือง่าย)
// ถ้าแท็บสถานะเครื่องขึ้น "อ่านบัตรพลาด" เยอะขึ้นมาก ลองลดเป็นบรรทัดนี้:
// #define RC_GAIN MFRC522::RxGain_43dB
