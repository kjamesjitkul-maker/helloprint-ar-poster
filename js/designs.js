/* Poster designs for the AR preview.
   - "Voorbeeld": HelloPrint's own sample poster (cut from the product photo, embedded as a
     data URL in js/sample-data.js so canvas export also works when the page is opened as a file).
   - Three designs drawn in code, so they fit any size and both orientations.
   - The customer's own upload. */
window.XDesigns = (function () {
  'use strict';

  const cache = new Map();
  function loadImage(src) {
    if (!cache.has(src)) {
      cache.set(src, new Promise((resolve, reject) => {
        const img = new Image();
        img.decoding = 'async';
        img.onload = () => resolve(img);
        img.onerror = reject;
        img.src = src;
      }));
    }
    return cache.get(src);
  }

  const fontsReady = (document.fonts && document.fonts.load)
    ? Promise.all(['900 40px Inter', '700 40px Inter', '400 40px Inter'].map((f) => document.fonts.load(f))).catch(() => {})
    : Promise.resolve();

  function drawCover(ctx, img, w, h) {
    const iw = img.naturalWidth || img.width;
    const ih = img.naturalHeight || img.height;
    const s = Math.max(w / iw, h / ih);
    const dw = iw * s;
    const dh = ih * s;
    ctx.drawImage(img, (w - dw) / 2, (h - dh) / 2, dw, dh);
  }

  function fitText(ctx, text, maxW, weight, startPx) {
    let px = startPx;
    ctx.font = `${weight} ${px}px Inter, Helvetica, Arial, sans-serif`;
    while (ctx.measureText(text).width > maxW && px > 8) {
      px *= 0.95;
      ctx.font = `${weight} ${px}px Inter, Helvetica, Arial, sans-serif`;
    }
    return px;
  }

  // ---- drawn designs --------------------------------------------------------
  function drawFestival(ctx, w, h) {
    const u = Math.min(w, h);
    const land = w > h;
    ctx.fillStyle = '#f4ecdf';
    ctx.fillRect(0, 0, w, h);
    // sun
    ctx.fillStyle = '#ff5a36';
    ctx.beginPath();
    ctx.arc(land ? w * 0.78 : w * 0.72, land ? h * 0.38 : h * 0.27, u * 0.36, 0, Math.PI * 2);
    ctx.fill();
    // green hill
    ctx.fillStyle = '#008539';
    ctx.beginPath();
    ctx.ellipse(land ? w * 0.18 : w * 0.1, h * 1.02, land ? w * 0.55 : w * 0.85, u * 0.42, 0, 0, Math.PI * 2);
    ctx.fill();
    // yellow wave
    ctx.fillStyle = '#ffc628';
    ctx.beginPath();
    ctx.moveTo(0, h * 0.86);
    for (let x = 0; x <= w; x += w / 40) ctx.lineTo(x, h * 0.86 + Math.sin(x / w * Math.PI * 3) * u * 0.025);
    ctx.lineTo(w, h);
    ctx.lineTo(0, h);
    ctx.closePath();
    ctx.globalAlpha = 0.9;
    ctx.fill();
    ctx.globalAlpha = 1;
    // type
    const pad = u * 0.08;
    ctx.fillStyle = '#191919';
    ctx.textBaseline = 'alphabetic';
    const big = fitText(ctx, 'ZOMER', (land ? w * 0.55 : w) - pad * 2, 900, u * 0.34);
    ctx.fillText('ZOMER', pad, land ? h * 0.42 : h * 0.55);
    ctx.font = `900 ${big}px Inter, Helvetica, Arial, sans-serif`;
    ctx.lineWidth = Math.max(2, u * 0.008);
    ctx.strokeStyle = '#191919';
    fitText(ctx, 'FESTIVAL', (land ? w * 0.55 : w) - pad * 2, 900, big);
    ctx.strokeText('FESTIVAL', pad, (land ? h * 0.42 : h * 0.55) + big * 0.92);
    ctx.font = `700 ${u * 0.045}px Inter, Helvetica, Arial, sans-serif`;
    ctx.fillText('12 — 14 JULI · ROTTERDAM', pad, pad + u * 0.04);
    ctx.font = `400 ${u * 0.032}px Inter, Helvetica, Arial, sans-serif`;
    ctx.fillText('Muziek · Food · Kunst · Workshops', pad, pad + u * 0.1);
  }

  function drawOpening(ctx, w, h) {
    const u = Math.min(w, h);
    const g = ctx.createRadialGradient(w * 0.5, h * 0.42, 0, w * 0.5, h * 0.42, Math.max(w, h) * 0.7);
    g.addColorStop(0, '#2b2b2b');
    g.addColorStop(1, '#0d0d0d');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    const gold = ctx.createLinearGradient(0, 0, w, h);
    gold.addColorStop(0, '#f3d98b');
    gold.addColorStop(0.5, '#c9a24a');
    gold.addColorStop(1, '#f1d27d');
    const inset = u * 0.05;
    ctx.strokeStyle = gold;
    ctx.lineWidth = Math.max(1.5, u * 0.004);
    ctx.strokeRect(inset, inset, w - inset * 2, h - inset * 2);
    ctx.strokeRect(inset * 1.35, inset * 1.35, w - inset * 2.7, h - inset * 2.7);
    ctx.fillStyle = gold;
    ctx.textAlign = 'center';
    ctx.font = `600 ${u * 0.04}px Inter, Helvetica, Arial, sans-serif`;
    ctx.fillText('K O F F I E B A R   D E   H A V E N', w / 2, h * 0.24);
    const px = fitText(ctx, 'GRAND', w * 0.7, 900, u * 0.3);
    ctx.font = `900 ${px}px Inter, Helvetica, Arial, sans-serif`;
    ctx.fillText('GRAND', w / 2, h * 0.47);
    fitText(ctx, 'OPENING', w * 0.7, 900, px);
    ctx.fillText('OPENING', w / 2, h * 0.47 + px * 0.95);
    ctx.font = `400 ${u * 0.045}px Inter, Helvetica, Arial, sans-serif`;
    ctx.fillText('Zaterdag 9 januari · vanaf 10:00', w / 2, h * 0.8);
    ctx.font = `700 ${u * 0.035}px Inter, Helvetica, Arial, sans-serif`;
    ctx.fillText('EERSTE KOFFIE GRATIS', w / 2, h * 0.86);
    ctx.textAlign = 'left';
  }

  function drawArt(ctx, w, h) {
    const u = Math.min(w, h);
    ctx.fillStyle = '#efe6da';
    ctx.fillRect(0, 0, w, h);
    const cx = w / 2;
    const base = h * 0.7;
    // arch
    ctx.fillStyle = '#2f4f3e';
    const aw = u * 0.42;
    ctx.beginPath();
    ctx.moveTo(cx - aw / 2 - u * 0.12, base);
    ctx.lineTo(cx - aw / 2 - u * 0.12, base - u * 0.3);
    ctx.arc(cx - u * 0.12, base - u * 0.3, aw / 2, Math.PI, 0);
    ctx.lineTo(cx + aw / 2 - u * 0.12, base);
    ctx.closePath();
    ctx.fill();
    // terracotta half circle
    ctx.fillStyle = '#c4673f';
    ctx.beginPath();
    ctx.arc(cx + u * 0.14, base, u * 0.26, Math.PI, 0);
    ctx.closePath();
    ctx.fill();
    // sun
    ctx.fillStyle = '#e0a83a';
    ctx.beginPath();
    ctx.arc(cx + u * 0.2, base - u * 0.5, u * 0.09, 0, Math.PI * 2);
    ctx.fill();
    // ground line
    ctx.fillStyle = '#191919';
    ctx.fillRect(cx - u * 0.42, base, u * 0.84, Math.max(2, u * 0.006));
    ctx.font = `400 ${u * 0.03}px Inter, Helvetica, Arial, sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillText('No. 07  —  Zon boven de duinen', cx, h - u * 0.08);
    ctx.textAlign = 'left';
  }

  const list = [
    { id: 'dancer', name: 'Voorbeeld', kind: 'image', src: window.X_SAMPLE_DANCER || 'img/x-sample-dancer.jpg' },
    { id: 'festival', name: 'Festival', kind: 'draw', draw: drawFestival },
    { id: 'opening', name: 'Opening', kind: 'draw', draw: drawOpening },
    { id: 'art', name: 'Wall art', kind: 'draw', draw: drawArt },
  ];

  function get(id) {
    return list.find((d) => d.id === id) || list[0];
  }

  /** Draw a design onto a new canvas with the given aspect ratio (width / height). */
  async function render(design, aspect, longSide) {
    longSide = longSide || 1400;
    const w = Math.round(aspect >= 1 ? longSide : longSide * aspect);
    const h = Math.round(aspect >= 1 ? longSide / aspect : longSide);
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (design.kind === 'image') {
      const img = await loadImage(design.src);
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, w, h);
      drawCover(ctx, img, w, h);
    } else {
      await fontsReady;
      design.draw(ctx, w, h);
    }
    return canvas;
  }

  /** Add the customer's own file; returns the design with its pixel size. */
  async function addUpload(file) {
    const src = URL.createObjectURL(file);
    const img = await loadImage(src);
    const old = list.find((d) => d.id === 'upload');
    if (old) {
      list.splice(list.indexOf(old), 1);
      URL.revokeObjectURL(old.src);
    }
    const design = {
      id: 'upload', name: 'Jouw ontwerp', kind: 'image', src,
      fileName: file.name, px: [img.naturalWidth, img.naturalHeight],
    };
    list.push(design);
    return design;
  }

  return { list, get, render, addUpload, loadImage, drawCover };
})();
