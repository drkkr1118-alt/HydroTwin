/* ============================================================
   HydroTwin — Yüksek DPI Pure Canvas Grafik Motoru
   ============================================================ */
(function (HT) {
  "use strict";

  function prepCanvas(canvas) {
    const parent = canvas.parentElement;
    if (!parent) return null;
    const rect = parent.getBoundingClientRect();
    if (rect.width < 20 || rect.height < 20) return null;
    const w = rect.width - 12;
    const h = rect.height - 12;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    const ctx = canvas.getContext("2d");
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return { ctx, w, h };
  }

  function drawLineSeries(canvas, labels, seriesList, opts) {
    const prep = prepCanvas(canvas);
    if (!prep) return;
    const { ctx, w, h } = prep;
    const isLight = document.documentElement.getAttribute("data-theme") === "light";
    const padL = opts && opts.padL != null ? opts.padL : 46;
    const padR = 16;
    const padT = 18;
    const padB = 26;
    const cw = Math.max(10, w - padL - padR);
    const ch = Math.max(10, h - padT - padB);

    ctx.clearRect(0, 0, w, h);

    if (!seriesList.length || !seriesList[0].data.length) {
      ctx.fillStyle = isLight ? "#5f7a6c" : "#7f9a8b";
      ctx.font = "12px 'Segoe UI', sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("Henüz yeterli veri yok...", w / 2, h / 2);
      return;
    }

    // Y sınırları
    let yMin = opts && opts.yMin != null ? opts.yMin : Infinity;
    let yMax = opts && opts.yMax != null ? opts.yMax : -Infinity;
    if (opts && opts.yMin == null) {
      seriesList.forEach((s) => s.data.forEach((v) => { if (v < yMin) yMin = v; }));
    }
    if (opts && opts.yMax == null) {
      seriesList.forEach((s) => s.data.forEach((v) => { if (v > yMax) yMax = v; }));
    }
    if (opts && opts.optBand) {
      yMin = Math.min(yMin, opts.optBand[0]);
      yMax = Math.max(yMax, opts.optBand[1]);
    }
    if (yMax - yMin < 0.01) { yMin -= 1; yMax += 1; }
    const padY = (yMax - yMin) * 0.14;
    if (!opts || opts.yMin == null) yMin -= padY;
    if (!opts || opts.yMax == null) yMax += padY;

    const n = seriesList[0].data.length;
    const xAt = (i) => padL + (n <= 1 ? cw / 2 : (i / (n - 1)) * cw);
    const yAt = (v) => padT + ch - ((v - yMin) / (yMax - yMin)) * ch;

    // Optimal bölge bandı
    if (opts && opts.optBand) {
      const top = Math.max(padT, yAt(opts.optBand[1]));
      const bot = Math.min(padT + ch, yAt(opts.optBand[0]));
      ctx.fillStyle = "rgba(34, 197, 94, 0.10)";
      ctx.fillRect(padL, top, cw, Math.max(0, bot - top));
    }

    // Izgara ve Y etiketleri
    const ticks = 4;
    ctx.strokeStyle = isLight ? "rgba(15,48,32,0.09)" : "rgba(148,197,169,0.1)";
    ctx.lineWidth = 1;
    ctx.font = "10.5px 'Cascadia Code', monospace";
    ctx.fillStyle = isLight ? "#5f7a6c" : "#8ba897";
    ctx.textAlign = "right";
    for (let t = 0; t <= ticks; t++) {
      const val = yMin + (t / ticks) * (yMax - yMin);
      const y = yAt(val);
      ctx.beginPath();
      ctx.moveTo(padL, y);
      ctx.lineTo(padL + cw, y);
      ctx.stroke();
      const dec = (yMax - yMin) < 4 ? 2 : ((yMax - yMin) < 20 ? 1 : 0);
      ctx.fillText(val.toFixed(dec), padL - 7, y + 3.5);
    }

    // X etiketleri
    ctx.textAlign = "center";
    const xStep = Math.max(1, Math.ceil(n / 6));
    for (let i = 0; i < n; i += xStep) {
      const lbl = labels[i] || "";
      ctx.fillText(lbl, xAt(i), padT + ch + 16);
    }
    if (n > 1) {
      ctx.fillText(labels[n - 1] || "", xAt(n - 1), padT + ch + 16);
    }

    // Çizgiler
    seriesList.forEach((s) => {
      if (s.fill) {
        const grad = ctx.createLinearGradient(0, padT, 0, padT + ch);
        grad.addColorStop(0, s.fill);
        grad.addColorStop(1, "rgba(0,0,0,0)");
        ctx.beginPath();
        ctx.moveTo(xAt(0), padT + ch);
        s.data.forEach((v, i) => ctx.lineTo(xAt(i), yAt(v)));
        ctx.lineTo(xAt(s.data.length - 1), padT + ch);
        ctx.closePath();
        ctx.fillStyle = grad;
        ctx.fill();
      }

      ctx.beginPath();
      ctx.lineWidth = s.width || 2.3;
      ctx.strokeStyle = s.color;
      if (s.dash) ctx.setLineDash(s.dash);
      s.data.forEach((v, i) => {
        if (i === 0) ctx.moveTo(xAt(i), yAt(v));
        else ctx.lineTo(xAt(i), yAt(v));
      });
      ctx.stroke();
      ctx.setLineDash([]);

      // Son nokta vurgusu
      const lx = xAt(s.data.length - 1);
      const ly = yAt(s.data[s.data.length - 1]);
      ctx.fillStyle = s.color;
      ctx.beginPath();
      ctx.arc(lx, ly, 3.6, 0, Math.PI * 2);
      ctx.fill();
    });
  }

  // Dashboard mini çoklu trend grafiği (normalize edilmiş 0..100%)
  function drawMiniOverviewChart(canvas, history) {
    const slice = history.slice(-30);
    const labels = slice.map((r) => r.label);
    const phNorm = slice.map((r) => ((r.ph - 4.0) / 4.5) * 100);
    const ecNorm = slice.map((r) => ((r.ec - 0.2) / 3.8) * 100);
    const tempNorm = slice.map((r) => ((r.waterTemp - 10) / 22) * 100);

    drawLineSeries(canvas, labels, [
      { data: phNorm, color: "#a78bfa", width: 2 },
      { data: ecNorm, color: "#38bdf8", width: 2 },
      { data: tempNorm, color: "#f97316", width: 2 }
    ], { yMin: 0, yMax: 100, padL: 34 });

    // Küçük legend
    const ctx = canvas.getContext("2d");
    if (ctx) {
      ctx.font = "600 10.5px 'Segoe UI', sans-serif";
      ctx.textAlign = "left";
      ctx.fillStyle = "#a78bfa"; ctx.fillText("● pH", 44, 13);
      ctx.fillStyle = "#38bdf8"; ctx.fillText("● EC", 86, 13);
      ctx.fillStyle = "#f97316"; ctx.fillText("● Su °C", 126, 13);
    }
  }

  HT.Charts = {
    drawLineSeries,
    drawMiniOverviewChart
  };
})(window.HT = window.HT || {});
