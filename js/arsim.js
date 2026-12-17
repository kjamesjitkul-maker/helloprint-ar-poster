/* AR-simulatie: what AR on a phone does, shown from the outside.
   A person of 1.75 m walks through a living room built in metres. They hold a phone; the phone's
   camera renders what the customer would see in AR: the poster hanging solid on the wall at 1:1.
   In the room itself the poster is only a ghost, because in reality it exists on the screen only.
   Tour: scan the wall, tap to hang, walk close, to the side and back. Free mode: click the floor.
   Loaded on demand by ar.js (tab "AR-simulatie"). One WebGL context, reused; paused when hidden. */
import * as THREE from '../vendor/three.module.min.js';

// layers: what each camera sees
const L_ROOM = 0; // room and furniture: both cameras
const L_PHONE = 1; // solid poster, reticle, scan dots: phone camera only (= the AR layer)
const L_PERSON = 2; // the person and their phone: room camera only
const L_GHOST = 3; // ghost poster, distance line, labels: room camera only

const WALL_W = 6;
const ROOM_D = 5;
const ROOM_H = 2.6;
const BOUNDS = { x0: -2.5, x1: 2.55, z0: 0.95, z1: 4.4 };

// tour: [time s, [x, z]]: stand, walk close, step aside, walk back, return
const TOUR = [
  [0, [-0.55, 3.05]], [5.0, [-0.55, 3.05]],
  [8.2, [0.12, 1.3]], [10.4, [0.12, 1.3]],
  [13.6, [1.65, 1.85]], [15.4, [1.65, 1.85]],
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

const smooth = (x) => x * x * (3 - 2 * x);
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const lerp = (a, b, k) => a + (b - a) * k;
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const UP = V(0, 1, 0);
const fmtM = (m) => m.toFixed(1).replace('.', ',') + ' m';

function std(color, roughness = 0.8) {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness: 0 });
}
function canvasTex(c, srgb = true) {
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
function onLayer(obj, layer) {
  obj.traverse((o) => o.layers.set(layer));
  return obj;
}

// ---------------------------------------------------------------- textures drawn in a canvas
function woodTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 1024;
  const x = c.getContext('2d');
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const cols = 8;
  const cw = c.width / cols;
  for (let i = 0; i < cols; i++) {
    let y = -rnd() * 500;
    while (y < c.height) {
      const len = 320 + rnd() * 420;
      const l = 60 + rnd() * 7;
      x.fillStyle = `hsl(${28 + rnd() * 6}, ${36 + rnd() * 10}%, ${l}%)`;
      x.fillRect(i * cw, y, cw, len);
      // grain
      for (let g = 0; g < 9; g++) {
        x.strokeStyle = `rgba(90,55,25,${0.05 + rnd() * 0.07})`;
        x.lineWidth = 1 + rnd() * 2;
        x.beginPath();
        const gx = i * cw + 6 + rnd() * (cw - 12);
        x.moveTo(gx, y);
        x.bezierCurveTo(gx + rnd() * 10 - 5, y + len / 3, gx + rnd() * 10 - 5, y + (2 * len) / 3, gx + rnd() * 6 - 3, y + len);
        x.stroke();
      }
      x.fillStyle = 'rgba(70,40,20,.35)';
      x.fillRect(i * cw, y + len - 2, cw, 2);
      y += len;
    }
    x.fillStyle = 'rgba(70,40,20,.32)';
    x.fillRect(i * cw + cw - 2, 0, 2, c.height);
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
  x.fillStyle = '#e6dccb';
  x.fillRect(0, 0, c.width, c.height);
  x.strokeStyle = '#b79d7c';
  x.lineWidth = 14;
  x.strokeRect(24, 24, c.width - 48, c.height - 48);
  x.strokeStyle = '#8c6d4f';
  x.lineWidth = 4;
  x.strokeRect(46, 46, c.width - 92, c.height - 92);
  x.strokeStyle = 'rgba(140,109,79,.35)';
  x.lineWidth = 3;
  for (let i = 0; i < 9; i++) {
    for (let j = 0; j < 6; j++) {
      const cx = 92 + i * 57;
      const cy = 92 + j * 50;
      x.beginPath();
      x.moveTo(cx, cy - 14);
      x.lineTo(cx + 14, cy);
      x.lineTo(cx, cy + 14);
      x.lineTo(cx - 14, cy);
      x.closePath();
      x.stroke();
    }
  }
  return canvasTex(c);
}
function blobTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const x = c.getContext('2d');
  const g = x.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, 'rgba(0,0,0,.55)');
  g.addColorStop(0.55, 'rgba(0,0,0,.22)');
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
    const font = `700 ${fs}px Inter, "Helvetica Neue", Arial, sans-serif`;
    x.font = font;
    const pad = fs * 0.55;
    const dw = dot ? fs * 0.75 : 0;
    c.width = Math.ceil(x.measureText(t).width + pad * 2 + dw);
    c.height = Math.ceil(fs * 1.7);
    x.font = font;
    const r = c.height / 2;
    x.fillStyle = bg;
    x.beginPath();
    x.roundRect(0, 0, c.width, c.height, r);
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

