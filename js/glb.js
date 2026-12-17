/* Builds a real-size 3D poster (.glb) in the browser, with no 3D library.
   The poster faces +Z with +Y up, which is what <model-viewer ar-placement="wall">
   expects: the back goes against the wall. Units are metres, so with ar-scale="fixed"
   an A2 poster is shown at exactly 42 x 59.4 cm in AR. */
window.XGlb = (function () {
  'use strict';

  const pad4 = (n) => (n + 3) & ~3;

  function quad(p, n, uv) {
    // p: 4 corners counter-clockwise seen from the side the normal points to
    return { p, n, uv };
  }

  function pack(quads, withUv) {
    const pos = [];
    const nor = [];
    const tex = [];
    const idx = [];
    quads.forEach((q, i) => {
      q.p.forEach((v) => pos.push(...v));
      for (let k = 0; k < 4; k++) nor.push(...q.n);
      if (withUv) q.uv.forEach((t) => tex.push(...t));
      const b = i * 4;
      idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
    });
    return {
      pos: new Float32Array(pos),
      nor: new Float32Array(nor),
      tex: withUv ? new Float32Array(tex) : null,
      idx: new Uint16Array(idx),
    };
  }

  function minMax(arr) {
    const min = [Infinity, Infinity, Infinity];
    const max = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < arr.length; i += 3) {
      for (let k = 0; k < 3; k++) {
        min[k] = Math.min(min[k], arr[i + k]);
        max[k] = Math.max(max[k], arr[i + k]);
      }
    }
    return { min, max };
  }

  /**
   * @param {HTMLCanvasElement} canvas  the design, already at the poster's aspect ratio
   * @param {number} widthM   poster width in metres
   * @param {number} heightM  poster height in metres
   * @param {{gloss?: boolean}} opts
   * @returns {Promise<Blob>} model/gltf-binary
   */
  async function build(canvas, widthM, heightM, opts) {
    opts = opts || {};
    const jpeg = await new Promise((r) => canvas.toBlob(r, 'image/jpeg', 0.9));
    const image = new Uint8Array(await jpeg.arrayBuffer());

    const w = widthM / 2;
    const h = heightM / 2;
    const t = 0.0012; // 1.2 mm, so the paper edge catches a little light

    const front = pack([quad(
      [[-w, -h, t], [w, -h, t], [w, h, t], [-w, h, t]], [0, 0, 1],
      [[0, 1], [1, 1], [1, 0], [0, 0]],
    )], true);
    const paper = pack([
      // corner order checked with (v1 - v0) x (v2 - v0) = outward normal
      quad([[w, -h, 0], [-w, -h, 0], [-w, h, 0], [w, h, 0]], [0, 0, -1]), // back
      quad([[-w, h, 0], [-w, h, t], [w, h, t], [w, h, 0]], [0, 1, 0]), // top
      quad([[-w, -h, 0], [w, -h, 0], [w, -h, t], [-w, -h, t]], [0, -1, 0]), // bottom
      quad([[w, -h, 0], [w, h, 0], [w, h, t], [w, -h, t]], [1, 0, 0]), // right
      quad([[-w, -h, 0], [-w, -h, t], [-w, h, t], [-w, h, 0]], [-1, 0, 0]), // left
    ], false);

    // ---- binary buffer layout
    const parts = [];
    let offset = 0;
    const bufferViews = [];
    function addView(typed, target) {
      const bytes = new Uint8Array(typed.buffer, typed.byteOffset, typed.byteLength);
      const view = { buffer: 0, byteOffset: offset, byteLength: bytes.byteLength };
      if (target) view.target = target;
      bufferViews.push(view);
      parts.push({ bytes, offset });
      offset = pad4(offset + bytes.byteLength);
      return bufferViews.length - 1;
    }
    const ARRAY = 34962;
    const ELEMENTS = 34963;
    const accessors = [];
    function addAccessor(view, type, count, componentType, extra) {
      accessors.push(Object.assign({ bufferView: view, componentType, count, type }, extra || {}));
      return accessors.length - 1;
    }

    const fPosMM = minMax(front.pos);
    const aFPos = addAccessor(addView(front.pos, ARRAY), 'VEC3', front.pos.length / 3, 5126, fPosMM);
    const aFNor = addAccessor(addView(front.nor, ARRAY), 'VEC3', front.nor.length / 3, 5126);
    const aFTex = addAccessor(addView(front.tex, ARRAY), 'VEC2', front.tex.length / 2, 5126);
    const aFIdx = addAccessor(addView(front.idx, ELEMENTS), 'SCALAR', front.idx.length, 5123);
    const pPosMM = minMax(paper.pos);
    const aPPos = addAccessor(addView(paper.pos, ARRAY), 'VEC3', paper.pos.length / 3, 5126, pPosMM);
    const aPNor = addAccessor(addView(paper.nor, ARRAY), 'VEC3', paper.nor.length / 3, 5126);
    const aPIdx = addAccessor(addView(paper.idx, ELEMENTS), 'SCALAR', paper.idx.length, 5123);
    const imageView = addView(image);

    const gltf = {
      asset: { version: '2.0', generator: 'HelloPrint AR poster concept' },
      scene: 0,
      scenes: [{ nodes: [0] }],
      nodes: [{ mesh: 0, name: 'poster' }],
      meshes: [{
        name: 'poster',
        primitives: [
          { attributes: { POSITION: aFPos, NORMAL: aFNor, TEXCOORD_0: aFTex }, indices: aFIdx, material: 0 },
          { attributes: { POSITION: aPPos, NORMAL: aPNor }, indices: aPIdx, material: 1 },
        ],
      }],
      materials: [
        {
          name: 'print',
          pbrMetallicRoughness: { baseColorTexture: { index: 0 }, metallicFactor: 0, roughnessFactor: opts.gloss ? 0.38 : 0.78 },
        },
        {
          name: 'paper',
          pbrMetallicRoughness: { baseColorFactor: [0.95, 0.95, 0.94, 1], metallicFactor: 0, roughnessFactor: 0.9 },
        },
      ],
      textures: [{ source: 0, sampler: 0 }],
      samplers: [{ magFilter: 9729, minFilter: 9987, wrapS: 33071, wrapT: 33071 }],
      images: [{ bufferView: imageView, mimeType: 'image/jpeg' }],
      accessors,
      bufferViews,
      buffers: [{ byteLength: offset }],
    };

    const bin = new Uint8Array(offset);
    parts.forEach((p) => bin.set(p.bytes, p.offset));

    let json = new TextEncoder().encode(JSON.stringify(gltf));
    const jsonLen = pad4(json.length);
    const jsonChunk = new Uint8Array(jsonLen).fill(0x20);
    jsonChunk.set(json);
    json = null;

    const total = 12 + 8 + jsonLen + 8 + bin.length;
    const out = new ArrayBuffer(total);
    const dv = new DataView(out);
    const u8 = new Uint8Array(out);
    dv.setUint32(0, 0x46546c67, true); // 'glTF'
    dv.setUint32(4, 2, true);
    dv.setUint32(8, total, true);
    dv.setUint32(12, jsonLen, true);
    dv.setUint32(16, 0x4e4f534a, true); // 'JSON'
    u8.set(jsonChunk, 20);
    const binStart = 20 + jsonLen;
    dv.setUint32(binStart, bin.length, true);
    dv.setUint32(binStart + 4, 0x004e4942, true); // 'BIN\0'
    u8.set(bin, binStart + 8);
    return new Blob([out], { type: 'model/gltf-binary' });
  }

  return { build };
})();
