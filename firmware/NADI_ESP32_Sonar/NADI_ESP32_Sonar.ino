// NADI_ESP32_Sonar.ino - river node, LoRa uplink (no Wi-Fi on the node).
// Sends a signed text packet over a Ra-02 (SX1278, 433 MHz). The receiver
// (firmware/NADI_LoRa_Receiver) receives it and posts it to the NADI API.
//
// Libraries: "LoRa" by Sandeep Mistry, Adafruit BME280.
#include "secrets.h"            // LORA_HMAC_KEY (must match the receiver)
#include "soc/rtc_cntl_reg.h"   // RTC control register
#include "soc/soc.h"            // Hardware brownout register access
#include <Adafruit_BME280.h>
#include <LoRa.h>
#include <Preferences.h>
#include <SPI.h>
#include <Wire.h>
#include "mbedtls/md.h"

Adafruit_BME280 bme;
bool bmeOnline = false;
bool loraOnline = false;
Preferences prefs;

// =============================================================================
// 1. PIN DEFINITIONS
// =============================================================================
#define TRIG_PIN 25      // Sonar Trigger
#define ECHO_PIN 34      // Sonar Echo (Input Only via 1k/2k divider)
#define STATUS_LED_PIN 2 // Onboard Blue LED: blinks on every LoRa send

// Ra-02 on VSPI: SCK 18, MISO 19, MOSI 23 (ESP32 defaults)
#define LORA_NSS 5
#define LORA_RST 14
#define LORA_DIO0 26

// =============================================================================
// 2. CONFIGURATION
// =============================================================================
const char *SENSOR_NAME = "Sungai Kelantan Node A";
const unsigned long PING_INTERVAL_MS =
    5000; // one reading + one LoRa packet every 5 s (~0.2 s airtime at SF9)

// Radio: must match the receiver exactly.
const long LORA_FREQ_HZ = 433E6;
const int LORA_SF = 9;
const long LORA_BW_HZ = 125E3;
const int LORA_SYNC_WORD = 0x4E; // private network, ignores other LoRa traffic
// ponytail: 10 dBm is a conservative default. Check the MCMC SRD limit for
// 433.05-434.79 MHz before raising it (Ra-02 can do up to 18 dBm).
const int LORA_TX_DBM = 10;

const float SENSOR_HEIGHT_CM = 200.0;
// Sonar blind zone: echoes closer than this are unreliable. Water this close
// means peak flood, so it must raise sensor_fault, never read as "safe".
// Calibrate per module: JSN-SR04T ~25cm, HC-SR04 ~2cm.
const float BLIND_ZONE_CM = 25.0;
const float BASELINE_WATER_M =
    0.38; // Default safe river level when pointing into open air

const float WARNING_THRESHOLD_M = 1.00;
const float DANGER_THRESHOLD_M =
    1.60; // Easily triggered on stage when hand is close!
const float WARNING_CLEAR_M = 0.90;
const float DANGER_CLEAR_M = 1.50;

const float EWMA_ALPHA_LEVEL = 0.40; // Faster response for live hand gestures
const float EWMA_ALPHA_RATE = 0.25;

// =============================================================================
// 3. STATE VARIABLES
// =============================================================================
float smoothedWaterLevelMeters = 0.38;
float smoothedRiseRateCmHr = 0.0;
float previousSmoothedMeters = 0.38;
unsigned long lastPingTime = 0;

int dangerConsecutiveCount = 0;
int warningConsecutiveCount = 0;
String currentStatus = "safe";

uint32_t bootCount = 0; // persisted in flash, so packet counters never repeat
uint32_t packetSeq = 0;

// =============================================================================
// 4. SENSOR FUNCTIONS
// =============================================================================

float getAirTempC() { return bmeOnline ? bme.readTemperature() : 24.5; }

