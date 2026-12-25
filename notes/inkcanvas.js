/**
 * inkcanvas.js — Shared ink-on-paper drawing & texture engine
 * Mirrors the house style from Education/manim/inkstyle.py:
 *   Paper:     #EEF4EE (light sage-white archival paper with grain, faint fibers, soft vignette)
 *   Ink:       #2B2620
 *   State:     #009E73 (Okabe-Ito bluish green)
 *   Flux:      #D55E00 (Okabe-Ito vermillion)
 *   Influence: #8C8579 (pencil gray, dashed)
 */
(function (global) {
  "use strict";

  const PALETTE = {
    paper: "#EEF4EE",
    paperDark: "#DEE8DE",
    paperCard: "#F9FCF9",
    ink: "#2B2620",
    inkSoft: "#595046",
    state: "#009E73",
    stateSoft: "rgba(0, 158, 115, 0.10)",
    flux: "#D55E00",
    fluxSoft: "rgba(213, 94, 0, 0.11)",
    infl: "#8C8579",
    inflSoft: "rgba(140, 133, 121, 0.14)",
    highlight: "rgba(246, 226, 122, 0.55)",
    rule: "rgba(43, 38, 32, 0.16)",
  };

  /** Deterministic PRNG (Mulberry32) so hand-inked wobble never flickers across frames */
  function mulberry32(seed) {
    let a = (seed >>> 0) || 1;
    return function () {
      a |= 0;
      a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  /** Box-Muller normal draw */
  function randn(rng) {
    let u = 0, v = 0;
    while (u === 0) u = rng();
    while (v === 0) v = rng();
    return Math.sqrt(-2.0 * Math.log(u)) * Math.cos(2.0 * Math.PI * v);
  }

  /** Resample polyline and add low-frequency hand-inked jitter (matches inkstyle.wobble) */
  function wobblePoints(pts, amp = 1.6, seed = 1, samples = 48) {
    if (pts.length < 2) return pts.slice();
    const rng = mulberry32(seed);
    const cum = [0];
    let total = 0;
    for (let i = 1; i < pts.length; i++) {
      const dx = pts[i][0] - pts[i - 1][0];
      const dy = pts[i][1] - pts[i - 1][1];
      total += Math.hypot(dx, dy);
      cum.push(total);
    }
    if (total < 1e-4) return pts.slice();
    const effAmp = Math.min(amp, 0.012 * total);
    const k = [];
    for (let j = 0; j < 5; j++) k.push([randn(rng), randn(rng)]);

    const out = [];
    let seg = 0;
    for (let i = 0; i < samples; i++) {
      const s = (total * i) / (samples - 1);
      while (seg < pts.length - 2 && cum[seg + 1] < s) seg++;
      const span = cum[seg + 1] - cum[seg] || 1;
      const t = (s - cum[seg]) / span;
      let x = pts[seg][0] + (pts[seg + 1][0] - pts[seg][0]) * t;
      let y = pts[seg][1] + (pts[seg + 1][1] - pts[seg][1]) * t;
      // Taper jitter near endpoints slightly so arrows land crisply
      const env = Math.sin(Math.PI * (i / (samples - 1)));
      const ph = (2 * Math.PI * i) / (samples - 1);
      for (let j = 0; j < 5; j++) {
        x += effAmp * (0.4 + 0.6 * env) * (k[j][0] * Math.sin((j + 1) * ph + j)) / (j + 1);
        y += effAmp * (0.4 + 0.6 * env) * (k[j][1] * Math.cos((j + 1) * ph + 2 * j)) / (j + 1);
      }
      out.push([x, y]);
    }
    return out;
  }

  /** Smooth quadratic curve through polyline points */
  function traceSmooth(ctx, pts) {
    if (pts.length < 2) return;
    ctx.beginPath();
    ctx.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length - 1; i++) {
      const mx = (pts[i][0] + pts[i + 1][0]) * 0.5;
      const my = (pts[i][1] + pts[i + 1][1]) * 0.5;
      ctx.quadraticCurveTo(pts[i][0], pts[i][1], mx, my);
    }
    const last = pts[pts.length - 1];
    ctx.lineTo(last[0], last[1]);
  }

  /** Two slightly different passes of the pen for real ink weight */
  function inkStroke(ctx, pts, opts = {}) {
    const {
      color = PALETTE.ink,
      width = 2.2,
      seed = 1,
      amp = 1.6,
      passes = 2,
      dash = null,
      alpha = 1,
      samples = 42,
    } = opts;
    ctx.save();
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.strokeStyle = color;
    if (dash) ctx.setLineDash(dash);

    for (let p = 0; p < passes; p++) {
      const wp = wobblePoints(pts, amp, seed * 13 + p * 7, samples);
      ctx.globalAlpha = alpha * (p === 0 ? 0.94 : 0.45);
      ctx.lineWidth = width * (p === 0 ? 1.0 : 0.55);
      traceSmooth(ctx, wp);
      ctx.stroke();
    }
    ctx.restore();
  }

  /** Generate cached offscreen paper canvas with grain, faint fibers & vignette */
  function makePaperCanvas(w, h, seed = 42) {
    const c = document.createElement("canvas");
    c.width = Math.max(1, Math.round(w));
    c.height = Math.max(1, Math.round(h));
    const ctx = c.getContext("2d");
    const img = ctx.createImageData(c.width, c.height);
    const d = img.data;
    const rng = mulberry32(seed);
    const cx = c.width * 0.5;
    const cy = c.height * 0.5;

    for (let y = 0; y < c.height; y++) {
      for (let x = 0; x < c.width; x++) {
        const dx = (x - cx) / cx;
        const dy = (y - cy) / cy;
        const r = Math.hypot(dx, dy);
        const vig = -13 * Math.pow(Math.max(0, r - 0.52), 2);
        const grain = (rng() + rng() - 1) * 4.2;
        const idx = (y * c.width + x) * 4;
        d[idx] = Math.min(255, Math.max(0, 238 + grain + vig));
        d[idx + 1] = Math.min(255, Math.max(0, 244 + grain + vig));
        d[idx + 2] = Math.min(255, Math.max(0, 238 + grain + vig));
        d[idx + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);

    // Subtle paper fibers
    const fiberCount = Math.round((c.width * c.height) / 14000);
    ctx.save();
    ctx.strokeStyle = "rgba(62, 85, 68, 0.06)";
    ctx.lineWidth = 0.8;
    for (let i = 0; i < fiberCount; i++) {
      const x0 = rng() * c.width;
      const y0 = rng() * c.height;
      const ang = rng() * Math.PI * 2;
      const len = 8 + rng() * 28;
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.quadraticCurveTo(
        x0 + Math.cos(ang + 0.25) * len * 0.5,
        y0 + Math.sin(ang + 0.25) * len * 0.5,
        x0 + Math.cos(ang) * len,
        y0 + Math.sin(ang) * len
      );
      ctx.stroke();
    }
    ctx.restore();
    return c;
  }

  /** Rounded rectangle polyline points */
  function roundedRectPoints(x, y, w, h, r = 10) {
    const rr = Math.min(r, w / 3, h / 3);
    const pts = [];
    const corners = [
      [x + w - rr, y + rr, -Math.PI / 2],
      [x + w - rr, y + h - rr, 0],
      [x + rr, y + h - rr, Math.PI / 2],
      [x + rr, y + rr, Math.PI],
    ];
    for (const [cx, cy, a0] of corners) {
      for (let i = 0; i <= 5; i++) {
        const a = a0 + (Math.PI / 2) * (i / 5);
        pts.push([cx + rr * Math.cos(a), cy + rr * Math.sin(a)]);
      }
    }
    pts.push(pts[0]);
    return pts;
  }

  /** Engraving-style stippled cast shadow under a box */
  function drawStippleShadow(ctx, x, y, w, h, opts = {}) {
    const { ox = 7, oy = 7, count = 210, color = PALETTE.ink, seed = 9 } = opts;
    const rng = mulberry32(seed);
    ctx.save();
    ctx.fillStyle = color;
    let drawn = 0, tries = 0;
    while (drawn < count && tries < count * 8) {
      tries++;
      const px = x + ox + rng() * w;
      const py = y + oy + rng() * h;
      const inside = px >= x && px <= x + w && py >= y && py <= y + h;
      if (inside) continue;
      const dist = Math.max(0, px - (x + w)) + Math.max(0, py - (y + h));
      if (rng() < Math.exp(-dist / 5.2)) {
        ctx.globalAlpha = 0.16 + rng() * 0.28;
        const rad = 0.6 + rng() * 0.85;
        ctx.beginPath();
        ctx.arc(px, py, rad, 0, Math.PI * 2);
        ctx.fill();
        drawn++;
      }
    }
    ctx.restore();
  }

  /** Draw a hand-inked state box with optional liquid fill level */
  function drawInkBox(ctx, x, y, w, h, opts = {}) {
    const {
      color = PALETTE.state,
      fillColor = "rgba(249, 252, 249, 0.92)",
      liquidColor = "rgba(0, 158, 115, 0.16)",
      liquidFrac = 0,
      seed = 1,
      active = false,
      shadow = true,
      lineWidth = 2.4,
    } = opts;

    if (shadow) {
      drawStippleShadow(ctx, x, y, w, h, { seed: seed * 19 + 3, count: active ? 260 : 185 });
    }

    const pts = roundedRectPoints(x, y, w, h, 12);

    // Base fill
    ctx.save();
    traceSmooth(ctx, pts);
    ctx.fillStyle = fillColor;
    ctx.fill();
    ctx.clip();

    // Optional inner fluid level
    if (liquidFrac > 0.002) {
      const f = Math.min(1, Math.max(0, liquidFrac));
      const topY = y + h * (1 - f);
      ctx.fillStyle = liquidColor;
      ctx.beginPath();
      ctx.moveTo(x - 4, y + h + 4);
      ctx.lineTo(x - 4, topY);
      for (let i = 0; i <= 10; i++) {
        const px = x + (w * i) / 10;
        const wave = Math.sin(i * 1.1 + seed) * 1.5;
        ctx.lineTo(px, topY + wave);
      }
      ctx.lineTo(x + w + 4, y + h + 4);
      ctx.closePath();
      ctx.fill();
    }

    // Active highlight halo inside
    if (active) {
      ctx.strokeStyle = PALETTE.highlight;
      ctx.lineWidth = 10;
      traceSmooth(ctx, pts);
      ctx.stroke();
    }
    ctx.restore();

    inkStroke(ctx, pts, {
      color,
      width: active ? lineWidth + 1.0 : lineWidth,
      seed,
      amp: 1.4,
      samples: 54,
    });
  }

  /** Stippled organic cloud representing "outside the system" */
  function drawOutsideCloud(ctx, cx, cy, r = 24, seed = 3, label = "outside") {
    const rng = mulberry32(seed * 31 + 5);
    ctx.save();
    ctx.fillStyle = PALETTE.infl;
    const n = 150;
    let drawn = 0, tries = 0;
    while (drawn < n && tries < n * 6) {
      tries++;
      const rr = r * Math.sqrt(rng());
      const a = rng() * Math.PI * 2;
      const edge = r * (1 + 0.16 * Math.sin(3 * a + 1.1) + 0.09 * Math.cos(5 * a));
      if (rr < edge && rng() < 0.28 + 0.72 * Math.pow(rr / edge, 1.8)) {
        ctx.globalAlpha = 0.25 + rng() * 0.55;
        ctx.beginPath();
        ctx.arc(cx + rr * Math.cos(a), cy + rr * Math.sin(a), 0.7 + rng() * 0.9, 0, Math.PI * 2);
        ctx.fill();
        drawn++;
      }
    }
    if (label) {
      ctx.globalAlpha = 0.88;
      ctx.fillStyle = PALETTE.inkSoft;
      ctx.font = 'italic 11px Montserrat, "Segoe UI", system-ui, sans-serif';
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(label, cx, cy + r + 11);
    }
    ctx.restore();
  }

  /** Evaluate quadratic Bézier point & tangent */
  function quadPoint(p0, pc, p1, t) {
    const mt = 1 - t;
    return [
      mt * mt * p0[0] + 2 * mt * t * pc[0] + t * t * p1[0],
      mt * mt * p0[1] + 2 * mt * t * pc[1] + t * t * p1[1],
    ];
  }
  function quadTangent(p0, pc, p1, t) {
    const dx = 2 * (1 - t) * (pc[0] - p0[0]) + 2 * t * (p1[0] - pc[0]);
    const dy = 2 * (1 - t) * (pc[1] - p0[1]) + 2 * t * (p1[1] - pc[1]);
    const len = Math.hypot(dx, dy) || 1;
    return [dx / len, dy / len];
  }

  /** Sample a quadratic curve into polyline points */
  function sampleQuad(p0, pc, p1, n = 28) {
    const pts = [];
    for (let i = 0; i <= n; i++) pts.push(quadPoint(p0, pc, p1, i / n));
    return pts;
  }

  /** Cross-hatch highlight pill behind a label or term */
  function drawHatchHighlight(ctx, x, y, w, h, color = PALETTE.flux, seed = 5) {
    const rng = mulberry32(seed);
    ctx.save();
    ctx.strokeStyle = color;
    ctx.globalAlpha = 0.22;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.rect(x, y, w, h);
    ctx.clip();
    const step = 6.5;
    for (let s = -h; s < w + h; s += step) {
      const j = (rng() - 0.5) * 1.4;
      ctx.beginPath();
      ctx.moveTo(x + s + j, y + h);
      ctx.lineTo(x + s + h + j, y);
      ctx.stroke();
    }
    ctx.restore();
  }

  /** Hand-inked curved arrow (solid flux or dashed influence with blunt/barbed cap) */
  function drawInkArrow(ctx, p0, pc, p1, opts = {}) {
    const {
      color = PALETTE.flux,
      width = 2.6,
      seed = 1,
      dashed = false,
      head = "arrow", // "arrow" | "blunt" | "plus"
      active = false,
      alpha = 1,
    } = opts;

    const endTan = quadTangent(p0, pc, p1, 0.99);
    const nrm = [-endTan[1], endTan[0]];
    const shorten = head === "arrow" ? 10 : 3;
    const shaftEnd = [p1[0] - endTan[0] * shorten, p1[1] - endTan[1] * shorten];
    const pts = sampleQuad(p0, pc, shaftEnd, 28);

    if (active) {
      inkStroke(ctx, pts, {
        color: PALETTE.highlight,
        width: width + 9,
        seed,
        amp: 0.9,
        passes: 1,
        alpha: 0.95,
      });
    }

    inkStroke(ctx, pts, {
      color,
      width: active ? width + 0.9 : width,
      seed,
      amp: 1.2,
      passes: dashed ? 1 : 2,
      dash: dashed ? [6, 5] : null,
      alpha,
    });

    ctx.save();
    ctx.globalAlpha = alpha;
    if (head === "arrow") {
      const wing = active ? 7.2 : 5.8;
      const base = [p1[0] - endTan[0] * 12, p1[1] - endTan[1] * 12];
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.moveTo(p1[0], p1[1]);
      ctx.lineTo(base[0] + nrm[0] * wing, base[1] + nrm[1] * wing);
      ctx.lineTo(base[0] + endTan[0] * 2.5, base[1] + endTan[1] * 2.5);
      ctx.lineTo(base[0] - nrm[0] * wing, base[1] - nrm[1] * wing);
      ctx.closePath();
      ctx.fill();
    } else if (head === "blunt") {
      const half = 8;
      inkStroke(
        ctx,
        [
          [p1[0] + nrm[0] * half, p1[1] + nrm[1] * half],
          [p1[0] - nrm[0] * half, p1[1] - nrm[1] * half],
        ],
        { color, width: active ? 3.4 : 2.6, seed: seed + 17, amp: 0.7, passes: 1 }
      );
    } else if (head === "plus") {
      const r = 7;
      ctx.fillStyle = PALETTE.paperCard;
      ctx.strokeStyle = color;
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.arc(p1[0], p1[1], r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(p1[0] - 3.8, p1[1]);
      ctx.lineTo(p1[0] + 3.8, p1[1]);
      ctx.moveTo(p1[0], p1[1] - 3.8);
      ctx.lineTo(p1[0], p1[1] + 3.8);
      ctx.stroke();
    }
    ctx.restore();
  }

  /** Intersection point of a ray from box center toward target */
  function boxEdgePoint(box, target) {
    const cx = box.x + box.w / 2;
    const cy = box.y + box.h / 2;
    const dx = target[0] - cx;
    const dy = target[1] - cy;
    if (Math.abs(dx) < 1e-4 && Math.abs(dy) < 1e-4) return [cx, cy];
    const tx = Math.abs(dx) > 1e-4 ? (box.w / 2 + 3) / Math.abs(dx) : Infinity;
    const ty = Math.abs(dy) > 1e-4 ? (box.h / 2 + 3) / Math.abs(dy) : Infinity;
    const t = Math.min(tx, ty);
    return [cx + dx * t, cy + dy * t];
  }

  global.InkCanvas = {
    PALETTE,
    mulberry32,
    wobblePoints,
    inkStroke,
    makePaperCanvas,
    drawStippleShadow,
    drawInkBox,
    drawOutsideCloud,
    drawInkArrow,
    drawHatchHighlight,
    quadPoint,
    quadTangent,
    boxEdgePoint,
    roundedRectPoints,
  };
})(window);
