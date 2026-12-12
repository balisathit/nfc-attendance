// ขั้นที่ 2: ทดสอบ RC522 อ่านเลขบัตร (UID)
// ต่อสาย: SDA→P5  SCK→P18  MOSI→P23  MISO→P19  RST→P27  3.3V→3V3 (ห้าม 5V!)  GND→GND  (IRQ ไม่ต้องต่อ)
// ไลบรารี: "MFRC522" by GithubCommunity (miguelbalboa) เวอร์ชัน 1.4.x
// ผ่านเมื่อ: ตอนเปิดเครื่องขึ้น Firmware Version 0x91 หรือ 0x92 และแตะบัตรแล้วขึ้นเลข UID
//            ถ้าขึ้น 0x00 หรือ 0xFF = สายหลวม/ต่อผิด ให้เช็กสายอีกรอบ

#include <SPI.h>
#include <MFRC522.h>

#define RC_SS   5
#define RC_RST  27

MFRC522 rfid(RC_SS, RC_RST);

void setup() {
  Serial.begin(115200);
  delay(500);
  SPI.begin(18, 19, 23);          // SCK, MISO, MOSI
  rfid.PCD_Init();
  delay(50);
  Serial.println();
  Serial.println("=== ทดสอบ RC522 ===");
  rfid.PCD_DumpVersionToSerial();
  byte v = rfid.PCD_ReadRegister(MFRC522::VersionReg);
  if (v == 0x00 || v == 0xFF) {
    Serial.println("❌ ไม่เจอ RC522 — เช็กสาย SDA/SCK/MOSI/MISO และไฟ 3V3");
  } else {
    Serial.println("✅ เจอ RC522 แล้ว ลองแตะบัตร...");
  }
}

String uidToString(const MFRC522::Uid &u) {
  String s;
  for (byte i = 0; i < u.size; i++) {
    if (u.uidByte[i] < 0x10) s += "0";
    s += String(u.uidByte[i], HEX);
  }
  s.toUpperCase();
  return s;
}

void loop() {
  if (!rfid.PICC_IsNewCardPresent()) return;
  if (!rfid.PICC_ReadCardSerial()) return;

  MFRC522::PICC_Type t = rfid.PICC_GetType(rfid.uid.sak);
  Serial.printf("แตะบัตร  UID: %s   ชนิด: %s\n",
                uidToString(rfid.uid).c_str(), String(rfid.PICC_GetTypeName(t)).c_str());

  rfid.PICC_HaltA();
  rfid.PCD_StopCrypto1();
  delay(500);
}
