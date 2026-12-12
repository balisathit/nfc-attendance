// ขั้นที่ 1: ทดสอบ ESP32 ตัวเดียว (ยังไม่ต้องต่ออุปกรณ์อื่น)
// ผ่านเมื่อ: Serial Monitor (115200) ขึ้นข้อความทุก 1 วินาที และไฟ LED บนบอร์ดกะพริบ

#define LED_PIN 2   // LED สีน้ำเงินบนบอร์ด ESP32 ส่วนใหญ่อยู่ที่ GPIO2

String WiFi_mac() {
  uint64_t mac = ESP.getEfuseMac();
  char buf[18];
  snprintf(buf, sizeof(buf), "%02X:%02X:%02X:%02X:%02X:%02X",
           (uint8_t)(mac), (uint8_t)(mac >> 8), (uint8_t)(mac >> 16),
           (uint8_t)(mac >> 24), (uint8_t)(mac >> 32), (uint8_t)(mac >> 40));
  return String(buf);
}

void setup() {
  Serial.begin(115200);
  delay(500);
  pinMode(LED_PIN, OUTPUT);
  Serial.println();
  Serial.println("=== ทดสอบ ESP32 ===");
  Serial.printf("ชิป: %s  rev %d  · %d คอร์ · %d MHz\n",
                ESP.getChipModel(), ESP.getChipRevision(), ESP.getChipCores(), ESP.getCpuFreqMHz());
  Serial.printf("Flash: %d MB\n", ESP.getFlashChipSize() / (1024 * 1024));
  Serial.printf("MAC: %s\n", WiFi_mac().c_str());
}

void loop() {
  static uint32_t n = 0;
  digitalWrite(LED_PIN, HIGH);
  delay(200);
  digitalWrite(LED_PIN, LOW);
  delay(800);
  Serial.printf("ESP32 ทำงานปกติ · วินาทีที่ %lu\n", (unsigned long)++n);
}
