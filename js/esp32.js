/* ============================================================
   HydroTwin — ESP32 Bağlantı Yöneticisi & .ino Kod Oluşturucu
   Desteklenen: Yerel REST API, USB Web Serial, Pull/WS, Demo
   ============================================================ */
(function (HT) {
  "use strict";

  function toNum(val, fallback) {
    const n = Number(val);
    return Number.isFinite(n) ? n : fallback;
  }

  // Esnek JSON alan adı eşleştirici (ESP32 farklı isimlerle gönderse bile okur)
  function normalizePayload(raw, prev) {
    if (!raw || typeof raw !== "object") return null;
    const base = Object.assign({}, HT.DEFAULT_SENSORS, prev || {});
    const pick = (keys, fb) => {
      for (let i = 0; i < keys.length; i++) {
        if (raw[keys[i]] !== undefined && raw[keys[i]] !== null && raw[keys[i]] !== "") {
          return raw[keys[i]];
        }
      }
      return fb;
    };

    // TDS (ppm) verildiyse yaklaşık EC'ye çevir (1 mS/cm ≈ 500 ppm)
    let ecVal = pick(["ec", "EC", "conductivity"], null);
    if (ecVal === null && raw.tds !== undefined) {
      ecVal = toNum(raw.tds, 750) / 500;
    }
    if (ecVal === null) ecVal = base.ec;

    // Lux verildiyse yaklaşık PPFD (beyaz LED ≈ lux * 0.015)
    let ppfdVal = pick(["ppfd", "PPFD", "par"], null);
    if (ppfdVal === null && raw.lux !== undefined) {
      ppfdVal = toNum(raw.lux, 18000) * 0.015;
    }
    if (ppfdVal === null) ppfdVal = base.ppfd;

    const pumpRaw = pick(["pumpOn", "pump", "pompa"], base.pumpOn);
    const pumpOn = typeof pumpRaw === "string"
      ? (pumpRaw === "1" || pumpRaw.toLowerCase() === "true" || pumpRaw.toLowerCase() === "on")
      : Boolean(pumpRaw);

    const clamp = HT.Model.clamp;
    return {
      ph: Number(clamp(toNum(pick(["ph", "pH"], base.ph), base.ph), 0, 14).toFixed(2)),
      ec: Number(clamp(toNum(ecVal, base.ec), 0, 10).toFixed(2)),
      waterTemp: Number(clamp(toNum(pick(["waterTemp", "water_temp", "suSicaklik", "su_temp", "ds18b20"], base.waterTemp), base.waterTemp), 0, 50).toFixed(1)),
      airTemp: Number(clamp(toNum(pick(["airTemp", "air_temp", "temp", "sicaklik"], base.airTemp), base.airTemp), 0, 55).toFixed(1)),
      humidity: Number(clamp(toNum(pick(["humidity", "hum", "nem"], base.humidity), base.humidity), 0, 100).toFixed(1)),
      ppfd: Math.round(clamp(toNum(ppfdVal, base.ppfd), 0, 2000)),
      lightHours: Number(clamp(toNum(pick(["lightHours", "light_hours", "fotoperiyot"], base.lightHours), base.lightHours), 0, 24).toFixed(1)),
      co2: Math.round(clamp(toNum(pick(["co2", "CO2", "eco2"], base.co2), base.co2), 250, 5000)),
      do: Number(clamp(toNum(pick(["do", "DO", "oxygen", "oksijen"], base.do), base.do), 0, 20).toFixed(1)),
      waterLevel: Math.round(clamp(toNum(pick(["waterLevel", "water_level", "level", "seviye"], base.waterLevel), base.waterLevel), 0, 100)),
      flowRate: Number(clamp(toNum(pick(["flowRate", "flow_rate", "flow", "akis"], base.flowRate), base.flowRate), 0, 20).toFixed(2)),
      pumpOn,
      timestamp: Date.now(),
      source: String(raw.source || "esp32")
    };
  }

  function Esp32Manager(callbacks) {
    this.cb = callbacks || {};
    this.mode = "demo"; // demo | server | serial | pull | paused
    this.timer = null;
    this.ws = null;
    this.serialPort = null;
    this.serialReader = null;
    this.serialKeepReading = false;
    this.packets = 0;
    this.errors = 0;
    this.lastSource = "demo";
  }

  Esp32Manager.prototype.stopAll = function () {
    if (this.timer) { clearInterval(this.timer); this.timer = null; }
    if (this.ws) { try { this.ws.close(); } catch (_) {} this.ws = null; }
    this.disconnectSerial();
  };

  Esp32Manager.prototype.emitStatus = function (status, title, desc) {
    if (this.cb.onStatus) this.cb.onStatus({ status, title, desc, mode: this.mode, packets: this.packets, errors: this.errors, lastSource: this.lastSource });
  };

  Esp32Manager.prototype.emitLog = function (text, isErr) {
    if (this.cb.onLog) this.cb.onLog(text, Boolean(isErr));
  };

  Esp32Manager.prototype.ingest = function (rawObj, sourceName) {
    const prev = this.cb.getCurrent ? this.cb.getCurrent() : HT.DEFAULT_SENSORS;
    const normalized = normalizePayload(Object.assign({}, rawObj, { source: sourceName }), prev);
    if (!normalized) {
      this.errors++;
      this.emitLog("Geçersiz JSON paketi alındı.", true);
      return null;
    }
    this.packets++;
    this.lastSource = sourceName;
    if (this.cb.onData) this.cb.onData(normalized);
    this.emitLog(`[${sourceName}] ${JSON.stringify(rawObj)}`, false);
    return normalized;
  };

  // 1. Demo sensör simülasyonu
  Esp32Manager.prototype.startDemo = function () {
    this.stopAll();
    this.mode = "demo";
    const self = this;
    const drift = (v, amp, min, max, dec) => {
      const next = HT.Model.clamp(v + (Math.random() - 0.5) * amp, min, max);
      return Number(next.toFixed(dec));
    };

    const tick = () => {
      const cur = self.cb.getCurrent ? self.cb.getCurrent() : HT.DEFAULT_SENSORS;
      // Hafif gerçekçi dalgalanma
      const next = {
        ph: drift(cur.ph, 0.06, 5.55, 6.22, 2),
        ec: drift(cur.ec, 0.05, 1.38, 1.85, 2),
        waterTemp: drift(cur.waterTemp, 0.25, 19.0, 21.8, 1),
        airTemp: drift(cur.airTemp, 0.35, 21.0, 24.4, 1),
        humidity: drift(cur.humidity, 1.6, 56, 70, 0),
        ppfd: Math.round(drift(cur.ppfd, 14, 245, 340, 0)),
        lightHours: cur.lightHours,
        co2: Math.round(drift(cur.co2, 26, 580, 820, 0)),
        do: drift(cur.do, 0.16, 7.1, 8.6, 1),
        waterLevel: Math.round(drift(cur.waterLevel, 0.6, 70, 90, 0)),
        flowRate: drift(cur.flowRate, 0.12, 2.1, 2.8, 2),
        pumpOn: true
      };
      self.ingest(next, "demo");
      self.emitStatus("demo", "Demo Sensör Akışı Aktif", "Gerçekçi örnek veriler her 2.5 sn'de güncelleniyor. ESP32 bağladığınızda otomatik geçiş yapabilirsiniz.");
    };

    tick();
    this.timer = setInterval(tick, 2500);
  };

  Esp32Manager.prototype.pause = function () {
    this.stopAll();
    this.mode = "paused";
    this.emitStatus("paused", "Veri Akışı Duraklatıldı", "Demo veya ESP32 bağlantısını dilediğiniz zaman yeniden başlatabilirsiniz.");
  };

  // 2. Yerel PowerShell REST API Sunucusunu Poll Et
  Esp32Manager.prototype.connectServer = function (baseUrl, intervalMs, apiKey) {
    this.stopAll();
    this.mode = "server";
    const cleanUrl = baseUrl.replace(/\/+$/, "");
    const headers = apiKey ? { "X-API-Key": apiKey } : {};
    const self = this;

    const poll = async () => {
      try {
        const res = await fetch(`${cleanUrl}/api/latest`, { headers, cache: "no-store" });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const json = await res.json();
        const payload = json.data || json;
        if (payload && Object.keys(payload).length > 0 && payload.ph !== undefined) {
          self.ingest(payload, payload.source || "esp32-wifi");
          self.emitStatus("connected", "Yerel API Sunucusuna Bağlı", `${cleanUrl}/api/latest aktif olarak okunuyor.`);
        } else {
          self.emitStatus("demo", "Sunucu Açık — ESP32 Verisi Bekleniyor", `${cleanUrl}/api/sensor adresine henüz veri gelmedi.`);
        }
      } catch (err) {
        self.errors++;
        self.emitLog(`Sunucu hatası: ${err.message}`, true);
        self.emitStatus("error", "API Sunucusuna Ulaşılamadı", `baslat.bat dosyasının çalıştığından ve adresin (${cleanUrl}) doğru olduğundan emin olun.`);
      }
    };

    poll();
    this.timer = setInterval(poll, Math.max(500, Number(intervalMs) || 2000));
  };

  Esp32Manager.prototype.testServerOnce = async function (baseUrl, apiKey) {
    const cleanUrl = baseUrl.replace(/\/+$/, "");
    const headers = apiKey ? { "X-API-Key": apiKey } : {};
    const res = await fetch(`${cleanUrl}/api/latest`, { headers, cache: "no-store" });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    this.emitLog(`[test] ${JSON.stringify(data)}`, false);
    return data;
  };

  // 3. Doğrudan ESP32 IP HTTP Pull veya WebSocket
  Esp32Manager.prototype.connectPull = function (url) {
    this.stopAll();
    this.mode = "pull";
    const self = this;

    if (url.startsWith("ws://") || url.startsWith("wss://")) {
      try {
        this.ws = new WebSocket(url);
        this.ws.onopen = () => {
          self.emitStatus("connected", "WebSocket Bağlandı", `${url} üzerinden canlı veri dinleniyor.`);
          self.emitLog(`[ws] Bağlantı açıldı: ${url}`, false);
        };
        this.ws.onmessage = (evt) => {
          try {
            const obj = JSON.parse(evt.data);
            self.ingest(obj, "esp32-ws");
          } catch (_) {
            self.emitLog(`[ws-ham] ${evt.data}`, true);
          }
        };
        this.ws.onerror = () => {
          self.errors++;
          self.emitStatus("error", "WebSocket Bağlantı Hatası", `${url} erişilemiyor.`);
        };
        this.ws.onclose = () => {
          if (self.mode === "pull") self.emitStatus("paused", "WebSocket Kapandı", "Bağlantı sonlandırıldı.");
        };
      } catch (e) {
        self.errors++;
        self.emitStatus("error", "WebSocket Başlatılamadı", e.message);
      }
      return;
    }

    // HTTP Pull
    const pull = async () => {
      try {
        const res = await fetch(url, { cache: "no-store" });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = await res.json();
        self.ingest(data, "esp32-ip");
        self.emitStatus("connected", "ESP32 IP Bağlantısı Aktif", `${url} adresinden veri çekiliyor.`);
      } catch (err) {
        self.errors++;
        self.emitLog(`ESP32 Pull hatası: ${err.message} (CORS başlığı gerekebilir)`, true);
        self.emitStatus("error", "ESP32 IP'ye Ulaşılamadı", `${err.message} — ESP32'de Access-Control-Allow-Origin: * ekli olduğundan emin olun.`);
      }
    };
    pull();
    this.timer = setInterval(pull, 2500);
  };

  // 4. Web Serial API (USB Kablo)
  Esp32Manager.prototype.connectSerial = async function (baudRate) {
    if (!("serial" in navigator)) {
      throw new Error("Bu tarayıcı Web Serial API desteklemiyor. Google Chrome veya Microsoft Edge kullanın.");
    }
    this.stopAll();
    this.mode = "serial";
    const port = await navigator.serial.requestPort();
    await port.open({ baudRate: Number(baudRate) || 115200 });
    this.serialPort = port;
    this.serialKeepReading = true;
    this.emitStatus("connected", "USB Seri Port Bağlı", `ESP32 ${baudRate} baud ile doğrudan okunuyor.`);
    this.emitLog(`[serial] Port açıldı (${baudRate} baud)`, false);

    const decoder = new TextDecoderStream();
    port.readable.pipeTo(decoder.writable).catch(() => {});
    const reader = decoder.readable.getReader();
    this.serialReader = reader;

    let buffer = "";
    try {
      while (this.serialKeepReading) {
        const { value, done } = await reader.read();
        if (done) break;
        if (value) {
          buffer += value;
          const lines = buffer.split(/\r?\n/);
          buffer = lines.pop() || "";
          for (let i = 0; i < lines.length; i++) {
            const line = lines[i].trim();
            if (!line) continue;
            if (line.startsWith("{") && line.endsWith("}")) {
              try {
                const obj = JSON.parse(line);
                this.ingest(obj, "esp32-usb");
              } catch (_) {
                this.emitLog(`[serial-ham] ${line}`, true);
              }
            } else {
              this.emitLog(`[serial] ${line}`, false);
            }
          }
        }
      }
    } catch (err) {
      if (this.serialKeepReading) {
        this.errors++;
        this.emitLog(`Serial okuma hatası: ${err.message}`, true);
      }
    }
  };

  Esp32Manager.prototype.disconnectSerial = async function () {
    this.serialKeepReading = false;
    try { if (this.serialReader) { await this.serialReader.cancel(); this.serialReader.releaseLock(); } } catch (_) {}
    try { if (this.serialPort) { await this.serialPort.close(); } } catch (_) {}
    this.serialReader = null;
    this.serialPort = null;
  };

  // Hazır ESP32 Arduino (.ino) kodu üretici
  function generateArduinoSketch(opts) {
    const ssid = opts.ssid || "WIFI_ADINIZ";
    const pass = opts.pass || "WIFI_SIFRENIZ";
    const host = opts.host || "192.168.1.100:8080";
    const intervalSec = Math.max(1, Number(opts.interval) || 5);
    const mode = opts.mode || "wifi";
    const sensors = new Set(opts.sensors || []);
    const useWifi = mode === "wifi" || mode === "both";
    const useSerial = mode === "serial" || mode === "both";

    const inc = [];
    if (useWifi) {
      inc.push("#include <WiFi.h>");
      inc.push("#include <HTTPClient.h>");
    }
    if (sensors.has("dht22")) inc.push("#include <DHT.h>");
    if (sensors.has("ds18b20")) {
      inc.push("#include <OneWire.h>");
      inc.push("#include <DallasTemperature.h>");
    }
    if (sensors.has("bh1750")) {
      inc.push("#include <Wire.h>");
      inc.push("#include <BH1750.h>");
    }

    const defs = [];
    if (useWifi) {
      defs.push(`const char* WIFI_SSID = "${ssid}";`);
      defs.push(`const char* WIFI_PASS = "${pass}";`);
      defs.push(`const char* SERVER_URL = "http://${host}/api/sensor";`);
      if (opts.apiKey) defs.push(`const char* API_KEY = "${opts.apiKey}";`);
    }
    defs.push(`const unsigned long SEND_INTERVAL_MS = ${intervalSec * 1000}UL;`);
    if (sensors.has("dht22")) defs.push("#define DHT_PIN 4\n#define DHT_TYPE DHT22\nDHT dht(DHT_PIN, DHT_TYPE);");
    if (sensors.has("ds18b20")) defs.push("#define DS18B20_PIN 15\nOneWire oneWire(DS18B20_PIN);\nDallasTemperature waterSensor(&oneWire);");
    if (sensors.has("ph")) defs.push("#define PH_PIN 34   // ADC1 - pH modülü Po pini");
    if (sensors.has("ec")) defs.push("#define EC_PIN 35   // ADC1 - EC / TDS analog pini");
    if (sensors.has("bh1750")) defs.push("BH1750 lightMeter;");
    if (sensors.has("ultrasonic")) defs.push("#define TRIG_PIN 5\n#define ECHO_PIN 18\nconst float TANK_HEIGHT_CM = 40.0;");
    if (sensors.has("relay")) defs.push("#define PUMP_RELAY_PIN 26");

    const setupLines = ["  Serial.begin(115200);"];
    if (sensors.has("dht22")) setupLines.push("  dht.begin();");
    if (sensors.has("ds18b20")) setupLines.push("  waterSensor.begin();");
    if (sensors.has("bh1750")) setupLines.push("  Wire.begin(21, 22);\n  lightMeter.begin();");
    if (sensors.has("ultrasonic")) setupLines.push("  pinMode(TRIG_PIN, OUTPUT);\n  pinMode(ECHO_PIN, INPUT);");
    if (sensors.has("relay")) setupLines.push("  pinMode(PUMP_RELAY_PIN, OUTPUT);\n  digitalWrite(PUMP_RELAY_PIN, HIGH); // Pompa acik");
    if (useWifi) {
      setupLines.push(`  WiFi.begin(WIFI_SSID, WIFI_PASS);`);
      setupLines.push(`  Serial.print("Wi-Fi baglaniyor");`);
      setupLines.push(`  while (WiFi.status() != WL_CONNECTED) { delay(400); Serial.print("."); }`);
      setupLines.push(`  Serial.println("\\nBaglandi! IP: " + WiFi.localIP().toString());`);
    }

    const reads = [];
    reads.push(sensors.has("dht22")
      ? `  float airTemp = dht.readTemperature();\n  float humidity = dht.readHumidity();\n  if (isnan(airTemp)) airTemp = 22.0;\n  if (isnan(humidity)) humidity = 62.0;`
      : `  float airTemp = 22.5;\n  float humidity = 62.0;`);

    reads.push(sensors.has("ds18b20")
      ? `  waterSensor.requestTemperatures();\n  float waterTemp = waterSensor.getTempCByIndex(0);\n  if (waterTemp < -50 || waterTemp > 60) waterTemp = 20.5;`
      : `  float waterTemp = 20.5;`);

    reads.push(sensors.has("ph")
      ? `  int phRaw = analogRead(PH_PIN);\n  float phVolt = phRaw * (3.3 / 4095.0);\n  // NOT: Kendi pH kalibrasyon tampon (4.0 / 7.0) egiminizle guncelleyin!\n  float ph = 7.0 + ((2.50 - phVolt) / 0.18);`
      : `  float ph = 5.85;`);

    reads.push(sensors.has("ec")
      ? `  int ecRaw = analogRead(EC_PIN);\n  float ecVolt = ecRaw * (3.3 / 4095.0);\n  // Yaklasik EC (mS/cm) donusumu — kalibrasyon sivisiyla ayarlayin\n  float ec = ecVolt * 1.15;`
      : `  float ec = 1.55;`);

    reads.push(sensors.has("bh1750")
      ? `  float lux = lightMeter.readLightLevel();\n  float ppfd = lux * 0.015; // Beyaz full-spectrum LED icin yaklasik katsayi`
      : `  float ppfd = 290.0;`);

    reads.push(sensors.has("ultrasonic")
      ? `  digitalWrite(TRIG_PIN, LOW); delayMicroseconds(2);\n  digitalWrite(TRIG_PIN, HIGH); delayMicroseconds(10);\n  digitalWrite(TRIG_PIN, LOW);\n  long dur = pulseIn(ECHO_PIN, HIGH, 25000);\n  float distCm = (dur > 0) ? (dur * 0.0343 / 2.0) : 8.0;\n  int waterLevel = constrain((int)(((TANK_HEIGHT_CM - distCm) / TANK_HEIGHT_CM) * 100.0), 0, 100);`
      : `  int waterLevel = 82;`);

    reads.push(sensors.has("co2")
      ? `  int co2 = 720; // MH-Z19 / SCD30 UART-I2C okumasiyla degistirin`
      : `  int co2 = 680;`);

    reads.push(`  float doVal = 7.8; // DO sensorunuz varsa buraya baglayin\n  float flowRate = 2.4;\n  bool pumpOn = true;`);

    const jsonBuild = `  String json = "{";
  json += "\\"ph\\":" + String(ph, 2) + ",";
  json += "\\"ec\\":" + String(ec, 2) + ",";
  json += "\\"waterTemp\\":" + String(waterTemp, 1) + ",";
  json += "\\"airTemp\\":" + String(airTemp, 1) + ",";
  json += "\\"humidity\\":" + String(humidity, 1) + ",";
  json += "\\"ppfd\\":" + String((int)ppfd) + ",";
  json += "\\"co2\\":" + String(co2) + ",";
  json += "\\"do\\":" + String(doVal, 1) + ",";
  json += "\\"waterLevel\\":" + String(waterLevel) + ",";
  json += "\\"flowRate\\":" + String(flowRate, 1) + ",";
  json += "\\"pumpOn\\":" + String(pumpOn ? "true" : "false") + ",";
  json += "\\"source\\":\\"esp32-devkit\\"";
  json += "}";`;

    const sendLines = [];
    if (useSerial) {
      sendLines.push("  // USB Web Serial uzerinden siteye aktarim");
      sendLines.push("  Serial.println(json);");
    }
    if (useWifi) {
      sendLines.push(`  if (WiFi.status() == WL_CONNECTED) {`);
      sendLines.push(`    HTTPClient http;`);
      sendLines.push(`    http.begin(SERVER_URL);`);
      sendLines.push(`    http.addHeader("Content-Type", "application/json");`);
      if (opts.apiKey) sendLines.push(`    http.addHeader("X-API-Key", API_KEY);`);
      sendLines.push(`    int code = http.POST(json);`);
      sendLines.push(`    Serial.printf("HTTP POST yanit: %d\\n", code);`);
      sendLines.push(`    http.end();`);
      sendLines.push(`  }`);
    }

    return `/*
 * HydroTwin — ESP32 Topraksiz Tarim Sensor Dugumu
 * Otomatik olusturuldu | Mod: ${mode.toUpperCase()}
 * Gerekli kutuphaneler: Arduino IDE > Library Manager uzerinden kurun
 */

${inc.join("\n")}

${defs.join("\n\n")}

unsigned long lastSend = 0;

void setup() {
${setupLines.join("\n")}
}

void loop() {
  if (millis() - lastSend < SEND_INTERVAL_MS) return;
  lastSend = millis();

${reads.join("\n\n")}

${jsonBuild}

${sendLines.join("\n")}
}
`;
  }

  HT.Esp32 = {
    normalizePayload,
    Esp32Manager,
    generateArduinoSketch
  };
})(window.HT = window.HT || {});
