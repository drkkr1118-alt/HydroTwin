/* ============================================================
   HydroTwin — İnteraktif 3D Dijital İkiz Motoru (Sıfır Bağımlılık)
   Orbit kamera (sürükle = döndür, tekerlek = yakınlaştır, tıkla = bitki seç)
   3 NFT Kanalı + Saydam Su Tankı + Pompa + Borular + LED Barlar + 3D Bitkiler
   ============================================================ */
(function (HT) {
  "use strict";

  function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }

  function lerpColor(hexA, hexB, t) {
    const k = clamp(t, 0, 1);
    const a = parseInt(hexA.slice(1), 16);
    const b = parseInt(hexB.slice(1), 16);
    const ar = (a >> 16) & 255, ag = (a >> 8) & 255, ab = a & 255;
    const br = (b >> 16) & 255, bg = (b >> 8) & 255, bb = b & 255;
    return [
      Math.round(ar + (br - ar) * k),
      Math.round(ag + (bg - ag) * k),
      Math.round(ab + (bb - ab) * k)
    ];
  }

  function rgb(arr, alpha) {
    return alpha == null
      ? `rgb(${arr[0]},${arr[1]},${arr[2]})`
      : `rgba(${arr[0]},${arr[1]},${arr[2]},${alpha})`;
  }

  function shade(arr, factor, alpha) {
    const r = clamp(Math.round(arr[0] * factor), 0, 255);
    const g = clamp(Math.round(arr[1] * factor), 0, 255);
    const b = clamp(Math.round(arr[2] * factor), 0, 255);
    return alpha == null ? `rgb(${r},${g},${b})` : `rgba(${r},${g},${b},${alpha})`;
  }

  function healthHex(score) {
    if (score >= 80) return "#22c55e";
    if (score >= 55) return "#f59e0b";
    return "#f43f5e";
  }

  // Vektör yardımcıları
  function sub3(a, b) { return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]; }
  function cross3(a, b) {
    return [
      a[1] * b[2] - a[2] * b[1],
      a[2] * b[0] - a[0] * b[2],
      a[0] * b[1] - a[1] * b[0]
    ];
  }
  function dot3(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
  function norm3(a) {
    const l = Math.hypot(a[0], a[1], a[2]) || 1;
    return [a[0] / l, a[1] / l, a[2] / l];
  }

  // Sabit ışık yönü (yukarı-sağ-ön)
  const LIGHT_DIR = norm3([0.52, 0.78, 0.35]);

  function Twin3DRenderer(canvas, tooltipEl, options) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d");
    this.tooltipEl = tooltipEl;
    this.options = Object.assign({
      showRoots: true,
      showLabels: true,
      animate: true,
      enabled: true,
      autoRotate: false,
      onSelectPlant: null
    }, options || {});

    // Kamera (yaw radyan, pitch radyan, zoom mesafe)
    this.cam = {
      yaw: -0.48,
      pitch: 0.34,
      dist: 585,
      target: [10, 128, 0]
    };
    this.camGoal = {
      yaw: -0.48,
      pitch: 0.34,
      dist: 585,
      target: [10, 128, 0]
    };

    this.dragging = false;
    this.dragMode = "orbit"; // orbit | pan
    this.dragMoved = false;
    this.lastPtr = { x: 0, y: 0 };
    this.pinchDist = 0;

    this.width = 800;
    this.height = 480;
    this.time = 0;
    this.state = null;
    this.selectedPlantId = 1;
    this.hoveredId = null;
    this.hitTargets = [];
    this.lastMouse = { x: -999, y: -999 };

    // Parçacıklar: oksijen kabarcıkları & su damlaları
    this.bubbles = [];
    for (let i = 0; i < 34; i++) {
      this.bubbles.push({
        x: Math.random(),
        z: Math.random(),
        y: Math.random(),
        r: 1.8 + Math.random() * 2.5,
        s: 0.16 + Math.random() * 0.25
      });
    }

    this.bindEvents();
    this.resize();
    if (window.ResizeObserver && this.canvas.parentElement) {
      this._ro = new ResizeObserver(() => this.resize());
      this._ro.observe(this.canvas.parentElement);
    }
  }

  Twin3DRenderer.prototype.zoomBy = function (delta) {
    this.camGoal.dist = clamp(this.camGoal.dist + delta, 240, 1280);
  };

  Twin3DRenderer.prototype.setPreset = function (name) {
    if (name === "iso") {
      this.camGoal = { yaw: -0.48, pitch: 0.34, dist: 585, target: [10, 128, 0] };
    } else if (name === "front") {
      this.camGoal = { yaw: 0, pitch: 0.14, dist: 560, target: [10, 128, 0] };
    } else if (name === "top") {
      this.camGoal = { yaw: -0.02, pitch: 1.24, dist: 640, target: [10, 95, 0] };
    } else if (name === "side") {
      this.camGoal = { yaw: 1.38, pitch: 0.24, dist: 520, target: [28, 128, 0] };
    } else if (name === "roots") {
      this.camGoal = { yaw: -0.32, pitch: -0.02, dist: 410, target: [48, 130, 0] };
    }
    this.options.autoRotate = false;
  };

  Twin3DRenderer.prototype.resize = function () {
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

  Twin3DRenderer.prototype.bindEvents = function () {
    const self = this;
    const c = this.canvas;

    c.addEventListener("contextmenu", function (e) {
      if (self.options.enabled) e.preventDefault();
    });

    c.addEventListener("pointerdown", function (e) {
      if (!self.options.enabled) return;
      self.dragging = true;
      self.dragMode = (e.button === 2 || e.button === 1 || e.shiftKey) ? "pan" : "orbit";
      self.dragMoved = false;
      self.lastPtr = { x: e.clientX, y: e.clientY };
      self.options.autoRotate = false;
      try { c.setPointerCapture && c.setPointerCapture(e.pointerId); } catch (_) {}
      if (self.canvas) self.canvas.style.cursor = "grabbing";
    });

    const onMove = function (e) {
      if (!self.options.enabled) return;
      const rect = c.getBoundingClientRect();
      self.lastMouse = { x: e.clientX - rect.left, y: e.clientY - rect.top };

      if (self.dragging) {
        const dx = e.clientX - self.lastPtr.x;
        const dy = e.clientY - self.lastPtr.y;
        if (Math.hypot(dx, dy) > 2) self.dragMoved = true;

        if (self.dragMode === "pan") {
          const panScale = self.cam.dist * 0.0014;
          const cy = Math.cos(self.cam.yaw), sy = Math.sin(self.cam.yaw);
          self.camGoal.target[0] = clamp(self.camGoal.target[0] - dx * cy * panScale, -220, 260);
          self.camGoal.target[2] = clamp(self.camGoal.target[2] - dx * sy * panScale, -160, 160);
          self.camGoal.target[1] = clamp(self.camGoal.target[1] + dy * panScale, 20, 240);
        } else {
          self.camGoal.yaw += dx * 0.0075;
          self.camGoal.pitch = clamp(self.camGoal.pitch + dy * 0.0065, -0.28, 1.42);
        }
        self.lastPtr = { x: e.clientX, y: e.clientY };
        if (self.tooltipEl) self.tooltipEl.hidden = true;
        return;
      }
      if (e.target === c) self.updateHover();
    };
    window.addEventListener("pointermove", onMove);

    const endDrag = function () {
      if (!self.dragging) return;
      if (!self.dragMoved && self.options.enabled) {
        self.updateHover();
        if (self.hoveredId && self.hoveredId.startsWith("plant-")) {
          const id = Number(self.hoveredId.replace("plant-", ""));
          self.selectedPlantId = id;
          if (typeof self.options.onSelectPlant === "function") {
            self.options.onSelectPlant(id);
          }
        }
      }
      self.dragging = false;
      if (self.options.enabled) self.canvas.style.cursor = self.hoveredId ? "pointer" : "grab";
    };
    window.addEventListener("pointerup", endDrag);
    window.addEventListener("pointercancel", endDrag);

    c.addEventListener("pointerleave", function () {
      if (!self.options.enabled || self.dragging) return;
      self.hoveredId = null;
      if (self.tooltipEl) self.tooltipEl.hidden = true;
    });

    c.addEventListener("wheel", function (e) {
      if (!self.options.enabled) return;
      e.preventDefault();
      self.camGoal.dist = clamp(self.camGoal.dist + e.deltaY * 0.55, 240, 1280);
    }, { passive: false });

    c.addEventListener("dblclick", function () {
      if (!self.options.enabled) return;
      self.setPreset("iso");
    });

    // Touch pinch-to-zoom
    c.addEventListener("touchstart", function (e) {
      if (!self.options.enabled) return;
      if (e.touches.length === 2) {
        self.pinchDist = Math.hypot(
          e.touches[0].clientX - e.touches[1].clientX,
          e.touches[0].clientY - e.touches[1].clientY
        );
      }
    }, { passive: true });
    c.addEventListener("touchmove", function (e) {
      if (!self.options.enabled) return;
      if (e.touches.length === 2 && self.pinchDist > 0) {
        const d = Math.hypot(
          e.touches[0].clientX - e.touches[1].clientX,
          e.touches[0].clientY - e.touches[1].clientY
        );
        self.camGoal.dist = clamp(self.camGoal.dist + (self.pinchDist - d) * 1.4, 240, 1280);
        self.pinchDist = d;
      }
    }, { passive: true });
  };

  Twin3DRenderer.prototype.updateHover = function () {
    const mx = this.lastMouse.x;
    const my = this.lastMouse.y;
    let best = null;
    for (let i = 0; i < this.hitTargets.length; i++) {
      const t = this.hitTargets[i];
      if (Math.hypot(mx - t.x, my - t.y) <= t.r) {
        if (!best || t.z < best.z) best = t;
      }
    }
    if (best) {
      this.hoveredId = best.id;
      this.canvas.style.cursor = "pointer";
      if (this.tooltipEl) {
        this.tooltipEl.hidden = false;
        this.tooltipEl.innerHTML = best.html;
        const tx = clamp(mx + 14, 10, this.width - 235);
        const ty = clamp(my - 14, 10, this.height - 96);
        this.tooltipEl.style.left = tx + "px";
        this.tooltipEl.style.top = ty + "px";
      }
    } else {
      this.hoveredId = null;
      this.canvas.style.cursor = this.dragging ? "grabbing" : "grab";
      if (this.tooltipEl) this.tooltipEl.hidden = true;
    }
  };

  Twin3DRenderer.prototype.updateData = function (sensors, system, selectedPlantId) {
    this.state = { sensors, system };
    if (selectedPlantId != null) this.selectedPlantId = selectedPlantId;
  };

  // Kamera dönüşüm matrisi oluştur
  Twin3DRenderer.prototype.makeProjector = function () {
    const cy = Math.cos(this.cam.yaw), sy = Math.sin(this.cam.yaw);
    const cp = Math.cos(this.cam.pitch), sp = Math.sin(this.cam.pitch);
    const tgt = this.cam.target;
    const dist = this.cam.dist;
    const aspect = this.width / Math.max(1, this.height);
    const fovBase = aspect < 1.15 ? this.width * 0.96 : Math.min(this.width, this.height) * 1.18;
    const fov = fovBase;
    const cx = this.width / 2;
    const cyScreen = this.height / 2 + 12;

    return function project(p) {
      // target merkezli öteleme
      const x = p[0] - tgt[0];
      const y = p[1] - tgt[1];
      const z = p[2] - tgt[2];
      // Yaw (Y ekseni etrafında)
      const x1 = x * cy - z * sy;
      const z1 = x * sy + z * cy;
      // Pitch (X ekseni etrafında)
      const y2 = y * cp - z1 * sp;
      const z2 = y * sp + z1 * cp + dist;
      const safeZ = Math.max(40, z2);
      const scale = fov / safeZ;
      return {
        x: cx + x1 * scale,
        y: cyScreen - y2 * scale,
        z: z2,
        scale
      };
    };
  };

  Twin3DRenderer.prototype.render = function (dt) {
    if (!this.state) return;
    const step = Math.min(dt || 0.016, 0.05);
    if (this.options.animate) this.time += step;
    if (this.options.autoRotate && !this.dragging) {
      this.camGoal.yaw += step * 0.24;
    }

    // Yumuşak kamera sönümlemesi
    const k = 1 - Math.exp(-9 * step);
    this.cam.yaw += (this.camGoal.yaw - this.cam.yaw) * k;
    this.cam.pitch += (this.camGoal.pitch - this.cam.pitch) * k;
    this.cam.dist += (this.camGoal.dist - this.cam.dist) * k;
    for (let i = 0; i < 3; i++) {
      this.cam.target[i] += (this.camGoal.target[i] - this.cam.target[i]) * k;
    }

    const ctx = this.ctx;
    const W = this.width;
    const H = this.height;
    const isLight = document.documentElement.getAttribute("data-theme") === "light";
    const s = this.state.sensors;
    const sys = this.state.system;
    const project = this.makeProjector();

    this.hitTargets = [];
    const drawList = []; // { z, draw() }

    function pushPoly(pts, fillFnOrStyle, stroke, lw, extraZ) {
      const pr = pts.map(project);
      let zAvg = 0;
      for (let i = 0; i < pr.length; i++) zAvg += pr[i].z;
      zAvg = zAvg / pr.length + (extraZ || 0);

      // Yüz normali ile Lambertian ışıklandırma
      let light = 1;
      if (pts.length >= 3) {
        const n = norm3(cross3(sub3(pts[1], pts[0]), sub3(pts[2], pts[0])));
        light = 0.62 + 0.44 * Math.abs(dot3(n, LIGHT_DIR));
      }

      drawList.push({
        z: zAvg,
        draw: () => {
          ctx.beginPath();
          ctx.moveTo(pr[0].x, pr[0].y);
          for (let i = 1; i < pr.length; i++) ctx.lineTo(pr[i].x, pr[i].y);
          ctx.closePath();
          ctx.fillStyle = typeof fillFnOrStyle === "function" ? fillFnOrStyle(light) : fillFnOrStyle;
          ctx.fill();
          if (stroke) {
            ctx.strokeStyle = stroke;
            ctx.lineWidth = lw || 1;
            ctx.stroke();
          }
        }
      });
    }

    function pushBox(cx, cy, cz, w, h, d, colorArr, alpha, stroke, zBias) {
      const hw = w / 2, hh = h / 2, hd = d / 2;
      const v = [
        [cx - hw, cy - hh, cz - hd], // 0
        [cx + hw, cy - hh, cz - hd], // 1
        [cx + hw, cy + hh, cz - hd], // 2
        [cx - hw, cy + hh, cz - hd], // 3
        [cx - hw, cy - hh, cz + hd], // 4
        [cx + hw, cy - hh, cz + hd], // 5
        [cx + hw, cy + hh, cz + hd], // 6
        [cx - hw, cy + hh, cz + hd]  // 7
      ];
      const faces = [
        [0, 1, 2, 3], // arka
        [4, 5, 6, 7], // ön
        [0, 4, 7, 3], // sol
        [1, 5, 6, 2], // sağ
        [3, 2, 6, 7], // üst
        [0, 1, 5, 4]  // alt
      ];
      const factors = [0.76, 0.94, 0.80, 0.88, 1.08, 0.62];
      for (let i = 0; i < faces.length; i++) {
        const f = faces[i];
        const pts = [v[f[0]], v[f[1]], v[f[2]], v[f[3]]];
        pushPoly(pts, shade(colorArr, factors[i], alpha), stroke, 0.8, zBias);
      }
    }

    function pushLine(a, b, stroke, width, dash, zBias) {
      const p1 = project(a);
      const p2 = project(b);
      drawList.push({
        z: (p1.z + p2.z) * 0.5 + (zBias || 0),
        draw: () => {
          ctx.beginPath();
          if (dash) ctx.setLineDash(dash);
          ctx.moveTo(p1.x, p1.y);
          ctx.lineTo(p2.x, p2.y);
          ctx.strokeStyle = stroke;
          ctx.lineWidth = width || 2;
          ctx.lineCap = "round";
          ctx.stroke();
          if (dash) ctx.setLineDash([]);
        }
      });
    }

    // 1. Minimalist arka plan
    const bg = ctx.createLinearGradient(0, 0, 0, H);
    if (isLight) {
      bg.addColorStop(0, "#f8faf9");
      bg.addColorStop(1, "#eaf1ed");
    } else {
      bg.addColorStop(0, "#0b1210");
      bg.addColorStop(1, "#070c0a");
    }
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);

    // 2. Zemin ızgarası (perspektif)
    const gHalf = 280;
    const gStep = 40;
    ctx.strokeStyle = isLight ? "rgba(15,40,28,0.06)" : "rgba(148,197,169,0.06)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = -gHalf; x <= gHalf; x += gStep) {
      const a = project([x, 0, -gHalf + 30]);
      const b = project([x, 0, gHalf - 30]);
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
    }
    for (let z = -gHalf + 40; z <= gHalf - 40; z += gStep) {
      const a = project([-gHalf, 0, z]);
      const b = project([gHalf, 0, z]);
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
    }
    ctx.stroke();

    // Yumuşak zemin gölgesi
    const sh = [[-220, 0.5, -100], [220, 0.5, -100], [220, 0.5, 100], [-220, 0.5, 100]].map(project);
    ctx.fillStyle = isLight ? "rgba(15,40,28,0.05)" : "rgba(0,0,0,0.28)";
    ctx.beginPath();
    ctx.moveTo(sh[0].x, sh[0].y);
    sh.slice(1).forEach((p) => ctx.lineTo(p.x, p.y));
    ctx.closePath();
    ctx.fill();

    // Renk paleti
    const frameCol = isLight ? [100, 116, 139] : [58, 78, 69];
    const chShellCol = isLight ? [232, 240, 236] : [36, 54, 46];
    const flowActive = Boolean(s.pumpOn && s.flowRate > 0.05);
    const algaeT = clamp(((s.waterTemp > 22 ? (s.waterTemp - 22) * 0.08 : 0) + (flowActive ? 0 : 0.25)), 0, 1);
    const waterRgb = lerpColor("#0ea5e9", "#22c55e", algaeT * 0.6);
    const ledInt = clamp(s.ppfd / 550, 0, 1);

    // ========================================================
    // A. Ana Besin Tankı (Sol: x = -155)
    // ========================================================
    const tX = -158, tW = 108, tH = 88, tD = 96;
    // Tank tabanı ve çerçeve (saydam cam görünümü)
    pushBox(tX, tH / 2, 0, tW, tH, tD, isLight ? [210, 230, 224] : [38, 62, 56], 0.17, isLight ? "rgba(15,48,32,0.28)" : "rgba(148,197,169,0.28)", 12);

    // Su kütlesi
    const lvl = clamp(s.waterLevel / 100, 0.08, 0.94);
    const wH = (tH - 8) * lvl;
    const wave = flowActive ? Math.sin(this.time * 3.2) * 1.4 : 0;
    pushBox(tX, 3 + wH / 2 + wave * 0.3, 0, tW - 8, wH, tD - 8, waterRgb, 0.44, rgb(waterRgb, 0.55), 8);

    // Dalgıç pompa
    const pumpRgb = s.pumpOn ? [30, 41, 59] : [153, 27, 27];
    pushBox(tX + 28, 17, 16, 26, 24, 24, pumpRgb, 0.96, s.pumpOn ? "#34d399" : "#f43f5e", 4);

    // pH, EC, Temp probları
    pushLine([tX - 30, tH + 10, -18], [tX - 30, tH - 38, -18], "#a78bfa", 3.5);
    pushLine([tX - 16, tH + 10, -18], [tX - 16, tH - 38, -18], "#38bdf8", 3.5);
    pushLine([tX - 2, tH + 10, -18], [tX - 2, tH - 38, -18], "#f97316", 3.5);

    // Oksijen kabarcıkları (tank içi)
    const doRatio = clamp(sys.effectiveDO / 9.5, 0.15, 1);
    const bCount = Math.round(this.bubbles.length * (s.pumpOn ? doRatio : 0.12));
    for (let i = 0; i < bCount; i++) {
      const b = this.bubbles[i];
      if (this.options.animate) {
        b.y += b.s * step;
        if (b.y > 1) b.y = 0;
      }
      const bx = tX - tW * 0.36 + b.x * tW * 0.72;
      const bz = -tD * 0.36 + b.z * tD * 0.72;
      const by = 8 + b.y * Math.max(8, wH - 12);
      const bp = project([bx, by, bz]);
      drawList.push({
        z: bp.z + 2,
        draw: () => {
          ctx.fillStyle = "rgba(224,242,254,0.68)";
          ctx.beginPath();
          ctx.arc(bp.x, bp.y, Math.max(1.2, b.r * bp.scale * 0.7), 0, Math.PI * 2);
          ctx.fill();
        }
      });
    }

    // Tank etiket & hover
    const tankTop = project([tX, tH + 34, 0]);
    this.hitTargets.push({
      id: "tank",
      x: tankTop.x,
      y: tankTop.y + 56 * tankTop.scale,
      r: Math.max(36, 48 * tankTop.scale),
      z: tankTop.z,
      html: `<strong>Ana Besin Tankı</strong><br>Seviye: <b>%${Math.round(s.waterLevel)}</b> · Akış: <b>${flowActive ? s.flowRate.toFixed(1) + " L/dk" : "DURDU"}</b><br>pH: <b>${s.ph.toFixed(2)}</b> · EC: <b>${s.ec.toFixed(2)} mS/cm</b><br>Su: <b>${s.waterTemp.toFixed(1)}°C</b> · DO: <b>${sys.effectiveDO} mg/L</b>`
    });
    if (this.options.showLabels) {
      drawList.push({
        z: -5000,
        draw: () => {
          const bw = 112, bh = 30, bx = tankTop.x - bw / 2, by = tankTop.y - 18;
          ctx.fillStyle = isLight ? "rgba(255,255,255,0.88)" : "rgba(11,16,14,0.82)";
          ctx.strokeStyle = isLight ? "rgba(15,40,28,0.14)" : "rgba(255,255,255,0.12)";
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.roundRect ? ctx.roundRect(bx, by, bw, bh, 7) : ctx.rect(bx, by, bw, bh);
          ctx.fill();
          ctx.stroke();
          ctx.font = "600 10px 'Segoe UI', sans-serif";
          ctx.textAlign = "center";
          ctx.fillStyle = isLight ? "#101915" : "#e2f2e8";
          ctx.fillText(`TANK · %${Math.round(s.waterLevel)}`, tankTop.x, by + 12);
          ctx.font = "500 9.5px 'Cascadia Code', monospace";
          ctx.fillStyle = isLight ? "#0284c7" : "#7dd3fc";
          ctx.fillText(`pH ${s.ph.toFixed(2)}  EC ${s.ec.toFixed(2)}`, tankTop.x, by + 24);
        }
      });
    }

    // ========================================================
    // B. ESP32 Sensör Kutusu (Dikey direk ile tankın arkasında)
    // ========================================================
    pushLine([tX - 24, 0, -28], [tX - 24, 178, -28], frameCol ? rgb(frameCol, 0.95) : "#475569", 4.5);
    pushBox(tX - 8, 178, -22, 58, 38, 22, isLight ? [241, 245, 249] : [22, 34, 30], 0.98, isLight ? "rgba(15,48,32,0.22)" : "rgba(52,211,153,0.45)");
    pushLine([tX - 8, 197, -22], [tX - 8, 218, -22], "#94a3b8", 2.2); // Anten
    const espPt = project([tX - 8, 178, -9]);
    const espLblPt = project([tX - 8, 226, -22]);
    drawList.push({
      z: espPt.z - 14,
      draw: () => {
        const blink = (Math.sin(this.time * 4.5) + 1) * 0.5;
        ctx.fillStyle = flowActive ? `rgba(52,211,153,${0.4 + blink * 0.6})` : "#f43f5e";
        ctx.beginPath();
        ctx.arc(espPt.x - 14 * espPt.scale, espPt.y, Math.max(2, 2.8 * espPt.scale), 0, Math.PI * 2);
        ctx.fill();
      }
    });
    if (this.options.showLabels) {
      drawList.push({
        z: -5000,
        draw: () => {
          ctx.font = "600 10px 'Cascadia Code', monospace";
          ctx.textAlign = "center";
          ctx.fillStyle = isLight ? "#059669" : "#6ee7b7";
          ctx.fillText("ESP32", espLblPt.x, espLblPt.y);
        }
      });
    }

    // ========================================================
    // C. 3D Raf İskeleti (Sağ: x = -65 .. +205, toplam genişlik 270)
    // ========================================================
    const rMinX = -62, rMaxX = 204, rMidX = (rMinX + rMaxX) / 2;
    const rW = rMaxX - rMinX;
    const rD = 92;
    const rH = 262;
    const legs = [
      [rMinX, -rD / 2], [rMaxX, -rD / 2],
      [rMinX, rD / 2], [rMaxX, rD / 2]
    ];
    legs.forEach(([lx, lz]) => {
      pushBox(lx, rH / 2, lz, 7, rH, 7, frameCol, 0.95);
    });
    // Üst bağlantı kirişleri
    pushBox(rMidX, rH - 3, -rD / 2, rW, 6, 6, frameCol, 0.95);
    pushBox(rMidX, rH - 3, rD / 2, rW, 6, 6, frameCol, 0.95);
    pushBox(rMinX, rH - 3, 0, 6, 6, rD, frameCol, 0.95);
    pushBox(rMaxX, rH - 3, 0, 6, 6, rD, frameCol, 0.95);

    // ========================================================
    // D. 3 NFT Kanalı + LED Barlar + Borular + Bitkiler
    // ========================================================
    const channelYs = [208, 128, 48]; // Kanal 1 (üst), 2 (orta), 3 (alt)
    const chH = 22, chD = 54, chW = rW - 18;
    const pipeCol = isLight ? "rgba(100,116,139,0.72)" : "rgba(71,95,84,0.85)";
    const flowSpeed = flowActive ? (0.5 + s.flowRate * 0.5) : 0;

    // Besleme dikey kolonu (sol) ve dönüş kolonu (sağ)
    pushLine([tX + 28, 28, 16], [rMinX - 18, 28, 16], pipeCol, 5);
    pushLine([rMinX - 18, 28, 16], [rMinX - 18, channelYs[0], 0], pipeCol, 5);
    pushLine([rMaxX + 18, channelYs[0] - 4, 0], [rMaxX + 18, 20, 0], pipeCol, 5);
    pushLine([rMaxX + 18, 20, 0], [tX + tW / 2 - 4, 20, 0], pipeCol, 5);

    if (flowActive) {
      const dashOff = -this.time * 42 * flowSpeed;
      pushLine([rMinX - 18, 28, 16], [rMinX - 18, channelYs[0], 0], rgb(waterRgb, 0.95), 2.5, [6, 9]);
      pushLine([rMaxX + 18, channelYs[0] - 4, 0], [rMaxX + 18, 20, 0], rgb(waterRgb, 0.95), 2.5, [6, 9]);
      // Küçük akan su damlaları
      for (let d = 0; d < 6; d++) {
        const t = ((this.time * 0.35 * flowSpeed) + d / 6) % 1;
        const pUp = project([rMinX - 18, 28 + t * (channelYs[0] - 28), 16 * (1 - t)]);
        const pDn = project([rMaxX + 18, channelYs[0] - t * (channelYs[0] - 20), 0]);
        drawList.push({
          z: pUp.z - 5,
          draw: () => {
            ctx.fillStyle = "#e0f2fe";
            ctx.beginPath();
            ctx.arc(pUp.x, pUp.y, 2.2, 0, Math.PI * 2);
            ctx.fill();
          }
        });
        drawList.push({
          z: pDn.z - 5,
          draw: () => {
            ctx.fillStyle = "#7dd3fc";
            ctx.beginPath();
            ctx.arc(pDn.x, pDn.y, 2.2, 0, Math.PI * 2);
            ctx.fill();
          }
        });
      }
      void dashOff;
    }

    for (let c = 0; c < 3; c++) {
      const cy = channelYs[c];
      const ledY = cy + 52;
      const chNum = c + 1;

      // Besleme/Dönüş yatay boruları
      pushLine([rMinX - 18, cy, 0], [rMinX + 9, cy, 0], pipeCol, 4);
      pushLine([rMaxX - 9, cy - 3, 0], [rMaxX + 18, cy - 3, 0], pipeCol, 4);

      // Kanal gövdesi (yarı saydam böylece kök kesiti görünür!)
      pushBox(rMidX, cy, 0, chW, chH, chD, chShellCol, this.options.showRoots ? 0.38 : 0.90, isLight ? "rgba(15,48,32,0.22)" : "rgba(148,197,169,0.22)", 4);

      // Kanal içi akan besin suyu filmi
      pushBox(rMidX, cy - chH * 0.24, 0, chW - 4, chH * 0.34, chD - 6, waterRgb, flowActive ? 0.56 : 0.25, null, 2);

      // Kanal etiket
      if (this.options.showLabels) {
        const chLbl = project([rMinX + 14, cy + 2, chD / 2 + 12]);
        drawList.push({
          z: chLbl.z - 22,
          draw: () => {
            ctx.font = "600 9.5px 'Segoe UI', sans-serif";
            ctx.textAlign = "left";
            ctx.fillStyle = isLight ? "#475569" : "#8ba897";
            ctx.fillText(`K${chNum}`, chLbl.x, chLbl.y);
          }
        });
      }

      // LED Bar
      pushBox(rMidX, ledY, 0, chW - 14, 5, 22, isLight ? [71, 85, 105] : [35, 48, 43], 0.96, null, -2);
      // Işık konisi (yumuşak translucent trapezoid)
      if (ledInt > 0.05) {
        const a = 0.04 + ledInt * 0.14;
        const coneGrad = `rgba(253, 224, 71, ${a.toFixed(3)})`;
        pushPoly([
          [rMidX - chW * 0.44, ledY - 3, -10],
          [rMidX + chW * 0.44, ledY - 3, -10],
          [rMidX + chW * 0.48, cy + chH * 0.5, -24],
          [rMidX - chW * 0.48, cy + chH * 0.5, -24]
        ], coneGrad, null, 0, 14);
        pushPoly([
          [rMidX - chW * 0.44, ledY - 3, 10],
          [rMidX + chW * 0.44, ledY - 3, 10],
          [rMidX + chW * 0.48, cy + chH * 0.5, 24],
          [rMidX - chW * 0.48, cy + chH * 0.5, 24]
        ], coneGrad, null, 0, -14);
      }

      // LED Diyotları
      const dCount = 7;
      for (let d = 0; d < dCount; d++) {
        const dx = rMidX - chW * 0.40 + (d / (dCount - 1)) * chW * 0.80;
        const dp = project([dx, ledY - 3.2, 0]);
        drawList.push({
          z: dp.z - 4,
          draw: () => {
            ctx.fillStyle = ledInt > 0.05
              ? (d % 3 === 1 ? "#60a5fa" : (d % 3 === 2 ? "#fb7185" : "#fef08a"))
              : "#475569";
            ctx.globalAlpha = ledInt > 0.05 ? 0.5 + ledInt * 0.5 : 0.4;
            ctx.beginPath();
            ctx.arc(dp.x, dp.y, Math.max(1.5, 2.6 * dp.scale), 0, Math.PI * 2);
            ctx.fill();
            ctx.globalAlpha = 1;
          }
        });
      }

      // 4 Bitki (3D Rosette & Kökler)
      const chPlants = sys.plantResults.filter((r) => r.plant.channel === chNum);
      const stepX = chW / 4;
      for (let p = 0; p < chPlants.length; p++) {
        const pr = chPlants[p];
        const px = (rMidX - chW / 2) + stepX * (p + 0.5);
        this.pushPlant3D(pr, px, cy + chH / 2, 0, chH, isLight, pushPoly, pushLine, project, drawList);
      }
    }

    // 3. Z-derinliğine göre sırala (arkadan öne) ve çiz
    drawList.sort((a, b) => b.z - a.z);
    for (let i = 0; i < drawList.length; i++) {
      drawList[i].draw();
    }

    // 4. Minimal köşe bilgisi (sağ alt)
    ctx.font = "500 10px 'Segoe UI', sans-serif";
    ctx.textAlign = "right";
    ctx.fillStyle = isLight ? "rgba(30,58,47,0.55)" : "rgba(209,231,219,0.48)";
    const hint = W < 540
      ? "Sürükle: Döndür · İki parmak: Yakınlaştır"
      : "Sürükle: Döndür · Shift/Sağ Tık: Kaydır · Tekerlek: Yakınlaştır · Tıkla: İncele";
    ctx.fillText(hint, W - 12, H - 12);
  };

  Twin3DRenderer.prototype.pushPlant3D = function (pr, cx, baseY, cz, chH, isLight, pushPoly, pushLine, project, drawList) {
    const ctx = this.ctx;
    const sp = pr.species;
    const ev = pr.eval;
    const isSel = pr.plant.id === this.selectedPlantId;
    const isHov = this.hoveredId === `plant-${pr.plant.id}`;
    const progress = clamp(pr.progressPct / 100, 0.22, 1);
    const sc = 0.65 + progress * 0.62;
    const sway = this.options.animate ? Math.sin(this.time * 1.45 + pr.plant.id * 1.2) * (0.04 + ev.wilt * 0.04) : 0;

    // File saksı
    const potCol = [30, 41, 59];
    for (let s = 0; s < 4; s++) {
      const a0 = (s * Math.PI) / 2;
      const a1 = a0 + Math.PI / 2;
      const rTop = 9, rBot = 6.5;
      pushPoly([
        [cx + Math.cos(a0) * rTop, baseY + 1, cz + Math.sin(a0) * rTop],
        [cx + Math.cos(a1) * rTop, baseY + 1, cz + Math.sin(a1) * rTop],
        [cx + Math.cos(a1) * rBot, baseY - 6, cz + Math.sin(a1) * rBot],
        [cx + Math.cos(a0) * rBot, baseY - 6, cz + Math.sin(a0) * rBot]
      ], shade(potCol, 0.8 + s * 0.08), null, 0, -1);
    }

    // Kök sistemi (3D salkım)
    if (this.options.showRoots) {
      const rootRgb = lerpColor(isLight ? "#cbd5e1" : "#f1f5f9", "#78350f", ev.rootDarkness * 0.85);
      const rCount = 5;
      for (let i = 0; i < rCount; i++) {
        const ang = (i / rCount) * Math.PI * 2 + pr.plant.id * 0.5;
        const rLen = (chH * 0.58 + progress * 8) * (0.8 + (i % 2) * 0.22);
        const rx = cx + Math.cos(ang) * 4.5;
        const rz = cz + Math.sin(ang) * 4.5;
        const wx = Math.sin(this.time * 2 + pr.plant.id + i) * 2.2 * (1 - ev.rootDarkness * 0.5);
        pushLine([rx, baseY - 5, rz], [rx + wx, baseY - 5 - rLen, rz + Math.sin(ang) * 5], rgb(rootRgb, 0.88), 1.6, null, -1);
      }
    }

    // Yaprak rengi (kloroz ile sararma)
    const healthyHex = (sp.leafShape === "tomato" || sp.leafShape === "berry") ? "#16a34a" : sp.color;
    const leafRgb = lerpColor(healthyHex, "#d4c33f", ev.chlorosis * 0.78);
    const droop = ev.wilt * 12;

    // 3D Yaprak Rozeti (2 katman, dairesel dağılmış 3D poligonlar)
    const tiers = [
      { n: 6, r: 22 * sc, h: 12 * sc - droop * 0.4, w: 9.5 * sc, yOff: 3, off: 0, shadeF: 0.92 },
      { n: 5, r: 14 * sc, h: 21 * sc - droop * 0.2, w: 7.2 * sc, yOff: 6, off: 0.42, shadeF: 1.08 }
    ];
    for (let t = 0; t < tiers.length; t++) {
      const tr = tiers[t];
      for (let i = 0; i < tr.n; i++) {
        const ang = (i / tr.n) * Math.PI * 2 + tr.off + sway;
        const perp = ang + Math.PI / 2;
        const base = [cx, baseY + tr.yOff, cz];
        const mid = [
          cx + Math.cos(ang) * (tr.r * 0.58),
          baseY + tr.yOff + tr.h * 0.82,
          cz + Math.sin(ang) * (tr.r * 0.58)
        ];
        const tip = [
          cx + Math.cos(ang) * tr.r,
          baseY + tr.yOff + tr.h * (ev.wilt > 0.3 ? 0.32 : 0.62),
          cz + Math.sin(ang) * tr.r
        ];
        const sideL = [mid[0] + Math.cos(perp) * tr.w, mid[1], mid[2] + Math.sin(perp) * tr.w];
        const sideR = [mid[0] - Math.cos(perp) * tr.w, mid[1], mid[2] - Math.sin(perp) * tr.w];
        const col = shade(leafRgb, tr.shadeF * (0.9 + (i % 2) * 0.14));
        pushPoly([base, sideL, tip, sideR], col, shade(leafRgb, 0.58, 0.35), 0.7, -3);

        // Yaprak ucu yanıklığı
        if (ev.leafTipBurn > 0.32 && t === 0 && i % 2 === 0) {
          const tp = project(tip);
          drawList.push({
            z: tp.z - 5,
            draw: () => {
              ctx.fillStyle = `rgba(180,83,9,${Math.min(0.95, ev.leafTipBurn)})`;
              ctx.beginPath();
              ctx.arc(tp.x, tp.y, Math.max(1.8, 2.4 * tp.scale), 0, Math.PI * 2);
              ctx.fill();
            }
          });
        }
      }
    }

    // Meyve detayı (çilek / çeri domates)
    if ((sp.leafShape === "berry" || sp.leafShape === "tomato") && progress > 0.42) {
      const fCol = sp.leafShape === "berry" ? "#ef4444" : "#f97316";
      const fp = project([cx + 7, baseY + 13 * sc, cz + 6]);
      drawList.push({
        z: fp.z - 6,
        draw: () => {
          ctx.fillStyle = fCol;
          ctx.beginPath();
          ctx.arc(fp.x, fp.y, Math.max(2.6, 3.8 * fp.scale), 0, Math.PI * 2);
          ctx.fill();
        }
      });
    }

    // Seçili / hover halkası ve hit noktası
    const center = project([cx, baseY + 11 * sc, cz]);
    const hCol = healthHex(ev.healthScore);
    if (isSel || isHov) {
      drawList.push({
        z: center.z - 8,
        draw: () => {
          ctx.strokeStyle = isSel ? "#34d399" : "#38bdf8";
          ctx.lineWidth = isSel ? 2 : 1.5;
          ctx.setLineDash(isSel ? [] : [4, 3]);
          ctx.beginPath();
          ctx.arc(center.x, center.y, Math.max(18, 28 * sc * center.scale), 0, Math.PI * 2);
          ctx.stroke();
          ctx.setLineDash([]);
        }
      });
    }

    // Küçük sağlık noktası
    const dotP = project([cx, baseY + 2, cz + 15]);
    drawList.push({
      z: dotP.z - 7,
      draw: () => {
        ctx.fillStyle = hCol;
        ctx.beginPath();
        ctx.arc(dotP.x, dotP.y, Math.max(2.2, 3.2 * dotP.scale), 0, Math.PI * 2);
        ctx.fill();
      }
    });

    this.hitTargets.push({
      id: `plant-${pr.plant.id}`,
      x: center.x,
      y: center.y,
      r: Math.max(20, 27 * sc * center.scale),
      z: center.z,
      html: `<strong>${sp.icon} #${pr.plant.id} ${sp.name}</strong><br>Sağlık: <b style="color:${hCol}">${ev.healthScore}/100</b> · ${pr.stageName}<br>Kütle: <b>${pr.biomassG} g</b> · Kalan: <b>${pr.daysLeft} gün</b><br><span style="color:#34d399;font-size:11px">Detaylı incelemek için tıklayın →</span>`
    });
  };

  HT.Twin3DRenderer = Twin3DRenderer;
})(window.HT = window.HT || {});
