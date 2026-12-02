// NADI_SelfTest.ino - checks every part of the river node and says which one is faulty.
// Flash it to the node, open Serial Monitor at 115200 baud, point the sonar at a
// wall 30-200 cm away. Type 't' + Enter to run the tests again.
// After the tests it keeps printing sonar distance and any LoRa packet it hears,
// so you can wave a hand at the sonar or test the radio link with the receiver.
//
// Libraries: "LoRa" by Sandeep Mistry, Adafruit BME280. No secrets, no Wi-Fi.
#include <Adafruit_BME280.h>
#include <LoRa.h>
#include <SPI.h>
#include <Wire.h>

#define TRIG_PIN 25
#define ECHO_PIN 34
#define STATUS_LED_PIN 2
#define LORA_NSS 5
#define LORA_RST 14
#define LORA_DIO0 26

Adafruit_BME280 bme;
bool loraOk = false;
int fails = 0;

void result(const char *part, bool ok, const String &detail) {
  Serial.printf("  [%s] %-8s %s\n", ok ? "PASS" : "FAIL", part, detail.c_str());
  if (!ok)
    fails++;
}

long pingUs() {
  digitalWrite(TRIG_PIN, LOW);
  delayMicroseconds(2);
  digitalWrite(TRIG_PIN, HIGH);
  delayMicroseconds(10);
  digitalWrite(TRIG_PIN, LOW);
  return pulseIn(ECHO_PIN, HIGH, 35000);
}

// Why no echo: did ECHO ever go HIGH after a trigger, and for how long?
String echoProbe() {
  digitalWrite(TRIG_PIN, HIGH);
  delayMicroseconds(10);
  digitalWrite(TRIG_PIN, LOW);
  unsigned long t0 = micros();
  while (digitalRead(ECHO_PIN) == LOW)
    if (micros() - t0 > 100000)
      return "ECHO never went HIGH: HC-SR04 has no 5 V or GND, TRIG (D25) not reaching it, or ECHO wire / R1 open.";
  unsigned long t1 = micros();
  while (digitalRead(ECHO_PIN) == HIGH)
    if (micros() - t1 > 200000)
      return "ECHO stuck HIGH > 200 ms: faulty sensor or ECHO shorted to a supply.";
  unsigned long us = micros() - t1;
  return "ECHO went HIGH for " + String(us) + " us" +
         (us > 30000 ? ": sensor works but hears no target. Aim at a flat wall 30-200 cm away." : ".");
}

uint8_t loraReg(uint8_t reg) {
  SPI.beginTransaction(SPISettings(1000000, MSBFIRST, SPI_MODE0));
  digitalWrite(LORA_NSS, LOW);
  SPI.transfer(reg & 0x7F);
  uint8_t v = SPI.transfer(0);
  digitalWrite(LORA_NSS, HIGH);
  SPI.endTransaction();
  return v;
}

void testPower() {
  esp_reset_reason_t r = esp_reset_reason();
  // The brownout detector is left ON here (the node firmware turns it off),
  // so a sagging 5 V supply shows up as a BROWNOUT reset.
  bool brown = (r == ESP_RST_BROWNOUT);
  result("POWER", !brown,
         brown ? "Last reset was a BROWNOUT: 5 V sags under load. Check MT3608 output, "
                 "battery charge, C1 at VIN, loose rail jumpers."
               : "Last reset reason " + String((int)r) + " (1 = power-on, 3 = software, 4 = panic). No brownout.");
}

void testSonar() {
  pinMode(TRIG_PIN, OUTPUT);
  pinMode(ECHO_PIN, INPUT);
  digitalWrite(TRIG_PIN, LOW);
  delay(50);
  if (digitalRead(ECHO_PIN) == HIGH) {
    result("SONAR", false, "ECHO is HIGH while idle: R2 (2k to GND) missing, or ECHO shorted to a supply.");
    return;
  }
  float cm[10];
  int n = 0, timeouts = 0;
  for (int i = 0; i < 10; i++) {
    long us = pingUs();
    if (us > 0)
      cm[n++] = us * 0.0343 / 2.0;
    else
      timeouts++;
    delay(60);
  }
  if (n == 0) {
    result("SONAR", false, "No echo in 10 pings. " + echoProbe());
    return;
  }
  for (int i = 0; i < n - 1; i++) // sort
    for (int j = i + 1; j < n; j++)
      if (cm[i] > cm[j]) { float t = cm[i]; cm[i] = cm[j]; cm[j] = t; }
  float spread = cm[n - 1] - cm[0];
  String d = String(n) + "/10 echoes, median " + String(cm[n / 2], 1) + " cm, spread " +
             String(spread, 1) + " cm";
  if (timeouts > 2)
    result("SONAR", false, d + ". Too many timeouts: weak 5 V, bad ECHO divider, or soft target.");
  else if (spread > 3.0)
    result("SONAR", false, d + ". Noisy (> 3 cm on a still target): add/check C2 at the sensor, check 5 V ripple.");
  else
    result("SONAR", true, d + ". Measure the real distance with a ruler; it should match within 1-2 cm.");
}