// ---------------------------------------------------------------- two-bone limb helper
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
      <div class="x-sim__island"></div>
      <div class="x-sim__msg" data-sim-msg></div>
      <div class="x-sim__tap" data-sim-tap><i></i></div>
      <div class="x-sim__chip" data-sim-chip></div>
      <div class="x-sim__tag">Wat de telefoon ziet</div>
    </div>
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
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1)); // iPhones report 3: too heavy
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.setClearColor(0xe4dfd7, 1);
  const maxAniso = renderer.capabilities.getMaxAnisotropy();

  const scene = new THREE.Scene();
  const cam = new THREE.PerspectiveCamera(40, 1, 0.1, 60);
  cam.layers.set(L_ROOM);
  cam.layers.enable(L_PERSON);
  cam.layers.enable(L_GHOST);
  const phoneCam = new THREE.PerspectiveCamera(64, 9 / 19.5, 0.03, 30); // ~ iPhone main camera in portrait
  phoneCam.layers.set(L_ROOM);
  phoneCam.layers.enable(L_PHONE);
  const rt = new THREE.WebGLRenderTarget(216, 468);

  // ---------------------------------------------------------------- lights
  scene.add(new THREE.HemisphereLight(0xffffff, 0x9a8670, 1.5));
  const sun = new THREE.DirectionalLight(0xfff0dc, 1.9);
  sun.position.set(-4, 3.4, 3.0);
  sun.target.position.set(0.8, 0.6, 1.0);
  scene.add(sun, sun.target);
  const fill = new THREE.DirectionalLight(0xe6edff, 0.45);
  fill.position.set(3, 2.5, 5);
  scene.add(fill);

  // ---------------------------------------------------------------- room (metres)
  const disposables = [];
  const keep = (...xs) => { disposables.push(...xs); return xs[0]; };
  const wallMat = keep(std(0xefebe4, 0.95));
  const backWall = new THREE.Mesh(keep(new THREE.PlaneGeometry(WALL_W, ROOM_H)), wallMat);
  backWall.position.set(0, ROOM_H / 2, 0);
  const sideWall = new THREE.Mesh(keep(new THREE.PlaneGeometry(ROOM_D, ROOM_H)), wallMat);
  sideWall.rotation.y = Math.PI / 2;
  sideWall.position.set(-WALL_W / 2, ROOM_H / 2, ROOM_D / 2);
  const wood = keep(woodTexture());
  wood.anisotropy = maxAniso;
  wood.repeat.set(WALL_W / 1.28, ROOM_D / 1.28);
  const floor = new THREE.Mesh(keep(new THREE.PlaneGeometry(WALL_W, ROOM_D)), keep(new THREE.MeshStandardMaterial({ map: wood, roughness: 0.62 })));
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(0, 0, ROOM_D / 2);
  const ceiling = new THREE.Mesh(keep(new THREE.PlaneGeometry(WALL_W, ROOM_D)), keep(std(0xf6f4f0, 1)));
  ceiling.rotation.x = Math.PI / 2; // faces down: seen from inside, invisible from the room camera above
  ceiling.position.set(0, ROOM_H, ROOM_D / 2);
  scene.add(backWall, sideWall, floor, ceiling);

  const white = keep(std(0xf7f5f0, 0.6));
  const skirt = new THREE.Mesh(keep(new THREE.BoxGeometry(WALL_W, 0.08, 0.016)), white);
  skirt.position.set(0, 0.04, 0.008);
  const skirt2 = new THREE.Mesh(keep(new THREE.BoxGeometry(0.016, 0.08, ROOM_D)), white);
  skirt2.position.set(-WALL_W / 2 + 0.008, 0.04, ROOM_D / 2);
  scene.add(skirt, skirt2);

  // window with curtains on the side wall
  const win = new THREE.Group();
  const glass = new THREE.Mesh(keep(new THREE.PlaneGeometry(1.3, 1.45)), keep(new THREE.MeshBasicMaterial({ color: 0xf1f6ff })));
  win.add(glass);
  const bar = (w, h, x, y) => {
    const b = new THREE.Mesh(keep(new THREE.BoxGeometry(w, h, 0.05)), white);
    b.position.set(x, y, 0.02);
    win.add(b);
  };
  bar(1.42, 0.06, 0, 0.75); bar(1.42, 0.06, 0, -0.75); bar(0.06, 1.56, 0.68, 0); bar(0.06, 1.56, -0.68, 0);
  bar(0.035, 1.45, 0, 0); bar(1.3, 0.035, 0, 0.18);
  const curtainMat = keep(std(0xd9cfbf, 1));
  [-0.92, 0.92].forEach((x) => {
    const cu = new THREE.Mesh(keep(new THREE.BoxGeometry(0.34, 2.3, 0.07)), curtainMat);
    cu.position.set(x, -0.1, 0.06);
    win.add(cu);
  });
  win.rotation.y = Math.PI / 2;
  win.position.set(-WALL_W / 2 + 0.004, 1.45, 2.55);
  scene.add(win);

  // rug
  const rug = new THREE.Mesh(keep(new THREE.PlaneGeometry(2.3, 1.55)), keep(new THREE.MeshStandardMaterial({ map: keep(rugTexture()), roughness: 1 })));
  rug.rotation.x = -Math.PI / 2;
  rug.position.set(0.15, 0.004, 2.45);
  scene.add(rug);

  // contact shadows
  const blob = keep(blobTexture());
  const blobMat = keep(new THREE.MeshBasicMaterial({ map: blob, transparent: true, depthWrite: false, toneMapped: false }));
  function shadowAt(x, z, w, d, parent = scene) {
    const m = new THREE.Mesh(keep(new THREE.PlaneGeometry(w, d)), blobMat);
    m.rotation.x = -Math.PI / 2;
    m.position.set(x, 0.006, z);
    m.renderOrder = 1;
    parent.add(m);
    return m;
  }

  // sideboard under the poster
  const woodMat = keep(std(0xa8794f, 0.7));
  const topMat = keep(std(0xb98a5d, 0.55));
  const sb = new THREE.Group();
  const body = new THREE.Mesh(keep(new THREE.BoxGeometry(1.6, 0.4, 0.42)), woodMat);
  body.position.y = 0.37;
  const top = new THREE.Mesh(keep(new THREE.BoxGeometry(1.64, 0.03, 0.44)), topMat);
  top.position.y = 0.585;
  sb.add(body, top);
  const seamMat = keep(std(0x7b5636, 0.8));
  [-0.27, 0.27].forEach((x) => {
    const s = new THREE.Mesh(keep(new THREE.BoxGeometry(0.008, 0.36, 0.004)), seamMat);
    s.position.set(x, 0.37, 0.212);
    sb.add(s);
  });
  const legMat = keep(std(0x3a2c22, 0.6));
  [[-0.74, -0.16], [0.74, -0.16], [-0.74, 0.16], [0.74, 0.16]].forEach(([x, z]) => {
    const l = new THREE.Mesh(keep(new THREE.CylinderGeometry(0.018, 0.013, 0.17, 10)), legMat);
    l.position.set(x, 0.085, z);
    sb.add(l);
  });
  // vase and books
  const vase = new THREE.Mesh(keep(new THREE.CylinderGeometry(0.05, 0.07, 0.24, 20)), keep(std(0x2f4a5a, 0.35)));
  vase.position.set(-0.55, 0.72, 0);
  const book1 = new THREE.Mesh(keep(new THREE.BoxGeometry(0.26, 0.04, 0.19)), keep(std(0xc4553d, 0.8)));
  book1.position.set(0.52, 0.62, 0.02);
  const book2 = new THREE.Mesh(keep(new THREE.BoxGeometry(0.23, 0.035, 0.17)), keep(std(0xe5d6b8, 0.8)));
  book2.position.set(0.53, 0.657, 0.01);
  book2.rotation.y = 0.12;
  sb.add(vase, book1, book2);
  sb.position.set(0, 0, 0.23);
  scene.add(sb);
  shadowAt(0, 0.3, 1.95, 0.75);

  // plant
  const plant = new THREE.Group();
  const pot = new THREE.Mesh(keep(new THREE.CylinderGeometry(0.17, 0.13, 0.34, 24)), keep(std(0xc56f4b, 0.85)));
  pot.position.y = 0.17;
  plant.add(pot);
  const leafMat = keep(std(0x3d7a4d, 0.75));
  const leafGeo = keep(new THREE.SphereGeometry(1, 16, 10));
  for (let i = 0; i < 11; i++) {
    const a = (i / 11) * Math.PI * 2;
    const tilt = 0.35 + (i % 3) * 0.18;
    const leaf = new THREE.Mesh(leafGeo, leafMat);
    leaf.scale.set(0.07, 0.3, 0.025);
    const r = 0.12 + (i % 3) * 0.05;
    leaf.position.set(Math.cos(a) * r, 0.62 + (i % 4) * 0.12, Math.sin(a) * r);
    leaf.rotation.set(Math.sin(a) * tilt, 0, -Math.cos(a) * tilt);
    plant.add(leaf);
  }
  plant.position.set(1.32, 0, 0.42);
  scene.add(plant);
  shadowAt(1.32, 0.42, 0.6, 0.6);

  // floor lamp
  const lamp = new THREE.Group();
  const dark = keep(std(0x2a2a2a, 0.45));
  const base = new THREE.Mesh(keep(new THREE.CylinderGeometry(0.15, 0.16, 0.03, 24)), dark);
  base.position.y = 0.015;
  const pole = new THREE.Mesh(keep(new THREE.CylinderGeometry(0.012, 0.012, 1.48, 10)), dark);
  pole.position.y = 0.76;
  const shade = new THREE.Mesh(keep(new THREE.CylinderGeometry(0.15, 0.21, 0.27, 28, 1, true)),
    keep(new THREE.MeshStandardMaterial({ color: 0xf3ecdf, roughness: 1, emissive: 0xffe6bd, emissiveIntensity: 0.35, side: THREE.DoubleSide })));
  shade.position.y = 1.55;
  lamp.add(base, pole, shade);
  lamp.position.set(-1.45, 0, 0.38);
  scene.add(lamp);
  shadowAt(-1.45, 0.38, 0.5, 0.5);

  // ---------------------------------------------------------------- poster: solid in AR, ghost in the room
  const poster = { w: 0.42, h: 0.594, cy: 1.55, tex: null, key: '' };
  const solidMat = keep(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.4, metalness: 0, transparent: true }));
  const solid = new THREE.Mesh(keep(new THREE.PlaneGeometry(1, 1)), solidMat);
  const solidShadow = new THREE.Mesh(keep(new THREE.PlaneGeometry(1, 1)),
    keep(new THREE.MeshBasicMaterial({ map: keep(softRectTexture()), transparent: true, opacity: 0.42, depthWrite: false, toneMapped: false })));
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
  const retBars = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].map(() => {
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
  const dotList = [];
  let s2 = 11;
  const r2 = () => ((s2 = (s2 * 48271) % 2147483647) / 2147483647);
  for (let i = 0; i < N_DOTS; i++) dotList.push([-2.3 + r2() * 4.6, 0.65 + r2() * 1.75]);
  dotList.sort((a, b) => a[0] - b[0]);
  dotList.forEach(([x, y], i) => dotPos.set([x, y, 0.012], i * 3));
  const dotGeo = keep(new THREE.BufferGeometry());
  dotGeo.setAttribute('position', new THREE.BufferAttribute(dotPos, 3));
  const dots = new THREE.Points(dotGeo, keep(new THREE.PointsMaterial({ color: 0xfff6c2, size: 0.022, transparent: true, opacity: 0.9, depthWrite: false, toneMapped: false })));
  dots.layers.set(L_PHONE);
  scene.add(dots);

  function lay(bars, cx, cy, w, h, t) {
    // 4 bars around a w x h rectangle centred on (cx, cy)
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
    const room = poster.cy + h / 2 + 0.16 < ROOM_H - 0.03;
    ghostLabel.position.set(0, room ? h / 2 + 0.1 : -h / 2 - 0.1, 0.03);
    // reticle: thin frame + thick corners
    const t = 0.008;
    lay(retBars, 0, 0, w, h, t);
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
  const mSkin = keep(std(0xd9d2c7, 0.7));
  const mTop = keep(std(0x2f5c45, 0.85));
  const mLeg = keep(std(0x2b3038, 0.9));
  const mShoe = keep(std(0xf2f0eb, 0.6));
  const mHair = keep(std(0x3b3029, 0.9));
  const bodyG = new THREE.Group();
  const torso = new THREE.Mesh(keep(new THREE.CapsuleGeometry(0.15, 0.3, 6, 18)), mTop);
  torso.position.y = 1.2;
  torso.scale.set(1.08, 1, 0.66);
  const pelvis = new THREE.Mesh(keep(new THREE.SphereGeometry(0.155, 18, 12)), mLeg);
  pelvis.position.y = 0.94;
  pelvis.scale.set(1.04, 0.62, 0.72);
  const neck = new THREE.Mesh(keep(new THREE.CylinderGeometry(0.045, 0.05, 0.1, 12)), mSkin);
  neck.position.y = 1.5;
  const head = new THREE.Mesh(keep(new THREE.SphereGeometry(0.104, 24, 18)), mSkin);
  head.position.set(0, 1.615, 0.012);
  head.scale.set(0.92, 1.08, 1);
  const hair = new THREE.Mesh(keep(new THREE.SphereGeometry(0.11, 24, 12, 0, Math.PI * 2, 0, Math.PI * 0.52)), mHair);
  hair.position.set(0, 1.628, 0.0);
  hair.scale.set(0.93, 1.06, 1.02);
  const shoulderGeo = keep(new THREE.SphereGeometry(0.052, 14, 10));
  const shL = new THREE.Mesh(shoulderGeo, mTop);
  const shR = new THREE.Mesh(shoulderGeo, mTop);
  shL.position.set(0.19, 1.41, 0);
  shR.position.set(-0.19, 1.41, 0);
  bodyG.add(torso, pelvis, neck, head, hair, shL, shR);
  person.add(bodyG);

  const unitCyl = (r1, r2, m) => { const g = keep(new THREE.CylinderGeometry(r2, r1, 1, 14)); const me = new THREE.Mesh(g, m); person.add(me); return me; };
  const ball = (r, m) => { const me = new THREE.Mesh(keep(new THREE.SphereGeometry(r, 14, 10)), m); person.add(me); return me; };
  const limbs = {};
  ['L', 'R'].forEach((s) => {
    limbs['thigh' + s] = unitCyl(0.072, 0.058, mLeg);
    limbs['shin' + s] = unitCyl(0.056, 0.044, mLeg);
    limbs['knee' + s] = ball(0.058, mLeg);
    limbs['upper' + s] = unitCyl(0.046, 0.038, mTop);
    limbs['fore' + s] = unitCyl(0.037, 0.03, mSkin);
    limbs['elbow' + s] = ball(0.039, mTop);
    limbs['hand' + s] = ball(0.036, mSkin);
    const shoe = new THREE.Mesh(keep(new THREE.CapsuleGeometry(0.043, 0.13, 4, 10)), mShoe);
    person.add(shoe);
    limbs['shoe' + s] = shoe;
  });
  const personShadow = shadowAt(0, 0, 0.75, 0.5, person);

  // phone: back camera on +Z (faces the wall), screen on -Z (faces the person)
  const phone = new THREE.Group();
  const phoneBody = new THREE.Mesh(keep(new THREE.BoxGeometry(0.074, 0.155, 0.008)), keep(std(0x1b1b1d, 0.35)));
  const screen = new THREE.Mesh(keep(new THREE.PlaneGeometry(0.068, 0.148)), keep(new THREE.MeshBasicMaterial({ map: rt.texture })));
  screen.rotation.y = Math.PI;
  screen.position.z = -0.0042;
  const bump = new THREE.Mesh(keep(new THREE.BoxGeometry(0.03, 0.03, 0.003)), keep(std(0x3b3b3f, 0.3)));
  bump.position.set(0.017, 0.054, 0.0055);
  phone.add(phoneBody, screen, bump);
  person.add(phone);
  onLayer(person, L_PERSON);
  scene.add(person);

  const P = { x: TOUR[0][1][0], z: TOUR[0][1][1], yaw: Math.PI, phase: 0, amp: 0, vx: 0, vz: 0 };
  const tmp = { hip: V(0, 0, 0), ankle: V(0, 0, 0), knee: V(0, 0, 0), sh: V(0, 0, 0), hand: V(0, 0, 0), elbow: V(0, 0, 0), bend: V(0, 0, 0), fwd: V(0, 0, 0), right: V(0, 0, 0), step: V(0, 0, 0) };
  const aim = V(0, 1.5, 0);
  const sway = V(0, 0, 0);

  function posePerson(t) {
    const bob = P.amp * 0.014 * Math.abs(Math.sin(P.phase));
    bodyG.position.set(P.x, bob, P.z);
    bodyG.rotation.y = P.yaw;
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
    phoneCam.position.copy(phone.localToWorld(V(0.017, 0.054, 0.006)));
    phoneCam.lookAt(aim.x + sway.x, aim.y + sway.y, aim.z);

    ['L', 'R'].forEach((s, i) => {
      const side = i === 0 ? 1 : -1; // local +x / -x
      // leg
      const hip = bodyG.localToWorld(tmp.hip.set(0.092 * side, 0.92, 0));
      const ph = P.phase + (i === 0 ? 0 : Math.PI);
      const lift = Math.max(0, Math.cos(ph)) * 0.07 * P.amp;
      const ankle = tmp.ankle.set(P.x, 0.085 + lift, P.z)
        .addScaledVector(right, -0.1 * side)
        .addScaledVector(tmp.step, Math.sin(ph) * 0.2 * P.amp);
      const knee = ik(hip, ankle, 0.45, 0.43, tmp.bend.copy(fwd), tmp.knee);
      setLimb(limbs['thigh' + s], hip, knee);
      setLimb(limbs['shin' + s], knee, ankle);
      limbs['knee' + s].position.copy(knee);
      const shoe = limbs['shoe' + s];
      shoe.position.copy(ankle).addScaledVector(fwd, 0.05);
      shoe.position.y = ankle.y - 0.04;
      shoe.quaternion.setFromUnitVectors(UP, fwd);
      // arm
      const sh = bodyG.localToWorld(tmp.sh.set(0.19 * side, 1.41, 0));
      const hand = phone.localToWorld(tmp.hand.set(-0.041 * side, -0.03, -0.003));
      const bend = tmp.bend.set(0, -0.7, 0).addScaledVector(right, -0.55 * side).addScaledVector(fwd, -0.2);
      const elbow = ik(sh, hand, 0.28, 0.27, bend, tmp.elbow);
      setLimb(limbs['upper' + s], sh, elbow);
      setLimb(limbs['fore' + s], elbow, hand);
      limbs['elbow' + s].position.copy(elbow);
      limbs['hand' + s].position.copy(hand);
    });
    personShadow.position.set(P.x, 0.007, P.z);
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
      let kx = 0;
      let kz = 0;
      if (keys.size) {
        const fx = -Math.sin(orbit.theta);
        const fz = -Math.cos(orbit.theta);
        const f = (keys.has('up') ? 1 : 0) - (keys.has('down') ? 1 : 0);
        const r = (keys.has('right') ? 1 : 0) - (keys.has('left') ? 1 : 0);
        kx = fx * f + Math.cos(orbit.theta) * r;
        kz = fz * f - Math.sin(orbit.theta) * r;
        const n = Math.hypot(kx, kz) || 1;
        nx += (kx / n) * 1.0 * dt;
        nz += (kz / n) * 1.0 * dt;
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
    }
    P.vx = (nx - P.x) / dt;
    P.vz = (nz - P.z) / dt;
    P.x = nx;
    P.z = nz;
    const speed = Math.hypot(P.vx, P.vz);
    P.amp = lerp(P.amp, clamp(speed / 0.7, 0, 1), Math.min(1, dt * 6));
    P.phase += speed * dt * ((Math.PI * 2) / 1.15);
    const wantYaw = Math.atan2(aim.x - P.x, aim.z - P.z);
    let dy = wantYaw - P.yaw;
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
    distLine.position.set(P.x + 0.32, 0.008, (P.z + 0.05) / 2);
    dash.repeat.set(1, Math.max(1, (P.z - 0.05) / 0.12));
    distLabel.position.set(P.x + 0.32, 0.16, P.z * 0.5);
    distLabel.set(fmtM(P.z) + ' van de muur');
    distG.visible = placed;
    if (target.visible) target.material.opacity = 0.6 + 0.4 * Math.sin(clock * 6);
  }

  // ---------------------------------------------------------------- room camera: drag to orbit, wheel to zoom
  // two framings: from the side on wide screens, from the front on narrow ones (phone overlay sits bottom-right)
  const WIDE = { theta: 0.5, phi: 1.13, radius: 6.4, tx: 0.15, ty: 0.95, tz: 1.95 };
  const NARROW = { theta: 0.12, phi: 0.9, radius: 7.4, tx: 0.85, ty: 1.3, tz: 2.15 };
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
    walkTo = [clamp(hit.x, BOUNDS.x0, BOUNDS.x1), clamp(hit.z, BOUNDS.z0, BOUNDS.z1)];
    target.position.set(walkTo[0], 0.01, walkTo[1]);
    target.visible = true;
  }
  canvas.addEventListener('pointerup', endDrag);
  canvas.addEventListener('pointercancel', endDrag);
  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    orbit.radius = clamp(orbit.radius * Math.exp(e.deltaY * 0.0012), 3.6, 9);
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
    // 1. the phone's own screen in the 3D scene (half rate is plenty)
    if ((frameNo++ & 1) === 0) {
      renderer.setRenderTarget(rt);
      renderer.render(scene, phoneCam);
      renderer.setRenderTarget(null);
    }
    // 2. the room
    renderer.setScissorTest(false);
    renderer.setViewport(0, 0, W, H);
    renderer.render(scene, cam);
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
    solidMat.roughness = o.gloss ? 0.28 : 0.85;
    if (o.wall) wallMat.color.set(o.wall);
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
    disposables.forEach((d) => d.dispose && d.dispose());
    if (poster.tex) poster.tex.dispose();
    rt.dispose();
    renderer.dispose();
    renderer.forceContextLoss(); // iOS keeps only a few WebGL contexts
  }

  layoutPoster();
  setMode('tour');
  if (opts.t) tt = clamp(+opts.t, 0, LOOP - 0.01);
  placeCam();
  root.xSim = { orbit, P, get t() { return tt; }, set t(v) { tt = v; } }; // for tests and screenshots
  return { start, stop, update, dispose };
}
