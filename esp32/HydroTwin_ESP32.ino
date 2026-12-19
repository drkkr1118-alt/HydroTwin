/*
 * HydroTwin — Örnek ESP32 Topraksız Tarım Sensör Düğümü
 * Mod: Wi-Fi HTTP POST + USB Serial JSON (ikisi birden aktif)
 *
 * Gerekli Kütüphaneler (Arduino IDE > Library Manager):
 *   - DHT sensor library (Adafruit)
 *   - OneWire & DallasTemperature
 *   - BH1750 (claws)
 */

#include <WiFi.h>
#include <HTTPClient.h>
#include <DHT.h>
#include <OneWire.h>
#include <DallasTemperature.h>
#include <Wire.h>
#include <BH1750.h>

// ---- 1. Kendi Ağ Bilgilerinizi Girin ----
const char* WIFI_SSID  = "WIFI_ADINIZ";
const char* WIFI_PASS  = "WIFI_SIFRENIZ";
const char* SERVER_URL = "http://192.168.1.100:8080/api/sensor"; // baslat.bat ekranındaki IP adresi
const char* API_KEY    = ""; // Opsiyonel API anahtarı (boş bırakılabilir)
const unsigned long SEND_INTERVAL_MS = 5000UL;

// ---- 2. Sensör Pinleri (ESP32 DevKit v1) ----
#define DHT_PIN        4
#define DHT_TYPE       DHT22
#define DS18B20_PIN    15
#define PH_PIN         34   // ADC1 (giriş-only, güvenli)
#define EC_PIN         35   // ADC1 (3.3V çıkışlı EC/TDS modülü)
#define TRIG_PIN       5
#define ECHO_PIN       18   // HC-SR04 ECHO için gerilim bölücü (5V -> 3.3V) kullanın!
#define PUMP_RELAY_PIN 26

const float TANK_HEIGHT_CM = 40.0;

DHT dht(DHT_PIN, DHT_TYPE);
OneWire oneWire(DS18B20_PIN);
DallasTemperature waterSensor(&oneWire);
BH1750 lightMeter;

unsigned long lastSend = 0;

void setup() {
  Serial.begin(115200);
  dht.begin();
  waterSensor.begin();
  Wire.begin(21, 22);
  lightMeter.begin();

  pinMode(TRIG_PIN, OUTPUT);
  pinMode(ECHO_PIN, INPUT);
  pinMode(PUMP_RELAY_PIN, OUTPUT);
  digitalWrite(PUMP_RELAY_PIN, HIGH); // Pompa açık

  WiFi.begin(WIFI_SSID, WIFI_PASS);
  Serial.print("Wi-Fi baglaniyor");
  int tries = 0;
  while (WiFi.status() != WL_CONNECTED && tries < 30) {
    delay(400);
    Serial.print(".");
    tries++;
  }
  if (WiFi.status() == WL_CONNECTED) {
    Serial.println("\nBaglandi! ESP32 IP: " + WiFi.localIP().toString());
  } else {
    Serial.println("\nWi-Fi baglanamadi — USB Serial modu yine calisir.");
  }
}

void loop() {
  if (millis() - lastSend < SEND_INTERVAL_MS) return;
  lastSend = millis();

  // 1) Hava sıcaklık & nem (DHT22)
  float airTemp = dht.readTemperature();
  float humidity = dht.readHumidity();
  if (isnan(airTemp)) airTemp = 22.0;
  if (isnan(humidity)) humidity = 62.0;

  // 2) Su sıcaklığı (DS18B20)
  waterSensor.requestTemperatures();
  float waterTemp = waterSensor.getTempCByIndex(0);
  if (waterTemp < -50 || waterTemp > 60) waterTemp = 20.5;

  // 3) Analog pH (10 ölçüm ortalaması)
  long phSum = 0;
  for (int i = 0; i < 10; i++) { phSum += analogRead(PH_PIN); delay(5); }
  float phVolt = (phSum / 10.0) * (3.3 / 4095.0);
  // NOT: pH 4.0 ve pH 7.0 tampon sıvılarıyla kendi kalibrasyon değerinizi girin
  float ph = constrain(7.0 + ((2.50 - phVolt) / 0.18), 0.0, 14.0);

  // 4) Analog EC / TDS
  long ecSum = 0;
  for (int i = 0; i < 10; i++) { ecSum += analogRead(EC_PIN); delay(5); }
  float ecVolt = (ecSum / 10.0) * (3.3 / 4095.0);
  float ec = max(0.0f, ecVolt * 1.15f);

  // 5) Işık (BH1750 -> yaklaşık PPFD)
  float lux = lightMeter.readLightLevel();
  float ppfd = max(0.0f, lux * 0.015f);

  // 6) Tank Su Seviyesi (HC-SR04)
  digitalWrite(TRIG_PIN, LOW); delayMicroseconds(2);
  digitalWrite(TRIG_PIN, HIGH); delayMicroseconds(10);
  digitalWrite(TRIG_PIN, LOW);
  long dur = pulseIn(ECHO_PIN, HIGH, 25000);
  float distCm = (dur > 0) ? (dur * 0.0343 / 2.0) : 8.0;
  int waterLevel = constrain((int)(((TANK_HEIGHT_CM - distCm) / TANK_HEIGHT_CM) * 100.0), 0, 100);

  // 7) Opsiyonel / sabit alanlar (sensör eklediğinizde güncelleyin)
  int co2 = 680;
  float doVal = 7.8;
  float flowRate = 2.4;
  bool pumpOn = true;

  // JSON paketini oluştur
  String json = "{";
  json += "\"ph\":" + String(ph, 2) + ",";
  json += "\"ec\":" + String(ec, 2) + ",";
  json += "\"waterTemp\":" + String(waterTemp, 1) + ",";
  json += "\"airTemp\":" + String(airTemp, 1) + ",";
  json += "\"humidity\":" + String(humidity, 1) + ",";
  json += "\"ppfd\":" + String((int)ppfd) + ",";
  json += "\"co2\":" + String(co2) + ",";
  json += "\"do\":" + String(doVal, 1) + ",";
  json += "\"waterLevel\":" + String(waterLevel) + ",";
  json += "\"flowRate\":" + String(flowRate, 1) + ",";
  json += "\"pumpOn\":" + String(pumpOn ? "true" : "false") + ",";
  json += "\"source\":\"esp32-devkit\"";
  json += "}";

  // USB Web Serial aktarımı
  Serial.println(json);

  // Wi-Fi HTTP POST aktarımı
  if (WiFi.status() == WL_CONNECTED) {
    HTTPClient http;
    http.begin(SERVER_URL);
    http.addHeader("Content-Type", "application/json");
    if (strlen(API_KEY) > 0) {
      http.addHeader("X-API-Key", API_KEY);
    }
    int code = http.POST(json);
    Serial.printf("HTTP POST yanit: %d\n", code);
    http.end();
  }
}