float getDistanceCM() {
  float samples[5];
  int validCount = 0;

  float tempC = getAirTempC();
  float cmPerUs = (331.3 + 0.606 * tempC) / 10000.0;

  for (int i = 0; i < 5; i++) {
    digitalWrite(TRIG_PIN, LOW);
    delayMicroseconds(2);
    digitalWrite(TRIG_PIN, HIGH);
    delayMicroseconds(10);
    digitalWrite(TRIG_PIN, LOW);

    long duration = pulseIn(ECHO_PIN, HIGH, 35000);
    if (duration > 0) {
      float cm = (duration * cmPerUs) / 2.0;
      if (cm >= BLIND_ZONE_CM && cm <= 400.0) {
        samples[validCount++] = cm;
      }
    }
    delay(20);
  }

  // FAIL-CLOSED: no valid echo (timeout, submerged, or water in blind zone).
  // Return NAN so the caller reports sensor_fault instead of a fake level.
  if (validCount == 0) {
    return NAN;
  }

  // Median Filter
  for (int i = 0; i < validCount - 1; i++) {
    for (int j = i + 1; j < validCount; j++) {
      if (samples[i] > samples[j]) {
        float t = samples[i];
        samples[i] = samples[j];
        samples[j] = t;
      }
    }
  }

  return samples[validCount / 2];
}

// =============================================================================
// 5. LORA UPLINK
// =============================================================================

bool startLoRa() {
  LoRa.setPins(LORA_NSS, LORA_RST, LORA_DIO0);
  if (!LoRa.begin(LORA_FREQ_HZ))
    return false;
  LoRa.setSpreadingFactor(LORA_SF);
  LoRa.setSignalBandwidth(LORA_BW_HZ);
  LoRa.setCodingRate4(5);
  LoRa.setSyncWord(LORA_SYNC_WORD);
  LoRa.setTxPower(LORA_TX_DBM);
  LoRa.enableCrc();
  return true;
}

// First 8 bytes of HMAC-SHA256(key, msg) as 16 hex chars. Same code in the receiver.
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

// Packet: name|boot|seq|status|level_m|rise_cm_hr|temp_c|hum_pct|press_hpa|mac
// Empty field = no reading (sensor_fault level, or BME280 offline). Never fake values.
void sendTelemetryLoRa(float waterLevelMeters, const String &statusStr,
                       float riseRateCmHr) {
  if (!loraOnline && !(loraOnline = startLoRa())) {
    Serial.println("[LoRa] Radio not responding - check Ra-02 wiring/3.3V");
    return;
  }

  String msg = String(SENSOR_NAME) + "|" + bootCount + "|" + (++packetSeq) +
               "|" + statusStr + "|";
  if (!isnan(waterLevelMeters))
    msg += String(waterLevelMeters, 3) + "|" + String(riseRateCmHr, 1);
  else
    msg += "|";
  msg += "|";
  if (bmeOnline)
    msg += String(bme.readTemperature(), 1) + "|" +
           String(bme.readHumidity(), 1) + "|" +
           String(bme.readPressure() / 100.0, 1);
  else
    msg += "||";
  msg += "|" + hmac16(msg);

  unsigned long t0 = millis();
  LoRa.beginPacket();
  LoRa.print(msg);
  bool ok = LoRa.endPacket(); // blocks until TX done
  Serial.printf("[LoRa TX] %s (%u bytes, %lu ms) %s\n", msg.c_str(),
                msg.length(), millis() - t0, ok ? "OK" : "FAILED");

  if (ok) {
    digitalWrite(STATUS_LED_PIN, HIGH);
    delay(80);
    digitalWrite(STATUS_LED_PIN, LOW);
  } else {
    loraOnline = false; // re-init the radio on the next send
  }
}

