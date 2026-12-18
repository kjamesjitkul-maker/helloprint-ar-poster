/* AR-simulatie: what AR on a phone does, shown from the outside.
   A person of 1.75 m walks through a living room built in metres. They hold a phone; the phone's
   camera renders what the customer would see in AR: the poster hanging solid on the wall at 1:1.
   In the room itself the poster is only a ghost, because in reality it exists on the screen only.
   Look: one light direction (afternoon sun through the window, real shadows), soft light from the
   room around it, rounded furniture with true proportions. Two looks: 'warm' and 'clay'.
   Loaded on demand by ar.js (tab "AR-simulatie"). One WebGL context, reused; paused when hidden. */
import * as THREE from '../vendor/three.module.min.js';

// layers: what each camera sees
const L_ROOM = 0; // room and furniture: both cameras
const L_PHONE = 1; // solid poster, reticle, scan dots: phone camera only (= the AR layer)
const L_PERSON = 2; // the person and their phone: room camera only (still casts its shadow)
const L_GHOST = 3; // ghost poster, distance line, labels: room camera only

const WALL_W = 6;
const ROOM_D = 5;
const ROOM_H = 2.6;
const WIN = { z0: 1.9, z1: 3.2, y0: 0.75, y1: 2.2 }; // window in the left wall
const BOUNDS = { x0: -2.5, x1: 1.95, z0: 0.95, z1: 4.4 };
const CHAIR = { x: -2.05, z: 3.75, r: 0.78 };

// tour: [time s, [x, z]]: stand, walk close, step aside, walk back, return
const TOUR = [
  [0, [-0.55, 3.05]], [5.0, [-0.55, 3.05]],
  [8.2, [0.12, 1.3]], [10.4, [0.12, 1.3]],
  [13.6, [1.55, 1.85]], [15.4, [1.55, 1.85]],
  [18.8, [0.45, 3.9]], [20.8, [0.45, 3.9]],
  [23.6, [-0.55, 3.05]], [24.6, [-0.55, 3.05]],
];
const LOOP = 24.6;
const T_AIM = 3.0; // scanning ends, reticle shows
const T_TAP = 4.6; // tap: poster hangs

const CAPTIONS = [
  [0, 0, 'Richt je telefoon op de muur.', 'De app zoekt het vlak van de muur.'],
  [T_AIM, 1, 'Kies de plek en tik.', 'Het kader heeft al de echte maat.'],
  [T_TAP, 2, 'Hij hangt op ware grootte: {dims}.', 'Nu kun je rondlopen.'],
  [5.6, 2, 'Loop erheen.', 'Past hij boven het kastje? Is hij niet te klein?'],
  [8.2, 2, 'Van dichtbij check je het formaat.', 'Op je scherm hangt hij precies zo groot als in het echt.'],
  [10.4, 2, 'Ga er schuin naast staan.', 'Hij blijft op dezelfde plek hangen, ook als je beweegt.'],
  [15.4, 2, 'Loop terug naar de deur.', 'Zo groot zie je hem als je de kamer binnenkomt.'],
  [20.8, 2, 'Zo weet je het zeker,', 'vóór je bestelt. Geen meetlint nodig.'],
];

// two looks: a warm, lived-in room, or a white architectural model where only the poster has colour
const LOOKS = {
  warm: {
    floor: 0xffffff, floorMap: true, rug: 0xe4ddd1, wood: 0xa57b56, woodLight: 0xbe9670, metal: 0x2b2b2d,
    ceramic: 0xeeeae3, soil: 0x3a2e26, leaf: 0x4a7550, stem: 0x5b6b45, twig: 0x6e5a48, fabric: 0xe8e2d7,
    shade: 0xf4eee3, frame: 0xf7f5f0, skin: 0xd2c3b3, top: 0x3c566b, legs: 0x2e3237, shoes: 0xf4f2ed,
    sole: 0xd8d2c8, hair: 0x2b221d, book: 0xffffff,
    books: [0x8ea488, 0xc4876a, 0xe2d5bb, 0x4e6276, 0xd8c69f, 0x965a48, 0xefebe3, 0x6f7f6a, 0xb7a48a],
    sun: 0xffe8c8, sunI: 3.6, env: 0.62, hemi: 0.22, lamp: 0xffcf8f, lampI: 1.4, bg: 0xe2ddd5,
  },
  clay: {
    floor: 0xe7e4df, floorMap: false, rug: 0xf3f1ed, wood: 0xf1efea, woodLight: 0xf5f3ef, metal: 0xd6d2cc,
    ceramic: 0xf6f4f0, soil: 0xdad6cf, leaf: 0xe6e2db, stem: 0xdcd8d1, twig: 0xd4d0c9, fabric: 0xf3f1ed,
    shade: 0xf8f6f2, frame: 0xf8f7f4, skin: 0xf1eee9, top: 0xe8e4de, legs: 0xd7d3cc, shoes: 0xf8f7f4,
    sole: 0xe8e5e0, hair: 0xdcd8d1, book: 0xffffff,
    books: [0xefece7, 0xe5e1db, 0xf5f3ef, 0xdcd8d1, 0xeae7e1],
    sun: 0xfff5e8, sunI: 3.2, env: 0.85, hemi: 0.3, lamp: 0xfff0d8, lampI: 0.7, bg: 0xe8e6e2,
  },
};
const ROUGH = {
  floor: 0.5, rug: 1, wood: 0.62, woodLight: 0.55, metal: 0.4, ceramic: 0.42, soil: 1, leaf: 0.5, stem: 0.7,
  twig: 0.85, fabric: 0.96, shade: 0.9, frame: 0.45, skin: 0.62, top: 0.93, legs: 0.86, shoes: 0.5, sole: 0.7,
  hair: 0.72, book: 0.8,
};

const smooth = (x) => x * x * (3 - 2 * x);
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const lerp = (a, b, k) => a + (b - a) * k;
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const V2 = (x, y) => new THREE.Vector2(x, y);
const UP = V(0, 1, 0);
const FWD = V(0, 0, 1);
const fmtM = (m) => m.toFixed(1).replace('.', ',') + ' m';

function canvasTex(c, srgb = true) {
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
function onLayer(obj, layer) {
  obj.traverse((o) => o.layers.set(layer));
  return obj;
}
function seeded(seed) {
  let s = seed;
  return () => ((s = (s * 16807) % 2147483647) / 2147483647);
}

// ---------------------------------------------------------------- geometry helpers
/** box with rounded edges and corners (radius r) */
function roundedBox(w, h, d, r = 0.01, seg = 2) {
  const n = seg * 2 + 1;
  r = Math.min(w / 2, h / 2, d / 2, r);
  const g = new THREE.BoxGeometry(1, 1, 1, n, n, n).toNonIndexed();
  const p = g.attributes.position.array;
  const nr = g.attributes.normal.array;
  const half = 0.5 / n;
  const b = [w / 2 - r, h / 2 - r, d / 2 - r];
  const v = new THREE.Vector3();
  for (let i = 0; i < p.length; i += 3) {
    const sx = Math.sign(p[i]);
    const sy = Math.sign(p[i + 1]);
    const sz = Math.sign(p[i + 2]);
    v.set(p[i] - sx * half, p[i + 1] - sy * half, p[i + 2] - sz * half).normalize();
    p[i] = b[0] * sx + v.x * r;
    p[i + 1] = b[1] * sy + v.y * r;
    p[i + 2] = b[2] * sz + v.z * r;
    nr[i] = v.x;
    nr[i + 1] = v.y;
    nr[i + 2] = v.z;
  }
  return g;
}
function roundRect(w, h, r) {
  const s = new THREE.Shape();
  const x = -w / 2;
  const y = -h / 2;
  s.moveTo(x + r, y);
  s.lineTo(x + w - r, y);
  s.quadraticCurveTo(x + w, y, x + w, y + r);
  s.lineTo(x + w, y + h - r);
  s.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  s.lineTo(x + r, y + h);
  s.quadraticCurveTo(x, y + h, x, y + h - r);
  s.lineTo(x, y + r);
  s.quadraticCurveTo(x, y, x + r, y);
  return s;
}
/** UVs 0..1 over the shape's bounding box */
function fitUV(geo) {
  geo.computeBoundingBox();
  const b = geo.boundingBox;
  const uv = geo.attributes.uv;
  const p = geo.attributes.position;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, (p.getX(i) - b.min.x) / (b.max.x - b.min.x), (p.getY(i) - b.min.y) / (b.max.y - b.min.y));
  return geo;
}
function lathe(pts, seg = 40) {
  return new THREE.LatheGeometry(pts.map(([r, y]) => V2(r, y)), seg);
}

// ---------------------------------------------------------------- textures drawn in a canvas
function oakTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 1024;
  const x = c.getContext('2d');
  const rnd = seeded(5);
  const cols = 6;
  const cw = c.width / cols;
  for (let i = 0; i < cols; i++) {
    let y = -rnd() * 700;
    while (y < c.height) {
      const len = 440 + rnd() * 540;
      x.fillStyle = `hsl(${32 + rnd() * 5}, ${25 + rnd() * 9}%, ${66 + rnd() * 7}%)`;
      x.fillRect(i * cw, y, cw, len);
      for (let g = 0; g < 28; g++) {
        x.strokeStyle = `rgba(115,80,45,${0.025 + rnd() * 0.06})`;
        x.lineWidth = 0.6 + rnd() * 1.6;
        const gx = i * cw + rnd() * cw;
        x.beginPath();
        x.moveTo(gx, y);
        x.bezierCurveTo(gx + (rnd() - 0.5) * 16, y + len * 0.33, gx + (rnd() - 0.5) * 16, y + len * 0.66, gx + (rnd() - 0.5) * 8, y + len);
        x.stroke();
      }
      if (rnd() < 0.3) {
        const kx = i * cw + 24 + rnd() * (cw - 48);
        const ky = y + rnd() * len;
        const gr = x.createRadialGradient(kx, ky, 0, kx, ky, 12);
        gr.addColorStop(0, 'rgba(95,62,35,.32)');
        gr.addColorStop(1, 'rgba(95,62,35,0)');
        x.fillStyle = gr;
        x.beginPath();
        x.ellipse(kx, ky, 7, 13, 0, 0, Math.PI * 2);
        x.fill();
      }
      x.fillStyle = 'rgba(70,48,28,.3)';
      x.fillRect(i * cw, y + len - 1.5, cw, 1.5);
      y += len;
    }
    x.fillStyle = 'rgba(70,48,28,.32)';
    x.fillRect(i * cw + cw - 1.5, 0, 1.5, c.height);
  }
  const t = canvasTex(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}
