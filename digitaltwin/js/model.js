/* ============================================================
   HydroTwin — Agronomik Hesaplama & What-If Simülasyon Motoru
   Tetens VPD, Henry DO doygunluğu, DLI, pH kilitlenme eğrisi
   ============================================================ */
(function (HT) {
  "use strict";

  function clamp(v, lo, hi) {
    return Math.max(lo, Math.min(hi, v));
  }

  // Tetens denklemi ile VPD (kPa)
  function calcVPD(airTempC, humidityPct) {
    const svp = 0.61078 * Math.exp((17.27 * airTempC) / (airTempC + 237.3));
    const vpd = svp * (1 - clamp(humidityPct, 0, 100) / 100);
    return Math.max(0.01, Number(vpd.toFixed(2)));
  }

  // Su sıcaklığına göre teorik maksimum çözünmüş oksijen (DO, mg/L)
  function calcMaxDO(waterTempC) {
    const t = clamp(waterTempC, 0, 40);
    // Yaklaşık tatlı su doygunluğu: 10°C -> 11.3, 20°C -> 9.09, 25°C -> 8.26, 30°C -> 7.56
    return Number((14.62 - 0.3898 * t + 0.006969 * t * t - 0.00005897 * t * t * t).toFixed(2));
  }

  // Günlük Işık İntegrali (DLI, mol/m²/gün)
  function calcDLI(ppfd, lightHours) {
    return Number(((ppfd * lightHours * 3600) / 1000000).toFixed(1));
  }

  // Aralık tabanlı pürüzsüz uygunluk skoru (0..1)
  function rangeScore(val, optMin, optMax, falloffLow, falloffHigh) {
    if (val >= optMin && val <= optMax) return 1;
    if (val < optMin) {
      return clamp(1 - (optMin - val) / (falloffLow || Math.max(0.5, (optMax - optMin) * 1.4)), 0, 1);
    }
    return clamp(1 - (val - optMax) / (falloffHigh || Math.max(0.5, (optMax - optMin) * 1.4)), 0, 1);
  }

  // pH değerine göre her besin elementinin erişilebilirliği (%)
  function calcNutrientAvailability(ph) {
    return HT.NUTRIENT_CURVES.map((c) => {
      let avail = 100;
      if (ph < c.peak) {
        const d = c.peak - ph;
        avail = ph <= c.lowDrop
          ? clamp(45 - (c.lowDrop - ph) * 32, 12, 48)
          : clamp(100 - Math.pow(d / c.span, 2) * 55, 45, 100);
      } else {
        const d = ph - c.peak;
        avail = ph >= c.highDrop
          ? clamp(42 - (ph - c.highDrop) * 28, 10, 46)
          : clamp(100 - Math.pow(d / c.span, 2) * 58, 42, 100);
      }
      return { key: c.key, name: c.name, pct: Math.round(avail) };
    });
  }

  // Tek bir sensör seti + bitki türü için detaylı değerlendirme
  function evaluateForSpecies(sensors, species) {
    const sp = typeof species === "string" ? (HT.SPECIES[species] || HT.SPECIES.lettuce_butter) : species;
    const s = Object.assign({}, HT.DEFAULT_SENSORS, sensors);

    const vpd = calcVPD(s.airTemp, s.humidity);
    const dli = calcDLI(s.ppfd, s.lightHours);
    const maxDO = calcMaxDO(s.waterTemp);
    const effectiveDO = s.pumpOn
      ? Math.min(s.do, maxDO + 0.6)
      : Math.min(s.do * 0.45, maxDO * 0.42);
    const flowEff = s.pumpOn ? s.flowRate : 0;

    // Alt skorlar (0..1)
    const phScore = rangeScore(s.ph, sp.phOpt[0], sp.phOpt[1], 1.4, 1.4);
    const ecScore = rangeScore(s.ec, sp.ecOpt[0], sp.ecOpt[1], 1.0, 1.5);
    const waterTempScore = rangeScore(s.waterTemp, sp.waterTempOpt[0], sp.waterTempOpt[1], 8.0, 8.0);
    const airTempScore = rangeScore(s.airTemp, sp.airTempOpt[0], sp.airTempOpt[1], 10.0, 10.0);
    const vpdScore = rangeScore(vpd, sp.vpdOpt[0], sp.vpdOpt[1], 0.55, 1.2);
    const dliScore = rangeScore(dli, sp.dliOpt[0], sp.dliOpt[1], 10, 18);
    const doScore = rangeScore(effectiveDO, sp.doOpt[0], sp.doOpt[1] + 2, 4.5, 6);
    const flowScore = s.pumpOn ? rangeScore(flowEff, 1.2, 3.8, 1.2, 3.0) : 0.12;
    const levelScore = rangeScore(s.waterLevel, 35, 98, 35, 15);
    const co2Score = s.co2 < 420
      ? rangeScore(s.co2, 420, 1100, 180, 600)
      : (s.co2 <= 1200 ? 1.0 + Math.min(0.14, (s.co2 - 600) / 4000) : rangeScore(s.co2, 500, 1200, 200, 600));

    // Ağırlıklı kategori skorları (0..100)
    const nutrientHealth = Math.round((phScore * 0.56 + ecScore * 0.44) * 100);
    const rootHealth = Math.round((waterTempScore * 0.38 + doScore * 0.40 + flowScore * 0.15 + levelScore * 0.07) * 100);
    const climateHealth = Math.round((airTempScore * 0.45 + vpdScore * 0.55) * 100);
    const lightHealth = Math.round(clamp(dliScore * 0.85 + Math.min(1, co2Score) * 0.15, 0, 1) * 100);

    // Genel sağlık skoru (en zayıf halka etkisi - Liebig minimum yasası)
    const weighted = nutrientHealth * 0.28 + rootHealth * 0.28 + climateHealth * 0.22 + lightHealth * 0.22;
    const minCat = Math.min(nutrientHealth, rootHealth, climateHealth, lightHealth);
    const healthScore = Math.round(clamp(weighted * 0.72 + minCat * 0.28, 8, 100));

    // Büyüme hızı çarpanı (1.0 = normal optimal hız)
    const co2Boost = s.co2 >= 420 ? clamp(0.92 + (s.co2 - 420) / 2800, 0.92, 1.24) : 0.78;
    const rawGrowth = (
      Math.pow(clamp(phScore, 0.18, 1), 0.7) *
      Math.pow(clamp(ecScore, 0.18, 1), 0.6) *
      Math.pow(clamp(waterTempScore, 0.2, 1), 0.6) *
      Math.pow(clamp(airTempScore, 0.2, 1), 0.55) *
      Math.pow(clamp(vpdScore, 0.2, 1), 0.55) *
      Math.pow(clamp(dliScore, 0.15, 1), 0.75) *
      Math.pow(clamp(doScore, 0.15, 1), 0.75) *
      (s.pumpOn ? 1 : 0.22) *
      co2Boost
    );
    const growthRate = Number(clamp(rawGrowth * 1.05, 0.08, 1.38).toFixed(2));

    // Riskler (0..100%)
    const rootRotRisk = Math.round(clamp(
      (s.waterTemp > 22 ? (s.waterTemp - 22) * 11 : 0) +
      (effectiveDO < 6 ? (6 - effectiveDO) * 16 : 0) +
      (s.pumpOn ? 0 : 42),
      0, 100
    ));
    const tipBurnRisk = Math.round(clamp(
      ((s.ec > sp.ecOpt[1] ? (s.ec - sp.ecOpt[1]) * 48 : 0) +
      (vpd < 0.55 ? (0.55 - vpd) * 70 : 0) +
      (s.airTemp > sp.airTempOpt[1] + 2 ? (s.airTemp - sp.airTempOpt[1] - 2) * 8 : 0) +
      (s.ph < 5.2 ? (5.2 - s.ph) * 28 : 0)) * sp.tipBurnSensitive,
      0, 100
    ));
    const lockoutRisk = Math.round(clamp(
      s.ph < sp.phOpt[0] ? (sp.phOpt[0] - s.ph) * 62 :
      s.ph > sp.phOpt[1] ? (s.ph - sp.phOpt[1]) * 64 : 0,
      0, 100
    ));
    const fungalRisk = Math.round(clamp(
      (s.humidity > 72 ? (s.humidity - 72) * 3.8 : 0) +
      (vpd < 0.5 ? (0.5 - vpd) * 90 : 0) +
      (s.airTemp > 18 && s.airTemp < 27 && s.humidity > 80 ? 15 : 0),
      0, 100
    ));
    const stomatalRisk = Math.round(clamp(
      (vpd > 1.35 ? (vpd - 1.35) * 68 : 0) +
      (s.airTemp > sp.airTempOpt[1] + 3 ? (s.airTemp - sp.airTempOpt[1] - 3) * 10 : 0),
      0, 100
    ));
    const algaeRisk = Math.round(clamp(
      (s.waterTemp > 21 ? (s.waterTemp - 21) * 9 : 0) +
      (s.ppfd > 350 ? 12 : 4) +
      (s.pumpOn ? 0 : 25),
      0, 100
    ));

    // Görsel stres göstergeleri (Digital Twin & Bitki Kesiti için)
    const chlorosis = clamp((lockoutRisk * 0.7 + (s.ec < sp.ecOpt[0] ? (sp.ecOpt[0] - s.ec) * 60 : 0)) / 100, 0, 1);
    const wilt = clamp((stomatalRisk * 0.65 + (s.pumpOn ? 0 : 58) + (s.waterLevel < 20 ? 35 : 0) + (s.ec > sp.ecOpt[1] + 0.8 ? 35 : 0)) / 100, 0, 1);
    const rootDarkness = clamp(rootRotRisk / 100, 0, 1);
    const leafTipBurn = clamp(tipBurnRisk / 100, 0, 1);

    // Klorofil / SPAD indeksi tahmini (20..58)
    const spad = Math.round(clamp(48 - chlorosis * 22 + (co2Boost - 1) * 10 - (1 - dliScore) * 6, 18, 56));
    const leafTempC = Number((s.airTemp - clamp((vpd - 0.3) * 1.4, -0.5, 2.6) + (stomatalRisk / 100) * 2.1).toFixed(1));

    // Günlük enerji (kWh/gün) — 3 LED bar (~180W max @ 650 PPFD) + pompa (28W) + hava pompası (12W) + fan (15W)
    const ledWatts = (s.ppfd / 650) * 185;
    const ledKwh = (ledWatts * s.lightHours) / 1000;
    const pumpKwh = ((s.pumpOn ? 28 * (0.6 + 0.25 * flowEff) : 0) * 24) / 1000;
    const auxKwh = ((12 + (s.airTemp > 26 ? 25 : 15)) * 24) / 1000;
    const energyKwhPerDay = Number((ledKwh + pumpKwh + auxKwh).toFixed(2));

    // Günlük su tüketimi (L/gün) - tek bitki ölçeği
    const waterUseLPerPlant = Number(((sp.waterUseMlPerDay * (0.75 + vpd * 0.35) * (s.pumpOn ? 1 : 0.4)) / 1000).toFixed(2));

    return {
      vpd,
      dli,
      maxDO,
      effectiveDO: Number(effectiveDO.toFixed(1)),
      nutrientHealth,
      rootHealth,
      climateHealth,
      lightHealth,
      healthScore,
      growthRate,
      chlorosis,
      wilt,
      rootDarkness,
      leafTipBurn,
      spad,
      leafTempC,
      energyKwhPerDay,
      waterUseLPerPlant,
      nutrients: calcNutrientAvailability(s.ph),
      risks: [
        { id: "rootRot", label: "Kök Çürüklüğü (Pythium)", value: rootRotRisk, desc: rootRotRisk > 45 ? "Yüksek su sıcaklığı veya düşük DO kökleri tehdit ediyor." : "Kök bölgesi oksijenlenmesi güvenli aralıkta." },
        { id: "tipBurn", label: "Yaprak Ucu Yanıklığı", value: tipBurnRisk, desc: tipBurnRisk > 45 ? "Yüksek EC veya yetersiz kalsiyum taşınımı riski." : "Osmotik denge ve kalsiyum akışı dengeli." },
        { id: "lockout", label: "pH Besin Kilitlenmesi", value: lockoutRisk, desc: lockoutRisk > 40 ? "pH ideal aralıktan uzak; demir/fosfor alımı düşüyor." : "Besin iyonları kolayca emilebilir durumda." },
        { id: "fungal", label: "Mantar / Küf Riski", value: fungalRisk, desc: fungalRisk > 45 ? "Düşük VPD ve yüksek nem yaprak yüzeyinde yoğuşma yapar." : "Nem dengesi mantar oluşumunu sınırlıyor." },
        { id: "stomatal", label: "Stoma Kapanması / Solma", value: stomatalRisk, desc: stomatalRisk > 45 ? "Yüksek VPD terlemeyi zorluyor; fotosentez yavaşlar." : "Transpirasyon ve stoma açıklığı optimal." },
        { id: "algae", label: "Alg / Yosun Oluşumu", value: algaeRisk, desc: algaeRisk > 45 ? "Ilık durgun su kanallarda alg artışını hızlandırır." : "Akış ve sıcaklık alg riskini düşük tutuyor." }
      ]
    };
  }

  // Bir bitki yuvası için büyüme aşaması, kütle, yaprak sayısı, kalan gün
  function evaluatePlant(plant, sensors) {
    const sp = HT.SPECIES[plant.species] || HT.SPECIES.lettuce_butter;
    const ev = evaluateForSpecies(sensors, sp);

    const progress = clamp((plant.ageDays || 0) / sp.harvestDays, 0.04, 1.0);
    // Sigmoid lojistik büyüme eğrisi
    const sig = 1 / (1 + Math.exp(-7 * (progress - 0.52)));
    const yieldFactor = clamp(0.45 + ev.healthScore / 100 * 0.55, 0.35, 1.12);
    const biomassG = Math.round(Math.max(4, sp.maxMassG * sig * yieldFactor));
    const finalProjectedMassG = Math.round(sp.maxMassG * (0.52 + ev.growthRate * 0.48) * (0.72 + ev.healthScore / 100 * 0.28));
    const heightCm = Number((3 + (sp.maxHeightCm - 3) * Math.pow(progress, 0.85) * (0.8 + ev.healthScore / 500)).toFixed(1));
    const leaves = Math.max(2, Math.round(sp.maxLeaves * Math.pow(progress, 0.9)));

    const rawDaysLeft = Math.max(0, sp.harvestDays - (plant.ageDays || 0));
    const daysLeft = ev.growthRate > 0.12 ? Math.round(rawDaysLeft / ev.growthRate) : 99;

    let stageIdx = 0;
    let stageName = "Fide";
    if (progress >= 0.85) { stageIdx = 3; stageName = "Hasada Hazır"; }
    else if (progress >= 0.48) { stageIdx = 2; stageName = "Vejetatif / Gelişim"; }
    else if (progress >= 0.22) { stageIdx = 1; stageName = "Erken Gelişim"; }

    return {
      plant,
      species: sp,
      eval: ev,
      progressPct: Math.round(progress * 100),
      stageIdx,
      stageName,
      biomassG,
      finalProjectedMassG,
      heightCm,
      leaves,
      daysLeft
    };
  }

  // Tüm sistem özeti
  function evaluateSystem(plants, sensors) {
    const plantResults = plants.map((p) => evaluatePlant(p, sensors));
    const n = Math.max(1, plantResults.length);
    const avg = (fn) => plantResults.reduce((a, b) => a + fn(b), 0) / n;

    const healthScore = Math.round(avg((r) => r.eval.healthScore));
    const nutrientHealth = Math.round(avg((r) => r.eval.nutrientHealth));
    const rootHealth = Math.round(avg((r) => r.eval.rootHealth));
    const climateHealth = Math.round(avg((r) => r.eval.climateHealth));
    const lightHealth = Math.round(avg((r) => r.eval.lightHealth));
    const growthRate = Number(avg((r) => r.eval.growthRate).toFixed(2));
    const avgDaysLeft = Math.round(avg((r) => r.daysLeft));
    const totalEstYieldKg = Number((plantResults.reduce((a, r) => a + r.finalProjectedMassG, 0) / 1000).toFixed(2));
    const totalWaterLDay = Number(plantResults.reduce((a, r) => a + r.eval.waterUseLPerPlant, 0).toFixed(2));

    const refEv = evaluateForSpecies(sensors, "lettuce_butter");
    const alerts = buildAlerts(sensors, refEv);

    return {
      plantResults,
      healthScore,
      nutrientHealth,
      rootHealth,
      climateHealth,
      lightHealth,
      growthRate,
      avgDaysLeft,
      totalEstYieldKg,
      totalWaterLDay,
      energyKwhPerDay: refEv.energyKwhPerDay,
      vpd: refEv.vpd,
      dli: refEv.dli,
      maxDO: refEv.maxDO,
      effectiveDO: refEv.effectiveDO,
      alerts
    };
  }

  function buildAlerts(s, ev) {
    const alerts = [];
    if (!s.pumpOn || s.flowRate < 0.2) {
      alerts.push({ level: "crit", title: "Devridaim Pompası Durdu!", msg: "Kökler oksijensiz kalabilir. Pompa ve röle bağlantısını hemen kontrol edin." });
    }
    if (s.waterLevel < 25) {
      alerts.push({ level: "crit", title: "Besin Tankı Seviyesi Kritik", msg: `Tank %${Math.round(s.waterLevel)} seviyesinde. Pompanın kuru çalışmaması için su ekleyin.` });
    } else if (s.waterLevel < 45) {
      alerts.push({ level: "warn", title: "Su Seviyesi Azalıyor", msg: `Tank %${Math.round(s.waterLevel)}. Yakında besin takviyesi gerekecek.` });
    }
    if (s.ph < 5.3) {
      alerts.push({ level: "crit", title: "pH Çok Düşük (Asidik)", msg: `pH ${s.ph.toFixed(2)} — Kalsiyum/Magnezyum kilitlenme riski. pH Up ile 5.8'e çekin.` });
    } else if (s.ph > 6.6) {
      alerts.push({ level: "crit", title: "pH Çok Yüksek (Alkali)", msg: `pH ${s.ph.toFixed(2)} — Demir/Mangan eksikliği (sararma) oluşur. pH Down ekleyin.` });
    } else if (s.ph < 5.5 || s.ph > 6.3) {
      alerts.push({ level: "warn", title: "pH Sınırda", msg: `pH ${s.ph.toFixed(2)} — İdeal aralık 5.5–6.2.` });
    }
    if (s.ec > 2.6) {
      alerts.push({ level: "crit", title: "EC Aşırı Yüksek", msg: `EC ${s.ec.toFixed(2)} mS/cm — Kök yanığı ve yaprak ucu yanıklığı riski. Temiz suyla seyreltin.` });
    } else if (s.ec < 0.9) {
      alerts.push({ level: "warn", title: "EC Çok Düşük", msg: `EC ${s.ec.toFixed(2)} mS/cm — Bitkilerde besin yetersizliği oluşabilir. A+B gübre ekleyin.` });
    }
    if (s.waterTemp > 25) {
      alerts.push({ level: "crit", title: "Besin Suyu Çok Sıcak", msg: `Su ${s.waterTemp.toFixed(1)}°C — Çözünmüş O₂ düşer (${ev.maxDO} mg/L maks), kök çürüklüğü riski yüksek.` });
    } else if (s.waterTemp > 23) {
      alerts.push({ level: "warn", title: "Su Sıcaklığı Yüksek", msg: `Su ${s.waterTemp.toFixed(1)}°C — 18–22°C aralığında tutmaya çalışın.` });
    } else if (s.waterTemp < 15) {
      alerts.push({ level: "warn", title: "Su Sıcaklığı Düşük", msg: `Su ${s.waterTemp.toFixed(1)}°C — Besin emilimi ve kök gelişimi yavaşlar.` });
    }
    if (s.humidity > 80) {
      alerts.push({ level: "warn", title: "Nem Yüksek / Mantar Riski", msg: `Nem %${Math.round(s.humidity)} (VPD ${ev.vpd} kPa). Hava sirkülasyonunu artırın.` });
    } else if (ev.vpd > 1.45) {
      alerts.push({ level: "warn", title: "Yüksek VPD / Kuruma Stresi", msg: `VPD ${ev.vpd} kPa — Stomalar kapanabilir. Nemi artırın veya sıcaklığı düşürün.` });
    }
    if (s.ppfd < 140) {
      alerts.push({ level: "warn", title: "Işık Şiddeti Düşük", msg: `PPFD ${Math.round(s.ppfd)} µmol — Bitkiler boya uzayabilir (etiyolasyon).` });
    }
    if (ev.effectiveDO < 5.0 && s.pumpOn) {
      alerts.push({ level: "crit", title: "Çözünmüş Oksijen Yetersiz", msg: `DO ${ev.effectiveDO} mg/L — Hava taşı/pompasını kontrol edin.` });
    }

    if (alerts.length === 0) {
      alerts.push({
        level: "ok",
        title: "Tüm Parametreler Optimal Aralıkta",
        msg: `VPD ${ev.vpd} kPa, DLI ${ev.dli} mol/m²/g ve DO ${ev.effectiveDO} mg/L ile sağlıklı büyüme devam ediyor.`
      });
    }
    return alerts;
  }

  // Çok günlük biyokütle projeksiyonu (g/bitki)
  function projectGrowth(baseSensors, simSensors, speciesId, horizonDays) {
    const sp = HT.SPECIES[speciesId] || HT.SPECIES.lettuce_butter;
    const baseEv = evaluateForSpecies(baseSensors, sp);
    const simEv = evaluateForSpecies(simSensors, sp);
    const days = horizonDays || 14;
    const labels = [];
    const baseMass = [];
    const simMass = [];

    // Başlangıç: 12. gün orta fide kütlesi
    let bm = 18;
    let sm = 18;
    for (let d = 0; d <= days; d++) {
      labels.push(`G${d}`);
      baseMass.push(Number(bm.toFixed(1)));
      simMass.push(Number(sm.toFixed(1)));
      const bCap = sp.maxMassG * (0.62 + baseEv.healthScore / 100 * 0.42);
      const sCap = sp.maxMassG * (0.62 + simEv.healthScore / 100 * 0.42);
      const kBase = (0.145 * baseEv.growthRate) / (sp.harvestDays / 38);
      const kSim = (0.145 * simEv.growthRate) / (sp.harvestDays / 38);
      bm += Math.max(0.1, kBase * bm * (1 - bm / Math.max(bm + 1, bCap)));
      sm += Math.max(0.1, kSim * sm * (1 - sm / Math.max(sm + 1, sCap)));
    }
    return { labels, baseMass, simMass, baseEv, simEv };
  }

  // Hedef tür için otomatik optimum parametre hesapla
  function getOptimalParamsForSpecies(speciesId) {
    const sp = HT.SPECIES[speciesId] || HT.SPECIES.lettuce_butter;
    const mid = (pair) => Number(((pair[0] + pair[1]) / 2).toFixed(2));
    return {
      ph: mid(sp.phOpt),
      ec: mid(sp.ecOpt),
      waterTemp: mid(sp.waterTempOpt),
      airTemp: mid(sp.airTempOpt),
      humidity: Math.round(mid(sp.humidityOpt)),
      ppfd: Math.round(mid(sp.ppfdOpt)),
      lightHours: Math.round(mid(sp.lightHoursOpt)),
      co2: Math.min(1050, Math.round(mid(sp.co2Opt) + 120)),
      do: Number((mid(sp.doOpt) + 0.5).toFixed(1)),
      flowRate: 2.6,
      waterLevel: 88,
      pumpOn: true
    };
  }

  HT.Model = {
    clamp,
    calcVPD,
    calcMaxDO,
    calcDLI,
    calcNutrientAvailability,
    evaluateForSpecies,
    evaluatePlant,
    evaluateSystem,
    projectGrowth,
    getOptimalParamsForSpecies
  };
})(window.HT = window.HT || {});
