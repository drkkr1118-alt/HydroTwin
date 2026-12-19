/* ============================================================
   HydroTwin — Ana Uygulama Kontrolcüsü & Durum Yönetimi
   ============================================================ */
(function (HT) {
  "use strict";

  const STORAGE_KEY = "hydrotwin_state_v1";
  const VIEW_META = {
    dashboard: { title: "Genel Bakış & Dijital İkiz", sub: "3 Kanallı NFT Sistemi · 12 Bitki Yuvası · Gerçek Zamanlı Senkronizasyon" },
    simulation: { title: "What-If Simülasyon Laboratuvarı", sub: "Canlı sistemi bozmadan senaryoları deneyin ve 30 günlük verim etkisini görün" },
    plants: { title: "Detaylı Bitki İnceleme", sub: "Anatomik kesit, kök sağlığı, klorofil indeksi ve besin elementi analizi" },
    telemetry: { title: "Canlı Grafikler & Geçmiş", sub: "Zaman serisi sensör kayıtları, optimal bant analizi ve CSV dışa aktarım" },
    esp32: { title: "ESP32 Bağlantı & Kod Oluşturucu", sub: "Wi-Fi API sunucusu, USB Web Serial, doğrudan IP ve hazır Arduino (.ino) kodu" }
  };

  const state = {
    view: "dashboard",
    displayMode: "live", // live | sim (for dashboard digital twin preview)
    dashDim: "3d", // 3d | 2d
    sensors: Object.assign({}, HT.DEFAULT_SENSORS),
    simParams: Object.assign({}, HT.DEFAULT_SENSORS),
    simHorizon: 14,
    simSpecies: "lettuce_butter",
    plants: JSON.parse(JSON.stringify(HT.DEFAULT_PLANTS)),
    selectedPlantId: 1,
    activeOrgan: "canopy",
    plantFilterSpecies: "all",
    chartMetric: "ph",
    history: [],
    savedScenarios: [],
    theme: "dark"
  };

  let dashTwin3D = null;
  let dashTwin2D = null;
  let dashTwin = null;
  let simTwin = null;
  let esp = null;
  let lastFrame = performance.now();

  const $ = (id) => document.getElementById(id);

  function fmtTime(ts) {
    const d = new Date(ts);
    return d.toLocaleTimeString("tr-TR", { hour12: false });
  }

  function showToast(msg, type) {
    const c = $("toastContainer");
    if (!c) return;
    const el = document.createElement("div");
    el.className = "toast" + (type ? " " + type : "");
    el.textContent = msg;
    c.appendChild(el);
    setTimeout(() => { el.style.opacity = "0"; el.style.transition = "opacity .3s"; setTimeout(() => el.remove(), 300); }, 3400);
  }

  function loadStorage() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      const saved = JSON.parse(raw);
      if (Array.isArray(saved.plants) && saved.plants.length === 12) state.plants = saved.plants;
      if (Array.isArray(saved.savedScenarios)) state.savedScenarios = saved.savedScenarios;
      if (saved.theme === "light" || saved.theme === "dark") state.theme = saved.theme;
      if (saved.simParams) state.simParams = Object.assign({}, HT.DEFAULT_SENSORS, saved.simParams);
    } catch (_) {}
  }

  function saveStorage() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({
        plants: state.plants,
        savedScenarios: state.savedScenarios,
        theme: state.theme,
        simParams: state.simParams
      }));
    } catch (_) {}
  }

  function seedHistory() {
    const now = Date.now();
    const base = HT.DEFAULT_SENSORS;
    state.history = [];
    for (let i = 19; i >= 0; i--) {
      const ts = now - i * 10000;
      const w = (n, a) => Number((n + Math.sin(i * 0.55) * a + (Math.random() - 0.5) * a * 0.6).toFixed(2));
      const row = {
        timestamp: ts,
        label: fmtTime(ts),
        source: "demo",
        ph: w(base.ph, 0.12),
        ec: w(base.ec, 0.08),
        waterTemp: Number(w(base.waterTemp, 0.45).toFixed(1)),
        airTemp: Number(w(base.airTemp, 0.55).toFixed(1)),
        humidity: Math.round(w(base.humidity, 3.0)),
        ppfd: Math.round(w(base.ppfd, 16)),
        co2: Math.round(w(base.co2, 42)),
        do: Number(w(base.do, 0.3).toFixed(1)),
        waterLevel: Math.round(w(base.waterLevel, 1.5)),
        flowRate: Number(w(base.flowRate, 0.18).toFixed(2)),
        vpd: HT.Model.calcVPD(base.airTemp, base.humidity)
      };
      state.history.push(row);
    }
  }

  function pushHistory(s) {
    const vpd = HT.Model.calcVPD(s.airTemp, s.humidity);
    state.history.push({
      timestamp: s.timestamp || Date.now(),
      label: fmtTime(s.timestamp || Date.now()),
      source: s.source || "demo",
      ph: s.ph, ec: s.ec, waterTemp: s.waterTemp, airTemp: s.airTemp,
      humidity: s.humidity, ppfd: s.ppfd, co2: s.co2, do: s.do,
      waterLevel: s.waterLevel, flowRate: s.flowRate, vpd
    });
    if (state.history.length > 240) state.history.shift();
  }

  function statusColor(val, opt) {
    if (val >= opt[0] && val <= opt[1]) return "#22c55e";
    const span = Math.max(0.4, (opt[1] - opt[0]) * 0.65);
    if (val >= opt[0] - span && val <= opt[1] + span) return "#f59e0b";
    return "#f43f5e";
  }

  function badgeClass(score) {
    if (score >= 80) return "badge-ok";
    if (score >= 55) return "badge-warn";
    return "badge-crit";
  }

  function scoreBarColor(score) {
    if (score >= 80) return "#22c55e";
    if (score >= 55) return "#f59e0b";
    return "#f43f5e";
  }

  // ---- View Switching ----
  function switchView(viewId) {
    state.view = viewId;
    document.querySelectorAll(".view").forEach((el) => el.classList.toggle("active", el.id === "view-" + viewId));
    document.querySelectorAll(".nav-item").forEach((el) => el.classList.toggle("active", el.dataset.view === viewId));
    const meta = VIEW_META[viewId] || VIEW_META.dashboard;
    if ($("pageTitle")) $("pageTitle").textContent = meta.title;
    if ($("pageSubtitle") && viewId === "dashboard") {
      $("pageSubtitle").innerHTML = `3 Kanallı NFT Sistemi · 12 Bitki · Son veri: <span class="mono" id="headerLastUpdate">${fmtTime(state.sensors.timestamp || Date.now())}</span>`;
    } else if ($("pageSubtitle")) {
      $("pageSubtitle").textContent = meta.sub;
    }

    if (dashTwin) dashTwin.resize();
    if (simTwin) simTwin.resize();
    renderAll();
    requestAnimationFrame(() => {
      if (dashTwin) dashTwin.resize();
      if (simTwin) simTwin.resize();
      renderAll();
    });
  }

  function applyTheme(theme) {
    state.theme = theme;
    document.documentElement.setAttribute("data-theme", theme);
    if ($("themeIcon")) $("themeIcon").textContent = theme === "dark" ? "☀️" : "🌙";
    saveStorage();
  }

  // ---- Render: Header & Dashboard ----
  function renderDashboard() {
    const activeSensors = state.displayMode === "sim" ? state.simParams : state.sensors;
    const sys = HT.Model.evaluateSystem(state.plants, activeSensors);

    $("dashTwinBanner").hidden = state.displayMode !== "sim";
    $("headerHealthScore").textContent = sys.healthScore + "%";
    $("headerHealthScore").style.color = scoreBarColor(sys.healthScore);
    if ($("headerLastUpdate")) $("headerLastUpdate").textContent = fmtTime(state.sensors.timestamp || Date.now());

    // Alert badge in sidebar
    const critCount = sys.alerts.filter((a) => a.level === "crit" || a.level === "warn").length;
    const navBadge = $("navAlertBadge");
    navBadge.hidden = critCount === 0;
    navBadge.textContent = String(critCount);

    // KPI Cards (Sade 6 Temel Metrik)
    const kpis = [
      { label: "pH", val: activeSensors.ph.toFixed(2), unit: "", opt: [5.5, 6.2], raw: activeSensors.ph, hint: "İdeal 5.5–6.2" },
      { label: "EC", val: activeSensors.ec.toFixed(2), unit: "mS/cm", opt: [1.2, 2.0], raw: activeSensors.ec, hint: "İdeal 1.2–2.0" },
      { label: "Su Sıcaklığı", val: activeSensors.waterTemp.toFixed(1), unit: "°C", opt: [18, 22], raw: activeSensors.waterTemp, hint: `DO ${sys.effectiveDO} mg/L` },
      { label: "Hava / VPD", val: activeSensors.airTemp.toFixed(1), unit: "°C", opt: [18, 25], raw: activeSensors.airTemp, hint: `%${Math.round(activeSensors.humidity)} · VPD ${sys.vpd}` },
      { label: "Işık / DLI", val: Math.round(activeSensors.ppfd), unit: "µmol", opt: [200, 450], raw: activeSensors.ppfd, hint: `DLI ${sys.dli} · ${Math.round(activeSensors.co2)} ppm` },
      { label: "Tank Seviyesi", val: Math.round(activeSensors.waterLevel), unit: "%", opt: [50, 95], raw: activeSensors.waterLevel, hint: activeSensors.pumpOn ? `${activeSensors.flowRate.toFixed(1)} L/dk` : "POMPA DURDU" }
    ];

    $("kpiGrid").innerHTML = kpis.map((k) => {
      const col = statusColor(k.raw, k.opt);
      return `<div class="kpi-card" style="--kpi-color:${col}">
        <div class="kpi-top"><span>${k.label}</span><span class="kpi-dot"></span></div>
        <div class="kpi-val">${k.val}<span class="kpi-unit">${k.unit}</span></div>
        <div class="kpi-range"><span>${k.hint}</span></div>
      </div>`;
    }).join("");

    // Overall score ring
    const circ = 314.16;
    const ring = $("dashScoreRing");
    ring.style.strokeDashoffset = String(circ * (1 - sys.healthScore / 100));
    ring.style.stroke = scoreBarColor(sys.healthScore);
    $("dashScoreVal").textContent = sys.healthScore;
    $("overallStateBadge").textContent = sys.healthScore >= 80 ? "Optimal" : (sys.healthScore >= 55 ? "Dikkat" : "Kritik");
    $("overallStateBadge").className = "badge " + badgeClass(sys.healthScore);

    $("dashGrowthRate").textContent = sys.growthRate.toFixed(2) + "×";
    $("dashDaysLeft").textContent = sys.avgDaysLeft + " gün";
    $("dashEstYield").textContent = sys.totalEstYieldKg.toFixed(2) + " kg";
    $("dashEnergy").textContent = sys.energyKwhPerDay.toFixed(2) + " kWh";

    const subs = [
      { label: "Besin Dengesi (pH/EC)", val: sys.nutrientHealth },
      { label: "Kök & Oksijenlenme", val: sys.rootHealth },
      { label: "İklim & VPD", val: sys.climateHealth },
      { label: "Işık & Fotosentez", val: sys.lightHealth }
    ];
    $("dashSubScores").innerHTML = subs.map((s) => `
      <div class="bar-row">
        <div class="bar-row-top"><span>${s.label}</span><strong class="mono">${s.val}%</strong></div>
        <div class="bar-track"><div class="bar-fill" style="width:${s.val}%;background:${scoreBarColor(s.val)}"></div></div>
      </div>`).join("");

    // Alerts
    $("dashboardAlerts").innerHTML = sys.alerts.map((a) => `
      <div class="alert-item ${a.level}">
        <span>${a.level === "crit" ? "🚨" : (a.level === "warn" ? "⚠️" : "✅")}</span>
        <div><strong>${a.title}</strong><p>${a.msg}</p></div>
      </div>`).join("");

    // Mini slot grid
    $("dashSlotGrid").innerHTML = sys.plantResults.map((r) => `
      <button class="slot-mini-card" data-pick-plant="${r.plant.id}">
        <div class="slot-mini-top"><span>K${r.plant.channel}·#${r.plant.id}</span><span style="color:${scoreBarColor(r.eval.healthScore)};font-weight:700">${r.eval.healthScore}</span></div>
        <div class="slot-mini-name">${r.species.icon} ${r.species.name}</div>
        <div class="slot-mini-meta">${r.biomassG}g · %${r.progressPct}</div>
      </button>`).join("");

    if (dashTwin) dashTwin.updateData(activeSensors, sys, state.selectedPlantId);
    if (state.view === "dashboard") {
      HT.Charts.drawMiniOverviewChart($("dashMiniChart"), state.history);
    }
  }

  // ---- Render: What-If Simulation ----
  function buildSliderHTML(cfg) {
    const val = state.simParams[cfg.key];
    const base = state.sensors[cfg.key];
    const diff = val - base;
    const diffStr = Math.abs(diff) < (cfg.step || 0.01) / 2
      ? ""
      : `(${diff > 0 ? "+" : ""}${diff.toFixed(cfg.dec || 0)})`;
    return `<div class="slider-row">
      <div class="slider-top">
        <span>${cfg.label}</span>
        <span><span class="slider-val" id="sval-${cfg.key}">${val.toFixed(cfg.dec || 0)}${cfg.unit}</span><span class="slider-delta" id="sdel-${cfg.key}">${diffStr}</span></span>
      </div>
      <input type="range" data-sim-key="${cfg.key}" min="${cfg.min}" max="${cfg.max}" step="${cfg.step}" value="${val}">
    </div>`;
  }

  function initSimulationControls() {
    // Presets
    $("presetChips").innerHTML = HT.SIM_PRESETS.map((p) =>
      `<button class="chip-btn" data-preset="${p.id}">${p.label}</button>`
    ).join("");

    // Species target select
    const spOpts = Object.values(HT.SPECIES).map((s) => `<option value="${s.id}">${s.icon} ${s.name}</option>`).join("");
    $("simTargetSpecies").innerHTML = spOpts;
    $("simTargetSpecies").value = state.simSpecies;

    $("simSlidersNutrient").innerHTML = [
      { key: "ph", label: "pH Seviyesi", min: 4.0, max: 8.5, step: 0.05, dec: 2, unit: "" },
      { key: "ec", label: "EC (Elektriksel İletkenlik)", min: 0.2, max: 4.0, step: 0.05, dec: 2, unit: " mS/cm" },
      { key: "waterTemp", label: "Su Sıcaklığı", min: 10, max: 32, step: 0.2, dec: 1, unit: "°C" }
    ].map(buildSliderHTML).join("");

    $("simSlidersClimate").innerHTML = [
      { key: "airTemp", label: "Ortam Sıcaklığı", min: 10, max: 38, step: 0.2, dec: 1, unit: "°C" },
      { key: "humidity", label: "Bağıl Nem", min: 20, max: 95, step: 1, dec: 0, unit: "%" },
      { key: "co2", label: "CO₂ Seviyesi", min: 320, max: 1500, step: 10, dec: 0, unit: " ppm" }
    ].map(buildSliderHTML).join("");

    $("simSlidersLight").innerHTML = [
      { key: "ppfd", label: "LED PPFD Şiddeti", min: 0, max: 900, step: 10, dec: 0, unit: " µmol" },
      { key: "lightHours", label: "Fotoperiyot (Işık Süresi)", min: 4, max: 24, step: 0.5, dec: 1, unit: " sa" }
    ].map(buildSliderHTML).join("");

    $("simSlidersSystem").innerHTML = [
      { key: "do", label: "Çözünmüş O₂ (Hava Pompası)", min: 1.5, max: 12, step: 0.1, dec: 1, unit: " mg/L" },
      { key: "flowRate", label: "Pompa Akış Hızı", min: 0, max: 5, step: 0.1, dec: 1, unit: " L/dk" },
      { key: "waterLevel", label: "Tank Su Seviyesi", min: 10, max: 100, step: 1, dec: 0, unit: "%" }
    ].map(buildSliderHTML).join("") +
      `<label class="toggle-chip" style="margin-top:6px"><input type="checkbox" id="simPumpToggle" ${state.simParams.pumpOn ? "checked" : ""}><span>Devridaim Pompası Açık</span></label>`;

    // Slider bindings
    document.querySelectorAll("[data-sim-key]").forEach((el) => {
      el.addEventListener("input", () => {
        const key = el.dataset.simKey;
        state.simParams[key] = Number(el.value);
        if (key === "flowRate") state.simParams.pumpOn = state.simParams.flowRate > 0.05;
        syncSimSliderLabels();
        renderSimulation();
        if (state.displayMode === "sim") renderDashboard();
      });
    });

    $("simPumpToggle").addEventListener("change", (e) => {
      state.simParams.pumpOn = e.target.checked;
      if (!e.target.checked) state.simParams.flowRate = 0;
      else if (state.simParams.flowRate < 0.5) state.simParams.flowRate = 2.4;
      syncSimSliderLabels();
      renderSimulation();
    });
  }

  function syncSimSliderLabels() {
    const cfg = {
      ph: [2, ""], ec: [2, " mS/cm"], waterTemp: [1, "°C"], airTemp: [1, "°C"],
      humidity: [0, "%"], co2: [0, " ppm"], ppfd: [0, " µmol"], lightHours: [1, " sa"],
      do: [1, " mg/L"], flowRate: [1, " L/dk"], waterLevel: [0, "%"]
    };
    Object.keys(cfg).forEach((key) => {
      const valEl = $("sval-" + key);
      const delEl = $("sdel-" + key);
      const inp = document.querySelector(`[data-sim-key="${key}"]`);
      if (inp) inp.value = state.simParams[key];
      if (valEl) valEl.textContent = Number(state.simParams[key]).toFixed(cfg[key][0]) + cfg[key][1];
      if (delEl) {
        const d = state.simParams[key] - state.sensors[key];
        delEl.textContent = Math.abs(d) < 0.04 ? "" : `(${d > 0 ? "+" : ""}${d.toFixed(cfg[key][0])})`;
      }
    });
    const pt = $("simPumpToggle");
    if (pt) pt.checked = Boolean(state.simParams.pumpOn);
  }

  function renderSimulation() {
    const baseSys = HT.Model.evaluateSystem(state.plants, state.sensors);
    const simSys = HT.Model.evaluateSystem(state.plants, state.simParams);
    const proj = HT.Model.projectGrowth(state.sensors, state.simParams, state.simSpecies, state.simHorizon);
    const sp = HT.SPECIES[state.simSpecies] || HT.SPECIES.lettuce_butter;

    if (simTwin) simTwin.updateData(state.simParams, simSys, state.selectedPlantId);

    // Derived boxes
    const vpd = simSys.vpd;
    const vpdOk = vpd >= sp.vpdOpt[0] && vpd <= sp.vpdOpt[1];
    $("simDerivedVpd").innerHTML = `<span>Hesaplanan VPD: <strong class="mono">${vpd} kPa</strong></span><span class="badge ${vpdOk ? "badge-ok" : "badge-warn"}">${vpdOk ? "Optimal" : (vpd < sp.vpdOpt[0] ? "Nemli" : "Kuru")}</span>`;

    const dli = simSys.dli;
    const dliOk = dli >= sp.dliOpt[0] && dli <= sp.dliOpt[1];
    $("simDerivedDli").innerHTML = `<span>Günlük Işık (DLI): <strong class="mono">${dli} mol/m²/g</strong></span><span class="badge ${dliOk ? "badge-ok" : "badge-warn"}">${dliOk ? "Optimal" : (dli < sp.dliOpt[0] ? "Düşük" : "Yüksek")}</span>`;

    // A/B Delta cards
    const dCard = (label, cur, base, unit, dec, higherBetter) => {
      const diff = cur - base;
      const cls = Math.abs(diff) < 0.01 ? "neu" : ((diff > 0) === higherBetter ? "pos" : "neg");
      const sign = diff > 0 ? "+" : "";
      return `<div class="delta-card">
        <div class="delta-label">${label}</div>
        <div class="delta-val-row">
          <strong class="delta-main">${cur.toFixed(dec)}${unit}</strong>
          <span class="delta-diff ${cls}">${Math.abs(diff) < 0.01 ? "0" : sign + diff.toFixed(dec)}</span>
        </div>
        <div class="delta-base">Canlı: ${base.toFixed(dec)}${unit}</div>
      </div>`;
    };

    $("simDeltaGrid").innerHTML =
      dCard("Sağlık Skoru", simSys.healthScore, baseSys.healthScore, "%", 0, true) +
      dCard("Büyüme Hızı", simSys.growthRate, baseSys.growthRate, "×", 2, true) +
      dCard("Tahmini Verim", simSys.totalEstYieldKg, baseSys.totalEstYieldKg, " kg", 2, true) +
      dCard("Ort. Hasat Süresi", simSys.avgDaysLeft, baseSys.avgDaysLeft, " g", 0, false) +
      dCard("Günlük Enerji", simSys.energyKwhPerDay, baseSys.energyKwhPerDay, " kWh", 2, false);

    // Projection chart
    $("projChartSub").textContent = `${state.simHorizon} günlük tahmini ${sp.name} ağırlığı (g/bitki) · Canlı vs What-If`;
    if (state.view === "simulation") {
      HT.Charts.drawLineSeries($("simProjectionChart"), proj.labels, [
        { data: proj.baseMass, color: "#94a3b8", width: 2.2, dash: [6, 5] },
        { data: proj.simMass, color: "#34d399", width: 2.8, fill: "rgba(52,211,153,0.22)" }
      ], { yMin: 0 });
    }

    // Risks
    $("simRiskGrid").innerHTML = proj.simEv.risks.map((r) => {
      const col = r.value >= 55 ? "#f43f5e" : (r.value >= 30 ? "#f59e0b" : "#22c55e");
      return `<div class="risk-item">
        <div class="risk-item-top"><span>${r.label}</span><strong class="mono" style="color:${col}">%${r.value}</strong></div>
        <div class="bar-track"><div class="bar-fill" style="width:${r.value}%;background:${col}"></div></div>
        <p class="risk-desc">${r.desc}</p>
      </div>`;
    }).join("");

    renderSavedScenarios(baseSys);
  }

  function renderSavedScenarios(baseSys) {
    const tbody = $("savedScenariosBody");
    if (!state.savedScenarios.length) {
      tbody.innerHTML = `<tr><td colspan="9" class="muted" style="text-align:center;padding:18px;">Henüz kayıtlı senaryo yok. Parametreleri ayarlayıp <strong>"Senaryoyu Kaydet"</strong> butonuna tıklayın.</td></tr>`;
      return;
    }
    tbody.innerHTML = state.savedScenarios.map((sc, idx) => {
      const ev = HT.Model.evaluateSystem(state.plants, sc.params);
      const yDiff = ev.totalEstYieldKg - baseSys.totalEstYieldKg;
      return `<tr>
        <td><strong>${sc.name}</strong></td>
        <td class="mono">${sc.params.ph.toFixed(2)} / ${sc.params.ec.toFixed(2)}</td>
        <td class="mono">${sc.params.waterTemp.toFixed(1)}°C / ${sc.params.airTemp.toFixed(1)}°C</td>
        <td class="mono">%${Math.round(sc.params.humidity)} / ${ev.vpd}</td>
        <td class="mono">${Math.round(sc.params.ppfd)} / ${ev.dli}</td>
        <td><span class="badge ${badgeClass(ev.healthScore)}">${ev.healthScore}%</span></td>
        <td class="mono">${ev.growthRate.toFixed(2)}×</td>
        <td class="mono" style="color:${yDiff >= 0 ? "#34d399" : "#f43f5e"}">${yDiff >= 0 ? "+" : ""}${yDiff.toFixed(2)} kg</td>
        <td>
          <button class="btn btn-xs btn-ghost" data-load-sc="${idx}">Yükle</button>
          <button class="btn btn-xs btn-danger-ghost" data-del-sc="${idx}">Sil</button>
        </td>
      </tr>`;
    }).join("");
  }

  // ---- Render: Detailed Plant Inspection ----
  function renderPlantsView() {
    const activeSensors = state.displayMode === "sim" ? state.simParams : state.sensors;
    const sys = HT.Model.evaluateSystem(state.plants, activeSensors);

    // Filter dropdown populate once
    if (!$("plantFilterSpecies").dataset.filled) {
      const opts = Object.values(HT.SPECIES).map((s) => `<option value="${s.id}">${s.icon} ${s.name}</option>`).join("");
      $("plantFilterSpecies").innerHTML = `<option value="all">Tüm Türler</option>` + opts;
      $("piSpeciesSelect").innerHTML = opts;
      $("plantFilterSpecies").dataset.filled = "1";
    }

    const filtered = state.plantFilterSpecies === "all"
      ? sys.plantResults
      : sys.plantResults.filter((r) => r.species.id === state.plantFilterSpecies);

    $("plantRackSelector").innerHTML = filtered.map((r) => {
      const col = scoreBarColor(r.eval.healthScore);
      const sel = r.plant.id === state.selectedPlantId ? "selected" : "";
      return `<button class="rack-slot-btn ${sel}" data-select-plant="${r.plant.id}">
        <div class="rs-top"><span>Kanal ${r.plant.channel} · Yuva ${r.plant.pos}</span><span class="mono" style="color:${col};font-weight:700">${r.eval.healthScore}</span></div>
        <div class="rs-title">${r.species.icon} #${r.plant.id} ${r.species.name}</div>
        <div class="small muted">${r.stageName} · ${r.biomassG} g</div>
        <div class="bar-track rs-bar"><div class="bar-fill" style="width:${r.progressPct}%;background:${col}"></div></div>
      </button>`;
    }).join("");

    const sel = sys.plantResults.find((r) => r.plant.id === state.selectedPlantId) || sys.plantResults[0];
    if (!sel) return;
    const sp = sel.species;
    const ev = sel.eval;

    $("selectedPlantChip").textContent = `Seçili: #${sel.plant.id} ${sp.name}`;
    $("piTitle").textContent = `${sp.icon} Bitki #${sel.plant.id} — ${sp.name}`;
    $("piSubtitle").textContent = `${sp.latin} · Kanal ${sel.plant.channel} · Yuva ${sel.plant.pos} · ${sel.stageName}`;
    $("piHealthBadge").textContent = `${ev.healthScore} / 100`;
    $("piHealthBadge").className = "badge " + badgeClass(ev.healthScore);

    // Anatomy SVG
    $("plantAnatomyStage").innerHTML = HT.PlantInspector.renderAnatomySVG(sel, activeSensors, state.activeOrgan);
    document.querySelectorAll("#plantAnatomyStage .organ-hotspot").forEach((el) => {
      el.addEventListener("click", () => {
        state.activeOrgan = el.dataset.organ;
        renderPlantsView();
      });
    });

    // Organ tabs
    document.querySelectorAll(".organ-tab").forEach((t) => t.classList.toggle("active", t.dataset.organ === state.activeOrgan));
    const diag = HT.PlantInspector.getOrganDiagnostics(sel, activeSensors, state.activeOrgan);
    $("organDiagnosticBox").innerHTML = `
      <h4>${diag.title}</h4>
      <p>${diag.summary}</p>
      <div class="organ-metrics-inline">${diag.pills.map((p) => `<span class="organ-pill">${p}</span>`).join("")}</div>`;

    // Plant KPI grid
    $("piKpiGrid").innerHTML = `
      <div class="pi-kpi"><span>Tahmini Kütle</span><strong>${sel.biomassG} g</strong></div>
      <div class="pi-kpi"><span>Hasat Hedefi</span><strong>${sel.finalProjectedMassG} g</strong></div>
      <div class="pi-kpi"><span>Hasada Kalan</span><strong>${sel.daysLeft} gün</strong></div>
      <div class="pi-kpi"><span>Bitki Boyu</span><strong>${sel.heightCm} cm</strong></div>
      <div class="pi-kpi"><span>Yaprak Sayısı</span><strong>${sel.leaves} ad</strong></div>
      <div class="pi-kpi"><span>SPAD Klorofil</span><strong>${ev.spad}</strong></div>`;

    const stages = ["Fide", "Erken Gelişim", "Vejetatif", "Hasada Hazır"];
    $("piStageTimeline").innerHTML = stages.map((st, i) => {
      const cls = i < sel.stageIdx ? "done" : (i === sel.stageIdx ? "active" : "");
      return `<div class="stage-step ${cls}">${st}</div>`;
    }).join("");

    // Nutrient availability bars
    $("piNutrientBars").innerHTML = ev.nutrients.map((n) => {
      const col = n.pct >= 80 ? "#22c55e" : (n.pct >= 60 ? "#f59e0b" : "#f43f5e");
      return `<div class="bar-row">
        <div class="bar-row-top"><span>${n.name}</span><strong class="mono">%${n.pct}</strong></div>
        <div class="bar-track"><div class="bar-fill" style="width:${n.pct}%;background:${col}"></div></div>
      </div>`;
    }).join("");

    // Plant specific alerts
    const pRisks = ev.risks.filter((r) => r.value >= 25);
    $("piAlertsList").innerHTML = pRisks.length
      ? pRisks.map((r) => `<div class="alert-item ${r.value >= 55 ? "crit" : "warn"}"><span>${r.value >= 55 ? "🚨" : "⚠️"}</span><div><strong>${r.label} (%${r.value})</strong><p>${r.desc}</p></div></div>`).join("")
      : `<div class="alert-item ok"><span>✅</span><div><strong>Bitki Dengeli ve Sağlıklı</strong><p>${sp.name} için mevcut pH, EC, sıcaklık ve VPD aralığı oldukça uygun.</p></div></div>`;

    // Edit inputs (only sync when switching selection)
    if ($("piSaveBtn").dataset.loadedId !== String(sel.plant.id)) {
      $("piSpeciesSelect").value = sel.plant.species;
      $("piAgeInput").value = sel.plant.ageDays;
      $("piNoteInput").value = sel.plant.note || "";
      $("piSaveBtn").dataset.loadedId = String(sel.plant.id);
    }
  }

  // ---- Render: Telemetry ----
  function renderTelemetry() {
    if (state.view !== "telemetry") return;
    const m = state.chartMetric;
    const meta = HT.METRIC_META[m] || HT.METRIC_META.ph;
    const labels = state.history.map((r) => r.label);
    const data = state.history.map((r) => Number(r[m] || 0));

    HT.Charts.drawLineSeries($("telemetryMainChart"), labels, [
      { data, color: meta.color, width: 2.6, fill: meta.color + "33" }
    ], { optBand: meta.opt });

    if (data.length) {
      const min = Math.min(...data);
      const max = Math.max(...data);
      const avg = data.reduce((a, b) => a + b, 0) / data.length;
      const cur = data[data.length - 1];
      const dec = m === "ph" || m === "ec" || m === "flowRate" ? 2 : 1;
      $("telemetryStatsStrip").innerHTML = `
        <div class="stat-pill"><span>Güncel ${meta.label}</span><strong>${cur.toFixed(dec)} ${meta.unit}</strong></div>
        <div class="stat-pill"><span>Ortalama</span><strong>${avg.toFixed(dec)} ${meta.unit}</strong></div>
        <div class="stat-pill"><span>Minimum</span><strong>${min.toFixed(dec)} ${meta.unit}</strong></div>
        <div class="stat-pill"><span>Maksimum</span><strong>${max.toFixed(dec)} ${meta.unit}</strong></div>`;
    }

    const recent = state.history.slice(-30).reverse();
    $("telemetryTableBody").innerHTML = recent.map((r) => `<tr>
      <td>${r.label}</td>
      <td>${r.source}</td>
      <td>${Number(r.ph).toFixed(2)}</td>
      <td>${Number(r.ec).toFixed(2)}</td>
      <td>${Number(r.waterTemp).toFixed(1)}</td>
      <td>${Number(r.airTemp).toFixed(1)}</td>
      <td>${Math.round(r.humidity)}</td>
      <td>${r.vpd}</td>
      <td>${Math.round(r.ppfd)}</td>
      <td>${Math.round(r.co2)}</td>
      <td>${Number(r.do).toFixed(1)}</td>
      <td>%${Math.round(r.waterLevel)}</td>
    </tr>`).join("");
  }

  // ---- ESP32 Hub & Codegen ----
  function updateCodegen() {
    const checked = Array.from(document.querySelectorAll("#cgSensorChecks input:checked")).map((i) => i.value);
    const code = HT.Esp32.generateArduinoSketch({
      ssid: $("cgSsid").value.trim(),
      pass: $("cgPass").value.trim(),
      host: $("cgHost").value.trim(),
      interval: $("cgInterval").value,
      mode: $("cgMode").value,
      apiKey: $("espApiKey").value.trim(),
      sensors: checked
    });
    $("generatedInoCode").textContent = code;

    const srv = ($("espServerUrl").value.trim() || "http://localhost:8080").replace(/\/+$/, "");
    const keyPart = $("espApiKey").value.trim() ? ` -H "X-API-Key: ${$("espApiKey").value.trim()}"` : "";
    $("curlSnippet").textContent =
`curl -X POST ${srv}/api/sensor -H "Content-Type: application/json"${keyPart} -d "{\\"ph\\":5.9,\\"ec\\":1.6,\\"waterTemp\\":20.4,\\"airTemp\\":22.5,\\"humidity\\":63,\\"ppfd\\":300,\\"co2\\":700,\\"do\\":8.1,\\"waterLevel\\":84,\\"flowRate\\":2.5,\\"pumpOn\\":true}"`;
  }

  function appendEspLog(text, isErr) {
    const con = $("espConsole");
    if (!con) return;
    const line = document.createElement("div");
    line.className = "console-line" + (isErr ? " err" : "");
    line.innerHTML = `<span class="ts">${fmtTime(Date.now())}</span>${text.replace(/</g, "&lt;")}`;
    con.prepend(line);
    while (con.children.length > 55) con.removeChild(con.lastChild);
  }

  function exportCSV() {
    const headers = ["timestamp", "time", "source", "ph", "ec", "waterTemp", "airTemp", "humidity", "vpd", "ppfd", "co2", "do", "waterLevel", "flowRate"];
    const rows = state.history.map((r) => headers.map((h) => h === "time" ? r.label : (r[h] != null ? r[h] : "")).join(","));
    const csv = headers.join(",") + "\n" + rows.join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "hydrotwin_sensor_log.csv";
    a.click();
    showToast("CSV dosyası indirildi.");
  }

  function renderAll() {
    renderDashboard();
    if (state.view === "simulation") renderSimulation();
    if (state.view === "plants") renderPlantsView();
    if (state.view === "telemetry") renderTelemetry();
  }

  // ---- Global Event Binding ----
  function bindEvents() {
    // Nav
    document.querySelectorAll(".nav-item").forEach((b) => b.addEventListener("click", () => switchView(b.dataset.view)));
    document.querySelectorAll("[data-go-view]").forEach((b) => b.addEventListener("click", () => switchView(b.dataset.goView)));

    // 3D / 2D Switching & Camera Presets
    const setDashDim = (dim) => {
      state.dashDim = dim;
      dashTwin = dim === "2d" ? dashTwin2D : dashTwin3D;
      if (dashTwin3D) dashTwin3D.options.enabled = dim === "3d";
      if (dashTwin2D) dashTwin2D.options.enabled = dim === "2d";
      $("dashDim3DBtn").classList.toggle("active", dim === "3d");
      $("dashDim2DBtn").classList.toggle("active", dim === "2d");
      document.querySelectorAll('[data-cam-target="dash"], #dashAutoRotateBtn, #dashZoomHud').forEach((el) => {
        el.style.display = dim === "3d" ? "" : "none";
      });
      if ($("twinTooltip")) $("twinTooltip").hidden = true;
      if (dashTwin) {
        dashTwin.options.showRoots = $("twinShowRoots").checked;
        dashTwin.options.showLabels = $("twinShowLabels").checked;
        dashTwin.options.animate = $("twinAnimate").checked;
        dashTwin.resize();
      }
      renderDashboard();
    };
    $("dashDim3DBtn").addEventListener("click", () => setDashDim("3d"));
    $("dashDim2DBtn").addEventListener("click", () => setDashDim("2d"));

    document.querySelectorAll("[data-cam-preset]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const target = btn.dataset.camTarget;
        const preset = btn.dataset.camPreset;
        if (target === "dash" && dashTwin3D) {
          dashTwin3D.setPreset(preset);
          document.querySelectorAll('[data-cam-target="dash"]').forEach((b) => b.classList.remove("active"));
          btn.classList.add("active");
          $("dashAutoRotateBtn").classList.remove("active");
        } else if (target === "sim" && simTwin && simTwin.setPreset) {
          simTwin.setPreset(preset);
        }
      });
    });

    $("dashAutoRotateBtn").addEventListener("click", () => {
      if (!dashTwin3D) return;
      dashTwin3D.options.autoRotate = !dashTwin3D.options.autoRotate;
      $("dashAutoRotateBtn").classList.toggle("active", dashTwin3D.options.autoRotate);
    });
    $("dashZoomInBtn").addEventListener("click", () => { if (dashTwin3D) dashTwin3D.zoomBy(-120); });
    $("dashZoomOutBtn").addEventListener("click", () => { if (dashTwin3D) dashTwin3D.zoomBy(120); });
    $("dashCamResetBtn").addEventListener("click", () => {
      if (!dashTwin3D) return;
      dashTwin3D.setPreset("iso");
      document.querySelectorAll('[data-cam-target="dash"]').forEach((b) => b.classList.toggle("active", b.dataset.camPreset === "iso"));
      $("dashAutoRotateBtn").classList.remove("active");
    });

    // Theme
    $("themeToggle").addEventListener("click", () => applyTheme(state.theme === "dark" ? "light" : "dark"));

    // Live / What-If toggle on dashboard
    const setMode = (m) => {
      state.displayMode = m;
      $("modeLiveBtn").classList.toggle("active", m === "live");
      $("modeSimBtn").classList.toggle("active", m === "sim");
      renderAll();
    };
    $("modeLiveBtn").addEventListener("click", () => setMode("live"));
    $("modeSimBtn").addEventListener("click", () => setMode("sim"));
    $("dashExitSimBtn").addEventListener("click", () => setMode("live"));

    // Twin display options
    $("twinShowRoots").addEventListener("change", (e) => {
      if (dashTwin3D) dashTwin3D.options.showRoots = e.target.checked;
      if (dashTwin2D) dashTwin2D.options.showRoots = e.target.checked;
    });
    $("twinShowLabels").addEventListener("change", (e) => {
      if (dashTwin3D) dashTwin3D.options.showLabels = e.target.checked;
      if (dashTwin2D) dashTwin2D.options.showLabels = e.target.checked;
    });
    $("twinAnimate").addEventListener("change", (e) => {
      if (dashTwin3D) dashTwin3D.options.animate = e.target.checked;
      if (dashTwin2D) dashTwin2D.options.animate = e.target.checked;
      if (simTwin) simTwin.options.animate = e.target.checked;
    });

    // Delegated clicks (slot cards, presets, saved scenarios)
    document.addEventListener("click", (e) => {
      const pickDash = e.target.closest("[data-pick-plant]");
      if (pickDash) {
        state.selectedPlantId = Number(pickDash.dataset.pickPlant);
        $("piSaveBtn").dataset.loadedId = "";
        switchView("plants");
        return;
      }
      const selPlant = e.target.closest("[data-select-plant]");
      if (selPlant) {
        state.selectedPlantId = Number(selPlant.dataset.selectPlant);
        $("piSaveBtn").dataset.loadedId = "";
        renderPlantsView();
        return;
      }
      const presetBtn = e.target.closest("[data-preset]");
      if (presetBtn) {
        const preset = HT.SIM_PRESETS.find((p) => p.id === presetBtn.dataset.preset);
        if (preset) {
          state.simParams = Object.assign({}, state.simParams, preset.params);
          syncSimSliderLabels();
          renderSimulation();
          showToast(`"${preset.label}" senaryosu yüklendi.`);
        }
        return;
      }
      const loadSc = e.target.closest("[data-load-sc]");
      if (loadSc) {
        const sc = state.savedScenarios[Number(loadSc.dataset.loadSc)];
        if (sc) {
          state.simParams = Object.assign({}, sc.params);
          syncSimSliderLabels();
          renderSimulation();
          showToast(`"${sc.name}" yüklendi.`);
        }
        return;
      }
      const delSc = e.target.closest("[data-del-sc]");
      if (delSc) {
        state.savedScenarios.splice(Number(delSc.dataset.delSc), 1);
        saveStorage();
        renderSimulation();
      }
    });

    // Simulation top buttons
    $("simResetToLiveBtn").addEventListener("click", () => {
      state.simParams = Object.assign({}, state.sensors);
      syncSimSliderLabels();
      renderSimulation();
      showToast("Simülasyon canlı sensör değerlerine sıfırlandı.");
    });
    $("simAutoOptimizeBtn").addEventListener("click", () => {
      const opt = HT.Model.getOptimalParamsForSpecies(state.simSpecies);
      state.simParams = Object.assign({}, state.simParams, opt);
      syncSimSliderLabels();
      renderSimulation();
      showToast(`${HT.SPECIES[state.simSpecies].name} için optimal ayarlar uygulandı!`);
    });
    $("simSaveScenarioBtn").addEventListener("click", () => {
      const name = prompt("Bu senaryo için kısa bir ad girin:", `Senaryo ${state.savedScenarios.length + 1}`);
      if (!name) return;
      state.savedScenarios.unshift({ name: name.trim(), params: Object.assign({}, state.simParams) });
      saveStorage();
      renderSimulation();
      showToast(`"${name.trim()}" kaydedildi.`);
    });
    $("simTargetSpecies").addEventListener("change", (e) => {
      state.simSpecies = e.target.value;
      renderSimulation();
    });
    document.querySelectorAll("[data-horizon]").forEach((b) => {
      b.addEventListener("click", () => {
        document.querySelectorAll("[data-horizon]").forEach((x) => x.classList.remove("active"));
        b.classList.add("active");
        state.simHorizon = Number(b.dataset.horizon);
        renderSimulation();
      });
    });

    // Plant Inspector
    $("plantFilterSpecies").addEventListener("change", (e) => {
      state.plantFilterSpecies = e.target.value;
      renderPlantsView();
    });
    document.querySelectorAll(".organ-tab").forEach((b) => {
      b.addEventListener("click", () => {
        state.activeOrgan = b.dataset.organ;
        renderPlantsView();
      });
    });
    $("piSaveBtn").addEventListener("click", () => {
      const p = state.plants.find((x) => x.id === state.selectedPlantId);
      if (!p) return;
      p.species = $("piSpeciesSelect").value;
      p.ageDays = Math.max(0, Math.min(150, Number($("piAgeInput").value) || 0));
      p.note = $("piNoteInput").value.trim();
      saveStorage();
      renderAll();
      showToast(`Bitki #${p.id} güncellendi.`);
    });
    $("piHarvestResetBtn").addEventListener("click", () => {
      const p = state.plants.find((x) => x.id === state.selectedPlantId);
      if (!p) return;
      p.ageDays = 2;
      p.note = `Hasat sonrası yeni ${HT.SPECIES[p.species].name} fidesi dikildi.`;
      $("piSaveBtn").dataset.loadedId = "";
      saveStorage();
      renderAll();
      showToast(`Bitki #${p.id} hasat edildi ve yeni fide dikildi!`);
    });

    // Telemetry
    document.querySelectorAll("#chartMetricTabs [data-metric]").forEach((b) => {
      b.addEventListener("click", () => {
        document.querySelectorAll("#chartMetricTabs [data-metric]").forEach((x) => x.classList.remove("active"));
        b.classList.add("active");
        state.chartMetric = b.dataset.metric;
        renderTelemetry();
      });
    });
    $("exportCsvBtn").addEventListener("click", exportCSV);
    $("clearHistoryBtn").addEventListener("click", () => {
      state.history = [];
      pushHistory(state.sensors);
      renderTelemetry();
      showToast("Geçmiş temizlendi.");
    });

    // ESP32 Tabs & Controls
    document.querySelectorAll("#espMethodTabs .method-tab").forEach((b) => {
      b.addEventListener("click", () => {
        document.querySelectorAll("#espMethodTabs .method-tab").forEach((x) => x.classList.remove("active"));
        document.querySelectorAll(".method-pane").forEach((x) => x.classList.remove("active"));
        b.classList.add("active");
        $("pane-" + b.dataset.method).classList.add("active");
      });
    });

    $("serialSupportText").textContent = ("serial" in navigator)
      ? "✅ Destekleniyor (Chrome/Edge)"
      : "⚠️ Desteklenmiyor (Chrome/Edge kullanın)";

    $("espConnectServerBtn").addEventListener("click", () => {
      esp.connectServer($("espServerUrl").value.trim(), $("espPollMs").value, $("espApiKey").value.trim());
      showToast("Yerel API sunucusuna bağlanılıyor...");
    });
    $("espTestServerBtn").addEventListener("click", async () => {
      try {
        await esp.testServerOnce($("espServerUrl").value.trim(), $("espApiKey").value.trim());
        showToast("API sunucusu yanıt verdi!");
      } catch (err) {
        showToast("Sunucuya ulaşılamadı: " + err.message, "err");
      }
    });
    $("espSerialConnectBtn").addEventListener("click", async () => {
      try {
        $("espSerialDisconnectBtn").disabled = false;
        await esp.connectSerial($("espBaudRate").value);
      } catch (err) {
        $("espSerialDisconnectBtn").disabled = true;
        showToast(err.message, "err");
      }
    });
    $("espSerialDisconnectBtn").addEventListener("click", async () => {
      await esp.disconnectSerial();
      $("espSerialDisconnectBtn").disabled = true;
      esp.pause();
    });
    $("espConnectPullBtn").addEventListener("click", () => {
      const url = $("espPullUrl").value.trim();
      if (!url) { showToast("Geçerli bir ESP32 URL girin.", "warn"); return; }
      esp.connectPull(url);
      showToast("ESP32 bağlantısı başlatıldı.");
    });
    $("espDisconnectPullBtn").addEventListener("click", () => esp.pause());
    $("espStartDemoBtn").addEventListener("click", () => { esp.startDemo(); showToast("Demo akışı başlatıldı."); });
    $("espStopDemoBtn").addEventListener("click", () => { esp.pause(); showToast("Veri akışı duraklatıldı."); });
    $("clearEspLogBtn").addEventListener("click", () => { $("espConsole").innerHTML = ""; });

    const sampleJson = () => JSON.stringify({
      ph: Number((5.6 + Math.random() * 0.6).toFixed(2)),
      ec: Number((1.3 + Math.random() * 0.6).toFixed(2)),
      waterTemp: Number((19 + Math.random() * 3).toFixed(1)),
      airTemp: Number((21 + Math.random() * 4).toFixed(1)),
      humidity: Math.round(55 + Math.random() * 15),
      ppfd: Math.round(240 + Math.random() * 140),
      co2: Math.round(550 + Math.random() * 320),
      do: Number((6.8 + Math.random() * 1.8).toFixed(1)),
      waterLevel: Math.round(65 + Math.random() * 25),
      flowRate: 2.5,
      pumpOn: true
    }, null, 2);
    $("manualJsonInput").value = sampleJson();
    $("fillRandomJsonBtn").addEventListener("click", () => { $("manualJsonInput").value = sampleJson(); });
    $("sendManualJsonBtn").addEventListener("click", () => {
      try {
        const obj = JSON.parse($("manualJsonInput").value);
        esp.ingest(obj, "manuel-json");
        showToast("JSON verisi dijital ikize uygulandı!");
      } catch (err) {
        showToast("JSON formatı hatalı: " + err.message, "err");
      }
    });

    // Codegen reactive inputs
    ["cgSsid", "cgPass", "cgHost", "cgInterval", "cgMode", "espServerUrl", "espApiKey"].forEach((id) => {
      $(id).addEventListener("input", updateCodegen);
      $(id).addEventListener("change", updateCodegen);
    });
    document.querySelectorAll("#cgSensorChecks input").forEach((ch) => ch.addEventListener("change", updateCodegen));
    $("copyInoBtn").addEventListener("click", async () => {
      try {
        await navigator.clipboard.writeText($("generatedInoCode").textContent);
        showToast("Arduino kodu panoya kopyalandı!");
      } catch (_) {
        showToast("Kopyalama başarısız — kodu seçip Ctrl+C yapın.", "warn");
      }
    });
    $("downloadInoBtn").addEventListener("click", () => {
      const blob = new Blob([$("generatedInoCode").textContent], { type: "text/plain;charset=utf-8" });
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = "HydroTwin_ESP32.ino";
      a.click();
      showToast("HydroTwin_ESP32.ino indirildi.");
    });

    window.addEventListener("resize", () => {
      if (dashTwin) dashTwin.resize();
      if (simTwin) simTwin.resize();
      renderAll();
    });
  }

  // ---- Animation Loop ----
  function loop(now) {
    const dt = (now - lastFrame) / 1000;
    lastFrame = now;
    if (state.view === "dashboard" && dashTwin) dashTwin.render(dt);
    if (state.view === "simulation" && simTwin) simTwin.render(dt);
    requestAnimationFrame(loop);
  }

  // ---- Boot ----
  function init() {
    loadStorage();
    seedHistory();
    applyTheme(state.theme);

    // If served over http://localhost:PORT, prefill server URL automatically
    if (window.location.protocol.startsWith("http")) {
      $("espServerUrl").value = window.location.origin;
      $("cgHost").value = window.location.host;
    }

    const onPickPlant = (id) => {
      state.selectedPlantId = id;
      $("piSaveBtn").dataset.loadedId = "";
      switchView("plants");
    };
    dashTwin3D = new HT.Twin3DRenderer($("dashboardTwinCanvas"), $("twinTooltip"), {
      showRoots: true,
      showLabels: true,
      animate: true,
      autoRotate: false,
      onSelectPlant: onPickPlant
    });
    dashTwin2D = new HT.TwinRenderer($("dashboardTwinCanvas"), $("twinTooltip"), {
      showRoots: true,
      showLabels: true,
      animate: true,
      enabled: false,
      onSelectPlant: onPickPlant
    });
    dashTwin = dashTwin3D;

    simTwin = new HT.Twin3DRenderer($("simTwinCanvas"), $("simTwinTooltip"), {
      showRoots: true,
      showLabels: true,
      animate: true,
      autoRotate: false,
      onSelectPlant: onPickPlant
    });

    initSimulationControls();
    bindEvents();
    updateCodegen();

    esp = new HT.Esp32.Esp32Manager({
      getCurrent: () => state.sensors,
      onData: (normalized) => {
        state.sensors = normalized;
        pushHistory(normalized);
        renderAll();
      },
      onStatus: (st) => {
        $("connDot").dataset.status = st.status;
        $("espNavDot").dataset.status = st.status;
        $("espBigDot").dataset.status = st.status;
        $("connModeLabel").textContent = st.mode === "demo" ? "Demo" : (st.status === "connected" ? "Bağlı" : (st.status === "error" ? "Hata" : "Duraklatıldı"));
        $("connMetaText").textContent = `${st.packets} paket · kaynak: ${st.lastSource}`;
        $("espBigTitle").textContent = st.title;
        $("espBigDesc").textContent = st.desc;
        $("espPacketCount").textContent = String(st.packets);
        $("espErrorCount").textContent = String(st.errors);
        $("espLastSource").textContent = st.lastSource;
      },
      onLog: appendEspLog
    });

    // If served from our PowerShell HTTP server, check if ESP32 data is already available; otherwise run Demo
    esp.startDemo();
    renderAll();
    requestAnimationFrame(loop);

    // PWA Service Worker (yalnızca http/https üzerinde kaydet)
    if ("serviceWorker" in navigator && window.location.protocol.startsWith("http")) {
      navigator.serviceWorker.register("./sw.js").catch(() => {});
    }
  }

  document.addEventListener("DOMContentLoaded", init);
})(window.HT = window.HT || {});