// =============================================================================
// 6. SETUP
// =============================================================================
void setup() {
  // CRITICAL: Disable brownout detector
  WRITE_PERI_REG(RTC_CNTL_BROWN_OUT_REG, 0);

  Serial.begin(115200);
  delay(500);
  Serial.println("\n=== NADI RIVER NODE (LoRa) ===");

  pinMode(STATUS_LED_PIN, OUTPUT);
  digitalWrite(STATUS_LED_PIN, HIGH);
  delay(200);
  digitalWrite(STATUS_LED_PIN, LOW);

  pinMode(TRIG_PIN, OUTPUT);
  pinMode(ECHO_PIN, INPUT);
  digitalWrite(TRIG_PIN, LOW);

  // Safe BME280 init with 25ms timeout so I2C never freezes setup
  Wire.begin(21, 22);
  Wire.setTimeOut(25);
  bmeOnline = bme.begin(0x76) || bme.begin(0x77);
  Serial.println(bmeOnline ? "[BME280] ONLINE"
                           : "[BME280] OFFLINE (no weather fields sent)");

  prefs.begin("nadi", false);
  bootCount = prefs.getUInt("boot", 0) + 1;
  prefs.putUInt("boot", bootCount);
  Serial.printf("[BOOT] #%u\n", bootCount);

  loraOnline = startLoRa();
  Serial.println(loraOnline ? "[LoRa] ONLINE 433 MHz SF9"
                            : "[LoRa] OFFLINE - will retry every send");
}

// =============================================================================
// 7. MAIN LOOP
// =============================================================================
void loop() {
  unsigned long currentMillis = millis();

  if (currentMillis - lastPingTime >= PING_INTERVAL_MS) {
    lastPingTime = currentMillis;

    float distanceCm = getDistanceCM();

    if (isnan(distanceCm)) {
      currentStatus = "sensor_fault";
      dangerConsecutiveCount = 0;
      warningConsecutiveCount = 0;
      Serial.println("[FAULT] No valid echo (timeout / blind zone) -> sensor_fault");
      sendTelemetryLoRa(NAN, currentStatus, 0.0);
      return;
    }

    // Map distance to water level (200cm height - distance)
    float rawWaterLevelCm = SENSOR_HEIGHT_CM - distanceCm;
    if (rawWaterLevelCm < 0)
      rawWaterLevelCm = 0.0;
    float rawWaterLevelMeters = rawWaterLevelCm / 100.0;

    // Smooth with EWMA
    smoothedWaterLevelMeters =
        (EWMA_ALPHA_LEVEL * rawWaterLevelMeters) +
        ((1.0 - EWMA_ALPHA_LEVEL) * smoothedWaterLevelMeters);

    float deltaMeters = smoothedWaterLevelMeters - previousSmoothedMeters;
    float instantRateCmHr =
        (deltaMeters * 100.0) * (3600.0 / (PING_INTERVAL_MS / 1000.0));
    smoothedRiseRateCmHr = (EWMA_ALPHA_RATE * instantRateCmHr) +
                           ((1.0 - EWMA_ALPHA_RATE) * smoothedRiseRateCmHr);
    previousSmoothedMeters = smoothedWaterLevelMeters;

    // State Machine for Stage Demo
    if (smoothedWaterLevelMeters >= DANGER_THRESHOLD_M) {
      dangerConsecutiveCount++;
      warningConsecutiveCount = 0;
      if (dangerConsecutiveCount >= 2)
        currentStatus = "danger";
    } else if (smoothedWaterLevelMeters >= WARNING_THRESHOLD_M) {
      warningConsecutiveCount++;
      dangerConsecutiveCount = 0;
      if (warningConsecutiveCount >= 2)
        currentStatus = "warning";
    } else if (smoothedWaterLevelMeters < WARNING_CLEAR_M) {
      currentStatus = "safe";
      warningConsecutiveCount = 0;
      dangerConsecutiveCount = 0;
    }

    Serial.printf("[NODE] Dist: %.1fcm -> Level: %.2fm [%s]\n", distanceCm,
                  smoothedWaterLevelMeters, currentStatus.c_str());

    sendTelemetryLoRa(smoothedWaterLevelMeters, currentStatus,
                      smoothedRiseRateCmHr);
  }
}