function rugTexture() {
  const c = document.createElement('canvas');
  c.width = 640;
  c.height = 430;
  const x = c.getContext('2d');
  x.fillStyle = '#f7f5f1';
  x.fillRect(0, 0, c.width, c.height);
  const rnd = seeded(9);
  for (let i = 0; i < 9000; i++) {
    x.fillStyle = `rgba(0,0,0,${0.02 + rnd() * 0.03})`;
    x.fillRect(rnd() * c.width, rnd() * c.height, 1.5, 1.5);
  }
  x.strokeStyle = '#d6cfc3';
  x.lineWidth = 12;
  x.strokeRect(26, 26, c.width - 52, c.height - 52);
  x.strokeStyle = '#bcb2a3';
  x.lineWidth = 3;
  x.strokeRect(48, 48, c.width - 96, c.height - 96);
  x.strokeStyle = 'rgba(160,148,130,.28)';
  x.lineWidth = 2;
  for (let i = 0; i < 10; i++) {
    for (let j = 0; j < 6; j++) {
      const cx = 96 + i * 50;
      const cy = 96 + j * 48;
      x.beginPath();
      x.moveTo(cx, cy - 10);
      x.lineTo(cx + 10, cy);
      x.lineTo(cx, cy + 10);
      x.lineTo(cx - 10, cy);
      x.closePath();
      x.stroke();
    }
  }
  return canvasTex(c);
}
function skyTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 512;
  const x = c.getContext('2d');
  const g = x.createLinearGradient(0, 0, 0, 512);
  g.addColorStop(0, '#b9d4ec');
  g.addColorStop(0.55, '#e4eef5');
  g.addColorStop(1, '#f2f3ec');
  x.fillStyle = g;
  x.fillRect(0, 0, 512, 512);
  x.filter = 'blur(10px)';
  const rnd = seeded(4);
  for (let i = 0; i < 16; i++) {
    x.fillStyle = `rgba(${130 + rnd() * 30},${160 + rnd() * 25},${135 + rnd() * 20},.55)`;
    x.beginPath();
    x.ellipse(rnd() * 512, 400 + rnd() * 90, 40 + rnd() * 50, 50 + rnd() * 60, 0, 0, Math.PI * 2);
    x.fill();
  }
  return canvasTex(c);
}
function gradientTexture(darkAtTop) {
  const c = document.createElement('canvas');
  c.width = 4;
  c.height = 64;
  const x = c.getContext('2d');
  const g = x.createLinearGradient(0, darkAtTop ? 0 : 64, 0, darkAtTop ? 64 : 0);
  g.addColorStop(0, 'rgba(0,0,0,.26)');
  g.addColorStop(0.35, 'rgba(0,0,0,.09)');
  g.addColorStop(1, 'rgba(0,0,0,0)');
  x.fillStyle = g;
  x.fillRect(0, 0, 4, 64);
  return canvasTex(c, false);
}
function blobTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const x = c.getContext('2d');
  const g = x.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, 'rgba(0,0,0,.5)');
  g.addColorStop(0.5, 'rgba(0,0,0,.2)');
  g.addColorStop(1, 'rgba(0,0,0,0)');
  x.fillStyle = g;
  x.fillRect(0, 0, 128, 128);
  return canvasTex(c, false);
}
function softRectTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const x = c.getContext('2d');
  x.filter = 'blur(10px)';
  x.fillStyle = '#000';
  x.fillRect(24, 24, 80, 80);
  return canvasTex(c, false);
}
function dashTexture() {
  const c = document.createElement('canvas');
  c.width = 8;
  c.height = 64;
  const x = c.getContext('2d');
  x.fillStyle = '#fff';
  x.fillRect(0, 0, 8, 38);
  const t = canvasTex(c, false);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

/** soft studio light around the room, for reflections and gentle shading (image-based lighting) */
function roomEnvironment(renderer) {
  const env = new THREE.Scene();
  const box = new THREE.Mesh(new THREE.BoxGeometry(8, 5, 8), new THREE.MeshBasicMaterial({ color: 0x8a837a, side: THREE.BackSide }));
  box.position.y = 2;
  env.add(box);
  const panel = (w, h, rgb, k, pos, rot) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(...rgb).multiplyScalar(k), side: THREE.DoubleSide }));
    m.position.set(...pos);
    m.rotation.set(...rot);
    env.add(m);
  };
  panel(2.6, 2.2, [1, 0.97, 0.9], 9, [-3.9, 1.6, 0.4], [0, Math.PI / 2, 0]); // window
  panel(4, 4, [1, 1, 1], 1.6, [0, 4.3, 0], [Math.PI / 2, 0, 0]); // ceiling
  panel(8, 3, [0.62, 0.5, 0.38], 1, [0, -0.45, 0], [-Math.PI / 2, 0, 0]); // warm floor bounce
  const pm = new THREE.PMREMGenerator(renderer);
  const rt = pm.fromScene(env, 0.04);
  pm.dispose();
  env.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); });
  return rt;
}

/** text label as a sprite; .set(text) redraws it */
function label(text, { height = 0.09, bg = 'rgba(25,25,25,.86)', fg = '#fff', dot = '' } = {}) {
  const mat = new THREE.SpriteMaterial({ transparent: true, depthTest: false, toneMapped: false });
  const sp = new THREE.Sprite(mat);
  sp.renderOrder = 20;
  sp.set = (t) => {
    if (t === sp.text) return;
    sp.text = t;
    const c = document.createElement('canvas');
    const x = c.getContext('2d');
    const fs = 44;
    const font = `600 ${fs}px Inter, "Helvetica Neue", Arial, sans-serif`;
    x.font = font;
    const pad = fs * 0.6;
    const dw = dot ? fs * 0.75 : 0;
    c.width = Math.ceil(x.measureText(t).width + pad * 2 + dw);
    c.height = Math.ceil(fs * 1.75);
    x.font = font;
    x.fillStyle = bg;
    x.beginPath();
    x.roundRect(0, 0, c.width, c.height, c.height / 2);
    x.fill();
    if (dot) {
      x.fillStyle = dot;
      x.beginPath();
      x.arc(pad + fs * 0.22, c.height / 2, fs * 0.2, 0, Math.PI * 2);
      x.fill();
    }
    x.fillStyle = fg;
    x.textBaseline = 'middle';
    x.fillText(t, pad + dw, c.height / 2 + 2);
    if (mat.map) mat.map.dispose();
    mat.map = canvasTex(c);
    mat.needsUpdate = true;
    sp.scale.set((height * c.width) / c.height, height, 1);
  };
  sp.set(text);
  return sp;
}

// ---------------------------------------------------------------- two-bone limb helpers
const _d = new THREE.Vector3();
const _p = new THREE.Vector3();
/** knee or elbow between a and c, with bone lengths l1 and l2, bending towards `bend` */
function ik(a, c, l1, l2, bend, out) {
  _d.subVectors(c, a);
  let len = _d.length();
  _d.divideScalar(len || 1);
  len = Math.min(len, l1 + l2 - 1e-4);
  const along = (l1 * l1 - l2 * l2 + len * len) / (2 * len);
  const h = Math.sqrt(Math.max(0, l1 * l1 - along * along));
  _p.copy(bend).addScaledVector(_d, -bend.dot(_d)).normalize();
  return out.copy(a).addScaledVector(_d, along).addScaledVector(_p, h);
}
/** stretch a unit cylinder (along Y) from a to b */
function setLimb(mesh, a, b) {
  _d.subVectors(b, a);
  const len = _d.length();
  mesh.position.addVectors(a, b).multiplyScalar(0.5);
  mesh.quaternion.setFromUnitVectors(UP, _d.divideScalar(len || 1));
  mesh.scale.set(1, len, 1);
}

