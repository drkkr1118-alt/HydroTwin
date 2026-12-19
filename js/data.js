/* ============================================================
   HydroTwin — Bitki Türleri, Varsayılan Yuvalar ve Senaryolar
   ============================================================ */
(function (HT) {
  "use strict";

  HT.SPECIES = {
    lettuce_butter: {
      id: "lettuce_butter",
      name: "Yağlı Marul",
      latin: "Lactuca sativa 'Butterhead'",
      icon: "🥬",
      color: "#22c55e",
      leafShape: "round",
      harvestDays: 38,
      maxMassG: 245,
      maxHeightCm: 22,
      maxLeaves: 24,
      phOpt: [5.5, 6.2],
      ecOpt: [1.2, 1.8],
      waterTempOpt: [18, 22],
      airTempOpt: [18, 23],
      humidityOpt: [55, 70],
      vpdOpt: [0.65, 1.05],
      ppfdOpt: [200, 320],
      lightHoursOpt: [14, 18],
      dliOpt: [12, 17],
      doOpt: [6.5, 9.0],
      co2Opt: [500, 1000],
      waterUseMlPerDay: 220,
      tipBurnSensitive: 1.25
    },
    lettuce_curly: {
      id: "lettuce_curly",
      name: "Kıvırcık Marul",
      latin: "Lactuca sativa var. crispa",
      icon: "🥗",
      color: "#4ade80",
      leafShape: "curly",
      harvestDays: 36,
      maxMassG: 220,
      maxHeightCm: 24,
      maxLeaves: 26,
      phOpt: [5.6, 6.2],
      ecOpt: [1.1, 1.7],
      waterTempOpt: [18, 22],
      airTempOpt: [17, 23],
      humidityOpt: [55, 70],
      vpdOpt: [0.65, 1.1],
      ppfdOpt: [220, 340],
      lightHoursOpt: [14, 18],
      dliOpt: [13, 18],
      doOpt: [6.5, 9.0],
      co2Opt: [450, 950],
      waterUseMlPerDay: 210,
      tipBurnSensitive: 1.15
    },
    basil: {
      id: "basil",
      name: "Fesleğen",
      latin: "Ocimum basilicum 'Genovese'",
      icon: "🌿",
      color: "#16a34a",
      leafShape: "pointed",
      harvestDays: 42,
      maxMassG: 135,
      maxHeightCm: 36,
      maxLeaves: 44,
      phOpt: [5.5, 6.3],
      ecOpt: [1.2, 1.9],
      waterTempOpt: [20, 24],
      airTempOpt: [21, 27],
      humidityOpt: [50, 68],
      vpdOpt: [0.8, 1.25],
      ppfdOpt: [260, 420],
      lightHoursOpt: [14, 18],
      dliOpt: [14, 22],
      doOpt: [6.0, 8.5],
      co2Opt: [600, 1100],
      waterUseMlPerDay: 195,
      tipBurnSensitive: 0.9
    },
    strawberry: {
      id: "strawberry",
      name: "Çilek",
      latin: "Fragaria × ananassa 'Albion'",
      icon: "🍓",
      color: "#ef4444",
      leafShape: "berry",
      harvestDays: 75,
      maxMassG: 310,
      maxHeightCm: 28,
      maxLeaves: 18,
      phOpt: [5.5, 6.0],
      ecOpt: [1.3, 2.0],
      waterTempOpt: [17, 21],
      airTempOpt: [18, 24],
      humidityOpt: [60, 75],
      vpdOpt: [0.7, 1.1],
      ppfdOpt: [320, 500],
      lightHoursOpt: [14, 16],
      dliOpt: [17, 25],
      doOpt: [7.0, 9.5],
      co2Opt: [600, 1000],
      waterUseMlPerDay: 280,
      tipBurnSensitive: 1.3
    },
    tomato: {
      id: "tomato",
      name: "Çeri Domates",
      latin: "Solanum lycopersicum var. cerasiforme",
      icon: "🍅",
      color: "#f97316",
      leafShape: "tomato",
      harvestDays: 82,
      maxMassG: 620,
      maxHeightCm: 62,
      maxLeaves: 38,
      phOpt: [5.5, 6.3],
      ecOpt: [2.0, 3.2],
      waterTempOpt: [18, 22],
      airTempOpt: [20, 26],
      humidityOpt: [55, 72],
      vpdOpt: [0.85, 1.3],
      ppfdOpt: [420, 680],
      lightHoursOpt: [14, 16],
      dliOpt: [22, 32],
      doOpt: [6.5, 9.0],
      co2Opt: [700, 1200],
      waterUseMlPerDay: 440,
      tipBurnSensitive: 0.85
    },
    mint: {
      id: "mint",
      name: "Taze Nane",
      latin: "Mentha spicata",
      icon: "🌱",
      color: "#10b981",
      leafShape: "pointed",
      harvestDays: 35,
      maxMassG: 145,
      maxHeightCm: 30,
      maxLeaves: 52,
      phOpt: [5.8, 6.6],
      ecOpt: [1.3, 2.0],
      waterTempOpt: [17, 22],
      airTempOpt: [18, 24],
      humidityOpt: [55, 72],
      vpdOpt: [0.7, 1.15],
      ppfdOpt: [220, 360],
      lightHoursOpt: [14, 18],
      dliOpt: [12, 18],
      doOpt: [6.0, 8.8],
      co2Opt: [450, 900],
      waterUseMlPerDay: 205,
      tipBurnSensitive: 0.7
    },
    arugula: {
      id: "arugula",
      name: "Roka",
      latin: "Eruca vesicaria",
      icon: "🍃",
      color: "#65a30d",
      leafShape: "curly",
      harvestDays: 28,
      maxMassG: 120,
      maxHeightCm: 20,
      maxLeaves: 20,
      phOpt: [5.8, 6.5],
      ecOpt: [1.0, 1.6],
      waterTempOpt: [16, 21],
      airTempOpt: [16, 22],
      humidityOpt: [55, 70],
      vpdOpt: [0.65, 1.05],
      ppfdOpt: [180, 300],
      lightHoursOpt: [12, 16],
      dliOpt: [10, 15],
      doOpt: [6.5, 9.0],
      co2Opt: [450, 850],
      waterUseMlPerDay: 165,
      tipBurnSensitive: 1.0
    },
    spinach: {
      id: "spinach",
      name: "Ispanak",
      latin: "Spinacia oleracea",
      icon: "🌿",
      color: "#15803d",
      leafShape: "round",
      harvestDays: 34,
      maxMassG: 165,
      maxHeightCm: 21,
      maxLeaves: 22,
      phOpt: [5.8, 6.6],
      ecOpt: [1.6, 2.2],
      waterTempOpt: [16, 20],
      airTempOpt: [15, 21],
      humidityOpt: [55, 70],
      vpdOpt: [0.6, 1.0],
      ppfdOpt: [200, 320],
      lightHoursOpt: [12, 15],
      dliOpt: [11, 16],
      doOpt: [7.0, 9.2],
      co2Opt: [500, 950],
      waterUseMlPerDay: 180,
      tipBurnSensitive: 0.95
    }
  };

  HT.DEFAULT_SENSORS = {
    ph: 5.85,
    ec: 1.55,
    waterTemp: 20.2,
    airTemp: 22.4,
    humidity: 62,
    ppfd: 285,
    lightHours: 16,
    co2: 680,
    do: 7.8,
    waterLevel: 82,
    flowRate: 2.4,
    pumpOn: true,
    timestamp: Date.now(),
    source: "demo"
  };

  // 3 NFT kanalı × 4 bitki = 12 yuva
  HT.DEFAULT_PLANTS = [
    { id: 1, channel: 1, pos: 1, species: "lettuce_butter", ageDays: 24, note: "Yaprak dokusu canlı, kökler beyaz ve güçlü." },
    { id: 2, channel: 1, pos: 2, species: "lettuce_butter", ageDays: 26, note: "Hasada yaklaşık 12 gün kaldı." },
    { id: 3, channel: 1, pos: 3, species: "lettuce_curly", ageDays: 19, note: "Yeni iç yapraklar düzenli açılıyor." },
    { id: 4, channel: 1, pos: 4, species: "arugula", ageDays: 21, note: "Aroma gelişimi çok iyi." },

    { id: 5, channel: 2, pos: 1, species: "basil", ageDays: 29, note: "Üst budama yapıldı, yan dallanma başladı." },
    { id: 6, channel: 2, pos: 2, species: "basil", ageDays: 22, note: "Işık altında yaprak rengi koyu yeşil." },
    { id: 7, channel: 2, pos: 3, species: "mint", ageDays: 25, note: "Hızlı kök gelişimi, kanal akışı düzenli." },
    { id: 8, channel: 2, pos: 4, species: "spinach", ageDays: 17, note: "Serin su sıcaklığını seviyor." },

    { id: 9, channel: 3, pos: 1, species: "strawberry", ageDays: 48, note: "Çiçeklenme aşamasında, potasyum dengesi takip edilmeli." },
    { id: 10, channel: 3, pos: 2, species: "strawberry", ageDays: 56, note: "İlk meyve tutumları başladı." },
    { id: 11, channel: 3, pos: 3, species: "tomato", ageDays: 42, note: "Ana gövde destek ipine alındı." },
    { id: 12, channel: 3, pos: 4, species: "lettuce_curly", ageDays: 11, note: "Yeni dikilmiş fide, kök adaptasyonu tamamlandı." }
  ];

  // What-If hazır senaryo şablonları
  HT.SIM_PRESETS = [
    {
      id: "optimal",
      label: "Optimal Denge",
      params: { ph: 5.85, ec: 1.55, waterTemp: 20.0, airTemp: 21.8, humidity: 63, ppfd: 300, lightHours: 16, co2: 800, do: 8.4, flowRate: 2.6, waterLevel: 85, pumpOn: true }
    },
    {
      id: "heatwave",
      label: "🔥 Yaz Sıcak Dalgası",
      params: { ph: 6.3, ec: 1.9, waterTemp: 28.5, airTemp: 32.5, humidity: 42, ppfd: 460, lightHours: 16, co2: 430, do: 4.9, flowRate: 2.0, waterLevel: 65, pumpOn: true }
    },
    {
      id: "overfeed",
      label: "⚗️ Aşırı Gübre (EC 3.2)",
      params: { ph: 5.4, ec: 3.2, waterTemp: 21.5, airTemp: 23.0, humidity: 58, ppfd: 280, lightHours: 16, co2: 600, do: 7.4, flowRate: 2.3, waterLevel: 78, pumpOn: true }
    },
    {
      id: "ph_lockout",
      label: "🧪 pH Kilitlenmesi (7.6)",
      params: { ph: 7.6, ec: 1.6, waterTemp: 21.0, airTemp: 22.5, humidity: 62, ppfd: 270, lightHours: 16, co2: 620, do: 7.6, flowRate: 2.4, waterLevel: 80, pumpOn: true }
    },
    {
      id: "pump_fail",
      label: "⛔ Pompa Kesintisi",
      params: { ph: 6.1, ec: 1.7, waterTemp: 25.0, airTemp: 24.5, humidity: 65, ppfd: 290, lightHours: 16, co2: 520, do: 2.8, flowRate: 0.0, waterLevel: 75, pumpOn: false }
    },
    {
      id: "humid_fungus",
      label: "🌫️ Yüksek Nem (89%)",
      params: { ph: 5.9, ec: 1.5, waterTemp: 20.5, airTemp: 21.0, humidity: 89, ppfd: 220, lightHours: 14, co2: 550, do: 7.2, flowRate: 2.2, waterLevel: 80, pumpOn: true }
    },
    {
      id: "turbo",
      label: "🚀 Hızlı Hasat (CO₂+DLI)",
      params: { ph: 5.8, ec: 1.75, waterTemp: 19.8, airTemp: 23.5, humidity: 64, ppfd: 410, lightHours: 18, co2: 1150, do: 9.0, flowRate: 3.1, waterLevel: 90, pumpOn: true }
    },
    {
      id: "eco",
      label: "⚡ Enerji Tasarrufu",
      params: { ph: 5.9, ec: 1.45, waterTemp: 20.0, airTemp: 20.5, humidity: 60, ppfd: 175, lightHours: 12, co2: 450, do: 7.0, flowRate: 1.6, waterLevel: 82, pumpOn: true }
    }
  ];

  // pH bazlı besin elementi erişilebilirlik eğrileri (0..100%)
  HT.NUTRIENT_CURVES = [
    { key: "N", name: "Azot (N)", peak: 6.0, span: 1.8, lowDrop: 4.9, highDrop: 7.8 },
    { key: "P", name: "Fosfor (P)", peak: 6.0, span: 1.2, lowDrop: 5.0, highDrop: 7.3 },
    { key: "K", name: "Potasyum (K)", peak: 6.1, span: 1.9, lowDrop: 4.9, highDrop: 8.0 },
    { key: "Ca", name: "Kalsiyum (Ca)", peak: 6.2, span: 1.5, lowDrop: 5.2, highDrop: 7.8 },
    { key: "Mg", name: "Magnezyum (Mg)", peak: 6.3, span: 1.5, lowDrop: 5.3, highDrop: 7.9 },
    { key: "Fe", name: "Demir (Fe)", peak: 5.5, span: 1.1, lowDrop: 4.5, highDrop: 6.7 },
    { key: "Mn", name: "Mangan (Mn)", peak: 5.6, span: 1.15, lowDrop: 4.6, highDrop: 6.8 },
    { key: "Zn", name: "Çinko (Zn)", peak: 5.7, span: 1.2, lowDrop: 4.7, highDrop: 7.0 }
  ];

  HT.METRIC_META = {
    ph: { label: "pH", unit: "", min: 4.0, max: 8.5, step: 0.05, color: "#a78bfa", opt: [5.5, 6.2] },
    ec: { label: "EC", unit: "mS/cm", min: 0.2, max: 4.0, step: 0.05, color: "#38bdf8", opt: [1.2, 2.0] },
    waterTemp: { label: "Su Sıcaklığı", unit: "°C", min: 10, max: 32, step: 0.2, color: "#0ea5e9", opt: [18, 22] },
    airTemp: { label: "Hava Sıcaklığı", unit: "°C", min: 10, max: 38, step: 0.2, color: "#f97316", opt: [18, 25] },
    humidity: { label: "Bağıl Nem", unit: "%", min: 20, max: 95, step: 1, color: "#2dd4bf", opt: [55, 72] },
    ppfd: { label: "PPFD Işık", unit: "µmol", min: 0, max: 900, step: 10, color: "#facc15", opt: [200, 450] },
    co2: { label: "CO₂", unit: "ppm", min: 320, max: 1500, step: 10, color: "#34d399", opt: [500, 1100] },
    do: { label: "Çözünmüş O₂", unit: "mg/L", min: 1.5, max: 12, step: 0.1, color: "#60a5fa", opt: [6.5, 9.5] },
    waterLevel: { label: "Su Seviyesi", unit: "%", min: 0, max: 100, step: 1, color: "#38bdf8", opt: [50, 95] },
    flowRate: { label: "Akış Hızı", unit: "L/dk", min: 0, max: 5, step: 0.1, color: "#22d3ee", opt: [1.5, 3.5] }
  };

})(window.HT = window.HT || {});
