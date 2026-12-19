# HydroTwin — Topraksız Tarım Dijital İkiz & What-If Platformu

Node.js veya Python kurulumu gerektirmeyen, Windows'ta doğrudan çalışan interaktif **dijital ikiz**, **what-if simülasyonu**, **detaylı bitki inceleme** ve **ESP32 sensör entegrasyon** web platformu.

## Hızlı Başlangıç

1. Klasördeki **`baslat.bat`** dosyasına çift tıklayın (Windows'un yerleşik PowerShell HTTP sunucusu açılır ve tarayıcınız otomatik olarak `http://localhost:8080` adresinde başlar).
   - Yalnızca demo modunda denemek isterseniz doğrudan `index.html` dosyasını da tarayıcıda açabilirsiniz.
   - ESP32'nin aynı Wi-Fi ağından bilgisayara veri göndermesi için **`baslat.bat`** dosyasını **Yönetici olarak çalıştır** seçeneğiyle açmanız önerilir (böylece `http://<BILGISAYAR_IP>:8080/api/sensor` tüm yerel ağa açık olur).

## Özellikler

- **Canlı Dijital İkiz (Genel Bakış):** 3 NFT kanalı, 12 bitki yuvası, besin tankı, pompa, oksijen kabarcıkları, LED bar ışık konisi ve ESP32 ortam düğümü gerçek zamanlı canlanır. Yaprak sararması (kloroz), solma, yaprak ucu yanıklığı ve kök kararması sensör verilerine göre anlık değişir.
- **What-If Simülasyonu:** Canlı sensörlerden bağımsız olarak pH, EC, su/hava sıcaklığı, nem (VPD), PPFD/fotoperiyot (DLI), CO₂, DO ve pompa akışını değiştirip **7/14/30 günlük büyüme projeksiyonunu**, **verim farkını** ve **6 hastalık/stres riskini** karşılaştırabilirsiniz. Hazır senaryolar, otomatik optimizasyon ve senaryo kaydetme dahildir.
- **Detaylı Bitki İnceleme:** 8 bitki türü (Yağlı Marul, Kıvırcık Marul, Fesleğen, Çilek, Çeri Domates, Nane, Roka, Ispanak). Etkileşimli anatomik kesit üzerinden **Yapraklar (SPAD)**, **Gövde & Stoma (VPD)**, **Kök Sistemi (DO)** ve **Besin Emilimi (pH kilitlenme eğrileri)** incelenebilir, bitki türü/yaşı/notu güncellenip hasat edilebilir.
- **Canlı Grafikler & Geçmiş:** Optimal bölge bantlı zaman serisi grafikleri, istatistik özeti ve CSV dışa aktarım.
- **ESP32 Bağlantı Merkezi & Kod Oluşturucu:**
  1. **Yerel API Sunucu (Önerilen):** `POST http://<IP>:8080/api/sensor`
  2. **USB Kablo (Web Serial API):** Wi-Fi olmadan Chrome/Edge üzerinden doğrudan seri port (115200 baud) JSON okuma
  3. **ESP32 IP / WebSocket:** `http://192.168.x.x/data` veya `ws://...` üzerinden veri çekme
  4. **Demo / Manuel JSON:** Hızlı test ve doğrulama
  - Sayfa içinde kendi Wi-Fi ve sensörlerinizi işaretleyerek **hazır `.ino` Arduino kodu** üretebilir ve indirebilirsiniz.

## Örnek JSON Paketi (ESP32 -> Site)

```json
{
  "ph": 5.85,
  "ec": 1.60,
  "waterTemp": 20.4,
  "airTemp": 22.5,
  "humidity": 63,
  "ppfd": 300,
  "co2": 720,
  "do": 8.0,
  "waterLevel": 82,
  "flowRate": 2.4,
  "pumpOn": true
}
```

Alternatif alan adları (`tds`, `lux`, `temp`, `hum`, `suSicaklik`, `level`, `akis`, `pompa`) otomatik olarak eşleştirilir ve dönüştürülür.

## Klasör Yapısı

- `index.html` — Ana arayüz
- `styles.css` — Tema ve responsive tasarım sistemi (Koyu/Açık tema)
- `js/data.js` — Bitki tür profilleri, varsayılan yuvalar ve hazır senaryolar
- `js/model.js` — VPD, DLI, DO doygunluğu, pH kilitlenme ve What-If simülasyon motoru
- `js/twin.js` — İnteraktif Canvas 2D dijital ikiz sahnesi
- `js/plant-inspector.js` — Anatomik bitki kesiti (SVG) ve organ tanı modülü
- `js/charts.js` — Zaman serisi ve projeksiyon grafikleri
- `js/esp32.js` — Wi-Fi API / Web Serial / WebSocket yöneticisi ve `.ino` üretici
- `js/app.js` — Uygulama kontrolcüsü ve durum yönetimi
- `server.ps1` & `baslat.bat` — Kurulumsuz Windows HTTP sunucusu ve CSV kayıtçısı (`data/sensor_log.csv`)
- `esp32/HydroTwin_ESP32.ino` — Hazır örnek ESP32 Arduino kodu