// ---------------------------------------------------------------- the simulation
export function create(root, opts = {}) {
  const coarse = !!opts.coarse;
  root.innerHTML = `
    <canvas class="x-sim__canvas" aria-label="3D-simulatie: iemand bekijkt de poster in AR met een telefoon"></canvas>
    <div class="x-sim__phone" aria-hidden="true">
      <div class="x-sim__status"><b>9:41</b><span>
        <svg viewBox="0 0 18 12"><rect x="0" y="8" width="3" height="4" rx=".8"/><rect x="5" y="5.5" width="3" height="6.5" rx=".8"/><rect x="10" y="3" width="3" height="9" rx=".8"/><rect x="15" y="0" width="3" height="12" rx=".8"/></svg>
        <svg viewBox="0 0 16 12"><path d="M8 11.5 5.6 9a3.4 3.4 0 0 1 4.8 0zM3.4 6.8a6.5 6.5 0 0 1 9.2 0l-1.5 1.5a4.4 4.4 0 0 0-6.2 0zM1 4.4a9.9 9.9 0 0 1 14 0l-1.5 1.5a7.8 7.8 0 0 0-11 0z"/></svg>
        <svg viewBox="0 0 26 12"><rect x=".5" y=".5" width="22" height="11" rx="3.2" fill="none" stroke="currentColor" stroke-opacity=".45"/><rect x="2" y="2" width="16" height="8" rx="2"/><rect x="23.5" y="4" width="1.8" height="4" rx=".9" fill-opacity=".45"/></svg>
      </span></div>
      <div class="x-sim__island"></div>
      <div class="x-sim__ql">
        <i class="x-sim__round"><svg viewBox="0 0 12 12"><path d="M2 2l8 8M10 2l-8 8" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg></i>
        <span class="x-sim__seg"><em>Object</em><em class="is-on">AR</em></span>
        <i class="x-sim__round"><svg viewBox="0 0 12 14"><path d="M6 1v8M3 4l3-3 3 3M2 7v5h8V7" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/></svg></i>
      </div>
      <div class="x-sim__msg" data-sim-msg></div>
      <div class="x-sim__tap" data-sim-tap><i></i></div>
      <div class="x-sim__chip" data-sim-chip></div>
      <div class="x-sim__shutter"></div>
      <div class="x-sim__home"></div>
    </div>
    <div class="x-sim__tag" aria-hidden="true"><span>Wat de telefoon ziet</span></div>
    <div class="x-sim__card">
      <div class="x-sim__steps" data-sim-steps><i></i><i></i><i></i></div>
      <p class="x-sim__caption" data-sim-caption></p>
    </div>
    <div class="x-sim__bar">
      <button type="button" class="x-sim__btn" data-sim-tour></button>
      <span class="x-sim__help">${coarse ? 'Sleep om rond te kijken · tik op de vloer om te lopen' : 'Sleep om rond te kijken · klik op de vloer om te lopen'}</span>
    </div>`;
  const $ = (s) => root.querySelector(s);
  const canvas = $('canvas');
  const phoneEl = $('.x-sim__phone');
  const msgEl = $('[data-sim-msg]');
  const chipEl = $('[data-sim-chip]');
  const tapEl = $('[data-sim-tap]');
  const capEl = $('[data-sim-caption]');
  const stepEls = [...root.querySelectorAll('[data-sim-steps] i')];
  const tourBtn = $('[data-sim-tour]');

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(coarse ? 1.5 : 2, window.devicePixelRatio || 1)); // iPhones report 3: too heavy
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = coarse ? THREE.PCFShadowMap : THREE.PCFSoftShadowMap; // phones: the cheaper filter
  renderer.shadowMap.autoUpdate = false; // updated once per frame, shared by the three renders
  const maxAniso = renderer.capabilities.getMaxAnisotropy();

  const disposables = [];
  const keep = (...xs) => { disposables.push(...xs); return xs[0]; };

  const scene = new THREE.Scene();
  const envRT = keep(roomEnvironment(renderer));
  scene.environment = envRT.texture;
  const cam = new THREE.PerspectiveCamera(35, 1, 0.1, 60);
  cam.layers.set(L_ROOM);
  cam.layers.enable(L_PERSON);
  cam.layers.enable(L_GHOST);
  const phoneCam = new THREE.PerspectiveCamera(64, 9 / 19.5, 0.03, 30); // ~ iPhone main camera in portrait
  phoneCam.layers.set(L_ROOM);
  phoneCam.layers.enable(L_PHONE);
  const rt = keep(new THREE.WebGLRenderTarget(216, 468));

  // ---------------------------------------------------------------- materials (colours come from the look)
  const M = {};
  Object.keys(ROUGH).forEach((k) => { M[k] = keep(new THREE.MeshStandardMaterial({ roughness: ROUGH[k], metalness: k === 'metal' ? 0.55 : 0 })); });
  M.leaf.side = THREE.DoubleSide;
  M.shade.side = THREE.DoubleSide;
  M.wall = keep(new THREE.MeshStandardMaterial({ color: 0xefebe4, roughness: 0.94 }));
  const oak = keep(oakTexture());
  oak.anisotropy = maxAniso;
  oak.repeat.set(WALL_W / 1.14, ROOM_D / 1.14);
  M.rug.map = keep(rugTexture());

  // ---------------------------------------------------------------- light: one direction (sun through the window) plus soft fill
  const hemi = new THREE.HemisphereLight(0xffffff, 0x8f7c66, 0.25);
  const sun = new THREE.DirectionalLight(0xffe8c8, 3.6);
  sun.position.set(-7.5, 4.8, 3.6);
  sun.target.position.set(0.3, 0.3, 1.6);
  sun.castShadow = true;
  sun.shadow.mapSize.set(coarse ? 1024 : 2048, coarse ? 1024 : 2048);
  Object.assign(sun.shadow.camera, { left: -4.2, right: 4.2, top: 4.2, bottom: -4.2, near: 1, far: 20 });
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.02;
  sun.shadow.camera.layers.enable(L_PERSON); // the person casts a shadow in the sunlight
  const fill = new THREE.DirectionalLight(0xfff6ee, 0.7);
  fill.position.set(3.5, 3, 6);
  const rim = new THREE.DirectionalLight(0xffffff, 0.45);
  rim.position.set(1.5, 3, -3);
  scene.add(hemi, sun, sun.target, fill, rim);

  // ---------------------------------------------------------------- room (metres)
  const room = new THREE.Group();
  scene.add(room);
  const noShadow = (m) => { m.userData.noShadow = true; return m; };
  const add = (geo, mat, x, y, z, parent = room) => {
    const m = new THREE.Mesh(keep(geo), mat);
    m.position.set(x, y, z);
    parent.add(m);
    return m;
  };

  // walls, floor, ceiling
  const backWall = add(new THREE.PlaneGeometry(WALL_W, ROOM_H), M.wall, 0, ROOM_H / 2, 0);
  backWall.userData.noCast = true;
  const ws = new THREE.Shape();
  ws.moveTo(-ROOM_D, 0);
  ws.lineTo(0, 0);
  ws.lineTo(0, ROOM_H);
  ws.lineTo(-ROOM_D, ROOM_H);
  ws.lineTo(-ROOM_D, 0);
  const hole = new THREE.Path();
  hole.moveTo(-WIN.z1, WIN.y0);
  hole.lineTo(-WIN.z0, WIN.y0);
  hole.lineTo(-WIN.z0, WIN.y1);
  hole.lineTo(-WIN.z1, WIN.y1);
  hole.lineTo(-WIN.z1, WIN.y0);
  ws.holes.push(hole);
  const leftWall = add(new THREE.ShapeGeometry(ws), M.wall, -WALL_W / 2, 0, 0); // local x = -z
  leftWall.rotation.y = Math.PI / 2;
  const floor = add(new THREE.PlaneGeometry(WALL_W, ROOM_D), M.floor, 0, 0, ROOM_D / 2);
  floor.rotation.x = -Math.PI / 2;
  floor.userData.noCast = true;
  const ceiling = add(new THREE.PlaneGeometry(WALL_W, ROOM_D), keep(new THREE.MeshStandardMaterial({ color: 0xf6f4f0, roughness: 1 })), 0, ROOM_H, ROOM_D / 2);
  ceiling.rotation.x = Math.PI / 2; // faces down: seen from inside, invisible from the room camera above
  ceiling.userData.noCast = true; // a cut-away model: the sun falls over the left wall onto the poster wall
  // the left wall goes on past the open front of the room, for the shadow only: so the light comes in through the window
  const wallShadow = new THREE.Mesh(keep(new THREE.PlaneGeometry(4, ROOM_H)), keep(new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false, side: THREE.DoubleSide })));
  wallShadow.position.set(-WALL_W / 2, ROOM_H / 2, ROOM_D + 2);
  wallShadow.rotation.y = Math.PI / 2;
  wallShadow.castShadow = true;
  wallShadow.userData.noShadow = true;
  room.add(wallShadow);

  // skirting boards
  add(roundedBox(WALL_W, 0.09, 0.018, 0.004), M.frame, 0, 0.045, 0.009);
  add(roundedBox(0.018, 0.09, ROOM_D, 0.004), M.frame, -WALL_W / 2 + 0.009, 0.045, ROOM_D / 2);

  // soft darkening where walls meet the floor (cheap ambient occlusion)
  const aoWall = keep(new THREE.MeshBasicMaterial({ map: keep(gradientTexture(false)), transparent: true, depthWrite: false, toneMapped: false }));
  const aoFloor = keep(new THREE.MeshBasicMaterial({ map: keep(gradientTexture(true)), transparent: true, depthWrite: false, toneMapped: false }));
  noShadow(add(new THREE.PlaneGeometry(WALL_W, 0.45), aoWall, 0, 0.225, 0.003));
  const f1 = noShadow(add(new THREE.PlaneGeometry(WALL_W, 0.4), aoFloor, 0, 0.003, 0.2));
  f1.rotation.x = -Math.PI / 2;
  const w2 = noShadow(add(new THREE.PlaneGeometry(ROOM_D, 0.45), aoWall, -WALL_W / 2 + 0.003, 0.225, ROOM_D / 2));
  w2.rotation.y = Math.PI / 2;
  const f2 = noShadow(add(new THREE.PlaneGeometry(ROOM_D, 0.4), aoFloor, -WALL_W / 2 + 0.2, 0.003, ROOM_D / 2));
  f2.rotation.order = 'YXZ';
  f2.rotation.set(-Math.PI / 2, Math.PI / 2, 0);

  // window: reveal, sill, frame, glass, sky, sheer curtains
  {
    const wz = (WIN.z0 + WIN.z1) / 2;
    const ww = WIN.z1 - WIN.z0;
    const wh = WIN.y1 - WIN.y0;
    const wy = (WIN.y0 + WIN.y1) / 2;
    const d = 0.16;
    add(new THREE.BoxGeometry(d, 0.04, ww + 0.08), M.wall, -3 - d / 2, WIN.y1 + 0.02, wz);
    add(new THREE.BoxGeometry(d, 0.04, ww + 0.08), M.wall, -3 - d / 2, WIN.y0 - 0.02, wz);
    add(new THREE.BoxGeometry(d, wh, 0.04), M.wall, -3 - d / 2, wy, WIN.z0 - 0.02);
    add(new THREE.BoxGeometry(d, wh, 0.04), M.wall, -3 - d / 2, wy, WIN.z1 + 0.02);
    add(roundedBox(0.1, 0.028, ww + 0.14, 0.006), M.frame, -2.95, WIN.y0 - 0.014, wz);
    const fx = -3.1;
    add(new THREE.BoxGeometry(0.05, 0.055, ww), M.frame, fx, WIN.y1 - 0.0275, wz);
    add(new THREE.BoxGeometry(0.05, 0.055, ww), M.frame, fx, WIN.y0 + 0.0275, wz);
    add(new THREE.BoxGeometry(0.05, wh, 0.055), M.frame, fx, wy, WIN.z0 + 0.0275);
    add(new THREE.BoxGeometry(0.05, wh, 0.055), M.frame, fx, wy, WIN.z1 - 0.0275);
    add(new THREE.BoxGeometry(0.04, wh, 0.04), M.frame, fx, wy, wz);
    add(new THREE.BoxGeometry(0.04, 0.04, ww), M.frame, fx, WIN.y0 + wh * 0.7, wz);
    const glass = noShadow(add(new THREE.PlaneGeometry(ww, wh), keep(new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.07, depthWrite: false })), fx - 0.005, wy, wz));
    glass.rotation.y = Math.PI / 2;
    const sky = noShadow(add(new THREE.PlaneGeometry(4.6, 3.4), keep(new THREE.MeshBasicMaterial({ map: keep(skyTexture()), toneMapped: false })), -4.3, 1.5, wz));
    sky.rotation.y = Math.PI / 2;
    const cg = new THREE.PlaneGeometry(0.52, 2.38, 30, 1);
    const cp = cg.attributes.position;
    for (let i = 0; i < cp.count; i++) cp.setZ(i, 0.028 * Math.sin((cp.getX(i) / 0.52) * Math.PI * 9));
    cg.computeVertexNormals();
    const sheer = keep(new THREE.MeshStandardMaterial({ color: 0xf6f3ed, roughness: 1, transparent: true, opacity: 0.93, side: THREE.DoubleSide }));
    [WIN.z0 - 0.33, WIN.z1 + 0.33].forEach((z) => {
      const cu = noShadow(add(cg, sheer, -2.93, 1.26, z));
      cu.rotation.y = Math.PI / 2;
    });
    const rod = add(new THREE.CylinderGeometry(0.009, 0.009, ww + 1.4, 10), M.metal, -2.92, 2.47, wz);
    rod.rotation.x = Math.PI / 2;
  }

  // rug
  add(roundedBox(2.4, 0.012, 1.62, 0.006), M.rug, 0.1, 0.006, 2.4);

  // sideboard under the poster: rounded oak body, slatted front, slim black legs, a few objects
  {
    const g = new THREE.Group();
    g.position.set(0, 0, 0.23);
    room.add(g);
    add(roundedBox(1.6, 0.44, 0.42, 0.016), M.wood, 0, 0.16 + 0.22, 0, g);
    add(roundedBox(1.63, 0.026, 0.44, 0.01), M.woodLight, 0, 0.16 + 0.44 + 0.013, 0, g);
    const n = 30;
    const sw = 1.5 / n;
    const slats = new THREE.InstancedMesh(keep(roundedBox(sw * 0.7, 0.38, 0.012, 0.004, 1)), M.woodLight, n);
    const m4 = new THREE.Matrix4();
    for (let i = 0; i < n; i++) slats.setMatrixAt(i, m4.makeTranslation(-0.75 + sw * (i + 0.5), 0.16 + 0.22, 0.212));
    g.add(slats);
    [[-0.72, -0.15], [0.72, -0.15], [-0.72, 0.15], [0.72, 0.15]].forEach(([x, z]) => add(new THREE.CylinderGeometry(0.014, 0.009, 0.16, 12), M.metal, x, 0.08, z, g));
    const top = 0.16 + 0.44 + 0.026;
    add(lathe([[0, 0], [0.045, 0], [0.07, 0.05], [0.075, 0.12], [0.05, 0.2], [0.03, 0.25], [0.034, 0.27], [0, 0.27]]), M.ceramic, -0.5, top, 0, g);
    [[-0.5, 0.25, 0.15, 0.62], [-0.52, 0.27, -0.2, 0.55], [-0.47, 0.26, 0.05, 0.7]].forEach(([x, y, lean, len]) => {
      const t = add(new THREE.CylinderGeometry(0.003, 0.005, len, 5), M.twig, x, top + y + len / 2 - 0.05, 0, g);
      t.rotation.z = lean;
    });
    add(new THREE.SphereGeometry(0.05, 24, 16), M.ceramic, 0.18, top + 0.05, 0.02, g);
  }

  // plant: ceramic pot, stems, broad leaves
  {
    const g = new THREE.Group();
    g.position.set(1.32, 0, 0.42);
    room.add(g);
    add(lathe([[0, 0], [0.12, 0], [0.15, 0.03], [0.17, 0.18], [0.175, 0.33], [0.16, 0.335], [0.155, 0.32], [0, 0.32]]), M.ceramic, 0, 0, 0, g);
    const soil = add(new THREE.CircleGeometry(0.155, 32), M.soil, 0, 0.315, 0, g);
    soil.rotation.x = -Math.PI / 2;
    const s = new THREE.Shape();
    s.moveTo(0, 0);
    s.bezierCurveTo(0.1, 0.05, 0.11, 0.24, 0, 0.34);
    s.bezierCurveTo(-0.11, 0.24, -0.1, 0.05, 0, 0);
    const leafGeo = keep(new THREE.ShapeGeometry(s, 10));
    leafGeo.rotateX(Math.PI / 2); // length along +z, face up/down
    const lp = leafGeo.attributes.position;
    for (let i = 0; i < lp.count; i++) {
      const z = lp.getZ(i);
      lp.setY(i, lp.getY(i) - 0.5 * z * z + Math.abs(lp.getX(i)) * 0.3);
    }
    leafGeo.computeVertexNormals();
    const n = 17;
    const leaves = new THREE.InstancedMesh(leafGeo, M.leaf, n);
    const stems = new THREE.InstancedMesh(keep(new THREE.CylinderGeometry(0.005, 0.007, 1, 6)), M.stem, n);
    const dummy = new THREE.Object3D();
    const rnd = seeded(21);
    const base = V(0, 0.32, 0);
    const col = new THREE.Color();
    for (let i = 0; i < n; i++) {
      const a = i * 2.39996;
      const k = i / n;
      const tip = V(Math.cos(a) * (0.06 + 0.16 * rnd()), 0.62 + k * 0.78 + rnd() * 0.08, Math.sin(a) * (0.06 + 0.16 * rnd()));
      setLimb(dummy, base, tip);
      dummy.updateMatrix();
      stems.setMatrixAt(i, dummy.matrix);
      const e = 0.25 + rnd() * 0.5;
      const out = V(Math.cos(a) * Math.cos(e), Math.sin(e), Math.sin(a) * Math.cos(e));
      dummy.position.copy(tip);
      dummy.scale.setScalar(0.8 + rnd() * 0.45);
      dummy.quaternion.identity();
      dummy.lookAt(tip.clone().add(out));
      dummy.rotateZ((rnd() - 0.5) * 0.7);
      dummy.updateMatrix();
      leaves.setMatrixAt(i, dummy.matrix);
      leaves.setColorAt(i, col.setScalar(0.85 + rnd() * 0.25));
    }
    g.add(leaves, stems);
  }

  // floor lamp: oak tripod, linen drum shade with a warm glow
  let lampLight;
  {
    const g = new THREE.Group();
    g.position.set(-1.45, 0, 0.4);
    room.add(g);
    const hub = V(0, 1.12, 0);
    [0, 2.094, 4.189].forEach((a) => {
      const leg = add(new THREE.CylinderGeometry(0.011, 0.016, 1, 10), M.wood, 0, 0, 0, g);
      setLimb(leg, V(Math.cos(a) * 0.26, 0, Math.sin(a) * 0.26), hub);
    });
    add(new THREE.CylinderGeometry(0.008, 0.008, 0.36, 10), M.metal, 0, 1.3, 0, g);
    add(lathe([[0.19, 0], [0.2, 0.28]], 48), M.shade, 0, 1.44, 0, g);
    lampLight = new THREE.PointLight(0xffcf8f, 1.4, 3.6, 2);
    lampLight.position.set(0, 1.56, 0);
    g.add(lampLight);
  }

  // bookcase on the right
  const bookList = [];
  {
    const g = new THREE.Group();
    g.position.set(2.45, 0, 0.17);
    room.add(g);
    const W = 0.8;
    const H = 1.92;
    const D = 0.32;
    const t = 0.024;
    [-1, 1].forEach((sx) => add(roundedBox(t, H, D, 0.006), M.woodLight, sx * (W / 2 - t / 2), H / 2, 0, g));
    const levels = [0.05, 0.5, 0.95, 1.4, H - t / 2];
    levels.forEach((y) => add(roundedBox(W - 2 * t + 0.002, t, D - 0.01, 0.004), M.woodLight, 0, y, 0, g));
    const rnd = seeded(33);
    levels.slice(0, 4).forEach((y0, li) => {
      let x = -W / 2 + t + 0.012;
      const end = W / 2 - t - 0.012;
      const gapAt = li === 1 ? 0.12 : li === 3 ? -0.05 : 99;
      while (x < end - 0.03) {
        if (Math.abs(x - gapAt) < 0.1) {
          if (li === 1) add(lathe([[0, 0], [0.05, 0], [0.06, 0.08], [0.035, 0.17], [0.04, 0.19], [0, 0.19]]), M.ceramic, x + 0.07, y0 + t / 2, -0.02, g);
          else add(new THREE.SphereGeometry(0.06, 20, 14), M.ceramic, x + 0.08, y0 + t / 2 + 0.06, 0, g);
          x += 0.2;
          continue;
        }
        const bw = 0.022 + rnd() * 0.024;
        const bh = 0.2 + rnd() * 0.12;
        const bd = 0.19 + rnd() * 0.06;
        bookList.push({ x: 2.45 + x + bw / 2, y: y0 + t / 2 + bh / 2, z: 0.17 - D / 2 + 0.02 + bd / 2, w: bw, h: bh, d: bd, r: 0 });
        x += bw + 0.002;
      }
    });
  }
  // books lying on the sideboard
  [[0.5, 0.25, 0.034, 0.2, 0.05], [0.51, 0.22, 0.03, 0.18, -0.08], [0.5, 0.24, 0.028, 0.19, 0.12]].reduce((y, [x, w, h, d, r]) => {
    bookList.push({ x, y: y + h / 2, z: 0.24, w, h, d, r });
    return y + h;
  }, 0.16 + 0.44 + 0.026);
  const books = new THREE.InstancedMesh(keep(new THREE.BoxGeometry(1, 1, 1)), M.book, bookList.length);
  {
    const dummy = new THREE.Object3D();
    bookList.forEach((b, i) => {
      dummy.position.set(b.x, b.y, b.z);
      dummy.rotation.set(0, b.r, 0);
      dummy.scale.set(b.w, b.h, b.d);
      dummy.updateMatrix();
      books.setMatrixAt(i, dummy.matrix);
    });
    room.add(books);
  }
  function paintBooks(list) {
    const col = new THREE.Color();
    const rnd = seeded(77);
    for (let i = 0; i < bookList.length; i++) books.setColorAt(i, col.set(list[Math.floor(rnd() * list.length)]));
    books.instanceColor.needsUpdate = true;
  }

  // armchair in the corner by the window
  {
    const g = new THREE.Group();
    g.position.set(CHAIR.x, 0, CHAIR.z);
    g.rotation.y = 2.35;
    room.add(g);
    add(roundedBox(0.74, 0.17, 0.7, 0.06), M.fabric, 0, 0.33, 0, g);
    add(roundedBox(0.62, 0.11, 0.58, 0.05), M.fabric, 0, 0.46, 0.04, g);
    const back = add(roundedBox(0.74, 0.5, 0.15, 0.065), M.fabric, 0, 0.6, -0.29, g);
    back.rotation.x = -0.16;
    [-1, 1].forEach((sx) => add(roundedBox(0.12, 0.27, 0.66, 0.055), M.fabric, sx * 0.37, 0.45, 0.01, g));
    [[-0.3, -0.27], [0.3, -0.27], [-0.3, 0.27], [0.3, 0.27]].forEach(([x, z]) => {
      const leg = add(new THREE.CylinderGeometry(0.018, 0.012, 1, 10), M.wood, 0, 0, 0, g);
      setLimb(leg, V(x * 1.1, 0, z * 1.1), V(x, 0.25, z));
    });
  }

  // contact shadows under everything that stands on the floor
  const blobMat = keep(new THREE.MeshBasicMaterial({ map: keep(blobTexture()), transparent: true, depthWrite: false, toneMapped: false }));
  function blob(x, z, w, d, parent = room) {
    const m = new THREE.Mesh(keep(new THREE.PlaneGeometry(w, d)), blobMat);
    m.rotation.x = -Math.PI / 2;
    m.position.set(x, 0.014, z);
    m.renderOrder = 1;
    m.userData.noShadow = true;
    parent.add(m);
    return m;
  }
  blob(0, 0.3, 2.0, 0.72);
  blob(1.32, 0.42, 0.62, 0.62);
  blob(-1.45, 0.4, 0.7, 0.7);
  blob(2.45, 0.22, 1.05, 0.55);
  blob(CHAIR.x, CHAIR.z, 1.15, 1.15);

  room.traverse((o) => {
    if (!o.isMesh || o.userData.noShadow) return;
    o.castShadow = !o.userData.noCast;
    o.receiveShadow = true;
  });

  // ---------------------------------------------------------------- poster: solid in AR, ghost in the room
  const poster = { w: 0.42, h: 0.594, cy: 1.55, tex: null, key: '' };
  const solidMat = keep(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.4, metalness: 0, transparent: true }));
  const solid = new THREE.Mesh(keep(new THREE.PlaneGeometry(1, 1)), solidMat);
  const solidShadow = new THREE.Mesh(keep(new THREE.PlaneGeometry(1, 1)),
    keep(new THREE.MeshBasicMaterial({ map: keep(softRectTexture()), transparent: true, opacity: 0.4, depthWrite: false, toneMapped: false })));
  const solidG = new THREE.Group();
  solidG.add(solidShadow, solid);
  solid.position.z = 0.006;
  solid.renderOrder = 2;
  solidShadow.position.set(0.008, -0.014, 0.002);
  solidShadow.renderOrder = 1;
  onLayer(solidG, L_PHONE);
  scene.add(solidG);

  const ghostMat = keep(new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.3, depthWrite: false }));
  const ghost = new THREE.Mesh(keep(new THREE.PlaneGeometry(1, 1)), ghostMat);
  ghost.position.z = 0.006;
  const green = keep(new THREE.MeshBasicMaterial({ color: 0x00a443, toneMapped: false, transparent: true }));
  const ghostG = new THREE.Group();
  ghostG.add(ghost);
  const ghostBars = [0, 1, 2, 3].map(() => {
    const b = new THREE.Mesh(keep(new THREE.PlaneGeometry(1, 1)), green);
    b.position.z = 0.008;
    ghostG.add(b);
    return b;
  });
  const ghostLabel = label('Alleen te zien op het scherm', { height: 0.11, dot: '#22c55e' });
  ghostG.add(ghostLabel);
  onLayer(ghostG, L_GHOST);
  scene.add(ghostG);

  // reticle: a frame with the poster's real size that follows where the phone points
  const reticle = new THREE.Group();
  const retMat = keep(new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false, transparent: true, opacity: 0.95, depthWrite: false }));
  const retBars = Array.from({ length: 12 }, () => {
    const b = new THREE.Mesh(keep(new THREE.PlaneGeometry(1, 1)), retMat);
    reticle.add(b);
    return b;
  });
  const retFill = new THREE.Mesh(keep(new THREE.PlaneGeometry(1, 1)),
    keep(new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.16, depthWrite: false, toneMapped: false })));
  reticle.add(retFill);
  onLayer(reticle, L_PHONE);
  scene.add(reticle);

  // feature points the phone "finds" on the wall while scanning
  const N_DOTS = 260;
  const dotPos = new Float32Array(N_DOTS * 3);
  const r2 = seeded(11);
  const dotList = Array.from({ length: N_DOTS }, () => [-2.3 + r2() * 4.6, 0.65 + r2() * 1.75]).sort((a, b) => a[0] - b[0]);
  dotList.forEach(([x, y], i) => dotPos.set([x, y, 0.012], i * 3));
  const dotGeo = keep(new THREE.BufferGeometry());
  dotGeo.setAttribute('position', new THREE.BufferAttribute(dotPos, 3));
  const dots = new THREE.Points(dotGeo, keep(new THREE.PointsMaterial({ color: 0xfff6c2, size: 0.022, transparent: true, opacity: 0.9, depthWrite: false, toneMapped: false })));
  dots.layers.set(L_PHONE);
  scene.add(dots);

  function lay(bars, cx, cy, w, h, t) {
    const spec = [[cx, cy + h / 2, w + t, t], [cx, cy - h / 2, w + t, t], [cx - w / 2, cy, t, h + t], [cx + w / 2, cy, t, h + t]];
    spec.forEach(([x, y, sw, sh], i) => { bars[i].position.set(x, y, bars[i].position.z); bars[i].scale.set(sw, sh, 1); });
  }
  function layoutPoster() {
    const { w, h } = poster;
    poster.cy = clamp(Math.max(1.5, 0.82 + h / 2), 0, ROOM_H - 0.07 - h / 2);
    solid.scale.set(w, h, 1);
    solidShadow.scale.set(w * 1.28 + 0.03, h * 1.28 + 0.03, 1);
    solidG.position.set(0, poster.cy, 0);
    ghost.scale.set(w, h, 1);
    lay(ghostBars, 0, 0, w, h, 0.012);
    ghostG.position.set(0, poster.cy, 0);
    const roomAbove = poster.cy + h / 2 + 0.16 < ROOM_H - 0.03;
    ghostLabel.position.set(0, roomAbove ? h / 2 + 0.1 : -h / 2 - 0.1, 0.03);
    lay(retBars, 0, 0, w, h, 0.008);
    const c = Math.min(w, h) * 0.22;
    const T = 0.022;
    [[-1, 1], [1, 1], [-1, -1], [1, -1]].forEach(([sx, sy], i) => {
      const a = retBars[4 + i * 2];
      const b = retBars[5 + i * 2];
      a.position.set(sx * (w / 2 - c / 2 + T / 2), sy * (h / 2), 0.001);
      a.scale.set(c + T, T, 1);
      b.position.set(sx * (w / 2), sy * (h / 2 - c / 2 + T / 2), 0.001);
      b.scale.set(T, c + T, 1);
    });
    retFill.scale.set(w, h, 1);
  }

  // ---------------------------------------------------------------- distance line and floor target (room view only)
  const dash = keep(dashTexture());
  const distLine = new THREE.Mesh(keep(new THREE.PlaneGeometry(0.022, 1)),
    keep(new THREE.MeshBasicMaterial({ map: dash, color: 0x00a443, transparent: true, depthWrite: false, toneMapped: false })));
  distLine.rotation.x = -Math.PI / 2;
  const distLabel = label('2,0 m', { height: 0.15, bg: 'rgba(0,133,57,.95)' });
  const target = new THREE.Mesh(keep(new THREE.RingGeometry(0.09, 0.12, 40)),
    keep(new THREE.MeshBasicMaterial({ color: 0x00a443, transparent: true, depthWrite: false, toneMapped: false })));
  target.rotation.x = -Math.PI / 2;
  target.visible = false;
  const distG = new THREE.Group();
  distG.add(distLine, distLabel, target);
  onLayer(distG, L_GHOST);
  scene.add(distG);

  // ---------------------------------------------------------------- the person (1.75 m) and their phone
  const person = new THREE.Group();
  const bodyG = new THREE.Group();
  person.add(bodyG);
  const part = (geo, mat, x, y, z, parent) => {
    const m = new THREE.Mesh(keep(geo), mat);
    m.position.set(x, y, z);
    parent.add(m);
    return m;
  };
  part(lathe([[0, 0.8], [0.125, 0.805], [0.152, 0.85], [0.16, 0.91], [0.154, 0.97], [0, 0.975]]), M.legs, 0, 0, 0, bodyG).scale.z = 0.7;
  part(lathe([[0, 0.93], [0.152, 0.935], [0.157, 0.97], [0.147, 1.04], [0.142, 1.1], [0.152, 1.2], [0.166, 1.3], [0.174, 1.37], [0.17, 1.415], [0.148, 1.45], [0.1, 1.474], [0.06, 1.484], [0, 1.487]]), M.top, 0, 0, 0, bodyG).scale.z = 0.62;
  const collar = part(new THREE.TorusGeometry(0.05, 0.012, 8, 28), M.top, 0, 1.482, 0, bodyG);
  collar.rotation.x = Math.PI / 2;
  collar.scale.set(1, 0.85, 1);
  part(new THREE.CylinderGeometry(0.043, 0.047, 0.1, 18), M.skin, 0, 1.52, 0, bodyG);
  const shoulderGeo = new THREE.SphereGeometry(0.057, 20, 14);
  part(shoulderGeo, M.top, 0.172, 1.405, 0, bodyG);
  part(shoulderGeo, M.top, -0.172, 1.405, 0, bodyG);
  const headG = new THREE.Group();
  headG.position.set(0, 1.55, 0);
  headG.rotation.x = 0.2; // looks down at the phone
  bodyG.add(headG);
  part(new THREE.SphereGeometry(0.1, 36, 26), M.skin, 0, 0.095, 0.008, headG).scale.set(0.86, 1.05, 0.95);
  const hair = part(new THREE.SphereGeometry(0.105, 36, 18, 0, Math.PI * 2, 0, Math.PI * 0.56), M.hair, 0, 0.102, -0.004, headG);
  hair.scale.set(0.88, 1.04, 0.99);
  hair.rotation.x = -0.34;
  part(new THREE.SphereGeometry(0.016, 12, 10), M.skin, 0, 0.088, 0.098, headG).scale.set(0.7, 1, 1);
  const earGeo = new THREE.SphereGeometry(0.022, 12, 10);
  [-1, 1].forEach((sx) => part(earGeo, M.skin, sx * 0.085, 0.09, 0, headG).scale.set(0.42, 1, 0.7));

  const unitCyl = (rA, rB, m) => part(new THREE.CylinderGeometry(rB, rA, 1, 18), m, 0, 0, 0, person); // radius rA at the start, rB at the end
  const ball = (r, m) => part(new THREE.SphereGeometry(r, 18, 12), m, 0, 0, 0, person);
  const limbs = {};
  ['L', 'R'].forEach((s) => {
    limbs['thigh' + s] = unitCyl(0.072, 0.058, M.legs);
    limbs['knee' + s] = ball(0.058, M.legs);
    limbs['shin' + s] = unitCyl(0.056, 0.045, M.legs);
    limbs['upper' + s] = unitCyl(0.05, 0.043, M.top);
    limbs['elbow' + s] = ball(0.043, M.top);
    limbs['fore' + s] = unitCyl(0.043, 0.035, M.top);
    limbs['hand' + s] = part(new THREE.SphereGeometry(1, 16, 12), M.skin, 0, 0, 0, person);
    limbs['hand' + s].scale.set(0.028, 0.05, 0.04);
    limbs['shoe' + s] = part(new THREE.SphereGeometry(1, 20, 14), M.shoes, 0, 0, 0, person);
    limbs['shoe' + s].scale.set(0.048, 0.042, 0.125);
    limbs['sole' + s] = part(roundedBox(0.1, 0.022, 0.27, 0.01), M.sole, 0, 0, 0, person);
  });
  const personShadow = blob(0, 0, 0.78, 0.52, person);

  // phone: back camera on +Z (faces the wall), screen on -Z (faces the person)
  const phone = new THREE.Group();
  {
    const body = new THREE.ExtrudeGeometry(roundRect(0.0686, 0.1446, 0.0085), { depth: 0.0053, bevelEnabled: true, bevelThickness: 0.0015, bevelSize: 0.0015, bevelSegments: 3, curveSegments: 8 });
    body.center();
    phone.add(new THREE.Mesh(keep(body), keep(new THREE.MeshStandardMaterial({ color: 0x8e8a84, metalness: 0.9, roughness: 0.32 }))));
    const glass = new THREE.Mesh(keep(new THREE.ShapeGeometry(roundRect(0.07, 0.146, 0.0092), 8)), keep(new THREE.MeshStandardMaterial({ color: 0x060606, roughness: 0.15 })));
    glass.rotation.y = Math.PI;
    glass.position.z = -0.0043;
    const screen = new THREE.Mesh(keep(fitUV(new THREE.ShapeGeometry(roundRect(0.0662, 0.1422, 0.0078), 8))), keep(new THREE.MeshBasicMaterial({ map: rt.texture })));
    screen.rotation.y = Math.PI;
    screen.position.z = -0.0045;
    const bump = new THREE.Mesh(keep(roundedBox(0.033, 0.033, 0.0022, 0.007)), keep(new THREE.MeshStandardMaterial({ color: 0x77736d, metalness: 0.8, roughness: 0.3 })));
    bump.position.set(0.0155, 0.0525, 0.0051);
    const lensMat = keep(new THREE.MeshStandardMaterial({ color: 0x0b0b0d, roughness: 0.1, metalness: 0.2 }));
    const lensGeo = keep(new THREE.CylinderGeometry(0.0058, 0.0058, 0.0022, 20));
    [[0.0095, 0.0585], [0.0095, 0.0465], [0.0215, 0.0525]].forEach(([x, y]) => {
      const l = new THREE.Mesh(lensGeo, lensMat);
      l.rotation.x = Math.PI / 2;
      l.position.set(x, y, 0.0068);
      phone.add(l);
    });
    phone.add(glass, screen, bump);
  }
  person.add(phone);
  person.traverse((o) => { if (o.isMesh && !o.userData.noShadow) o.castShadow = true; });
  onLayer(person, L_PERSON);
  scene.add(person);

  const P = { x: TOUR[0][1][0], z: TOUR[0][1][1], yaw: Math.PI, phase: 0, amp: 0, vx: 0, vz: 0 };
  const tmp = { hip: V(0, 0, 0), ankle: V(0, 0, 0), knee: V(0, 0, 0), sh: V(0, 0, 0), hand: V(0, 0, 0), elbow: V(0, 0, 0), bend: V(0, 0, 0), fwd: V(0, 0, 0), right: V(0, 0, 0), step: V(0, 0, 0), dir: V(0, 0, 0) };
  const aim = V(0, 1.5, 0);
  const sway = V(0, 0, 0);
  const q = new THREE.Quaternion();

  function posePerson(t) {
    const bob = P.amp * 0.014 * Math.abs(Math.sin(P.phase)) + Math.sin(t * 1.6) * 0.002;
    bodyG.position.set(P.x, bob, P.z);
    bodyG.rotation.set(0, P.yaw, Math.sin(P.phase) * 0.025 * P.amp);
    bodyG.updateMatrixWorld(true);
    const fwd = tmp.fwd.set(Math.sin(P.yaw), 0, Math.cos(P.yaw));
    const right = tmp.right.set(-Math.cos(P.yaw), 0, Math.sin(P.yaw));
    const speed = Math.hypot(P.vx, P.vz);
    if (speed > 0.02) tmp.step.set(P.vx / speed, 0, P.vz / speed);
    // phone in front of the chest, pointed at the aim point
    phone.position.copy(bodyG.localToWorld(V(0, 1.37, 0.37)));
    sway.set(Math.sin(t * 1.3) * 0.012, Math.sin(t * 1.7 + 1) * 0.009, 0);
    phone.lookAt(aim.x + sway.x, aim.y + sway.y, aim.z);
    phone.updateMatrixWorld(true);
    phoneCam.position.copy(phone.localToWorld(V(0.0155, 0.0525, 0.007)));
    phoneCam.lookAt(aim.x + sway.x, aim.y + sway.y, aim.z);

    ['L', 'R'].forEach((s, i) => {
      const side = i === 0 ? 1 : -1; // local +x / -x
      const hip = bodyG.localToWorld(tmp.hip.set(0.09 * side, 0.92, 0));
      const ph = P.phase + (i === 0 ? 0 : Math.PI);
      const lift = Math.max(0, Math.cos(ph)) * 0.07 * P.amp;
      const ankle = tmp.ankle.set(P.x, 0.085 + lift, P.z)
        .addScaledVector(right, -0.1 * side)
        .addScaledVector(tmp.step, Math.sin(ph) * 0.2 * P.amp);
      const knee = ik(hip, ankle, 0.45, 0.43, tmp.bend.copy(fwd), tmp.knee);
      setLimb(limbs['thigh' + s], hip, knee);
      setLimb(limbs['shin' + s], knee, ankle);
      limbs['knee' + s].position.copy(knee);
      q.setFromUnitVectors(FWD, fwd);
      const shoe = limbs['shoe' + s];
      shoe.position.copy(ankle).addScaledVector(fwd, 0.045);
      shoe.position.y = ankle.y - 0.03;
      shoe.quaternion.copy(q);
      const sole = limbs['sole' + s];
      sole.position.copy(ankle).addScaledVector(fwd, 0.04);
      sole.position.y = ankle.y - 0.074;
      sole.quaternion.copy(q);
      // arm: shoulder to the side of the phone
      const sh = bodyG.localToWorld(tmp.sh.set(0.185 * side, 1.405, 0));
      const hand = phone.localToWorld(tmp.hand.set(-0.039 * side, -0.035, -0.002));
      const bend = tmp.bend.set(0, -0.7, 0).addScaledVector(right, -0.55 * side).addScaledVector(fwd, -0.2);
      const elbow = ik(sh, hand, 0.29, 0.27, bend, tmp.elbow);
      setLimb(limbs['upper' + s], sh, elbow);
      setLimb(limbs['fore' + s], elbow, hand);
      limbs['elbow' + s].position.copy(elbow);
      const h = limbs['hand' + s];
      h.position.copy(hand);
      h.quaternion.setFromUnitVectors(UP, tmp.dir.subVectors(hand, elbow).normalize());
    });
    personShadow.position.set(P.x, 0.015, P.z);
    personShadow.rotation.z = P.yaw;
  }

  // ---------------------------------------------------------------- state: tour or free walking
  let mode = 'tour';
  let tt = clamp(+opts.t || 0, 0, LOOP - 0.01);
  let placed = false;
  let placedAt = -1;
  let clock = 0;
  let walkTo = null;
  const keys = new Set();
  let capIdx = -1;
  let dims = '';
  let look = 'warm';

  function tourPos(t) {
    for (let i = 1; i < TOUR.length; i++) {
      const [t1, p1] = TOUR[i];
      const [t0, p0] = TOUR[i - 1];
      if (t <= t1) {
        const k = t1 > t0 ? smooth(clamp((t - t0) / (t1 - t0), 0, 1)) : 1;
        return [lerp(p0[0], p1[0], k), lerp(p0[1], p1[1], k)];
      }
    }
    return TOUR[TOUR.length - 1][1];
  }
  function avoid(x, z) {
    const dx = x - CHAIR.x;
    const dz = z - CHAIR.z;
    const d = Math.hypot(dx, dz);
    if (d >= CHAIR.r || d === 0) return [x, z];
    return [CHAIR.x + (dx / d) * CHAIR.r, CHAIR.z + (dz / d) * CHAIR.r];
  }
  function place(withTap) {
    placed = true;
    placedAt = clock;
    if (withTap) {
      tapEl.classList.remove('is-on');
      void tapEl.offsetWidth;
      tapEl.classList.add('is-on');
    }
  }
  function unplace() {
    placed = false;
    placedAt = -1;
  }
  function setMsg(text) {
    if (msgEl.textContent !== text) msgEl.textContent = text;
    msgEl.classList.toggle('is-on', !!text);
  }
  function setCaption(i) {
    if (i === capIdx) return;
    capIdx = i;
    if (i < 0) {
      capEl.innerHTML = `Zelf rondlopen.<small>${coarse ? 'Tik' : 'Klik'} op de vloer om erheen te lopen${coarse ? '' : ', of gebruik de pijltjestoetsen'}.</small>`;
      stepEls.forEach((e) => e.classList.add('is-on'));
      return;
    }
    const [, step, a, b] = CAPTIONS[i];
    capEl.innerHTML = `${a.replace('{dims}', dims)}<small>${b}</small>`;
    stepEls.forEach((e, k) => e.classList.toggle('is-on', k <= step));
  }
  function setMode(m) {
    mode = m;
    tourBtn.textContent = m === 'tour' ? '↻ Opnieuw' : '▶ Rondleiding';
    if (m === 'tour') {
      tt = 0;
      unplace();
      [P.x, P.z] = TOUR[0][1];
      walkTo = null;
      target.visible = false;
      capIdx = -2;
    } else {
      if (!placed) place(false);
      setCaption(-1);
    }
  }
  tourBtn.addEventListener('click', () => setMode('tour'));

  function applyLook(name) {
    look = LOOKS[name] ? name : 'warm';
    const L = LOOKS[look];
    Object.keys(ROUGH).forEach((k) => { if (L[k] !== undefined) M[k].color.set(L[k]); });
    M.floor.map = L.floorMap ? oak : null;
    M.floor.needsUpdate = true;
    M.shade.emissive.set(L.lamp);
    M.shade.emissiveIntensity = 0.3;
    sun.color.set(L.sun);
    sun.intensity = L.sunI;
    hemi.intensity = L.hemi;
    scene.environmentIntensity = L.env;
    lampLight.color.set(L.lamp);
    lampLight.intensity = L.lampI;
    renderer.setClearColor(L.bg, 1);
    root.style.background = '#' + new THREE.Color(L.bg).getHexString();
    paintBooks(L.books);
  }

  function step(dt) {
    clock += dt;
    let nx = P.x;
    let nz = P.z;
    if (mode === 'tour') {
      tt += dt;
      if (tt >= LOOP) { tt -= LOOP; unplace(); }
      [nx, nz] = tourPos(tt);
      if (tt < T_AIM) {
        const k = tt / T_AIM;
        aim.set(-0.95 + 1.55 * smooth(k), 1.35 + Math.sin(tt * 2.2) * 0.18, 0);
      } else if (tt < T_TAP) {
        const k = smooth(clamp((tt - T_AIM) / (T_TAP - T_AIM - 0.25), 0, 1));
        const sx = -0.95 + 1.55;
        const sy = 1.35 + Math.sin(T_AIM * 2.2) * 0.18;
        aim.set(lerp(sx, 0, k), lerp(sy, poster.cy, k), 0);
      } else aim.set(0, poster.cy, 0);
      if (tt >= T_TAP && !placed) place(true);
      if (tt < T_TAP && placed) unplace();
      let ci = 0;
      CAPTIONS.forEach(([t0], i) => { if (tt >= t0) ci = i; });
      setCaption(ci);
    } else {
      aim.set(0, poster.cy, 0);
      if (keys.size) {
        const f = (keys.has('up') ? 1 : 0) - (keys.has('down') ? 1 : 0);
        const r = (keys.has('right') ? 1 : 0) - (keys.has('left') ? 1 : 0);
        const kx = -Math.sin(orbit.theta) * f + Math.cos(orbit.theta) * r;
        const kz = -Math.cos(orbit.theta) * f - Math.sin(orbit.theta) * r;
        const n = Math.hypot(kx, kz) || 1;
        nx += (kx / n) * dt;
        nz += (kz / n) * dt;
        walkTo = null;
        target.visible = false;
      } else if (walkTo) {
        const dx = walkTo[0] - P.x;
        const dz = walkTo[1] - P.z;
        const d = Math.hypot(dx, dz);
        if (d < 0.02) { walkTo = null; target.visible = false; } else {
          const v = Math.min(1.0, d * 2.2 + 0.15) * dt;
          nx += (dx / d) * Math.min(v, d);
          nz += (dz / d) * Math.min(v, d);
        }
      }
      nx = clamp(nx, BOUNDS.x0, BOUNDS.x1);
      nz = clamp(nz, BOUNDS.z0, BOUNDS.z1);
      [nx, nz] = avoid(nx, nz);
    }
    P.vx = (nx - P.x) / dt;
    P.vz = (nz - P.z) / dt;
    P.x = nx;
    P.z = nz;
    const speed = Math.hypot(P.vx, P.vz);
    P.amp = lerp(P.amp, clamp(speed / 0.7, 0, 1), Math.min(1, dt * 6));
    P.phase += speed * dt * ((Math.PI * 2) / 1.15);
    let dy = Math.atan2(aim.x - P.x, aim.z - P.z) - P.yaw;
    dy = Math.atan2(Math.sin(dy), Math.cos(dy));
    P.yaw += dy * Math.min(1, dt * 7);
    posePerson(clock);

    // AR layer
    const since = placed ? clock - placedAt : -1;
    const fadeIn = placed ? smooth(clamp(since / 0.35, 0, 1)) : 0;
    solidG.visible = placed;
    solidMat.opacity = fadeIn;
    solid.scale.set(poster.w * (0.94 + 0.06 * fadeIn), poster.h * (0.94 + 0.06 * fadeIn), 1);
    ghostG.visible = placed;
    ghostMat.opacity = 0.32 * fadeIn;
    green.opacity = fadeIn;
    ghostLabel.material.opacity = fadeIn;
    const scanning = mode === 'tour' && tt < T_AIM;
    const aiming = mode === 'tour' && !placed && tt >= T_AIM;
    dots.visible = !placed;
    dotGeo.setDrawRange(0, scanning ? Math.floor(N_DOTS * clamp(tt / (T_AIM * 0.92), 0, 1) * clamp((aim.x + 2.5) / 3.6, 0.15, 1)) : N_DOTS);
    reticle.visible = aiming;
    reticle.position.set(aim.x, aim.y, 0.01);
    chipEl.classList.toggle('is-on', placed);
    if (scanning) setMsg('Beweeg je telefoon langzaam langs de muur');
    else if (aiming) setMsg('Tik om de poster te hangen');
    else if (placed && since < 2.4) setMsg('✓ Hangt op ware grootte');
    else setMsg('');

    // distance from the wall, on the floor
    distLine.scale.y = Math.max(0.01, P.z - 0.05);
    distLine.position.set(P.x + 0.32, 0.016, (P.z + 0.05) / 2);
    dash.repeat.set(1, Math.max(1, (P.z - 0.05) / 0.12));
    distLabel.position.set(P.x + 0.32, 0.16, P.z * 0.5);
    distLabel.set(fmtM(P.z) + ' van de muur');
    distG.visible = placed;
    if (target.visible) target.material.opacity = 0.6 + 0.4 * Math.sin(clock * 6);
  }

  // ---------------------------------------------------------------- room camera: drag to orbit, wheel to zoom
  // two framings: from the side on wide screens, from the front on narrow ones (phone overlay sits bottom-right)
  const WIDE = { theta: 0.52, phi: 1.12, radius: 7.4, tx: 0.1, ty: 0.95, tz: 1.95 };
  const NARROW = { theta: 0.12, phi: 0.98, radius: 8.3, tx: 0.85, ty: 1.58, tz: 2.15 };
  const orbit = { ...WIDE, user: -10, framing: 'wide' };
  function frameFor(aspect) {
    const f = aspect < 1.05 ? 'narrow' : 'wide';
    if (f === orbit.framing || orbit.user > 0) return;
    orbit.framing = f;
    Object.assign(orbit, f === 'narrow' ? NARROW : WIDE);
  }
  function placeCam() {
    const fit = orbit.framing === 'narrow' ? clamp(0.92 / cam.aspect, 1, 1.3) : clamp(1.25 / cam.aspect, 0.88, 1.85);
    const auto = mode === 'tour' && clock - orbit.user > 4 ? Math.sin(clock * 0.11) * 0.1 : 0;
    orbit.drift = lerp(orbit.drift || 0, auto, 0.02);
    const th = orbit.theta + orbit.drift;
    const r = orbit.radius * fit;
    cam.position.set(orbit.tx + r * Math.sin(orbit.phi) * Math.sin(th), orbit.ty + r * Math.cos(orbit.phi), orbit.tz + r * Math.sin(orbit.phi) * Math.cos(th));
    cam.lookAt(orbit.tx, orbit.ty, orbit.tz);
  }
  let drag = null;
  canvas.addEventListener('pointerdown', (e) => {
    if (drag) return;
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY, th: orbit.theta, ph: orbit.phi, moved: false };
    canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    const dx = e.clientX - drag.x;
    const dy = e.clientY - drag.y;
    if (!drag.moved && Math.hypot(dx, dy) > 6) { drag.moved = true; canvas.classList.add('is-dragging'); }
    if (!drag.moved) return;
    orbit.theta = clamp(drag.th - dx * 0.006, -1.15, 1.25);
    orbit.phi = clamp(drag.ph - dy * 0.005, 0.62, 1.45);
    orbit.user = clock;
  });
  const ray = new THREE.Raycaster();
  const floorPlane = new THREE.Plane(UP, 0);
  function endDrag(e) {
    if (!drag || e.pointerId !== drag.id) return;
    const tap = !drag.moved && e.type === 'pointerup';
    drag = null;
    canvas.classList.remove('is-dragging');
    if (!tap) return;
    const r = canvas.getBoundingClientRect();
    ray.setFromCamera({ x: ((e.clientX - r.left) / r.width) * 2 - 1, y: -((e.clientY - r.top) / r.height) * 2 + 1 }, cam);
    const hit = ray.ray.intersectPlane(floorPlane, V(0, 0, 0));
    if (!hit || hit.z < 0 || hit.x < -WALL_W / 2 || hit.x > WALL_W / 2 || hit.z > ROOM_D + 1) return;
    if (mode !== 'free') setMode('free');
    walkTo = avoid(clamp(hit.x, BOUNDS.x0, BOUNDS.x1), clamp(hit.z, BOUNDS.z0, BOUNDS.z1));
    target.position.set(walkTo[0], 0.018, walkTo[1]);
    target.visible = true;
  }
  canvas.addEventListener('pointerup', endDrag);
  canvas.addEventListener('pointercancel', endDrag);
  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    orbit.radius = clamp(orbit.radius * Math.exp(e.deltaY * 0.0012), 4.2, 10.5);
    orbit.user = clock;
  }, { passive: false });
  const KEYMAP = { ArrowUp: 'up', KeyW: 'up', ArrowDown: 'down', KeyS: 'down', ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right' };
  function onKey(e) {
    if (!running || !KEYMAP[e.code] || /^(INPUT|TEXTAREA|SELECT)$/.test((e.target && e.target.tagName) || '')) return;
    e.preventDefault();
    if (e.type === 'keydown') {
      keys.add(KEYMAP[e.code]);
      if (mode !== 'free') setMode('free');
    } else keys.delete(KEYMAP[e.code]);
  }
  window.addEventListener('keydown', onKey);
  window.addEventListener('keyup', onKey);
  window.addEventListener('blur', () => keys.clear());

  // ---------------------------------------------------------------- size, render loop
  let W = 1;
  let H = 1;
  let inset = null;
  function measure() {
    const r = root.getBoundingClientRect();
    W = Math.max(1, Math.round(r.width));
    H = Math.max(1, Math.round(r.height));
    renderer.setSize(W, H, false);
    cam.aspect = W / H;
    cam.updateProjectionMatrix();
    frameFor(cam.aspect);
    const p = phoneEl.getBoundingClientRect();
    const b = parseFloat(getComputedStyle(phoneEl).borderTopWidth) || 0;
    if (p.width > 20) {
      const x = p.left - r.left + b;
      const y = p.top - r.top + b;
      const w = p.width - 2 * b;
      const h = p.height - 2 * b;
      inset = { x, y: H - y - h, w, h };
      phoneCam.aspect = w / h;
      phoneCam.updateProjectionMatrix();
    } else inset = null;
  }
  const ro = new ResizeObserver(() => measure());
  ro.observe(root);

  let running = false;
  let raf = 0;
  let last = 0;
  let frameNo = 0;
  function frame(now) {
    raf = requestAnimationFrame(frame);
    if (document.hidden) { last = now; return; }
    const dt = Math.min(0.05, Math.max(0.001, (now - last) / 1000));
    last = now;
    step(dt);
    placeCam();
    renderer.shadowMap.needsUpdate = true; // once per frame, then reused
    // 1. the room
    renderer.setScissorTest(false);
    renderer.setViewport(0, 0, W, H);
    renderer.render(scene, cam);
    // 2. the phone's own screen in the 3D scene (half rate is plenty)
    if ((frameNo++ & 1) === 0) {
      renderer.setRenderTarget(rt);
      renderer.render(scene, phoneCam);
      renderer.setRenderTarget(null);
    }
    // 3. the big phone screen in the corner
    if (inset) {
      renderer.setScissorTest(true);
      renderer.setViewport(inset.x, inset.y, inset.w, inset.h);
      renderer.setScissor(inset.x, inset.y, inset.w, inset.h);
      renderer.render(scene, phoneCam);
      renderer.setScissorTest(false);
      renderer.setViewport(0, 0, W, H);
    }
  }

  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); stop(); });

  function start() {
    if (running) return;
    running = true;
    measure();
    last = performance.now();
    raf = requestAnimationFrame(frame);
  }
  function stop() {
    running = false;
    keys.clear();
    cancelAnimationFrame(raf);
  }

  /** new size, design, finish or wall colour */
  function update(o) {
    if (o.canvas && o.key !== poster.key) {
      poster.key = o.key;
      if (poster.tex) poster.tex.dispose();
      poster.tex = canvasTex(o.canvas);
      poster.tex.anisotropy = maxAniso;
      solidMat.map = poster.tex;
      ghostMat.map = poster.tex;
      solidMat.needsUpdate = true;
      ghostMat.needsUpdate = true;
    }
    if (o.w && o.h && (o.w !== poster.w || o.h !== poster.h)) {
      poster.w = o.w;
      poster.h = o.h;
      layoutPoster();
    }
    solidMat.roughness = o.gloss ? 0.25 : 0.85;
    if (o.wall) M.wall.color.set(o.wall);
    if (o.look && o.look !== look) applyLook(o.look);
    if (o.label) {
      dims = o.label;
      chipEl.textContent = o.label + ' · 1:1';
      const i = capIdx;
      capIdx = -2;
      setCaption(mode === 'free' ? -1 : Math.max(0, i));
    }
  }

  function dispose() {
    stop();
    ro.disconnect();
    window.removeEventListener('keydown', onKey);
    window.removeEventListener('keyup', onKey);
    disposables.forEach((d) => d && d.dispose && d.dispose());
    if (poster.tex) poster.tex.dispose();
    renderer.dispose();
    renderer.forceContextLoss(); // iOS keeps only a few WebGL contexts
  }

  applyLook(opts.look || 'warm');
  layoutPoster();
  setMode('tour');
  if (opts.t) tt = clamp(+opts.t, 0, LOOP - 0.01);
  placeCam();
  root.xSim = { orbit, P, get t() { return tt; }, set t(v) { tt = v; }, look: applyLook }; // for tests and screenshots
  return { start, stop, update, dispose };
}