void testBME() {
  Wire.begin(21, 22);
  Wire.setTimeOut(25);
  String found;
  for (uint8_t a = 1; a < 127; a++) {
    Wire.beginTransmission(a);
    if (Wire.endTransmission() == 0)
      found += "0x" + String(a, HEX) + " ";
  }
  if (!found.length()) {
    result("BME280", false, "Nothing on I2C. Check SDA -> D21, SCL -> D22, VIN -> 3V3, GND.");
    return;
  }
  uint8_t addr = 0;
  for (uint8_t a : {0x76, 0x77}) {
    Wire.beginTransmission(a);
    if (Wire.endTransmission() == 0) { addr = a; break; }
  }
  if (!addr) {
    result("BME280", false, "I2C devices at " + found + "but none at 0x76/0x77.");
    return;
  }
  Wire.beginTransmission(addr);
  Wire.write(0xD0); // chip ID register
  Wire.endTransmission();
  Wire.requestFrom(addr, (uint8_t)1);
  uint8_t id = Wire.available() ? Wire.read() : 0;
  if (id == 0x58) {
    result("BME280", false, "Chip at 0x" + String(addr, HEX) + " is a BMP280 (ID 0x58): temperature and "
                            "pressure only, NO humidity. The firmware needs a BME280 (ID 0x60).");
    return;
  }
  if (id != 0x60 || !bme.begin(addr)) {
    result("BME280", false, "Unknown chip ID 0x" + String(id, HEX) + " at 0x" + String(addr, HEX) + ".");
    return;
  }
  delay(100);
  float t = bme.readTemperature(), h = bme.readHumidity(), p = bme.readPressure() / 100.0;
  bool sane = t > 5 && t < 60 && h > 5 && h <= 100 && p > 850 && p < 1090;
  result("BME280", sane, String(t, 1) + " C, " + String(h, 0) + " %RH, " + String(p, 1) + " hPa" +
                             (sane ? "" : ". Values out of range: faulty sensor or bad 3.3 V."));
}

void testLoRa() {
  pinMode(LORA_NSS, OUTPUT);
  digitalWrite(LORA_NSS, HIGH);
  pinMode(LORA_RST, OUTPUT);
  digitalWrite(LORA_RST, LOW); // hard reset tests the RST wire too
  delay(10);
  digitalWrite(LORA_RST, HIGH);
  delay(10);
  SPI.begin();
  uint8_t ver = loraReg(0x42);
  if (ver != 0x12) {
    String why = ver == 0x00 ? "reads 0x00: MISO (D19) open, or Ra-02 has no 3.3 V."
               : ver == 0xFF ? "reads 0xFF: NSS (D5) or SCK (D18) wrong, or RST (D14) held low."
                             : "reads 0x" + String(ver, HEX) + ": bad SPI wiring or damaged chip.";
    result("LORA", false, "SX1278 version register " + why);
    loraOk = false;
    return;
  }
  LoRa.setPins(LORA_NSS, LORA_RST, LORA_DIO0);
  if (!LoRa.begin(433E6)) {
    result("LORA", false, "Chip answers (0x12) but LoRa.begin failed.");
    loraOk = false;
    return;
  }
  LoRa.setSpreadingFactor(9);
  LoRa.setSignalBandwidth(125E3);
  LoRa.setCodingRate4(5);
  LoRa.setSyncWord(0x4E);
  LoRa.setTxPower(10);
  LoRa.enableCrc();
  unsigned long t0 = millis();
  LoRa.beginPacket();
  LoRa.print("NADI-SELFTEST");
  bool sent = LoRa.endPacket();
  unsigned long ms = millis() - t0;
  loraOk = sent;
  result("LORA", sent && ms < 1000,
         "Chip ID 0x12, test packet " + String(sent ? "sent" : "NOT sent") + " in " + String(ms) +
             " ms. Antenna must be on before any send.");
}

void runTests() {
  fails = 0;
  Serial.println("\n===== NADI SELF-TEST =====");
  testPower();
  testSonar();
  testBME();
  testLoRa();
  Serial.printf("===== %s (%d failed) =====\n", fails ? "FAULTS FOUND" : "ALL PASS", fails);
  Serial.println("Live mode: sonar distance every second, LoRa packets as they arrive. 't' = retest.\n");
  if (loraOk)
    LoRa.receive();
}

void setup() {
  Serial.begin(115200);
  delay(800);
  pinMode(STATUS_LED_PIN, OUTPUT);
  for (int i = 0; i < 3; i++) { // LED test: 3 blinks at boot
    digitalWrite(STATUS_LED_PIN, HIGH);
    delay(150);
    digitalWrite(STATUS_LED_PIN, LOW);
    delay(150);
  }
  runTests();
}

unsigned long lastLive = 0;
void loop() {
  if (Serial.available() && Serial.read() == 't')
    runTests();

  if (loraOk) {
    int n = LoRa.parsePacket();
    if (n) {
      String pkt;
      while (LoRa.available())
        pkt += (char)LoRa.read();
      Serial.printf("[LoRa RX] %s  RSSI %d dBm  SNR %.1f dB\n", pkt.c_str(), LoRa.packetRssi(), LoRa.packetSnr());
    }
  }

  if (millis() - lastLive >= 1000) {
    lastLive = millis();
    long us = pingUs();
    if (us > 0)
      Serial.printf("[SONAR] %.1f cm\n", us * 0.0343 / 2.0);
    else
      Serial.println("[SONAR] no echo");
  }
}
