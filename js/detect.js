/* Finds an A4 sheet in a photo of a wall, on the device: the photo is never sent anywhere.
 *
 * How it works (computer vision, no trained model):
 *  1. Shrink the photo and make two grey copies: the photo itself, and one where uneven light
 *     is evened out (each pixel divided by the average brightness around it).
 *  2. Cut each copy at many brightness levels. At every level, look at each bright region that does
 *     not touch the photo's edge.
 *  3. Keep regions that look like a sheet of paper: a filled shape with four corners, near-white,
 *     opposite sides about equal, and the A4 ratio of 1 : 1.414 (a bit off is fine: photos are
 *     rarely taken straight on).
 *  4. A real sheet looks the same over many levels; noise does not. The region found most often
 *     and best shaped wins, and how well it scores becomes the confidence.
 *  5. Sharpen: on a larger copy of the photo, find each of the four edges to a fraction of a pixel
 *     and intersect them for exact corners.
 *
 * XDetect.findSheet(img) -> null, or
 *   { corners: [[x,y] x4], a: [x,y], b: [x,y], longPx, confidence (0..1), ms }   (photo pixels)
 *   a and b are the middles of the two short edges: the line that is 29.7 cm long.
 */
window.XDetect = (function () {
  'use strict';

  const A4 = 297 / 210;
  const DETECT_SIDE = 640; // longest side used to find the sheet
  const REFINE_SIDE = 1600; // longest side used to sharpen the edges
  const MAX_CHROMA = 60; // paper is near-white; warm light makes it a little yellow

  // ------------------------------------------------------------------ image helpers
  function grab(img, maxSide) {
    const W = img.naturalWidth || img.width;
    const H = img.naturalHeight || img.height;
    const k = Math.min(1, maxSide / Math.max(W, H));
    const w = Math.max(1, Math.round(W * k));
    const h = Math.max(1, Math.round(H * k));
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const ctx = c.getContext('2d', { willReadFrequently: true });
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, 0, 0, w, h);
    const d = ctx.getImageData(0, 0, w, h).data;
    const n = w * h;
    const Y = new Float32Array(n);
    const C = new Uint8Array(n);
    for (let i = 0, j = 0; i < n; i++, j += 4) {
      const r = d[j], g = d[j + 1], b = d[j + 2];
      Y[i] = 0.299 * r + 0.587 * g + 0.114 * b;
      C[i] = Math.max(r, g, b) - Math.min(r, g, b);
    }
    c.width = c.height = 0; // free the canvas memory now
    return { w, h, sx: w / W, sy: h / H, Y, C };
  }

  /** mean over a (2r+1)^2 box, via a summed-area table */
  function boxMean(Y, w, h, r) {
    const W1 = w + 1;
    const I = new Float64Array(W1 * (h + 1));
    for (let y = 0; y < h; y++) {
      let row = 0;
      for (let x = 0; x < w; x++) {
        row += Y[y * w + x];
        I[(y + 1) * W1 + x + 1] = I[y * W1 + x + 1] + row;
      }
    }
    const M = new Float32Array(w * h);
    for (let y = 0; y < h; y++) {
      const y0 = Math.max(0, y - r), y1 = Math.min(h, y + r + 1);
      for (let x = 0; x < w; x++) {
        const x0 = Math.max(0, x - r), x1 = Math.min(w, x + r + 1);
        const s = I[y1 * W1 + x1] - I[y0 * W1 + x1] - I[y1 * W1 + x0] + I[y0 * W1 + x0];
        M[y * w + x] = s / ((x1 - x0) * (y1 - y0));
      }
    }
    return M;
  }

  function percentile(X, p) {
    const hist = new Uint32Array(256);
    for (let i = 0; i < X.length; i++) hist[Math.max(0, Math.min(255, X[i] | 0))]++;
    const target = X.length * p;
    let acc = 0;
    for (let v = 0; v < 256; v++) {
      acc += hist[v];
      if (acc >= target) return v;
    }
    return 255;
  }

  // ------------------------------------------------------------------ geometry helpers
  function hull(points) {
    const P = points.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    if (P.length < 3) return P;
    const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
    const lower = [];
    for (const p of P) {
      while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], p) <= 0) lower.pop();
      lower.push(p);
    }
    const upper = [];
    for (let i = P.length - 1; i >= 0; i--) {
      const p = P[i];
      while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], p) <= 0) upper.pop();
      upper.push(p);
    }
    upper.pop();
    lower.pop();
    return lower.concat(upper);
  }
  function area(poly) {
    let s = 0;
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i], b = poly[(i + 1) % poly.length];
      s += a[0] * b[1] - b[0] * a[1];
    }
    return Math.abs(s) / 2;
  }
  const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  const clamp01 = (v) => Math.max(0, Math.min(1, v));

  /** the four hull points that span the largest four-corner shape */
  function bestQuad(H) {
    const idx = new Set();
    for (let k = 0; k < 16; k++) {
      const a = (k * Math.PI) / 8, dx = Math.cos(a), dy = Math.sin(a);
      let best = -Infinity, bi = 0;
      for (let i = 0; i < H.length; i++) {
        const v = H[i][0] * dx + H[i][1] * dy;
        if (v > best) { best = v; bi = i; }
      }
      idx.add(bi);
    }
    const c = [...idx].sort((a, b) => a - b).map((i) => H[i]);
    if (c.length < 4) return null;
    let best = null, bestA = -1;
    for (let i = 0; i < c.length; i++)
      for (let j = i + 1; j < c.length; j++)
        for (let k = j + 1; k < c.length; k++)
          for (let l = k + 1; l < c.length; l++) {
            const q = [c[i], c[j], c[k], c[l]];
            const A = area(q);
            if (A > bestA) { bestA = A; best = q; }
          }
    return best;
  }

  /** how much a filled region looks like an A4 sheet: 0..1, plus its measurements */
  function judge(q, pixelArea, hullArea) {
    const e = [0, 1, 2, 3].map((i) => dist(q[i], q[(i + 1) % 4]));
    for (let i = 0; i < 4; i++) {
      const p = q[(i + 3) % 4], c = q[i], n = q[(i + 1) % 4];
      const v1 = [p[0] - c[0], p[1] - c[1]], v2 = [n[0] - c[0], n[1] - c[1]];
      const cos = (v1[0] * v2[0] + v1[1] * v2[1]) / (Math.hypot(...v1) * Math.hypot(...v2) || 1);
      const ang = (Math.acos(Math.max(-1, Math.min(1, cos))) * 180) / Math.PI;
      if (ang < 55 || ang > 125) return null;
    }
    const sA = (e[0] + e[2]) / 2, sB = (e[1] + e[3]) / 2;
    const long = Math.max(sA, sB), short = Math.min(sA, sB);
    if (short < 8) return null;
    const ratio = long / short;
    const ratioScore = clamp01(1 - Math.abs(Math.log(ratio / A4)) / 0.2);
    const qa = area(q);
    const solidity = pixelArea / hullArea; // holes or ragged edges lower this
    const quadness = qa / hullArea; // round or many-sided shapes lower this
    const para = Math.min(Math.min(e[0], e[2]) / Math.max(e[0], e[2]), Math.min(e[1], e[3]) / Math.max(e[1], e[3]));
    // small regions have jagged pixel edges: allow more loss the more edge there is per area
    const slack = Math.min(0.12, (0.5 * (e[0] + e[1] + e[2] + e[3])) / hullArea);
    const score = ratioScore *
      clamp01((solidity - (0.85 - slack)) / 0.12) *
      clamp01((quadness - (0.88 - slack)) / 0.09) *
      Math.sqrt(clamp01((para - 0.7) / 0.2));
    return { score, long, short, ratio, shortIsA: sA < sB, parts: { ratio: ratioScore, solidity, quadness, para } };
  }

  // ------------------------------------------------------------------ 1-4: find candidates
  function candidates(X, C, w, h, out, channel) {
    const n = w * h;
    const labels = new Int32Array(n);
    const stack = new Int32Array(n);
    const minArea = Math.max(60, n * 0.0004);
    const maxArea = n * 0.25;
    const hi = Math.min(254, percentile(X, 0.999));
    const lo = percentile(X, 0.5);
    if (hi - lo < 4) return;
    const step = Math.max(2, (hi - lo) / 28);
    for (let T = hi; T > lo; T -= step) {
      labels.fill(0);
      let id = 0;
      for (let i = 0; i < n; i++) {
        if (labels[i] || X[i] < T || C[i] > MAX_CHROMA) continue;
        id++;
        let sp = 0, cnt = 0, x0 = w, x1 = -1, y0 = h, y1 = -1;
        stack[sp++] = i;
        labels[i] = id;
        while (sp) {
          const p = stack[--sp];
          cnt++;
          const x = p % w, y = (p - x) / w;
          if (x < x0) x0 = x;
          if (x > x1) x1 = x;
          if (y < y0) y0 = y;
          if (y > y1) y1 = y;
          if (x > 0) { const q = p - 1; if (!labels[q] && X[q] >= T && C[q] <= MAX_CHROMA) { labels[q] = id; stack[sp++] = q; } }
          if (x < w - 1) { const q = p + 1; if (!labels[q] && X[q] >= T && C[q] <= MAX_CHROMA) { labels[q] = id; stack[sp++] = q; } }
          if (y > 0) { const q = p - w; if (!labels[q] && X[q] >= T && C[q] <= MAX_CHROMA) { labels[q] = id; stack[sp++] = q; } }
          if (y < h - 1) { const q = p + w; if (!labels[q] && X[q] >= T && C[q] <= MAX_CHROMA) { labels[q] = id; stack[sp++] = q; } }
        }
        if (cnt < minArea || cnt > maxArea) continue;
        if (x0 === 0 || y0 === 0 || x1 === w - 1 || y1 === h - 1) continue; // cut off by the photo edge
        const bw = x1 - x0 + 1, bh = y1 - y0 + 1;
        if (cnt / (bw * bh) < 0.4) continue;
        // outline from the first and last pixel of each row (pixel edges, not centres)
        const pts = [];
        for (let y = y0; y <= y1; y++) {
          let l = -1, r = -1;
          const row = y * w;
          for (let x = x0; x <= x1; x++) if (labels[row + x] === id) { l = x; break; }
          for (let x = x1; x >= x0; x--) if (labels[row + x] === id) { r = x; break; }
          if (l < 0) continue;
          pts.push([l, y], [l, y + 1], [r + 1, y], [r + 1, y + 1]);
        }
        const H = hull(pts);
        if (H.length < 4) continue;
        const q = bestQuad(H);
        if (!q) continue;
        const j = judge(q, cnt, area(H));
        if (!j || j.score <= 0.05) continue;
        const cx = (q[0][0] + q[1][0] + q[2][0] + q[3][0]) / 4;
        const cy = (q[0][1] + q[1][1] + q[2][1] + q[3][1]) / 4;
        out.push(Object.assign({ q, cx, cy, key: channel + T.toFixed(1) }, j));
      }
    }
  }

  /** the same sheet shows up at many levels: group the hits, score each group, best first */
  function groupHits(list) {
    const groups = [];
    list.sort((a, b) => b.score - a.score);
    for (const c of list) {
      const g = groups.find((g) => Math.hypot(g.best.cx - c.cx, g.best.cy - c.cy) < 0.25 * g.best.short &&
        Math.abs(c.long / g.best.long - 1) < 0.12);
      if (g) g.keys.add(c.key);
      else groups.push({ best: c, keys: new Set([c.key]) });
    }
    groups.forEach((g) => { g.score = g.best.score * (0.55 + 0.45 * Math.min(1, g.keys.size / 5)); });
    return groups.sort((a, b) => b.score - a.score);
  }

  // ------------------------------------------------------------------ 5: sharpen the edges
  function sample(img, x, y) {
    const { w, h, Y } = img;
    x = Math.max(0, Math.min(w - 1.001, x));
    y = Math.max(0, Math.min(h - 1.001, y));
    const x0 = x | 0, y0 = y | 0, fx = x - x0, fy = y - y0;
    const i = y0 * w + x0;
    return (Y[i] * (1 - fx) + Y[i + 1] * fx) * (1 - fy) + (Y[i + w] * (1 - fx) + Y[i + w + 1] * fx) * fy;
  }

  function fitLine(pts) {
    const n = pts.length;
    const mx = pts.reduce((s, p) => s + p[0], 0) / n;
    const my = pts.reduce((s, p) => s + p[1], 0) / n;
    let sxx = 0, syy = 0, sxy = 0;
    for (const p of pts) {
      const dx = p[0] - mx, dy = p[1] - my;
      sxx += dx * dx; syy += dy * dy; sxy += dx * dy;
    }
    const ang = 0.5 * Math.atan2(2 * sxy, sxx - syy);
    return { p: [mx, my], d: [Math.cos(ang), Math.sin(ang)] };
  }
  function lineDist(L, p) {
    return Math.abs((p[0] - L.p[0]) * L.d[1] - (p[1] - L.p[1]) * L.d[0]);
  }
  function intersect(A, B) {
    const den = A.d[0] * B.d[1] - A.d[1] * B.d[0];
    if (Math.abs(den) < 1e-6) return null;
    const t = ((B.p[0] - A.p[0]) * B.d[1] - (B.p[1] - A.p[1]) * B.d[0]) / den;
    return [A.p[0] + A.d[0] * t, A.p[1] + A.d[1] * t];
  }

  function refine(q, img, reach) {
    const cx = q.reduce((s, p) => s + p[0], 0) / 4;
    const cy = q.reduce((s, p) => s + p[1], 0) / 4;
    const lines = [];
    for (let i = 0; i < 4; i++) {
      const p0 = q[i], p1 = q[(i + 1) % 4];
      const dx = p1[0] - p0[0], dy = p1[1] - p0[1];
      const len = Math.hypot(dx, dy) || 1;
      let nx = dy / len, ny = -dx / len;
      const m = mid(p0, p1);
      if ((m[0] - cx) * nx + (m[1] - cy) * ny < 0) { nx = -nx; ny = -ny; } // point outwards
      const S = Math.max(4, reach);
      const pts = [];
      for (let s = 1; s < 16; s++) {
        const t = 0.12 + (0.76 * s) / 16;
        const qx = p0[0] + dx * t, qy = p0[1] + dy * t;
        const vals = [];
        for (let o = -S; o <= S + 1e-9; o += 0.5) vals.push(sample(img, qx + nx * o, qy + ny * o));
        const k = Math.max(2, Math.round(vals.length * 0.2));
        const inside = vals.slice(0, k).reduce((a, b) => a + b, 0) / k;
        const outside = vals.slice(-k).reduce((a, b) => a + b, 0) / k;
        if (inside - outside < 6) continue;
        const half = (inside + outside) / 2;
        const c0 = (vals.length - 1) / 2;
        let bestJ = -1;
        for (let j = 0; j < vals.length - 1; j++) {
          if (vals[j] >= half && vals[j + 1] < half && (bestJ < 0 || Math.abs(j - c0) < Math.abs(bestJ - c0))) bestJ = j;
        }
        if (bestJ < 0) continue;
        const o = -S + 0.5 * (bestJ + (vals[bestJ] - half) / (vals[bestJ] - vals[bestJ + 1]));
        pts.push([qx + nx * o, qy + ny * o]);
      }
      if (pts.length < 5) return null;
      let L = fitLine(pts);
      const res = pts.map((p) => lineDist(L, p)).sort((a, b) => a - b);
      const cut = Math.max(0.75, res[Math.floor(res.length / 2)] * 2.5);
      const kept = pts.filter((p) => lineDist(L, p) <= cut);
      if (kept.length >= 5) L = fitLine(kept);
      lines.push(L);
    }
    const out = [];
    for (let i = 0; i < 4; i++) {
      const c = intersect(lines[(i + 3) % 4], lines[i]);
      if (!c || dist(c, q[i]) > reach * 1.5) return null;
      out.push(c);
    }
    return out;
  }

  // ------------------------------------------------------------------ main
  /** exact corners (photo px) and the 29.7 cm line for one group */
  function measure(g, det, big) {
    let corners = g.best.q.map(([x, y]) => [x / det.sx, y / det.sy]);
    const scale = big.sx / det.sx; // big pixels per detection pixel
    const sharp = refine(corners.map(([x, y]) => [x * big.sx, y * big.sy]), big, 2.5 * scale + 2);
    if (sharp) corners = sharp.map(([x, y]) => [x / big.sx, y / big.sy]);
    const e = [0, 1, 2, 3].map((i) => dist(corners[i], corners[(i + 1) % 4]));
    const shortIsA = (e[0] + e[2]) < (e[1] + e[3]);
    let a = shortIsA ? mid(corners[0], corners[1]) : mid(corners[1], corners[2]);
    let b = shortIsA ? mid(corners[2], corners[3]) : mid(corners[3], corners[0]);
    if (a[1] > b[1] + 1 || (Math.abs(a[1] - b[1]) <= 1 && a[0] > b[0])) [a, b] = [b, a];
    return {
      corners,
      a,
      b,
      longPx: dist(a, b),
      center: [corners.reduce((s, p) => s + p[0], 0) / 4, corners.reduce((s, p) => s + p[1], 0) / 4],
      sharpened: !!sharp,
      score: g.score,
    };
  }

  function findSheet(img) {
    const t0 = performance.now();
    const W = img.naturalWidth || img.width;
    const H = img.naturalHeight || img.height;
    if (!W || !H) return null;

    const det = grab(img, DETECT_SIDE);
    const { w, h } = det;
    const smooth = boxMean(det.Y, w, h, 1); // a little blur against camera noise
    const around = boxMean(det.Y, w, h, Math.round(Math.max(w, h) / 6));
    const even = new Float32Array(w * h);
    for (let i = 0; i < even.length; i++) even[i] = Math.min(255, (160 * smooth[i]) / Math.max(8, around[i]));

    const list = [];
    candidates(smooth, det.C, w, h, list, 'Y');
    candidates(even, det.C, w, h, list, 'E');
    const groups = groupHits(list);
    if (!groups.length) return null;
    const top = groups[0];

    // something else of a different size that also looks like an A4 (a white cabinet door, a frame):
    // then we are not sure which one is the sheet, so the customer picks
    const rivals = groups.slice(1).filter((g) => g.score > 0.6 * top.score &&
      Math.abs(g.best.long / top.best.long - 1) > 0.15 &&
      Math.hypot(g.best.cx - top.best.cx, g.best.cy - top.best.cy) > 0.5 * top.best.short).slice(0, 3);

    const big = grab(img, REFINE_SIDE);
    const best = measure(top, det, big);

    // a sheet that makes the whole photo 40 cm or 15 m wide is probably something else
    let confidence = top.score;
    const photoWidthCm = (W / best.longPx) * 29.7;
    if (photoWidthCm < 40 || photoWidthCm > 1500) confidence *= 0.3;
    if (!best.sharpened) confidence *= 0.85;
    if (rivals.length) confidence = Math.min(confidence * 0.6, 0.45); // never decide alone between two

    return Object.assign(best, {
      confidence: Math.round(confidence * 100) / 100,
      alternatives: rivals.map((g) => measure(g, det, big)),
      ms: Math.round(performance.now() - t0),
      why: { shape: top.best.score, levels: top.keys.size, parts: top.best.parts, rivals: rivals.length },
    });
  }

  return { findSheet };
})();
