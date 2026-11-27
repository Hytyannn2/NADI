// NADI_LoRa_Receiver.ino - receives river-node packets over LoRa and posts them
// to the NADI API. Hardware: a second ESP32 + Ra-02, wired exactly like the node
// (NSS 5, RST 14, DIO0 26, SCK 18, MISO 19, MOSI 23, 3.3 V). Place it where there
// is internet (Wi-Fi router, phone hotspot or 4G router); the node itself has no Wi-Fi.
//
// Libraries: "LoRa" by Sandeep Mistry, ArduinoJson.
#include "secrets.h"
#include <ArduinoJson.h>
#include <HTTPClient.h>
#include <LoRa.h>
#include <SPI.h>
#include <WiFi.h>
#include <WiFiClientSecure.h>
#include <WiFiMulti.h>
#include "mbedtls/md.h"

#define STATUS_LED_PIN 2
#define LORA_NSS 5
#define LORA_RST 14
#define LORA_DIO0 26

// Must match the node exactly.
const long LORA_FREQ_HZ = 433E6;
const int LORA_SF = 9;
const long LORA_BW_HZ = 125E3;
const int LORA_SYNC_WORD = 0x4E;

WiFiMulti wifiMulti;
unsigned long lastWiFiAttempt = 0;

// ponytail: replay guard for a single node, kept in RAM, so it resets when the
// receiver reboots. Use a per-name map saved in Preferences once there are more nodes.
uint32_t lastBoot = 0, lastSeq = 0;

String hmac16(const String &msg) {
  uint8_t out[32];
  mbedtls_md_hmac(mbedtls_md_info_from_type(MBEDTLS_MD_SHA256),
                  (const uint8_t *)LORA_HMAC_KEY, strlen(LORA_HMAC_KEY),
                  (const uint8_t *)msg.c_str(), msg.length(), out);
  char hex[17];
  for (int i = 0; i < 8; i++)
    sprintf(hex + 2 * i, "%02x", out[i]);
  return String(hex);
}

bool sameMac(const String &a, const String &b) { // constant time
  if (a.length() != b.length())
    return false;
  uint8_t diff = 0;
  for (unsigned i = 0; i < a.length(); i++)
    diff |= a[i] ^ b[i];
  return diff == 0;
}

bool startLoRa() {
  LoRa.setPins(LORA_NSS, LORA_RST, LORA_DIO0);
  if (!LoRa.begin(LORA_FREQ_HZ))
    return false;
  LoRa.setSpreadingFactor(LORA_SF);
  LoRa.setSignalBandwidth(LORA_BW_HZ);
  LoRa.setCodingRate4(5);
  LoRa.setSyncWord(LORA_SYNC_WORD);
  LoRa.enableCrc();
  return true;
}

void postToNADI(const String f[], int rssi, float snr) {
  if (WiFi.status() != WL_CONNECTED) {
    Serial.println("[HTTP] Skipped - no internet on the receiver");
    return;
  }
  JsonDocument doc;
  doc["name"] = f[0];
  doc["status"] = f[3];
  if (f[4].length()) {
    doc["water_level"] = f[4].toFloat();
    doc["rise_rate_cm_hr"] = f[5].toFloat();
  }
  if (f[6].length()) doc["temperature_c"] = f[6].toFloat();
  if (f[7].length()) doc["humidity_pct"] = f[7].toFloat();
  if (f[8].length()) doc["pressure_hpa"] = f[8].toFloat();
  doc["rssi_dbm"] = rssi; // LoRa link quality node -> receiver

  String body;
  serializeJson(doc, body);

  WiFiClientSecure tls;
  tls.setInsecure(); // ponytail: no certificate check (as before); pin the API's root CA to stop MITM
  HTTPClient http;
  http.begin(tls, NADI_API_URL);
  http.addHeader("Content-Type", "application/json");
  http.addHeader("X-NODE-KEY", SENSOR_NODE_KEY);
  int code = http.POST(body);
  Serial.printf("[HTTP POST] %s -> %d %s\n", body.c_str(), code,
                code > 0 ? "" : http.errorToString(code).c_str());
  http.end();

  if (code >= 200 && code < 300) {
    digitalWrite(STATUS_LED_PIN, HIGH);
    delay(80);
    digitalWrite(STATUS_LED_PIN, LOW);
  }
}

void setup() {
  Serial.begin(115200);
  delay(500);
  Serial.println("\n=== NADI LoRa RECEIVER ===");
  pinMode(STATUS_LED_PIN, OUTPUT);

  while (!startLoRa()) {
    Serial.println("[LoRa] Radio not responding - check Ra-02 wiring/3.3V. Retrying...");
    delay(2000);
  }
  Serial.println("[LoRa] Listening on 433 MHz SF9");

  WiFi.mode(WIFI_STA);
  wifiMulti.addAP(WIFI_SSID, WIFI_PASSWORD);
  wifiMulti.addAP(BACKUP_WIFI_SSID, BACKUP_WIFI_PASSWORD);
  for (const auto &ap : EXTRA_HOTSPOTS)
    wifiMulti.addAP(ap[0], ap[1]);
}

void loop() {
  if (WiFi.status() != WL_CONNECTED && millis() - lastWiFiAttempt > 4000) {
    lastWiFiAttempt = millis();
    if (wifiMulti.run() == WL_CONNECTED)
      Serial.println("[Wi-Fi] CONNECTED: " + WiFi.localIP().toString());
  }

  if (!LoRa.parsePacket())
    return;
  String pkt;
  while (LoRa.available())
    pkt += (char)LoRa.read();
  int rssi = LoRa.packetRssi();
  float snr = LoRa.packetSnr();
  Serial.printf("[LoRa RX] %s  RSSI %d dBm  SNR %.1f dB\n", pkt.c_str(), rssi, snr);

  // name|boot|seq|status|level_m|rise_cm_hr|temp_c|hum_pct|press_hpa|mac
  String f[10];
  int count = 0, start = 0;
  for (int i = 0; i <= (int)pkt.length(); i++) {
    if (i == (int)pkt.length() || pkt[i] == '|') {
      if (count < 10)
        f[count] = pkt.substring(start, i);
      count++;
      start = i + 1;
    }
  }
  if (count != 10) {
    Serial.println("[REJECT] Not a NADI packet");
    return;
  }
  if (!sameMac(hmac16(pkt.substring(0, pkt.lastIndexOf('|'))), f[9])) {
    Serial.println("[REJECT] Bad signature (wrong LORA_HMAC_KEY or tampered)");
    return;
  }
  uint32_t boot = f[1].toInt(), seq = f[2].toInt();
  if (boot < lastBoot || (boot == lastBoot && seq <= lastSeq)) {
    Serial.println("[REJECT] Old or repeated packet (replay)");
    return;
  }
  lastBoot = boot;
  lastSeq = seq;

  postToNADI(f, rssi, snr);
}
