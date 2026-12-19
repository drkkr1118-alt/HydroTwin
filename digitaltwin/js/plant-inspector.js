/* ============================================================
   HydroTwin — Detaylı Bitki Anatomisi & Kesit İnceleme (SVG)
   ============================================================ */
(function (HT) {
  "use strict";

  function lerpHex(hexA, hexB, t) {
    const k = Math.max(0, Math.min(1, t));
    const a = parseInt(hexA.slice(1), 16);
    const b = parseInt(hexB.slice(1), 16);
    const r = Math.round(((a >> 16) & 255) + (((b >> 16) & 255) - ((a >> 16) & 255)) * k);
    const g = Math.round(((a >> 8) & 255) + (((b >> 8) & 255) - ((a >> 8) & 255)) * k);
    const bl = Math.round((a & 255) + ((b & 255) - (a & 255)) * k);
    return `rgb(${r},${g},${bl})`;
  }

  function renderAnatomySVG(pr, sensors, activeOrgan) {
    const sp = pr.species;
    const ev = pr.eval;
    const leafCol = lerpHex("#22c55e", "#d4c33f", ev.chlorosis * 0.8);
    const leafDark = lerpHex("#15803d", "#a16207", ev.chlorosis * 0.72);
    const rootCol = lerpHex("#e2e8f0", "#78350f", ev.rootDarkness * 0.88);
    const droop = ev.wilt * 24;
    const waterCol = sensors.ec > 2.4 ? "#0284c7" : "#0ea5e9";
    const glow = (org) => activeOrgan === org ? 'filter="drop-shadow(0 0 8px rgba(52,211,153,0.95))"' : "";

    const tipOverlay = ev.leafTipBurn > 0.22
      ? `<circle cx="96" cy="${110 + droop}" r="7" fill="#b45309" opacity="${Math.min(0.9, ev.leafTipBurn)}"/>
         <circle cx="304" cy="${110 + droop}" r="7" fill="#b45309" opacity="${Math.min(0.9, ev.leafTipBurn)}"/>`
      : "";

    const fruit = sp.leafShape === "berry"
      ? `<circle cx="166" cy="148" r="10" fill="#ef4444"/><circle cx="234" cy="154" r="9" fill="#ef4444"/>`
      : (sp.leafShape === "tomato"
        ? `<circle cx="170" cy="134" r="11" fill="#f97316"/><circle cx="236" cy="118" r="10" fill="#fb923c"/>`
        : "");

    return `
    <svg viewBox="0 0 400 360" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="${sp.name} anatomik kesit">
      <defs>
        <linearGradient id="piWaterGrad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="${waterCol}" stop-opacity="0.55"/>
          <stop offset="100%" stop-color="#0369a1" stop-opacity="0.82"/>
        </linearGradient>
        <linearGradient id="piLightCone" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#fde047" stop-opacity="${Math.min(0.32, sensors.ppfd / 1400)}"/>
          <stop offset="100%" stop-color="#fde047" stop-opacity="0"/>
        </linearGradient>
      </defs>

      <!-- LED Işık Konisi -->
      <rect x="85" y="10" width="230" height="8" rx="4" fill="#334155"/>
      <polygon points="100,18 300,18 370,190 30,190" fill="url(#piLightCone)"/>
      <text x="200" y="34" text-anchor="middle" fill="#fde68a" font-size="11" font-family="Consolas, monospace">PPFD ${Math.round(sensors.ppfd)} µmol · DLI ${ev.dli}</text>

      <!-- NFT Kanalı & Besin Suyu (Nutrient Zone) -->
      <g class="organ-hotspot" data-organ="nutrient" ${glow("nutrient")}>
        <rect x="24" y="218" width="352" height="106" rx="14" fill="#0e1e18" stroke="rgba(148,197,169,0.35)" stroke-width="2"/>
        <rect x="30" y="246" width="340" height="72" rx="10" fill="url(#piWaterGrad)"/>
        <!-- Besin iyonları -->
        <circle cx="84" cy="278" r="4" fill="#a78bfa"/><text x="92" y="281" fill="#e2e8f0" font-size="9">N</text>
        <circle cx="312" cy="268" r="4" fill="#38bdf8"/><text x="320" y="271" fill="#e2e8f0" font-size="9">K</text>
        <circle cx="300" cy="296" r="4" fill="#34d399"/><text x="308" y="299" fill="#e2e8f0" font-size="9">Ca</text>
        <circle cx="94" cy="304" r="3.5" fill="#fde047"/><text x="102" y="307" fill="#e2e8f0" font-size="9">Fe</text>
        <!-- Oksijen kabarcıkları -->
        <circle cx="130" cy="272" r="3" fill="#e0f2fe" opacity="0.75"/>
        <circle cx="264" cy="285" r="3.5" fill="#e0f2fe" opacity="0.75"/>
        <circle cx="152" cy="298" r="2.5" fill="#e0f2fe" opacity="0.7"/>
        <text x="200" y="344" text-anchor="middle" fill="#7dd3fc" font-size="11" font-family="Consolas, monospace">pH ${sensors.ph.toFixed(2)} · EC ${sensors.ec.toFixed(2)} · ${sensors.waterTemp.toFixed(1)}°C · DO ${ev.effectiveDO} mg/L</text>
      </g>

      <!-- Kök Sistemi -->
      <g class="organ-hotspot" data-organ="roots" ${glow("roots")} fill="none" stroke="${rootCol}" stroke-linecap="round">
        <path d="M188 228 Q170 256 156 304" stroke-width="3.2"/>
        <path d="M196 228 Q186 266 184 312" stroke-width="3.6"/>
        <path d="M204 228 Q214 268 212 310" stroke-width="3.6"/>
        <path d="M212 228 Q232 258 244 302" stroke-width="3.2"/>
        <path d="M180 248 Q158 266 140 286" stroke-width="2"/>
        <path d="M220 250 Q242 266 262 288" stroke-width="2"/>
        <path d="M174 274 Q162 292 164 308" stroke-width="1.6"/>
        <path d="M226 274 Q240 294 234 310" stroke-width="1.6"/>
        <path d="M195 268 Q176 286 172 302" stroke-width="1.5"/>
        <path d="M206 270 Q222 288 226 304" stroke-width="1.5"/>
      </g>

      <!-- File Saksı (Net Pot) -->
      <polygon points="168,205 232,205 224,234 176,234" fill="#1e293b" stroke="#475569" stroke-width="1.5"/>
      <line x1="176" y1="215" x2="224" y2="215" stroke="#475569" stroke-width="1"/>
      <line x1="178" y1="224" x2="222" y2="224" stroke="#475569" stroke-width="1"/>

      <!-- Gövde & Stoma / Taç -->
      <g class="organ-hotspot" data-organ="stem" ${glow("stem")}>
        <rect x="191" y="138" width="18" height="72" rx="8" fill="${leafDark}"/>
        <path d="M200 206 L200 120" stroke="#86efac" stroke-width="2" stroke-dasharray="4 4" opacity="0.7"/>
      </g>

      <!-- Yaprak Tacı (Canopy) -->
      <g class="organ-hotspot" data-organ="canopy" ${glow("canopy")}>
        <path d="M196 176 C142 ${156 + droop}, 102 ${134 + droop}, 94 ${108 + droop} C134 ${106 + droop}, 172 ${128 + droop * 0.5}, 198 164 Z" fill="${leafCol}"/>
        <path d="M204 176 C258 ${156 + droop}, 298 ${134 + droop}, 306 ${108 + droop} C266 ${106 + droop}, 228 ${128 + droop * 0.5}, 202 164 Z" fill="${leafCol}"/>
        <path d="M198 156 C146 ${124 + droop * 0.6}, 126 ${86 + droop * 0.4}, 148 ${64 + droop * 0.3} C178 ${82 + droop * 0.3}, 192 114, 200 148 Z" fill="${leafDark}"/>
        <path d="M202 156 C254 ${124 + droop * 0.6}, 274 ${86 + droop * 0.4}, 252 ${64 + droop * 0.3} C222 ${82 + droop * 0.3}, 208 114, 200 148 Z" fill="${leafDark}"/>
        <path d="M200 148 C176 112, 180 68, 200 50 C220 68, 224 112, 200 148 Z" fill="${leafCol}"/>
        <!-- Damar çizgileri -->
        <path d="M196 168 Q152 ${134 + droop * 0.6} 112 ${114 + droop}" stroke="#bbf7d0" stroke-width="1.2" fill="none" opacity="0.5"/>
        <path d="M204 168 Q248 ${134 + droop * 0.6} 288 ${114 + droop}" stroke="#bbf7d0" stroke-width="1.2" fill="none" opacity="0.5"/>
        ${tipOverlay}
        ${fruit}
      </g>

      <!-- Etkileşimli Nokta Göstergeleri -->
      <circle cx="200" cy="86" r="8" fill="#0b1711" stroke="#34d399" stroke-width="2" class="organ-hotspot" data-organ="canopy"/>
      <text x="200" y="90" text-anchor="middle" fill="#34d399" font-size="9" font-weight="bold" pointer-events="none">1</text>

      <circle cx="200" cy="184" r="8" fill="#0b1711" stroke="#fde047" stroke-width="2" class="organ-hotspot" data-organ="stem"/>
      <text x="200" y="188" text-anchor="middle" fill="#fde047" font-size="9" font-weight="bold" pointer-events="none">2</text>

      <circle cx="200" cy="274" r="8" fill="#0b1711" stroke="#e2e8f0" stroke-width="2" class="organ-hotspot" data-organ="roots"/>
      <text x="200" y="278" text-anchor="middle" fill="#e2e8f0" font-size="9" font-weight="bold" pointer-events="none">3</text>

      <circle cx="332" cy="284" r="8" fill="#0b1711" stroke="#38bdf8" stroke-width="2" class="organ-hotspot" data-organ="nutrient"/>
      <text x="332" y="288" text-anchor="middle" fill="#38bdf8" font-size="9" font-weight="bold" pointer-events="none">4</text>

      <!-- Sağ Etiketler -->
      <g font-size="10.5" fill="#9eb3a7" font-family="Segoe UI, sans-serif">
        <text x="312" y="88">Yapraklar (SPAD ${ev.spad})</text>
        <text x="242" y="188">Stoma / VPD ${ev.vpd}</text>
        <text x="246" y="254">Kök Sağlığı %${ev.rootHealth}</text>
      </g>
    </svg>`;
  }

  function getOrganDiagnostics(pr, sensors, organ) {
    const ev = pr.eval;
    const sp = pr.species;
    if (organ === "canopy") {
      const tipText = ev.leafTipBurn > 0.35 ? "Yaprak uçlarında yanıklık riski yüksek (EC/Ca dengesini kontrol edin)." : "Yaprak uçları sağlıklı, nekroz belirtisi yok.";
      const chText = ev.chlorosis > 0.3 ? "Kloroz (sararma) eğilimi mevcut; pH ve demir/azot erişimini gözden geçirin." : "Klorofil yoğunluğu canlı ve koyu yeşil.";
      return {
        title: "🌿 1. Yaprak Tacı & Fotosentez Analizi",
        summary: `${chText} ${tipText}`,
        pills: [
          `SPAD İndeksi: ${ev.spad}`,
          `Yaprak Sıcaklığı: ${ev.leafTempC}°C`,
          `DLI: ${ev.dli} mol/m²/g`,
          `Yaprak Sayısı: ${pr.leaves}`,
          `Önerilen PPFD: ${sp.ppfdOpt[0]}–${sp.ppfdOpt[1]}`
        ]
      };
    }
    if (organ === "stem") {
      const vpdMsg = ev.vpd > sp.vpdOpt[1] + 0.2
        ? "Hava fazla kuru; stomalar su kaybını önlemek için kısmen kapanıyor."
        : (ev.vpd < sp.vpdOpt[0] - 0.15 ? "Hava fazla nemli; terleme yavaşladı ve kalsiyum taşınımı düşebilir." : "Stoma açıklığı ve terleme (transpirasyon) ideal dengede.");
      return {
        title: "🪴 2. Gövde, Ksilem & Stoma İletimi",
        summary: vpdMsg,
        pills: [
          `VPD: ${ev.vpd} kPa`,
          `İdeal VPD: ${sp.vpdOpt[0]}–${sp.vpdOpt[1]}`,
          `Bitki Boyu: ${pr.heightCm} cm`,
          `Su Tüketimi: ${Math.round(ev.waterUseLPerPlant * 1000)} mL/g`,
          `CO₂: ${Math.round(sensors.co2)} ppm`
        ]
      };
    }
    if (organ === "roots") {
      const rMsg = ev.rootDarkness > 0.45
        ? "Köklerde oksijen stresi / kararma (Pythium) riski! Su sıcaklığını düşürüp hava taşını güçlendirin."
        : "Kökler beyaz/krem renkte, oksijen alımı ve besin emilim yüzeyi sağlıklı.";
      return {
        title: "🫧 3. Kök Bölgesi & Oksijenlenme",
        summary: rMsg,
        pills: [
          `Kök Sağlığı: ${ev.rootHealth}/100`,
          `Etkin DO: ${ev.effectiveDO} mg/L`,
          `Su °C: ${sensors.waterTemp.toFixed(1)}°C`,
          `İdeal Su: ${sp.waterTempOpt[0]}–${sp.waterTempOpt[1]}°C`,
          `Pompa: ${sensors.pumpOn ? sensors.flowRate.toFixed(1) + " L/dk" : "DURDU"}`
        ]
      };
    }
    // nutrient
    const lowNutrients = ev.nutrients.filter((n) => n.pct < 70).map((n) => n.key);
    const nMsg = lowNutrients.length
      ? `Mevcut pH (${sensors.ph.toFixed(2)}) nedeniyle ${lowNutrients.join(", ")} alımı azaldı.`
      : `pH ${sensors.ph.toFixed(2)} değerinde makro ve mikro elementlerin tamamı yüksek verimle emiliyor.`;
    return {
      title: "💧 4. Besin Filmi & İyon Emilimi",
      summary: nMsg,
      pills: [
        `pH: ${sensors.ph.toFixed(2)} (İdeal ${sp.phOpt[0]}–${sp.phOpt[1]})`,
        `EC: ${sensors.ec.toFixed(2)} mS/cm (İdeal ${sp.ecOpt[0]}–${sp.ecOpt[1]})`,
        `Besin Skoru: ${ev.nutrientHealth}/100`,
        `Tank Seviyesi: %${Math.round(sensors.waterLevel)}`
      ]
    };
  }

  HT.PlantInspector = {
    renderAnatomySVG,
    getOrganDiagnostics
  };
})(window.HT = window.HT || {});
