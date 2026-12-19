/* ============================================================
   HydroTwin — İnteraktif Canvas 2D Dijital İkiz Motoru
   3 Kanallı NFT Raf + Tank + Pompa + LED Barlar + Canlı Bitkiler
   ============================================================ */
(function (HT) {
  "use strict";

  function lerpColor(hexA, hexB, t) {
    const k = Math.max(0, Math.min(1, t));
    const a = parseInt(hexA.slice(1), 16);
    const b = parseInt(hexB.slice(1), 16);
    const r = Math.round(((a >> 16) & 255) + (((b >> 16) & 255) - ((a >> 16) & 255)) * k);
    const g = Math.round(((a >> 8) & 255) + (((b >> 8) & 255) - ((a >> 8) & 255)) * k);
    const bl = Math.round((a & 255) + ((b & 255) - (a & 255)) * k);
    return `rgb(${r},${g},${bl})`;
  }

  function healthColor(score) {
    if (score >= 80) return "#22c55e";
    if (score >= 55) return "#f59e0b";
    return "#f43f5e";
  }

  function roundRect(ctx, x, y, w, h, r) {
    const rr = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rr, y);
    ctx.arcTo(x + w, y, x + w, y + h, rr);
    ctx.arcTo(x + w, y + h, x, y + h, rr);
    ctx.arcTo(x, y + h, x, y, rr);
    ctx.arcTo(x, y, x + w, y, rr);
    ctx.closePath();
  }

  function TwinRenderer(canvas, tooltipEl, options) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d");
    this.tooltipEl = tooltipEl;
    this.options = Object.assign({
      showRoots: true,
      showLabels: true,
      animate: true,
      enabled: true,
      onSelectPlant: null
    }, options || {});
    this.hitBoxes = [];
    this.hoveredId = null;
    this.selectedPlantId = 1;
    this.time = 0;
    this.state = null; // { sensors, system }
    this.bubbles = [];
    this.mist = [];
    this.width = 800;
    this.height = 450;

    for (let i = 0; i < 28; i++) {
      this.bubbles.push({
        x: Math.random(),
        y: Math.random(),
        r: 1.5 + Math.random() * 2.8,
        speed: 0.25 + Math.random() * 0.45
      });
    }
    for (let i = 0; i < 26; i++) {
      this.mist.push({
        x: Math.random(),
        y: Math.random(),
        r: 16 + Math.random() * 24,
        vx: (Math.random() - 0.5) * 0.015,
        vy: -0.008 - Math.random() * 0.012
      });
    }

    this.bindEvents();
    this.resize();
  }

  TwinRenderer.prototype.resize = function () {
    const parent = this.canvas.parentElement;
    if (!parent) return;
    const rect = parent.getBoundingClientRect();
    if (rect.width < 10 || rect.height < 10) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.width = rect.width;
    this.height = rect.height;
    this.canvas.width = Math.round(rect.width * dpr);
    this.canvas.height = Math.round(rect.height * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  };

  TwinRenderer.prototype.bindEvents = function () {
    const self = this;
    this.canvas.addEventListener("mousemove", function (e) {
      if (!self.options.enabled) return;
      const rect = self.canvas.getBoundingClientRect();
      const mx = e.clientX - rect.left;
      const my = e.clientY - rect.top;
      let hit = null;
      for (let i = self.hitBoxes.length - 1; i >= 0; i--) {
        const b = self.hitBoxes[i];
        if (mx >= b.x && mx <= b.x + b.w && my >= b.y && my <= b.y + b.h) {
          hit = b;
          break;
        }
      }
      if (hit) {
        self.hoveredId = hit.id;
        self.canvas.style.cursor = "pointer";
        if (self.tooltipEl) {
          self.tooltipEl.hidden = false;
          self.tooltipEl.innerHTML = hit.html;
          const tx = Math.min(self.width - 230, Math.max(10, mx + 14));
          const ty = Math.min(self.height - 95, Math.max(10, my - 12));
          self.tooltipEl.style.left = tx + "px";
          self.tooltipEl.style.top = ty + "px";
        }
      } else {
        self.hoveredId = null;
        self.canvas.style.cursor = "default";
        if (self.tooltipEl) self.tooltipEl.hidden = true;
      }
    });

    this.canvas.addEventListener("mouseleave", function () {
      if (!self.options.enabled) return;
      self.hoveredId = null;
      if (self.tooltipEl) self.tooltipEl.hidden = true;
    });

    this.canvas.addEventListener("click", function () {
      if (!self.options.enabled) return;
      if (self.hoveredId && self.hoveredId.startsWith("plant-")) {
        const id = Number(self.hoveredId.replace("plant-", ""));
        self.selectedPlantId = id;
        if (typeof self.options.onSelectPlant === "function") {
          self.options.onSelectPlant(id);
        }
      }
    });
  };

  TwinRenderer.prototype.updateData = function (sensors, system, selectedPlantId) {
    this.state = { sensors, system };
    if (selectedPlantId != null) this.selectedPlantId = selectedPlantId;
  };

  TwinRenderer.prototype.render = function (dt) {
    if (!this.state) return;
    if (this.options.animate) {
      this.time += Math.min(dt, 0.05);
    }

    const ctx = this.ctx;
    const W = this.width;
    const H = this.height;
    const isLight = document.documentElement.getAttribute("data-theme") === "light";
    const s = this.state.sensors;
    const sys = this.state.system;
    this.hitBoxes = [];

    // 1. Arka Plan & İnce Mühendislik Izgarası
    ctx.clearRect(0, 0, W, H);
    const bgGrad = ctx.createLinearGradient(0, 0, 0, H);
    if (isLight) {
      bgGrad.addColorStop(0, "#eef6f1");
      bgGrad.addColorStop(1, "#dcebe3");
    } else {
      bgGrad.addColorStop(0, "#0b1711");
      bgGrad.addColorStop(0.65, "#08120d");
      bgGrad.addColorStop(1, "#060e0a");
    }
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, W, H);

    // Subtle grid
    ctx.strokeStyle = isLight ? "rgba(15,48,32,0.055)" : "rgba(148,197,169,0.055)";
    ctx.lineWidth = 1;
    const grid = 28;
    ctx.beginPath();
    for (let x = grid; x < W; x += grid) { ctx.moveTo(x, 0); ctx.lineTo(x, H); }
    for (let y = grid; y < H; y += grid) { ctx.moveTo(0, y); ctx.lineTo(W, y); }
    ctx.stroke();

    // Sıcaklık havası efekti
    if (s.airTemp > 27) {
      const heatAlpha = Math.min(0.18, (s.airTemp - 27) * 0.025);
      const hg = ctx.createRadialGradient(W * 0.55, H * 0.35, 30, W * 0.55, H * 0.35, W * 0.55);
      hg.addColorStop(0, `rgba(249,115,22,${heatAlpha})`);
      hg.addColorStop(1, "rgba(249,115,22,0)");
      ctx.fillStyle = hg;
      ctx.fillRect(0, 0, W, H);
    }

    // 2. Geometri hesapları
    const marginX = Math.max(24, W * 0.04);
    const tankW = Math.min(180, Math.max(122, W * 0.21));
    const tankH = Math.min(130, Math.max(95, H * 0.29));
    const tankX = marginX;
    const floorY = H - 24;
    const tankY = floorY - tankH;

    const rackX = tankX + tankW + Math.max(26, W * 0.045);
    const rackW = Math.max(240, W - rackX - marginX - 18);
    const rackTop = Math.max(26, H * 0.06);
    const rackBot = floorY;

    // Zemin çizgisi
    ctx.strokeStyle = isLight ? "rgba(15,48,32,0.18)" : "rgba(148,197,169,0.22)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(marginX * 0.5, floorY);
    ctx.lineTo(W - marginX * 0.5, floorY);
    ctx.stroke();

    // 3. Raf İskeleti (Alüminyum profil)
    ctx.fillStyle = isLight ? "#94a3b8" : "#24352d";
    const legW = 8;
    ctx.fillRect(rackX - 6, rackTop, legW, rackBot - rackTop);
    ctx.fillRect(rackX + rackW - 2, rackTop, legW, rackBot - rackTop);
    // Çapraz destek
    ctx.strokeStyle = isLight ? "rgba(100,116,139,0.35)" : "rgba(148,197,169,0.12)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(rackX - 2, rackTop + 14);
    ctx.lineTo(rackX + rackW + 2, rackTop + 14);
    ctx.stroke();

    // 3 NFT Kanal Y pozisyonları (yukarıdan aşağı: Kanal 1, 2, 3)
    const chAreaH = rackBot - rackTop - 28;
    const chGap = chAreaH / 3;
    const chH = Math.max(26, Math.min(34, chGap * 0.30));
    const ledIntensity = Math.max(0, Math.min(1, s.ppfd / 550));
    const flowActive = Boolean(s.pumpOn && s.flowRate > 0.05);
    const flowSpeed = flowActive ? (0.4 + s.flowRate * 0.55) : 0;

    // Su rengi (EC, pH, Su sıcaklığı ve alg riskine göre)
    const algaeFactor = Math.max(0, Math.min(1, ((s.waterTemp > 22 ? (s.waterTemp - 22) * 0.08 : 0) + (flowActive ? 0 : 0.25))));
    let waterHex = "#0ea5e9";
    if (s.ec > 2.5) waterHex = "#0284c7";
    const waterColor = lerpColor(waterHex, "#22c55e", algaeFactor * 0.65);

    const channels = [0, 1, 2].map((i) => ({
      idx: i + 1,
      x: rackX + 12,
      w: rackW - 24,
      y: rackTop + chGap * (i + 0.66),
      h: chH,
      ledY: rackTop + chGap * i + 18
    }));

    // 4. Besin Boruları (Tank -> Pompa -> Kanallar -> Dönüş -> Tank)
    this.drawPipes(ctx, tankX, tankY, tankW, tankH, channels, waterColor, flowActive, flowSpeed, isLight);

    // 5. Ana Besin Tankı (Sol Alt)
    this.drawTank(ctx, tankX, tankY, tankW, tankH, s, sys, waterColor, flowActive, isLight);

    // 6. Her Kanal için: LED Bar + Işık Konisi + Kanal Kesiti + Bitkiler + Kökler
    for (let c = 0; c < channels.length; c++) {
      const ch = channels[c];

      // LED Bar & Işık Konisi
      this.drawLedBar(ctx, ch, ledIntensity, s.ppfd, isLight);

      // Kanal Gövdesi (NFT)
      roundRect(ctx, ch.x, ch.y, ch.w, ch.h, 8);
      ctx.fillStyle = isLight ? "#dbe7e0" : "#15251d";
      ctx.fill();
      ctx.strokeStyle = isLight ? "rgba(15,48,32,0.28)" : "rgba(148,197,169,0.28)";
      ctx.lineWidth = 1.5;
      ctx.stroke();

      // Akan su filmi (kanal alt yarısı)
      const filmY = ch.y + ch.h * 0.42;
      const filmH = ch.h * 0.54;
      ctx.save();
      roundRect(ctx, ch.x + 2, ch.y + 2, ch.w - 4, ch.h - 4, 6);
      ctx.clip();
      ctx.fillStyle = waterColor;
      ctx.globalAlpha = flowActive ? 0.48 : 0.25;
      ctx.fillRect(ch.x, filmY, ch.w, filmH);

      // Akış çizgileri / damlalar
      if (flowActive) {
        ctx.globalAlpha = 0.85;
        ctx.strokeStyle = "#e0f2fe";
        ctx.lineWidth = 1.5;
        const dashOffset = (this.time * 55 * flowSpeed) % 36;
        for (let px = ch.x - 36 + dashOffset; px < ch.x + ch.w; px += 36) {
          ctx.beginPath();
          ctx.moveTo(px, filmY + filmH * 0.45);
          ctx.lineTo(px + 14, filmY + filmH * 0.45);
          ctx.stroke();
        }
      }
      ctx.restore();

      // Kanal etiketi
      if (this.options.showLabels) {
        ctx.fillStyle = isLight ? "#334e40" : "#8ba897";
        ctx.font = "600 10px 'Segoe UI', sans-serif";
        ctx.fillText(`KANAL ${ch.idx}`, ch.x + 6, ch.y - 5);
      }

      // 4 Bitki yuvası
      const chPlants = sys.plantResults.filter((r) => r.plant.channel === ch.idx);
      const slotStep = ch.w / 4;
      for (let p = 0; p < chPlants.length; p++) {
        const pr = chPlants[p];
        const px = ch.x + slotStep * (p + 0.5);
        this.drawPlant(ctx, px, ch.y, ch.h, pr, isLight);
      }
    }

    // 7. Yüksek Nem / Buhar Efekti
    if (s.humidity > 72) {
      const mAlpha = Math.min(0.26, ((s.humidity - 72) / 28) * 0.26);
      ctx.save();
      for (let i = 0; i < this.mist.length; i++) {
        const m = this.mist[i];
        if (this.options.animate) {
          m.x += m.vx * dt;
          m.y += m.vy * dt;
          if (m.y < -0.1) { m.y = 1.05; m.x = Math.random(); }
          if (m.x < -0.1) m.x = 1.1;
          if (m.x > 1.1) m.x = -0.1;
        }
        const gx = rackX + m.x * rackW;
        const gy = rackTop + m.y * (rackBot - rackTop);
        const mg = ctx.createRadialGradient(gx, gy, 2, gx, gy, m.r);
        mg.addColorStop(0, `rgba(186,230,253,${mAlpha})`);
        mg.addColorStop(1, "rgba(186,230,253,0)");
        ctx.fillStyle = mg;
        ctx.beginPath();
        ctx.arc(gx, gy, m.r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // 8. Ortam Sensör Kutusu (ESP32 düğümü)
    this.drawEspNode(ctx, tankX + 4, rackTop + 14, tankW - 8, s, isLight);
  };

  TwinRenderer.prototype.drawLedBar = function (ctx, ch, intensity, ppfd, isLight) {
    // Işık konisi
    if (intensity > 0.04) {
      const coneGrad = ctx.createLinearGradient(0, ch.ledY + 6, 0, ch.y + 4);
      const a = 0.05 + intensity * 0.24;
      coneGrad.addColorStop(0, `rgba(253, 224, 71, ${a})`);
      coneGrad.addColorStop(0.55, `rgba(192, 132, 252, ${a * 0.45})`);
      coneGrad.addColorStop(1, "rgba(253, 224, 71, 0)");
      ctx.fillStyle = coneGrad;
      ctx.beginPath();
      ctx.moveTo(ch.x + 14, ch.ledY + 6);
      ctx.lineTo(ch.x + ch.w - 14, ch.ledY + 6);
      ctx.lineTo(ch.x + ch.w, ch.y + 4);
      ctx.lineTo(ch.x, ch.y + 4);
      ctx.closePath();
      ctx.fill();
    }

    // Bar gövdesi
    roundRect(ctx, ch.x + 8, ch.ledY, ch.w - 16, 7, 3.5);
    ctx.fillStyle = isLight ? "#475569" : "#2b3b34";
    ctx.fill();

    // Diyotlar
    const diodes = 14;
    for (let d = 0; d < diodes; d++) {
      const dx = ch.x + 22 + (d / (diodes - 1)) * (ch.w - 44);
      const isBlue = d % 4 === 1;
      const isRed = d % 4 === 3;
      const color = isBlue ? "#60a5fa" : (isRed ? "#fb7185" : "#fef08a");
      ctx.fillStyle = intensity > 0.05 ? color : "#475569";
      ctx.globalAlpha = intensity > 0.05 ? 0.5 + intensity * 0.5 : 0.4;
      ctx.beginPath();
      ctx.arc(dx, ch.ledY + 6.8, 2.2, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    if (this.options.showLabels && ch.idx === 1) {
      ctx.fillStyle = isLight ? "#334e40" : "#fde68a";
      ctx.font = "600 10px 'Cascadia Code', monospace";
      ctx.fillText(`LED ${Math.round(ppfd)} µmol`, ch.x + ch.w - 94, ch.ledY - 4);
    }

    this.hitBoxes.push({
      id: `led-${ch.idx}`,
      x: ch.x + 8,
      y: ch.ledY - 4,
      w: ch.w - 16,
      h: 14,
      html: `<strong>LED Bar · Kanal ${ch.idx}</strong><br>PPFD: <b>${Math.round(ppfd)} µmol/m²/s</b><br>Yoğunluk: %${Math.round(intensity * 100)}`
    });
  };

  TwinRenderer.prototype.drawPipes = function (ctx, tx, ty, tw, th, channels, waterColor, active, speed, isLight) {
    const supplyX = tx + tw + 18;
    const returnX = channels[0].x + channels[0].w + 14;
    const topY = channels[0].y + channels[0].h * 0.65;
    const botY = ty + th * 0.78;

    // Boru arka planları
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.strokeStyle = isLight ? "#94a3b8" : "#22342c";
    ctx.lineWidth = 8;

    // Besleme hattı (Tank -> dikey -> kanallar)
    ctx.beginPath();
    ctx.moveTo(tx + tw - 8, ty + th * 0.3);
    ctx.lineTo(supplyX, ty + th * 0.3);
    ctx.lineTo(supplyX, topY);
    for (let i = 0; i < channels.length; i++) {
      const cy = channels[i].y + channels[i].h * 0.65;
      ctx.moveTo(supplyX, cy);
      ctx.lineTo(channels[i].x + 2, cy);
    }
    ctx.stroke();

    // Dönüş hattı (kanallar -> sağ dikey -> tank altı)
    ctx.beginPath();
    for (let i = 0; i < channels.length; i++) {
      const cy = channels[i].y + channels[i].h * 0.72;
      ctx.moveTo(channels[i].x + channels[i].w - 2, cy);
      ctx.lineTo(returnX, cy);
    }
    ctx.moveTo(returnX, topY + 2);
    ctx.lineTo(returnX, botY);
    ctx.lineTo(tx + tw - 6, botY);
    ctx.stroke();

    // Akan su animasyonu (kesik çizgi)
    if (active) {
      ctx.strokeStyle = waterColor;
      ctx.lineWidth = 3.5;
      ctx.setLineDash([7, 9]);
      ctx.lineDashOffset = -this.time * 42 * speed;
      ctx.beginPath();
      ctx.moveTo(tx + tw - 8, ty + th * 0.3);
      ctx.lineTo(supplyX, ty + th * 0.3);
      ctx.lineTo(supplyX, topY);
      ctx.stroke();

      ctx.lineDashOffset = -this.time * 36 * speed;
      ctx.beginPath();
      ctx.moveTo(returnX, topY + 4);
      ctx.lineTo(returnX, botY);
      ctx.lineTo(tx + tw - 6, botY);
      ctx.stroke();
      ctx.setLineDash([]);
    }
  };

  TwinRenderer.prototype.drawTank = function (ctx, x, y, w, h, s, sys, waterColor, flowActive, isLight) {
    // Dış gövde
    roundRect(ctx, x, y, w, h, 14);
    ctx.fillStyle = isLight ? "#dbe7e0" : "#111f19";
    ctx.fill();
    ctx.strokeStyle = isLight ? "rgba(15,48,32,0.32)" : "rgba(148,197,169,0.35)";
    ctx.lineWidth = 2;
    ctx.stroke();

    // Su seviyesi
    const lvl = Math.max(0.06, Math.min(0.95, s.waterLevel / 100));
    const waterTop = y + h - h * lvl;

    ctx.save();
    roundRect(ctx, x + 3, y + 3, w - 6, h - 6, 11);
    ctx.clip();

    // Dalgalı yüzey
    ctx.beginPath();
    ctx.moveTo(x, y + h);
    for (let px = 0; px <= w; px += 8) {
      const wave = flowActive ? Math.sin(this.time * 3.5 + px * 0.08) * 2.5 : 0;
      ctx.lineTo(x + px, waterTop + wave);
    }
    ctx.lineTo(x + w, y + h);
    ctx.closePath();
    const wg = ctx.createLinearGradient(0, waterTop, 0, y + h);
    wg.addColorStop(0, waterColor);
    wg.addColorStop(1, s.waterTemp > 25 ? "#b45309" : "#0369a1");
    ctx.globalAlpha = 0.72;
    ctx.fillStyle = wg;
    ctx.fill();

    // Oksijen kabarcıkları
    const doRatio = Math.max(0.15, Math.min(1, sys.effectiveDO / 9.5));
    const bubbleCount = Math.round(this.bubbles.length * (s.pumpOn ? doRatio : 0.12));
    ctx.globalAlpha = 0.75;
    ctx.fillStyle = "#e0f2fe";
    for (let i = 0; i < bubbleCount; i++) {
      const b = this.bubbles[i];
      if (this.options.animate) {
        b.y -= b.speed * 0.014;
        if (b.y < 0) { b.y = 1; b.x = Math.random(); }
      }
      const bx = x + 16 + b.x * (w - 32);
      const by = waterTop + 6 + b.y * (y + h - waterTop - 16);
      if (by > waterTop + 2 && by < y + h - 8) {
        ctx.beginPath();
        ctx.arc(bx, by, b.r, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Dalgıç Pompa
    const pumpX = x + w - 42;
    const pumpY = y + h - 30;
    roundRect(ctx, pumpX, pumpY, 28, 22, 5);
    ctx.globalAlpha = 1;
    ctx.fillStyle = s.pumpOn ? "#1e293b" : "#7f1d1d";
    ctx.fill();
    ctx.strokeStyle = s.pumpOn ? "#34d399" : "#f43f5e";
    ctx.lineWidth = 1.5;
    ctx.stroke();

    // Sensör Probları (pH, EC, Temp)
    const probes = [
      { ox: 22, color: "#a78bfa" },
      { ox: 36, color: "#38bdf8" },
      { ox: 50, color: "#f97316" }
    ];
    probes.forEach((p) => {
      ctx.fillStyle = p.color;
      ctx.fillRect(x + p.ox, y - 4, 4, 38);
    });

    ctx.restore();

    // Tank Üst Bilgi Etiketi
    if (this.options.showLabels) {
      ctx.fillStyle = isLight ? "#0e1f16" : "#e2f2e8";
      ctx.font = "700 11px 'Segoe UI', sans-serif";
      ctx.fillText("BESİN TANKI", x + 12, y - 10);
      ctx.font = "700 11px 'Cascadia Code', monospace";
      ctx.fillStyle = s.waterLevel < 30 ? "#f43f5e" : (isLight ? "#0369a1" : "#7dd3fc");
      ctx.fillText(`%${Math.round(s.waterLevel)}`, x + w - 38, y - 10);

      // Tank içi kısa telemetry
      ctx.fillStyle = "#f0f9ff";
      ctx.font = "600 10.5px 'Cascadia Code', monospace";
      ctx.fillText(`pH ${s.ph.toFixed(2)}`, x + 12, y + h - 42);
      ctx.fillText(`EC ${s.ec.toFixed(2)}`, x + 12, y + h - 27);
      ctx.fillText(`${s.waterTemp.toFixed(1)}°C`, x + 12, y + h - 12);
    }

    this.hitBoxes.push({
      id: "tank",
      x, y, w, h,
      html: `<strong>Ana Besin Tankı</strong><br>Seviye: <b>%${Math.round(s.waterLevel)}</b> · Akış: <b>${s.pumpOn ? s.flowRate.toFixed(1) + " L/dk" : "KAPALI"}</b><br>pH: <b>${s.ph.toFixed(2)}</b> · EC: <b>${s.ec.toFixed(2)} mS/cm</b><br>Su: <b>${s.waterTemp.toFixed(1)}°C</b> · DO: <b>${sys.effectiveDO} mg/L</b>`
    });
  };

  TwinRenderer.prototype.drawEspNode = function (ctx, x, y, w, s, isLight) {
    const h = 86;
    roundRect(ctx, x, y, w, h, 12);
    ctx.fillStyle = isLight ? "#f8fafc" : "#111f19";
    ctx.fill();
    ctx.strokeStyle = isLight ? "rgba(15,48,32,0.22)" : "rgba(52,211,153,0.32)";
    ctx.lineWidth = 1.4;
    ctx.stroke();

    // Başlık & LED
    const blink = (Math.sin(this.time * 4) + 1) / 2;
    ctx.fillStyle = s.pumpOn ? `rgba(52,211,153,${0.45 + blink * 0.55})` : "#f43f5e";
    ctx.beginPath();
    ctx.arc(x + 14, y + 17, 4, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = isLight ? "#0e1f16" : "#ecfdf5";
    ctx.font = "700 11px 'Segoe UI', sans-serif";
    ctx.fillText("ESP32 İKLİM DÜĞÜMÜ", x + 24, y + 21);

    ctx.font = "600 10.5px 'Cascadia Code', monospace";
    ctx.fillStyle = isLight ? "#334e40" : "#b6cabd";
    const vpd = HT.Model.calcVPD(s.airTemp, s.humidity);
    ctx.fillText(`Hava: ${s.airTemp.toFixed(1)}°C`, x + 12, y + 42);
    ctx.fillText(`Nem:  %${Math.round(s.humidity)}`, x + 12, y + 57);
    ctx.fillText(`CO₂:  ${Math.round(s.co2)} ppm`, x + 12, y + 72);
    ctx.fillStyle = vpd > 1.4 || vpd < 0.5 ? "#f59e0b" : "#34d399";
    ctx.fillText(`VPD ${vpd}`, x + w - 58, y + 42);

    this.hitBoxes.push({
      id: "esp-node",
      x, y, w, h,
      html: `<strong>ESP32 Ortam Sensörü</strong><br>Hava: <b>${s.airTemp.toFixed(1)}°C</b> · Nem: <b>%${Math.round(s.humidity)}</b><br>VPD: <b>${vpd} kPa</b> · CO₂: <b>${Math.round(s.co2)} ppm</b><br>Kaynak: <b>${s.source || "demo"}</b>`
    });
  };

  TwinRenderer.prototype.drawPlant = function (ctx, cx, chY, chH, pr, isLight) {
    const sp = pr.species;
    const ev = pr.eval;
    const isSelected = pr.plant.id === this.selectedPlantId;
    const isHovered = this.hoveredId === `plant-${pr.plant.id}`;
    const progress = Math.max(0.2, pr.progressPct / 100);
    const scale = 0.52 + progress * 0.62;
    const sway = this.options.animate ? Math.sin(this.time * 1.4 + pr.plant.id * 1.1) * (1.2 + ev.wilt * 2) : 0;

    // 1. Kök Sistemi (kanal kesitinde görünür)
    if (this.options.showRoots) {
      const rootColor = lerpColor(isLight ? "#cbd5e1" : "#f1f5f9", "#78350f", ev.rootDarkness * 0.85);
      ctx.save();
      ctx.strokeStyle = rootColor;
      ctx.lineWidth = 1.4;
      ctx.globalAlpha = 0.88;
      const strands = 5;
      for (let i = 0; i < strands; i++) {
        const rx = cx + (i - (strands - 1) / 2) * 3.5;
        const rLen = (chH * 0.48 + progress * chH * 0.34) * (0.78 + (i % 2) * 0.22);
        const wave = this.options.animate ? Math.sin(this.time * 2.4 + pr.plant.id + i) * (ev.rootDarkness > 0.5 ? 0.5 : 2.2) : 0;
        ctx.beginPath();
        ctx.moveTo(rx, chY + 2);
        ctx.quadraticCurveTo(rx + wave, chY + rLen * 0.55, rx + wave * 1.4, chY + rLen);
        ctx.stroke();
      }
      ctx.restore();
    }

    // 2. Net pot (file saksı)
    ctx.fillStyle = "#1e293b";
    ctx.beginPath();
    ctx.moveTo(cx - 10, chY - 1);
    ctx.lineTo(cx + 10, chY - 1);
    ctx.lineTo(cx + 7, chY + 6);
    ctx.lineTo(cx - 7, chY + 6);
    ctx.closePath();
    ctx.fill();

    // 3. Seçili / hover halkası
    if (isSelected || isHovered) {
      ctx.save();
      ctx.strokeStyle = isSelected ? "#34d399" : "#38bdf8";
      ctx.lineWidth = isSelected ? 2 : 1.4;
      ctx.setLineDash(isSelected ? [] : [3, 3]);
      ctx.beginPath();
      ctx.ellipse(cx, chY - 22 * scale, 26 * scale, 24 * scale, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // 4. Yaprak Rengi (chlorosis ile sararma)
    const healthyHex = sp.leafShape === "tomato" ? "#16a34a" : (sp.leafShape === "berry" ? "#15803d" : sp.color);
    const leafCol = lerpColor(healthyHex, "#d4c33f", ev.chlorosis * 0.78);
    const darkLeaf = lerpColor(leafCol, "#052e16", 0.35);
    const droopAngle = ev.wilt * 0.52;

    // 5. Yaprak Çizimi
    ctx.save();
    ctx.translate(cx, chY - 1);
    ctx.rotate(sway * 0.025);

    const leafCount = sp.leafShape === "tomato" ? 6 : 5;
    for (let i = 0; i < leafCount; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const tier = Math.floor(i / 2);
      const baseAngle = side * (0.45 + tier * 0.38) + side * droopAngle;
      const len = (17 + (tier === 0 ? 7 : 2)) * scale;
      const wid = (sp.leafShape === "round" ? 9.5 : 7.2) * scale;

      ctx.save();
      ctx.translate(0, -tier * 8 * scale - 2);
      ctx.rotate(baseAngle);
      ctx.fillStyle = tier === 0 ? leafCol : darkLeaf;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.bezierCurveTo(-wid, -len * 0.35, -wid * 0.85, -len * 0.9, 0, -len);
      ctx.bezierCurveTo(wid * 0.85, -len * 0.9, wid, -len * 0.35, 0, 0);
      ctx.fill();

      // Yaprak ucu yanıklığı
      if (ev.leafTipBurn > 0.25) {
        ctx.fillStyle = `rgba(180,83,9,${Math.min(0.95, ev.leafTipBurn)})`;
        ctx.beginPath();
        ctx.arc(0, -len + 2, 2.6 * scale, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // Merkez tomurcuk / meyve detayı
    if (sp.leafShape === "berry" && progress > 0.45) {
      ctx.fillStyle = "#ef4444";
      ctx.beginPath();
      ctx.arc(-6 * scale, -10 * scale, 3.6 * scale, 0, Math.PI * 2);
      ctx.arc(7 * scale, -13 * scale, 3.2 * scale, 0, Math.PI * 2);
      ctx.fill();
    } else if (sp.leafShape === "tomato" && progress > 0.42) {
      ctx.fillStyle = "#f97316";
      ctx.beginPath();
      ctx.arc(6 * scale, -17 * scale, 4 * scale, 0, Math.PI * 2);
      ctx.arc(-5 * scale, -24 * scale, 3.4 * scale, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.fillStyle = lerpColor(leafCol, "#bbf7d0", 0.35);
      ctx.beginPath();
      ctx.ellipse(0, -14 * scale, 7 * scale, 9 * scale, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    // 6. Mini Sağlık Noktası
    const hCol = healthColor(ev.healthScore);
    ctx.fillStyle = hCol;
    ctx.beginPath();
    ctx.arc(cx, chY + chH - 5, 3.5, 0, Math.PI * 2);
    ctx.fill();

    // Hit box
    const boxW = Math.max(44, 54 * scale);
    const boxH = Math.max(54, 48 * scale + chH);
    this.hitBoxes.push({
      id: `plant-${pr.plant.id}`,
      x: cx - boxW / 2,
      y: chY - 40 * scale,
      w: boxW,
      h: boxH,
      html: `<strong>${sp.icon} #${pr.plant.id} ${sp.name}</strong><br>Sağlık: <b style="color:${hCol}">${ev.healthScore}/100</b> · ${pr.stageName}<br>Kütle: <b>${pr.biomassG} g</b> · Yaprak: <b>${pr.leaves}</b><br>Hasada Kalan: <b>${pr.daysLeft} gün</b><br><span style="color:#34d399;font-size:11px">Detay için tıklayın →</span>`
    });
  };

  HT.TwinRenderer = TwinRenderer;
})(window.HT = window.HT || {});
