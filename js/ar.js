/* "Bekijk aan je muur": see the poster at its real size before ordering.
   Three ways, one panel:
   1. Voorbeeldkamer  - a living room drawn in centimetres, so every size is true to scale.
   2. Foto van jouw muur - the customer's own photo; an A4 sheet on the wall sets the scale.
   3. 3D & AR - a real-size 3D poster built in the browser; on phones it opens the camera
      (WebXR on Android, Quick Look on iPhone) and hangs the poster on the wall at 1:1.
   Plus the upload step behind "Bestellen met eigen ontwerp", which checks sharpness and
   aspect ratio for the chosen size before the customer orders. */
window.XAR = (function () {
  'use strict';

  const S = window.XShop;
  const D = window.XDesigns;
  const { $, $$ } = S;
  const SVGNS = 'http://www.w3.org/2000/svg';
  const modal = $('#x-ar-modal');
  const hint = $('[data-x-hint]', modal);
  const scaleNote = $('[data-x-scale]', modal);
  const coarse = window.matchMedia('(pointer: coarse)').matches;

  const st = {
    mode: 'room',
    design: 'dancer',
    wall: '#efebe4',
    ghosts: false,
    person: false,
    roomPos: null, // poster centre, cm
    photo: null, // { url, w, h }
    cal: null, // { a:[x,y], b:[x,y], ref: cm }
    calDone: false,
    photoPos: null, // poster centre, photo px
    find: null, // automatic A4 search: { status: scanning|found|check|none, choices, pick, auto }
    dragged: false,
  };

  // ---------------------------------------------------------------- small helpers
  function svgEl(tag, attrs, parent) {
    const el = document.createElementNS(SVGNS, tag);
    setAttrs(el, attrs);
    if (parent) parent.appendChild(el);
    return el;
  }
  function setAttrs(el, attrs) {
    Object.keys(attrs || {}).forEach((k) => el.setAttribute(k, attrs[k]));
    return el;
  }
  function svgPoint(svg, e) {
    const pt = svg.createSVGPoint();
    pt.x = e.clientX;
    pt.y = e.clientY;
    return pt.matrixTransform(svg.getScreenCTM().inverse());
  }
  /** screen pixels per SVG unit (slice = cover, meet = contain) */
  function scaleOf(svg, slice) {
    const r = svg.getBoundingClientRect();
    const vb = svg.viewBox.baseVal;
    if (!vb || !vb.width || !r.width) return 1;
    return slice ? Math.max(r.width / vb.width, r.height / vb.height) : Math.min(r.width / vb.width, r.height / vb.height);
  }
  /** visible part of a viewBox (for clamping drags) */
  function visibleBox(svg, slice) {
    const r = svg.getBoundingClientRect();
    const vb = svg.viewBox.baseVal;
    const k = scaleOf(svg, slice);
    const w = r.width / k;
    const h = r.height / k;
    const align = svg.getAttribute('preserveAspectRatio') || '';
    const x = vb.x + (vb.width - w) / 2;
    const y = align.includes('YMax') ? vb.y + vb.height - h : vb.y + (vb.height - h) / 2;
    return { x, y, w, h };
  }
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const isGloss = () => S.state.appearance === 'gloss' || S.state.finishing === 'gl10';
  function dimsText() {
    const [w, h] = S.sizeCm();
    return `${S.cm(w)} × ${S.cm(h)} cm`;
  }

  // ---------------------------------------------------------------- the design as an image
  let design = { key: '', canvas: null, url: '' };
  async function ensureDesign() {
    const [w, h] = S.sizeCm();
    const key = st.design + '|' + (w / h).toFixed(4);
    if (design.key === key) return design;
    const canvas = await D.render(D.get(st.design), w / h, 1400);
    design = { key, canvas, url: canvas.toDataURL('image/jpeg', 0.9) };
    return design;
  }

  // ---------------------------------------------------------------- shared poster drawing
  function posterGroup(parent) {
    const g = svgEl('g', { class: 'x-poster' }, parent);
    return {
      g,
      shadow: svgEl('rect', { fill: '#000', opacity: '.3', filter: 'url(#xf-shadow)' }, g),
      img: svgEl('image', { preserveAspectRatio: 'none' }, g),
      sheen: svgEl('rect', { fill: 'url(#xg-sheen)', 'pointer-events': 'none' }, g),
      edge: svgEl('rect', { fill: 'none', stroke: 'rgba(0,0,0,.14)' }, g),
    };
  }
  function placePoster(p, x, y, w, h, unit) {
    setAttrs(p.img, { x, y, width: w, height: h, href: design.url });
    setAttrs(p.shadow, { x: x + unit * 0.8, y: y + unit * 2, width: w, height: h });
    setAttrs(p.sheen, { x, y, width: w, height: h, opacity: isGloss() ? 1 : 0 });
    setAttrs(p.edge, { x, y, width: w, height: h, 'stroke-width': unit * 0.6 });
  }
  function drawDims(g, x, y, w, h, unit, label) {
    while (g.firstChild) g.removeChild(g.firstChild);
    const c = '#008539';
    const sw = unit * 1.3;
    const gap = unit * 10;
    const tick = unit * 5;
    const fs = unit * 12;
    // width, above the poster
    const yy = y - gap;
    svgEl('line', { x1: x, y1: yy, x2: x + w, y2: yy, stroke: c, 'stroke-width': sw }, g);
    svgEl('line', { x1: x, y1: yy - tick, x2: x, y2: yy + tick, stroke: c, 'stroke-width': sw }, g);
    svgEl('line', { x1: x + w, y1: yy - tick, x2: x + w, y2: yy + tick, stroke: c, 'stroke-width': sw }, g);
    const tw = svgEl('text', { x: x + w / 2, y: yy - unit * 5, 'text-anchor': 'middle', 'font-size': fs, 'font-weight': 700, fill: c }, g);
    tw.textContent = label[0];
    // height, right of the poster
    const xx = x + w + gap;
    svgEl('line', { x1: xx, y1: y, x2: xx, y2: y + h, stroke: c, 'stroke-width': sw }, g);
    svgEl('line', { x1: xx - tick, y1: y, x2: xx + tick, y2: y, stroke: c, 'stroke-width': sw }, g);
    svgEl('line', { x1: xx - tick, y1: y + h, x2: xx + tick, y2: y + h, stroke: c, 'stroke-width': sw }, g);
    const th = svgEl('text', { x: xx + unit * 7, y: y + h / 2 + fs * 0.35, 'font-size': fs, 'font-weight': 700, fill: c }, g);
    th.textContent = label[1];
  }
  function defs(svg) {
    const d = svgEl('defs', {}, svg);
    d.innerHTML = `
      <filter id="xf-shadow" x="-30%" y="-30%" width="160%" height="170%"><feGaussianBlur stdDeviation="1.8"/></filter>
      <filter id="xf-soft" x="-20%" y="-200%" width="140%" height="500%"><feGaussianBlur stdDeviation="2.2"/></filter>
      <linearGradient id="xg-sheen" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" stop-color="#fff" stop-opacity=".26"/><stop offset=".38" stop-color="#fff" stop-opacity="0"/>
        <stop offset=".72" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#fff" stop-opacity=".08"/></linearGradient>
      <linearGradient id="xg-wallshade" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stop-color="#000" stop-opacity=".07"/><stop offset=".5" stop-color="#000" stop-opacity="0"/>
        <stop offset="1" stop-color="#000" stop-opacity=".06"/></linearGradient>
      <linearGradient id="xg-window" x1="0" y1="0" x2="1" y2="0">
        <stop offset="0" stop-color="#fff" stop-opacity=".28"/><stop offset=".45" stop-color="#fff" stop-opacity=".04"/>
        <stop offset="1" stop-color="#000" stop-opacity=".05"/></linearGradient>
      <linearGradient id="xg-floor" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stop-color="#b48a61"/><stop offset="1" stop-color="#9c7350"/></linearGradient>
      <radialGradient id="xg-glow"><stop offset="0" stop-color="#ffd98a" stop-opacity=".55"/><stop offset="1" stop-color="#ffd98a" stop-opacity="0"/></radialGradient>`;
  }

  function dragger(svg, getPos, setPos, target, onStart) {
    let off = null;
    let raf = 0;
    target.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      const p = svgPoint(svg, e);
      const pos = getPos();
      off = [p.x - pos[0], p.y - pos[1]];
      target.setPointerCapture(e.pointerId);
      target.classList.add('is-dragging');
      if (onStart) onStart();
    });
    target.addEventListener('pointermove', (e) => {
      if (!off) return;
      const p = svgPoint(svg, e);
      const next = [p.x - off[0], p.y - off[1]];
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => setPos(next));
    });
    const end = () => {
      off = null;
      target.classList.remove('is-dragging');
    };
    target.addEventListener('pointerup', end);
    target.addEventListener('pointercancel', end);
  }

  // ---------------------------------------------------------------- 1. sample room (units: cm)
  const ROOM = { W: 800, H: 330, FLOOR: 265 };
  let room = null;

  function buildRoom() {
    const view = $('[data-view="room"]', modal);
    const svg = svgEl('svg', { class: 'x-room', viewBox: `0 0 ${ROOM.W} ${ROOM.H}`, preserveAspectRatio: 'xMidYMax slice', role: 'img', 'aria-label': 'Woonkamer op ware schaal met je poster aan de muur' }, view);
    defs(svg);
    const wall = svgEl('rect', { x: 0, y: 0, width: ROOM.W, height: ROOM.FLOOR, fill: st.wall }, svg);
    svgEl('rect', { x: 0, y: 0, width: ROOM.W, height: ROOM.FLOOR, fill: 'url(#xg-wallshade)' }, svg);
    svgEl('rect', { x: 0, y: 0, width: ROOM.W, height: ROOM.FLOOR, fill: 'url(#xg-window)' }, svg);
    const poster = posterGroup(svg);
    const ghosts = svgEl('g', { class: 'x-ghosts', 'pointer-events': 'none' }, svg);
    const dims = svgEl('g', { class: 'x-dims', 'pointer-events': 'none' }, svg);
    const furniture = svgEl('g', { 'pointer-events': 'none' }, svg);
    furniture.innerHTML = `
      <rect x="0" y="${ROOM.FLOOR}" width="${ROOM.W}" height="${ROOM.H - ROOM.FLOOR}" fill="url(#xg-floor)"/>
      <g stroke="rgba(0,0,0,.08)" stroke-width=".5">
        <line x1="0" y1="271" x2="800" y2="271"/><line x1="0" y1="279" x2="800" y2="279"/>
        <line x1="0" y1="290" x2="800" y2="290"/><line x1="0" y1="305" x2="800" y2="305"/><line x1="0" y1="323" x2="800" y2="323"/></g>
      <rect x="0" y="257" width="800" height="8" fill="#f7f5f1"/>
      <line x1="0" y1="257" x2="800" y2="257" stroke="rgba(0,0,0,.08)" stroke-width=".5"/>
      <!-- side table + lamp -->
      <circle cx="235" cy="158" r="46" fill="url(#xg-glow)"/>
      <g fill="#3b2f26" stroke="#3b2f26">
        <rect x="211" y="210" width="48" height="3.5" rx="1"/>
        <line x1="216" y1="213" x2="213" y2="269" stroke-width="1.6"/><line x1="254" y1="213" x2="257" y2="269" stroke-width="1.6"/>
        <rect x="229" y="205" width="12" height="5" rx="1.5"/><line x1="235" y1="205" x2="235" y2="170" stroke-width="1.2"/></g>
      <polygon points="221,170 249,170 244,147 226,147" fill="#f1e4cc"/>
      <polygon points="221,170 249,170 248,166 222,166" fill="#e6d5b8"/>
      <!-- sofa -->
      <ellipse cx="400" cy="271" rx="128" ry="4.5" fill="#000" opacity=".22" filter="url(#xf-soft)"/>
      <rect x="291" y="262" width="5" height="9" fill="#3b2f26"/><rect x="504" y="262" width="5" height="9" fill="#3b2f26"/>
      <rect x="296" y="186" width="208" height="52" rx="7" fill="#65716a"/>
      <rect x="302" y="190" width="96" height="44" rx="8" fill="#76827b"/>
      <rect x="402" y="190" width="96" height="44" rx="8" fill="#76827b"/>
      <rect x="288" y="232" width="224" height="32" rx="5" fill="#5f6b64"/>
      <rect x="303" y="226" width="96" height="16" rx="5" fill="#808c85"/>
      <rect x="401" y="226" width="96" height="16" rx="5" fill="#808c85"/>
      <rect x="282" y="206" width="26" height="58" rx="8" fill="#6a766f"/>
      <rect x="492" y="206" width="26" height="58" rx="8" fill="#6a766f"/>
      <rect x="314" y="203" width="34" height="30" rx="7" fill="#d9a441" transform="rotate(-8 331 218)"/>
      <rect x="452" y="205" width="30" height="27" rx="7" fill="#e9e2d6" transform="rotate(7 467 218)"/>
      <!-- plant -->
      <g fill="#3e6a45">
        <ellipse cx="567" cy="186" rx="7" ry="38" transform="rotate(14 567 226)"/>
        <ellipse cx="567" cy="190" rx="6" ry="34" transform="rotate(-22 567 226)"/>
        <ellipse cx="567" cy="200" rx="5" ry="27" transform="rotate(46 567 226)"/></g>
      <g fill="#4f7d55">
        <ellipse cx="567" cy="188" rx="7" ry="36" transform="rotate(-6 567 226)"/>
        <ellipse cx="567" cy="194" rx="6" ry="31" transform="rotate(-38 567 226)"/>
        <ellipse cx="567" cy="194" rx="6" ry="31" transform="rotate(30 567 226)"/>
        <ellipse cx="567" cy="204" rx="5" ry="24" transform="rotate(-60 567 226)"/>
        <ellipse cx="567" cy="204" rx="5" ry="24" transform="rotate(62 567 226)"/></g>
      <ellipse cx="567" cy="270" rx="24" ry="2.5" fill="#000" opacity=".2" filter="url(#xf-soft)"/>
      <polygon points="549,229 585,229 580,269 554,269" fill="#c0714f"/>
      <rect x="546" y="224" width="42" height="6" rx="1.5" fill="#ad6141"/>`;
    const person = svgEl('g', { class: 'x-person', 'pointer-events': 'none', style: 'display:none' }, svg);
    person.innerHTML = `
      <ellipse cx="0" cy="275" rx="20" ry="2.5" fill="#000" opacity=".18" filter="url(#xf-soft)"/>
      <g fill="#2b2b2b" opacity=".86">
        <circle cx="0" cy="111.5" r="11.5"/>
        <rect x="-5" y="121" width="10" height="9" rx="3"/>
        <path d="M-22 133 Q0 125 22 133 L27 196 L19 196 L16 152 L15 192 L-15 192 L-16 152 L-19 196 L-27 196 Z"/>
        <path d="M-15 190 L15 190 L12 275 L2 275 L0 212 L-2 275 L-12 275 Z"/></g>
      <text x="0" y="94" text-anchor="middle" font-size="7" font-weight="700" fill="#2b2b2b">1,75 m</text>`;
    room = { svg, wall, ghosts, poster, dims, person };

    dragger(svg, () => st.roomPos, (p) => { st.roomPos = p; drawRoom(); }, poster.g, () => {
      st.dragged = true;
      hint.classList.add('is-hidden');
    });
  }

  function drawRoom() {
    if (!room) buildRoom();
    const [w, h] = S.sizeCm();
    if (!st.roomPos) st.roomPos = [400, ROOM.FLOOR - 155]; // centre at gallery height, 155 cm
    const vis = visibleBox(room.svg, true);
    const minX = Math.max(0, vis.x) + w / 2 + 2;
    const maxX = Math.min(ROOM.W, vis.x + vis.w) - w / 2 - 2;
    st.roomPos[0] = minX > maxX ? 400 : clamp(st.roomPos[0], minX, maxX);
    st.roomPos[1] = clamp(st.roomPos[1], Math.max(0, vis.y) + h / 2 + 2, ROOM.FLOOR - h / 2 - 1);
    const [cx, cy] = st.roomPos;
    const x = cx - w / 2;
    const y = cy - h / 2;
    const unit = 1 / scaleOf(room.svg, true); // 1 screen px in cm
    room.wall.setAttribute('fill', st.wall);
    placePoster(room.poster, x, y, w, h, unit);
    drawDims(room.dims, x, y, w, h, unit, [`${S.cm(w)} cm`, `${S.cm(h)} cm`]);

    // other A sizes as dashed outlines
    const g = room.ghosts;
    while (g.firstChild) g.removeChild(g.firstChild);
    if (st.ghosts) {
      ['a4', 'a3', 'a2', 'a1', 'a0'].filter((k) => k !== S.state.size).forEach((k) => {
        const [gw0, gh0] = S.FORMATS[k].cm;
        const [gw, gh] = S.state.shape === 'landscape' ? [gh0, gw0] : [gw0, gh0];
        const inside = gw < w && gh < h;
        const ink = inside ? '#fff' : '#191919';
        if (inside) svgEl('rect', { x: cx - gw / 2, y: cy - gh / 2, width: gw, height: gh, fill: 'none', stroke: '#000', 'stroke-opacity': '.35', 'stroke-width': unit * 3.2 }, g);
        svgEl('rect', { x: cx - gw / 2, y: cy - gh / 2, width: gw, height: gh, fill: 'none', stroke: ink, 'stroke-opacity': inside ? '.95' : '.55', 'stroke-width': unit * 1.4, 'stroke-dasharray': `${unit * 6} ${unit * 4}` }, g);
        const t = svgEl('text', { x: cx - gw / 2 + unit * 5, y: cy - gh / 2 + unit * 15, 'font-size': unit * 11, 'font-weight': 700, fill: ink, 'fill-opacity': inside ? '1' : '.65', style: inside ? 'paint-order:stroke;stroke:rgba(0,0,0,.45);stroke-width:' + unit * 3 : '' }, g);
        t.textContent = S.FORMATS[k].label;
      });
    }
    // person next to the poster
    room.person.style.display = st.person ? '' : 'none';
    if (st.person) {
      // stand beside the sofa (282-518 cm) and clear of the poster, in view
      const right = Math.max(640, cx + w / 2 + 40);
      const left = Math.min(165, cx - w / 2 - 40);
      let px = right;
      if (right > vis.x + vis.w - 28) {
        px = left >= vis.x + 28 ? left : Math.max(cx + w / 2 + 30, vis.x + vis.w - 30);
      }
      room.person.setAttribute('transform', `translate(${px} 0)`);
    }
  }

  // ---------------------------------------------------------------- 2. photo of the customer's wall (units: photo px)
  const REFS = [
    { id: 'a4l', label: "A4'tje, lange kant (29,7 cm)", cm: 29.7 },
    { id: 'a4s', label: "A4'tje, korte kant (21 cm)", cm: 21 },
    { id: 'door', label: 'Deur, hoogte (201,5 cm)', cm: 201.5 },
    { id: 'own', label: 'Eigen maat…', cm: null },
  ];
  let photo = null;

  async function setPhoto(file) {
    const url = URL.createObjectURL(file);
    const img = await D.loadImage(url);
    if (st.photo) URL.revokeObjectURL(st.photo.url);
    st.photo = { url, w: img.naturalWidth, h: img.naturalHeight };
    const { w, h } = st.photo;
    st.cal = { a: [w * 0.4, h * 0.6], b: [w * 0.6, h * 0.6], ref: 29.7, refId: 'a4l' };
    st.calDone = false;
    st.photoPos = [w / 2, h * 0.38];
    st.find = window.XDetect ? { status: 'scanning' } : null;
    buildPhoto();
    drawPhoto();
    updateHint();
    updateScaleNote();
    if (st.find) await autoFind(img, url);
  }

  // ---- automatic: find the A4 sheet in the photo (js/detect.js, runs on the device)
  async function autoFind(img, url) {
    const t0 = performance.now();
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))); // let the scan start drawing
    let res = null;
    try { res = window.XDetect.findSheet(img); } catch (err) { res = null; }
    const rest = 900 - (performance.now() - t0); // keep the scan on screen long enough to read
    if (rest > 0) await new Promise((r) => setTimeout(r, rest));
    if (!st.photo || st.photo.url !== url) return; // another photo was picked meanwhile
    const conf = res ? res.confidence : 0;
    if (conf >= 0.5) {
      st.find = { status: 'found', choices: [res], conf, reveal: true };
      useChoice(res, true);
      // first the outline ("found it"), then the poster appears on that spot
      setTimeout(() => {
        if (!st.find || st.find.choices[0] !== res) return;
        st.find.reveal = false;
        photo.poster.g.classList.add('x-pop-in');
        drawPhoto();
        updateHint();
      }, 850);
    } else if (conf >= 0.25) {
      st.find = { status: 'check', choices: [res].concat(res.alternatives || []), conf };
      useChoice(res, false);
    } else {
      st.find = { status: 'none' };
    }
    renderCalBar();
    drawPhoto();
    updateScaleNote();
  }

  function useChoice(c, done) {
    st.cal = { a: c.a.slice(), b: c.b.slice(), ref: 29.7, refId: 'a4l' };
    st.find.pick = c;
    st.find.auto = done;
    st.photoPos = c.center.slice(); // the sheet marks where the poster should hang
    st.calDone = done;
  }

  /** outlines of what was found: one flash when sure, all choices to tap when not */
  function renderFound() {
    const g = photo && photo.found;
    if (!g) return;
    g.innerHTML = '';
    const f = st.find;
    if (!f || !f.choices) return;
    const many = f.status === 'check' && !st.calDone && f.choices.length > 1;
    f.choices.forEach((c) => {
      const picked = c === f.pick;
      if (!picked && !many) return;
      const cls = ['x-found__shape', picked ? 'is-picked' : 'is-choice'];
      if (st.calDone) cls.push('is-flash');
      const poly = svgEl('polygon', { points: c.corners.map((p) => p.join(',')).join(' '), class: cls.join(' '), 'vector-effect': 'non-scaling-stroke' }, g);
      if (many) {
        poly.addEventListener('click', () => {
          useChoice(c, false);
          renderCalBar();
          drawPhoto();
        });
      }
    });
  }

  function buildPhoto() {
    const view = $('[data-view="photo"]', modal);
    $$('.x-room, .x-calibrate', view).forEach((n) => n.remove());
    $('.x-photo-empty', view).style.display = 'none';
    view.style.background = '#2b2b2b';
    const { w, h } = st.photo;
    const svg = svgEl('svg', { class: 'x-room', viewBox: `0 0 ${w} ${h}`, preserveAspectRatio: 'xMidYMid meet', role: 'img', 'aria-label': 'Je eigen muur met de poster op ware grootte' }, view);
    defs(svg);
    svgEl('image', { href: st.photo.url, x: 0, y: 0, width: w, height: h }, svg);
    const poster = posterGroup(svg);
    const dims = svgEl('g', { 'pointer-events': 'none' }, svg);
    const found = svgEl('g', { class: 'x-found' }, svg); // above the poster: it flashes where the sheet was
    const cal = svgEl('g', { class: 'x-cal' }, svg);
    const line = svgEl('line', { stroke: '#00d26a', 'pointer-events': 'none' }, cal);
    const label = svgEl('text', { 'text-anchor': 'middle', fill: '#fff', 'font-weight': 700, 'pointer-events': 'none', style: 'paint-order:stroke;stroke:#000;stroke-opacity:.55' }, cal);
    const ha = svgEl('circle', { class: 'x-handle', fill: '#00d26a', stroke: '#fff' }, cal);
    const hb = svgEl('circle', { class: 'x-handle', fill: '#00d26a', stroke: '#fff' }, cal);

    const bar = document.createElement('div');
    bar.className = 'x-calibrate';
    view.appendChild(bar);
    photo = { svg, found, poster, dims, cal, line, label, ha, hb, bar, view };

    dragger(svg, () => st.photoPos, (p) => { st.photoPos = p; drawPhoto(); }, poster.g, () => { st.dragged = true; hint.classList.add('is-hidden'); });
    dragger(svg, () => st.cal.a, (p) => { st.cal.a = p; drawPhoto(); }, ha);
    dragger(svg, () => st.cal.b, (p) => { st.cal.b = p; drawPhoto(); }, hb);
    renderCalBar();
  }

  function renderCalBar() {
    const bar = photo.bar;
    const pxPerCm = calPxPerCm();
    const f = st.find;
    photo.view.classList.toggle('x-scanning', !!f && f.status === 'scanning');
    if (f && f.status === 'scanning') {
      bar.innerHTML = `<span class="x-scan-dot" aria-hidden="true"></span><span><b>Even kijken…</b> we zoeken het A4'tje in je foto.</span>`;
      renderFound();
      return;
    }
    if (!st.calDone) {
      let lead = '<b>Schaal meten:</b> sleep de groene punten naar de uiteinden van je';
      if (f && f.status === 'none') lead = "<b>Geen A4'tje gevonden.</b> Sleep de groene punten zelf naar de uiteinden van je";
      if (f && f.status === 'check') lead = f.choices.length > 1
        ? "<b>Welke is je A4'tje?</b> Tik op de juiste vorm, of sleep de groene punten naar de uiteinden van je"
        : "<b>Is dit je A4'tje?</b> Kijk of de groene punten op de uiteinden staan van je";
      bar.innerHTML = `<span>${lead}</span>
        <select data-x-ref>${REFS.map((r) => `<option value="${r.id}"${r.id === st.cal.refId ? ' selected' : ''}>${r.label}</option>`).join('')}</select>
        <span data-x-own style="display:${st.cal.refId === 'own' ? 'inline-flex' : 'none'};align-items:center;gap:6px"><input type="number" min="1" step="0.1" value="${st.cal.ref}" data-x-own-cm> cm</span>
        <button type="button" class="x-btn x-btn--primary" data-x-cal-done>Klaar</button>`;
      $('[data-x-ref]', bar).addEventListener('change', (e) => {
        const r = REFS.find((x) => x.id === e.target.value);
        st.cal.refId = r.id;
        if (r.cm) st.cal.ref = r.cm;
        $('[data-x-own]', bar).style.display = r.id === 'own' ? 'inline-flex' : 'none';
        drawPhoto();
      });
      $('[data-x-own-cm]', bar).addEventListener('input', (e) => {
        const v = parseFloat(String(e.target.value).replace(',', '.'));
        if (v > 0) { st.cal.ref = v; drawPhoto(); }
      });
      $('[data-x-cal-done]', bar).addEventListener('click', () => {
        st.calDone = true;
        if (st.find) st.find.auto = false;
        renderCalBar();
        drawPhoto();
        updateHint();
        updateScaleNote();
      });
    } else if (f && f.auto) {
      bar.innerHTML = `<span class="x-found-badge"><svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true"><path d="M5 12.5l4.2 4.2L19 7" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg>A4'tje gevonden</span>
        <span><b>29,7 cm = ${Math.round(st.cal.ref * pxPerCm)} px</b> in je foto · ${Math.round(f.conf * 100)}% zeker</span>
        <button type="button" class="x-btn x-btn--ghost" data-x-cal-again>Opnieuw meten</button>
        <label class="x-btn x-btn--ghost" style="margin-left:0">Andere foto<input type="file" accept="image/*" data-x-photo hidden></label>`;
      bindDoneBar(bar);
    } else {
      bar.innerHTML = `<span>Schaal ingesteld: <b>${S.cm(st.cal.ref)} cm = ${Math.round(st.cal.ref * pxPerCm)} px</b> in je foto. Sleep de poster naar de juiste plek.</span>
        <button type="button" class="x-btn x-btn--ghost" data-x-cal-again>Opnieuw meten</button>
        <label class="x-btn x-btn--ghost" style="margin-left:0">Andere foto<input type="file" accept="image/*" data-x-photo hidden></label>`;
      bindDoneBar(bar);
    }
    renderFound();
  }

  function bindDoneBar(bar) {
    $('[data-x-cal-again]', bar).addEventListener('click', () => {
      st.calDone = false;
      if (st.find) st.find.auto = false;
      renderCalBar();
      drawPhoto();
      updateHint();
      updateScaleNote();
    });
    $('[data-x-photo]', bar).addEventListener('change', onPhotoInput);
  }

  function calPxPerCm() {
    if (!st.cal) return 1;
    const dx = st.cal.b[0] - st.cal.a[0];
    const dy = st.cal.b[1] - st.cal.a[1];
    return Math.max(0.01, Math.hypot(dx, dy) / st.cal.ref);
  }

  function drawPhoto() {
    if (!photo || !st.photo) return;
    const k = calPxPerCm();
    const unit = 1 / scaleOf(photo.svg, false); // 1 screen px in photo px
    const [wcm, hcm] = S.sizeCm();
    const w = wcm * k;
    const h = hcm * k;
    const { w: W, h: H } = st.photo;
    st.photoPos[0] = clamp(st.photoPos[0], Math.min(w / 2, W / 2), Math.max(W - w / 2, W / 2));
    st.photoPos[1] = clamp(st.photoPos[1], Math.min(h / 2, H / 2), Math.max(H - h / 2, H / 2));
    const x = st.photoPos[0] - w / 2;
    const y = st.photoPos[1] - h / 2;
    placePoster(photo.poster, x, y, w, h, unit);
    drawDims(photo.dims, x, y, w, h, unit, [`${S.cm(wcm)} cm`, `${S.cm(hcm)} cm`]);
    // hidden while measuring, so the reference object in the photo stays visible
    const showPoster = st.calDone && !(st.find && st.find.reveal);
    photo.poster.g.style.display = showPoster ? '' : 'none';
    photo.dims.style.display = showPoster ? '' : 'none';

    photo.cal.style.display = st.calDone || (st.find && st.find.status === 'scanning') ? 'none' : '';
    const [ax, ay] = st.cal.a;
    const [bx, by] = st.cal.b;
    setAttrs(photo.line, { x1: ax, y1: ay, x2: bx, y2: by, 'stroke-width': unit * 3, 'stroke-dasharray': `${unit * 8} ${unit * 5}` });
    setAttrs(photo.ha, { cx: ax, cy: ay, r: unit * 11, 'stroke-width': unit * 3 });
    setAttrs(photo.hb, { cx: bx, cy: by, r: unit * 11, 'stroke-width': unit * 3 });
    setAttrs(photo.label, { x: (ax + bx) / 2, y: (ay + by) / 2 - unit * 16, 'font-size': unit * 15, 'stroke-width': unit * 4 });
    photo.label.textContent = `${S.cm(st.cal.ref)} cm`;
  }

  function onPhotoInput(e) {
    const f = e.target.files && e.target.files[0];
    if (f) setPhoto(f);
    e.target.value = '';
  }

  // ---------------------------------------------------------------- 3. 3D + AR
  let mvReady = null;
  let mv = null;
  let glb = { key: '', url: '' };
  // model-viewer brings its own copy of three.js and the AR simulation loads a second one, on purpose.
  // Clear three.js's marker before each loads, so it does not print a "multiple instances" warning.
  function forgetThree() {
    try { delete window.__THREE__; } catch (e) { /* ignore */ }
  }
  function loadModelViewer() {
    if (!mvReady) {
      forgetThree();
      mvReady = new Promise((resolve, reject) => {
        const s = document.createElement('script');
        s.src = 'vendor/model-viewer-umd.min.js';
        s.onload = resolve;
        s.onerror = reject;
        document.head.appendChild(s);
      }).then(() => customElements.whenDefined('model-viewer'));
    }
    return mvReady;
  }
  function arLink() {
    const p = new URLSearchParams({ ar: '1', size: S.state.size, o: S.state.shape, d: st.design === 'upload' ? 'dancer' : st.design });
    return `${location.origin}${location.pathname}#${p}`;
  }
  function isLocal() {
    return location.protocol === 'file:' || /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname);
  }
  function qrSvg(text) {
    if (!window.qrcode) return '';
    const qr = window.qrcode(0, 'M');
    qr.addData(text);
    qr.make();
    return qr.createSvgTag({ cellSize: 4, margin: 0, scalable: true });
  }

  async function update3d() {
    const view = $('[data-view="3d"]', modal);
    try {
      await loadModelViewer();
    } catch (e) {
      $('.x-3d-loading', view).textContent = '3D kon niet laden.';
      return;
    }
    if (!mv) {
      view.innerHTML = '';
      mv = document.createElement('model-viewer');
      setAttrs(mv, {
        ar: '', 'ar-modes': 'webxr quick-look', 'ar-placement': 'wall', 'ar-scale': 'fixed',
        'camera-controls': '', 'touch-action': 'pan-y', 'interaction-prompt': 'none',
        'environment-image': 'neutral', 'tone-mapping': 'neutral', exposure: '1.05', 'shadow-intensity': '0',
        'camera-orbit': '-18deg 84deg 135%', 'min-camera-orbit': 'auto auto 60%', 'max-camera-orbit': 'auto auto 250%',
        alt: 'Je poster in 3D, op ware grootte',
      });
      mv.innerHTML = `<button slot="ar-button" class="x-btn x-btn--primary x-ar-btn">
          <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M12 2.5l8 4.6v9.8l-8 4.6-8-4.6V7.1z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="M4.3 7.3L12 11.8l7.7-4.5M12 11.8v9" fill="none" stroke="currentColor" stroke-width="2"/></svg>
          Hang hem aan je muur</button>
        <div slot="hotspot-dims" class="x-hotspot" data-position="0 -0.5 0.01" data-normal="0 0 1"></div>`;
      view.appendChild(mv);
      const cta = document.createElement('div');
      cta.className = 'x-3d-cta';
      cta.setAttribute('data-x-cta', '');
      view.appendChild(cta);
      mv.addEventListener('load', updateCta);
      mv.addEventListener('ar-status', (e) => {
        if (e.detail.status === 'failed') S.toast('AR kon niet starten op dit toestel. Probeer “Foto van jouw muur”.');
      });
    }
    const [w, h] = S.sizeCm();
    const key = `${design.key}|${w}x${h}|${isGloss()}`;
    if (key !== glb.key) {
      glb.key = key;
      const blob = await window.XGlb.build(design.canvas, w / 100, h / 100, { gloss: isGloss() });
      if (glb.key !== key) return;
      if (glb.url) URL.revokeObjectURL(glb.url);
      glb.url = URL.createObjectURL(blob);
      mv.src = glb.url;
      // aim a little below the centre so the poster sits above the card at the bottom
      mv.cameraTarget = `0m ${(-(h / 100) * 0.16).toFixed(3)}m 0m`;
      mv.cameraOrbit = '-18deg 84deg 135%';
      const spot = $('[slot="hotspot-dims"]', mv);
      spot.textContent = dimsText();
      mv.updateHotspot({ name: 'hotspot-dims', position: `0 ${-(h / 200) - 0.04} 0.01` });
    }
    updateCta();
  }

  // ---------------------------------------------------------------- 4. AR simulation (three.js, loaded on demand)
  let simMod = null;
  let sim = null;
  let simStart = 0;
  let simLook = '';
  async function updateSim() {
    const view = $('[data-view="sim"]', modal);
    const fail = (t) => { const l = $('.x-3d-loading', view); if (l) l.textContent = t; };
    if (!simMod) {
      forgetThree();
      simMod = import(new URL(window.X_ARSIM || 'js/arsim.js', document.baseURI).href);
    }
    let m;
    try {
      m = await simMod;
    } catch (e) {
      simMod = null;
      fail('De simulatie kon niet laden.');
      return;
    }
    if (!sim) {
      try {
        sim = m.create(view, { coarse, t: simStart, look: simLook });
      } catch (e) {
        fail('Deze browser kan geen 3D tonen (WebGL staat uit).');
        return;
      }
    }
    const [w, h] = S.sizeCm();
    sim.update({ canvas: design.canvas, key: design.key, w: w / 100, h: h / 100, gloss: isGloss(), wall: st.wall, label: `${S.FORMATS[S.state.size].label} · ${dimsText()}` });
    if (st.mode === 'sim' && modal.classList.contains('is-open')) sim.start();
  }

  function updateCta() {
    const cta = $('[data-x-cta]', modal);
    if (!cta || !mv) return;
    updateHint();
    if (mv.canActivateAR) {
      cta.className = 'x-3d-cta x-3d-cta--phone';
      cta.innerHTML = '';
      return;
    }
    cta.className = 'x-3d-cta';
    if (coarse) {
      cta.innerHTML = `<div><h5>AR werkt niet in deze browser</h5>
        <p>Open deze pagina op een iPhone (Safari) of Android-telefoon (Chrome) om de poster aan je muur te hangen. Of probeer “Jouw muur”.</p>
        ${isLocal() ? '<small>Deze demo draait nu lokaal: AR heeft een https-adres nodig.</small>' : ''}</div>`;
    } else {
      cta.innerHTML = `<div class="x-qr" aria-label="QR-code naar deze poster in AR">${qrSvg(arLink())}</div>
        <div><h5>Bekijk hem echt aan je muur</h5>
        <p>Scan met je telefoon. De poster verschijnt op ware grootte (${dimsText()}) aan je muur, op iPhone en Android.</p>
        ${isLocal() ? '<small>Let op: deze demo draait nu alleen op deze computer. Zet hem online (https) en de QR-code werkt op je telefoon.</small>' : ''}</div>`;
    }
  }

  // ---------------------------------------------------------------- panel
  const WALLS = ['#efebe4', '#ffffff', '#dfe5dc', '#e8d7c3', '#33383b'];

  function buildPanel() {
    const sizes = $('[data-x-sizes]', modal);
    sizes.innerHTML = S.ORDER.map((k) => {
      const [w, h] = S.FORMATS[k].cm;
      return `<button type="button" class="x-chip" data-size="${k}">${S.FORMATS[k].label}<small>${S.cm(w)}×${S.cm(h)}</small></button>`;
    }).join('');
    sizes.addEventListener('click', (e) => {
      const b = e.target.closest('[data-size]');
      if (b) S.set('size', b.dataset.size, { silentGallery: false });
    });
    $('[data-x-shape]', modal).addEventListener('click', (e) => {
      const b = e.target.closest('[data-shape]');
      if (b) S.set('shape', b.dataset.shape);
    });
    $('[data-x-ghosts]', modal).addEventListener('change', (e) => { st.ghosts = e.target.checked; drawRoom(); });
    $('[data-x-person]', modal).addEventListener('change', (e) => { st.person = e.target.checked; drawRoom(); });
    const walls = $('[data-x-walls]', modal);
    walls.innerHTML = WALLS.map((c) => `<button type="button" style="background:${c}" data-wall="${c}" aria-label="Muurkleur ${c}"></button>`).join('');
    walls.addEventListener('click', (e) => {
      const b = e.target.closest('[data-wall]');
      if (!b) return;
      st.wall = b.dataset.wall;
      updatePanel();
      if (st.mode === 'room') drawRoom();
      if (st.mode === 'sim') updateSim();
    });
    $('[data-x-designs]', modal).addEventListener('click', (e) => {
      const b = e.target.closest('[data-design]');
      if (!b) return;
      if (b.dataset.design === '__upload') {
        $('[data-x-design-file]', modal).click();
        return;
      }
      st.design = b.dataset.design;
      refresh();
    });
    $('[data-x-design-file]', modal).addEventListener('change', async (e) => {
      const f = e.target.files && e.target.files[0];
      e.target.value = '';
      if (!f) return;
      await D.addUpload(f);
      st.design = 'upload';
      await renderDesignTiles();
      refresh();
    });
    $$('[data-mode]', modal).forEach((b) => b.addEventListener('click', () => setMode(b.dataset.mode)));
    $$('[data-x-photo]', modal).forEach((i) => i.addEventListener('change', onPhotoInput));
    $$('[data-x-sample]', modal).forEach((b) => b.addEventListener('click', loadSample));
    $('[data-x-continue]', modal).addEventListener('click', () => {
      S.closeModal(modal);
      const target = document.querySelector('.sku-total-price');
      if (target) {
        target.scrollIntoView({ behavior: 'smooth', block: 'center' });
        const v = target.querySelector('.sku-total-price__value');
        setTimeout(() => { v.classList.remove('x-flash'); void v.offsetWidth; v.classList.add('x-flash'); }, 500);
      }
    });
    renderDesignTiles();
  }

  async function renderDesignTiles() {
    const wrap = $('[data-x-designs]', modal);
    const tiles = await Promise.all(D.list.map(async (d) => {
      const c = await D.render(d, 0.75, 220);
      return `<button type="button" class="x-design" data-design="${d.id}" title="${d.name}"><img src="${c.toDataURL('image/jpeg', 0.85)}" alt="${d.name}"></button>`;
    }));
    const upload = `<button type="button" class="x-design x-design--upload" data-design="__upload"><span><svg width="18" height="18" viewBox="0 0 24 24" fill="none"><path d="M12 16V5m0 0l-4 4m4-4l4 4M5 19h14" stroke="#008539" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>Upload</span></button>`;
    wrap.style.gridTemplateColumns = `repeat(${tiles.length + 1}, 1fr)`;
    wrap.innerHTML = tiles.join('') + upload;
    updatePanel();
  }

  function uploadDpi() {
    const d = D.get(st.design);
    if (!d.px) return null;
    const [w, h] = S.sizeCm();
    return Math.round(Math.min(d.px[0] / (w / 2.54), d.px[1] / (h / 2.54)));
  }

  function updateScaleNote() {
    let text = `Ware grootte · ${dimsText()}`;
    if (st.mode === 'photo' && st.photo && st.calDone && st.find && st.find.auto) text += ' · automatisch gemeten';
    if (st.mode === 'photo' && st.photo && !st.calDone) text = st.find && st.find.status === 'scanning' ? "A4'tje zoeken…" : 'Eerst de schaal meten';
    if (st.mode === 'photo' && !st.photo) text = 'Kies een foto van je muur';
    if (st.mode === '3d') text = `Op ware grootte in AR · ${dimsText()}`;
    if (st.mode === 'sim') text = `Ware schaal · ${dimsText()}`;
    const dpi = uploadDpi();
    if (dpi) text += dpi < 100 ? ` · ⚠ ${dpi} dpi, te laag` : ` · ${dpi} dpi`;
    scaleNote.textContent = text;
  }

  function updateHint() {
    let text = '';
    if (st.mode === 'room') text = st.dragged ? '' : 'Sleep de poster om hem te verplaatsen · alles is op ware schaal';
    // photo mode: the bar gives the instructions; once measured, say the poster can be moved
    if (st.mode === 'photo' && st.photo && st.calDone && !st.dragged && !(st.find && st.find.reveal)) text = 'Sleep de poster om hem te verplaatsen';
    if (st.mode === '3d') {
      if (!coarse) text = 'Draai met je muis om de poster van alle kanten te zien';
      else text = mv && mv.canActivateAR ? 'Draai met je vinger · tik op “Hang hem aan je muur”' : 'Draai met je vinger om de poster te bekijken';
    }
    hint.textContent = text;
    hint.classList.toggle('is-hidden', !text);
    hint.classList.toggle('x-hint--top', st.mode !== 'room');
  }

  function updatePanel() {
    const s = S.state;
    $$('[data-size]', modal).forEach((b) => b.classList.toggle('is-active', b.dataset.size === s.size));
    $$('[data-shape]', modal).forEach((b) => b.classList.toggle('is-active', b.dataset.shape === s.shape));
    $$('[data-design]', modal).forEach((b) => b.classList.toggle('is-active', b.dataset.design === st.design));
    $$('[data-wall]', modal).forEach((b) => b.classList.toggle('is-active', b.dataset.wall === st.wall));
    $('[data-x-room-only]', modal).style.display = st.mode === 'room' || st.mode === 'sim' ? '' : 'none';
    $$('[data-x-room-only] .x-toggle', modal).forEach((t) => { t.style.display = st.mode === 'room' ? '' : 'none'; });
    $('[data-x-dims]', modal).textContent = dimsText();
    const d = S.describe();
    $('[data-x-spec]', modal).innerHTML = `<b style="color:#191919">${d.size} · ${d.shape}</b><br>${d.material} · ${d.qty} stuks`;
    $('[data-x-price]', modal).textContent = S.money(S.total());
    $('[data-x-continue]', modal).textContent = `Ga verder met ${d.size}`;
    updateScaleNote();
  }

  async function loadSample() {
    const blob = await (await fetch('img/sample-wall.jpg')).blob();
    setPhoto(blob);
  }

  function setMode(mode) {
    st.mode = mode;
    if (sim && mode !== 'sim') sim.stop();
    $$('[data-mode]', modal).forEach((b) => {
      const on = b.dataset.mode === mode;
      b.classList.toggle('is-active', on);
      b.setAttribute('aria-selected', on ? 'true' : 'false');
    });
    $$('[data-view]', modal).forEach((v) => v.classList.toggle('is-active', v.dataset.view === mode));
    updateHint();
    refresh();
  }

  let refreshToken = 0;
  async function refresh() {
    const t = ++refreshToken;
    await ensureDesign();
    if (t !== refreshToken) return;
    if (st.mode === 'room') drawRoom();
    if (st.mode === 'photo') drawPhoto();
    if (st.mode === '3d') update3d();
    if (st.mode === 'sim') updateSim();
    updatePanel();
  }

  // ---------------------------------------------------------------- upload + artwork check
  const up = $('#x-upload-modal');
  let lastUpload = null;

  function openUpload() {
    const d = S.describe();
    $('[data-x-upload-sub]', up).textContent = `${d.size} (${d.dims}), ${d.shape.toLowerCase()} · ${d.material} · ${d.qty} stuks`;
    showDrop(!lastUpload);
    if (lastUpload) analyse(lastUpload);
    S.openModal(up);
  }
  function showDrop(on) {
    $('[data-x-drop]', up).style.display = on ? '' : 'none';
    $('[data-x-result]', up).classList.toggle('is-shown', !on);
  }
  async function handleUpload(file) {
    if (!file || !/^image\//.test(file.type)) {
      S.toast('Kies een JPG- of PNG-bestand (PDF komt in de echte versie).');
      return;
    }
    lastUpload = await D.addUpload(file);
    st.design = 'upload';
    renderDesignTiles();
    analyse(lastUpload);
    showDrop(false);
  }

  function analyse(d) {
    const [wcm, hcm] = S.sizeCm();
    const [pw, ph] = d.px;
    const dpi = Math.round(Math.min(pw / (wcm / 2.54), ph / (hcm / 2.54)));
    const imgA = pw / ph;
    const posA = wcm / hcm;
    const crop = 1 - Math.min(imgA, posA) / Math.max(imgA, posA);
    const sizeName = S.FORMATS[S.state.size].label;
    const checks = [];

    // 1. sharpness
    const needW = Math.round((wcm / 2.54) * 150);
    const needH = Math.round((hcm / 2.54) * 150);
    if (dpi >= 150) {
      checks.push(['ok', 'Scherp genoeg', `${pw} × ${ph} px geeft ${dpi} dpi op ${sizeName}. Dat wordt mooi scherp.`]);
    } else {
      const fits = S.ORDER.map((k) => {
        const [a, b] = S.FORMATS[k].cm;
        const [w, h] = S.state.shape === 'landscape' ? [b, a] : [a, b];
        return { k, area: w * h, dpi: Math.min(pw / (w / 2.54), ph / (h / 2.54)) };
      }).filter((x) => x.dpi >= 150).sort((x, y) => y.area - x.area)[0];
      const tip = fits ? ` Tot en met <a href="#" data-x-fit="${fits.k}">${S.FORMATS[fits.k].label}</a> is je bestand wel scherp.` : '';
      checks.push([dpi >= 100 ? 'warn' : 'bad', dpi >= 100 ? 'Net scherp genoeg' : 'Te weinig pixels voor dit formaat',
        `${dpi} dpi op ${sizeName}: ${dpi >= 100 ? 'prima van een afstand, van dichtbij iets zacht' : 'dit wordt wazig'}. Voor ${sizeName} heb je ${needW} × ${needH} px nodig (150 dpi).${tip}`]);
    }
    // 2. aspect ratio
    const pct = Math.round(crop * 100);
    if (pct <= 2) checks.push(['ok', 'Verhouding klopt', `Je ontwerp past precies op ${sizeName}.`]);
    else checks.push([pct <= 12 ? 'warn' : 'bad', `${pct}% valt weg bij het bijsnijden`,
      `Je ontwerp heeft een andere verhouding dan ${sizeName}. In de preview zie je wat er overblijft.`]);
    // 3. orientation
    if ((imgA > 1) !== (posA > 1) && Math.abs(imgA - 1) > 0.08) {
      const other = S.state.shape === 'portrait' ? 'landscape' : 'portrait';
      checks.push(['warn', `Je ontwerp is ${imgA > 1 ? 'liggend' : 'staand'}`,
        `<a href="#" data-x-shape-fix="${other}">Zet de poster op ${other === 'landscape' ? 'Liggend' : 'Staand'}</a> zodat er niets wegvalt.`]);
    }
    // 4. margins
    checks.push(['ok', 'Marge en afloop', 'Houd tekst en logo’s minimaal 3 mm van de rand. De stippellijn in de preview laat die veilige zone zien.']);

    $('[data-x-checks]', up).innerHTML = checks.map(([c, t, b]) => `<li class="${c}"><span><b>${t}</b>${b}</span></li>`).join('');
    $$('[data-x-fit]', up).forEach((a) => a.addEventListener('click', (e) => { e.preventDefault(); S.set('size', a.dataset.xFit); openUpload(); }));
    $$('[data-x-shape-fix]', up).forEach((a) => a.addEventListener('click', (e) => { e.preventDefault(); S.set('shape', a.dataset.xShapeFix); openUpload(); }));
    drawUploadPreview(d, wcm, hcm);
    $('[data-x-preview-note]', up).textContent = `${S.FORMATS[S.state.size].label} · ${dimsText()}`;
  }

  async function drawUploadPreview(d, wcm, hcm) {
    const c = $('[data-x-preview]', up);
    const scale = 260 / Math.max(wcm, hcm);
    c.width = Math.round(wcm * scale * 2);
    c.height = Math.round(hcm * scale * 2);
    c.style.width = Math.round(wcm * scale) + 'px';
    c.style.height = Math.round(hcm * scale) + 'px';
    const ctx = c.getContext('2d');
    const img = await D.loadImage(d.src);
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, c.width, c.height);
    D.drawCover(ctx, img, c.width, c.height);
    const m = (0.3 / wcm) * c.width; // 3 mm safe zone
    ctx.setLineDash([6, 5]);
    ctx.strokeStyle = 'rgba(0,133,57,.9)';
    ctx.lineWidth = 2;
    ctx.strokeRect(m, m, c.width - 2 * m, c.height - 2 * m);
  }

  function uploadEvents() {
    const drop = $('[data-x-drop]', up);
    const input = $('[data-x-upload-file]', up);
    input.addEventListener('change', (e) => { handleUpload(e.target.files[0]); e.target.value = ''; });
    ['dragenter', 'dragover'].forEach((ev) => drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.add('is-over'); }));
    ['dragleave', 'drop'].forEach((ev) => drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.remove('is-over'); }));
    drop.addEventListener('drop', (e) => handleUpload(e.dataTransfer.files[0]));
    $('[data-x-upload-again]', up).addEventListener('click', () => { input.click(); });
    $('[data-x-upload-ar]', up).addEventListener('click', () => {
      S.closeModal(up);
      open({ design: 'upload' });
    });
    $('[data-x-upload-cart]', up).addEventListener('click', () => {
      S.closeModal(up);
      S.addToCart();
    });
  }

  // ---------------------------------------------------------------- open / sync / boot
  function open(opts) {
    opts = opts || {};
    if (opts.design) st.design = opts.design;
    S.openModal(modal);
    setMode(opts.mode || st.mode);
  }

  modal.addEventListener('x:closed', () => { if (sim) sim.stop(); });

  S.on((state, key) => {
    if (key === 'size' || key === 'shape') st.roomPos = st.roomPos && [st.roomPos[0], st.roomPos[1]];
    if (modal.classList.contains('is-open')) refresh();
    if (up.classList.contains('is-open') && lastUpload && (key === 'size' || key === 'shape')) analyse(lastUpload);
  });
  window.addEventListener('resize', () => {
    if (!modal.classList.contains('is-open')) return;
    if (st.mode === 'room') drawRoom();
    if (st.mode === 'photo') drawPhoto();
  });
  $$('[data-ar-open]').forEach((b) => b.addEventListener('click', (e) => {
    e.preventDefault();
    e.stopPropagation();
    open({ mode: 'room' });
  }));

  buildPanel();
  uploadEvents();

  // opened from the QR code on a phone: #ar=1&size=a2&o=portrait&d=dancer
  // direct links to a view: #ar=room, #ar=photo&sample=1, #ar=3d, #ar=sim (&t=9 starts the tour at 9 s)
  const hp = new URLSearchParams(location.hash.slice(1));
  const arMode = hp.get('ar') === '1' ? '3d' : hp.get('ar');
  if (/^(room|photo|3d|sim)$/.test(arMode || '')) {
    if (S.FORMATS[hp.get('size')]) S.set('size', hp.get('size'));
    if (/^(portrait|landscape)$/.test(hp.get('o') || '')) S.set('shape', hp.get('o'));
    if (D.list.some((d) => d.id === hp.get('d'))) st.design = hp.get('d');
    simStart = +hp.get('t') || 0;
    simLook = hp.get('look') || '';
    open({ mode: arMode });
    if (arMode === 'photo' && hp.get('sample')) loadSample();
  }

  return { open, openUpload };
})();
