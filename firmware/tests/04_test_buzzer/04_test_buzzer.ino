// ขั้นที่ 4: ทดสอบ Buzzer (Active, ทริกเกอร์ HIGH)
// ต่อสาย: I/O→P26  VCC→5V  GND→GND
// ผ่านเมื่อ: ได้ยินเสียง "ปี๊บ" สั้น 1 ครั้ง แล้วตามด้วย "ปี๊บ ปี๊บ" ทุก 3 วินาที

#define BUZZER_PIN 26

void beep(int ms) {
  digitalWrite(BUZZER_PIN, HIGH);
  delay(ms);
  digitalWrite(BUZZER_PIN, LOW);
}

void setup() {
  Serial.begin(115200);
  pinMode(BUZZER_PIN, OUTPUT);
  digitalWrite(BUZZER_PIN, LOW);
  delay(300);
  Serial.println("=== ทดสอบ Buzzer ===");
}

void loop() {
  Serial.println("ปี๊บ (สำเร็จ)");
  beep(80);                       // เสียงแบบ "แตะสำเร็จ"
  delay(1500);
  Serial.println("ปี๊บ ปี๊บ (ไม่รู้จักบัตร)");
  beep(80); delay(100); beep(80); // เสียงแบบ "บัตรไม่มีในระบบ"
  delay(3000);
}
