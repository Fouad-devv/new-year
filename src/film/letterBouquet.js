// Bouquet made of tiny glowing letters that spell a name.
// Usage: const b = createLetterBouquet({ name: 'Sara', quality: 1 });
//        scene.add(b.group);  b.setGrow(0..1);  b.update(seconds);  b.dispose();
import * as THREE from 'three';

const TAU = Math.PI * 2, GOLD = Math.PI * (3 - Math.sqrt(5));
const mix = (a, b, t) => a + (b - a) * t;
const clamp01 = (x) => Math.min(1, Math.max(0, x));
const smooth = (a, b, x) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const col = (h) => new THREE.Color(h);
function rng(seed) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }

const PINK = { shadow: col('#5c0529'), heart: col('#ff1f70'), mid: col('#ff6fae'), edge: col('#ffd3e6') };
const GREEN = { dark: col('#06281d'), light: col('#2fa47c') };
const SILK = col('#ff86b4'); // keeps the solid petal pink under pale letters
const CREAM = { dark: col('#a8747c'), light: col('#fff0e6') };

function makeAtlas(name) {
  const joined = /[\u0590-\u08FF\uFB50-\uFEFF]/.test(name); // Arabic etc.: keep the word whole
  const glyphs = joined ? [name.trim()] : [...name.replace(/\s+/g, '')];
  const cell = 64, cols = 8, rows = Math.max(1, Math.ceil((glyphs.length + 1) / cols));
  const c = document.createElement('canvas'); c.width = cell * cols; c.height = cell * rows;
  const g = c.getContext('2d'); g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle';
  glyphs.forEach((ch, i) => {
    let px = 56; g.font = `700 ${px}px ui-monospace, Menlo, Consolas, "DejaVu Sans Mono", monospace`;
    const w = g.measureText(ch).width; if (w > 58) { px *= 58 / w; g.font = `700 ${px}px sans-serif`; }
    g.fillText(ch, (i % cols + 0.5) * cell, (Math.floor(i / cols) + 0.54) * cell);
  });
  const d = glyphs.length; // last cell: a dot, used by the small white flowers
  g.beginPath(); g.arc((d % cols + 0.5) * cell, (Math.floor(d / cols) + 0.5) * cell, 22, 0, TAU); g.fill();
  const tex = new THREE.CanvasTexture(c); tex.generateMipmaps = true; tex.minFilter = THREE.LinearMipmapLinearFilter; tex.anisotropy = 4;
  return { tex, cols, rows, count: glyphs.length, dot: d };
}

// Collects letters plus the dark solid surface under them (it hides what is behind).
class Builder {
  constructor(atlas, density) {
    this.atlas = atlas; this.density = density; this.next = 0;
    this.L = { m: [], c: [], g: [], b: [] };            // letters: matrix, color, glyph, birth
    this.S = { p: [], n: [], c: [], b: [], i: [] };     // solid: position, normal, color, birth, index
  }
  letter(p, x, y, z, size, color, birth, glyph) {
    const s = size;
    this.L.m.push(x.x * s, x.y * s, x.z * s, 0, y.x * s, y.y * s, y.z * s, 0, z.x, z.y, z.z, 0, p.x, p.y, p.z, 1);
    this.L.c.push(color.r, color.g, color.b); this.L.b.push(birth);
    this.L.g.push(glyph ?? (this.next++ % this.atlas.count));
  }
  // fn(u, v) -> Vector3, u in [-1,1], v in [0,1]; color(u, v) -> Color; birth(u, v) -> 0..1
  surface(fn, { M, su = 14, sv = 14, size = 0.03, color, birth, solid = 0.2, tint = null, flip = 1, rowGap = 0.98, colGap = 0.66 }) {
    const P = (u, v) => fn(u, v).applyMatrix4(M);
    const a = new THREE.Vector3(), b = new THREE.Vector3(), n = new THREE.Vector3(), e = 1e-3;
    const frame = (u, v) => {
      const p = P(u, v);
      a.copy(P(Math.min(1, u + e), v)).sub(P(Math.max(-1, u - e), v));
      b.copy(P(u, Math.min(1, v + e))).sub(P(u, Math.max(0, v - e)));
      n.crossVectors(a, b); if (n.lengthSq() < 1e-16) n.set(0, 1, 0); n.normalize(); if (a.lengthSq() < 1e-16) a.set(1, 0, 0); return p;
    };
    if (solid > 0) {
      const base = this.S.p.length / 3;
      for (let j = 0; j <= sv; j++) for (let i = 0; i <= su; i++) {
        const u = i / su * 2 - 1, v = j / sv, p = frame(u, v), c = color(u, v); if (tint) c.multiply(tint);
        this.S.p.push(p.x, p.y, p.z); this.S.n.push(n.x, n.y, n.z);
        this.S.c.push(c.r * solid, c.g * solid, c.b * solid); this.S.b.push(birth(u, v));
        if (i < su && j < sv) { const q = base + j * (su + 1) + i; this.S.i.push(q, q + 1, q + su + 1, q + 1, q + su + 2, q + su + 1); }
      }
    }
    const step = size / Math.sqrt(this.density); let len = 0, prev = P(0, 0);
    for (let k = 1; k <= 24; k++) { const q = P(0, k / 24); len += q.distanceTo(prev); prev = q; }
    const rows = Math.max(2, Math.round(len / (step * rowGap)));
    for (let r = 0; r < rows; r++) {
      const v = (r + 0.5) / rows; let w = 0; prev = P(-1, v);
      for (let k = 1; k <= 16; k++) { const q = P(k / 8 - 1, v); w += q.distanceTo(prev); prev = q; }
      const cols = Math.max(1, Math.round(w / (step * colGap)));
      for (let c = 0; c < cols; c++) {
        const u = flip * ((c + 0.5) / cols * 2 - 1), p = frame(u, v);
        const x = a.clone().normalize().multiplyScalar(flip), z = n.clone(), y = new THREE.Vector3().crossVectors(z, x);
        this.letter(p, x, y, z, step, color(u, v), birth(u, v));
      }
    }
  }
}

// One rose: petals follow the golden angle, tight and upright in the heart, wide and curled outside.
function addRose(B, M, { petals = 30, size = 0.03, t0 = 0, t1 = 1, seed = 1 }) {
  const R = rng(seed), c = new THREE.Color();
  for (let i = 0; i < petals; i++) {
    const o = i / (petals - 1), ang = i * GOLD + R() * 0.25;
    const reach = mix(0.07, 1.06, Math.pow(o, 0.9)) * (0.95 + R() * 0.1);
    const height = mix(0.6, 0.12, Math.pow(o, 0.7)), sink = mix(0.02, -0.2, o);
    const half = mix(1.5, 0.62, Math.pow(o, 0.45)), curl = mix(0.02, 0.2, o), wob = R() * TAU, amp = 0.012 + 0.03 * o;
    const fn = (u, v) => {
      const top = 1 - 0.2 * Math.pow(Math.abs(u), 2.6) + 0.03 * Math.cos(u * 5 + wob) * o;   // rounded, slightly wavy tip
      const s = v * top, open = Math.sin(s * Math.PI * 0.5);
      const bud = 1 - 0.6 * smooth(0.45, 1, s) * (1 - smooth(0.0, 0.3, o));                   // the heart closes at the top
      const r = 0.02 + reach * bud * mix(Math.pow(open, 0.55), s, smooth(0.1, 0.8, o));
      const lip = smooth(0.72, 1, s);                                                        // the rolled edge
      const cup = 0.1 * (1 - u * u) * o * Math.sin(s * Math.PI);
      const y = sink + height * Math.pow(s, mix(0.8, 0.62, o)) + 0.1 * o * u * u * s - cup - curl * lip * lip + amp * Math.sin(u * 7 + wob) * s * s;
      const w = half * (0.55 + 0.45 * Math.sin(Math.PI * Math.min(1, s * 0.72 + 0.12)));
      const th = ang + u * w;
      return new THREE.Vector3(Math.cos(th) * (r + lip * 0.05 * o), y, Math.sin(th) * (r + lip * 0.05 * o));
    };
    const start = mix(t0, t1, o * 0.82);
    B.surface(fn, {
      M, size, solid: 0.3, tint: SILK, flip: -1, su: 18, sv: 14,
      color: (u, v) => {
        c.copy(PINK.heart).lerp(PINK.mid, smooth(0.15, 0.75, o));
        c.lerp(PINK.edge, smooth(0.7, 1, v) * mix(0.25, 0.7, o));
        return c.lerp(PINK.shadow, (1 - smooth(0.05, 0.62, v)) * 0.85);
      },
      birth: (u, v) => start + (t1 - t0) * 0.16 * v,
    });
  }
}

const VERT = `
  attribute vec3 aColor; attribute float aGlyph; attribute float aBirth;
  uniform float uGrow, uTime; uniform vec2 uGrid; varying vec2 vUv; varying vec3 vC; varying float vA;
  float h(float n){ return fract(sin(n) * 43758.5453); }
  void main(){
    float id = aBirth * 913.7 + instanceMatrix[3].x * 37.0 + instanceMatrix[3].z * 71.0;
    float k = smoothstep(aBirth, aBirth + 0.045, uGrow * 1.06);
    vec4 wp = instanceMatrix * vec4(position * mix(2.2, 1.0, k), 1.0);
    float f = 1.0 - k;                                            // letters rain into place
    wp.xyz += vec3((h(id) - 0.5) * 1.6, 1.6 + h(id + 2.0) * 1.2, (h(id + 5.0) - 0.5) * 1.6) * f * f;
    vec4 mv = modelViewMatrix * wp;
    vec3 n = normalize(normalMatrix * mat3(instanceMatrix) * vec3(0.0, 0.0, 1.0));
    vec3 vd = normalize(-mv.xyz); if (dot(n, vd) < 0.0) n = -n;
    float key = 0.5 + 0.5 * dot(n, normalize(vec3(-0.35, 0.85, 0.55)));
    float rim = pow(max(0.0, 1.0 - abs(dot(n, vd))), 3.0);
    float tw = 0.94 + 0.06 * sin(uTime * 2.0 + id);
    vC = aColor * (0.34 + 1.2 * key * key + 0.4 * rim) * tw; vA = smoothstep(0.0, 0.35, k);
    vUv = (vec2(mod(aGlyph, uGrid.x), uGrid.y - 1.0 - floor(aGlyph / uGrid.x)) + uv) / uGrid;
    gl_Position = projectionMatrix * mv;
  }`;
const FRAG = `
  uniform sampler2D uMap; uniform vec2 uGrid; varying vec2 vUv; varying vec3 vC; varying float vA;
  void main(){
    vec2 q = vUv; if (!gl_FrontFacing) { float c = floor(q.x * uGrid.x); q.x = (2.0 * c + 1.0) / uGrid.x - q.x; } // never mirrored
    float a = texture2D(uMap, q).a * vA; if (a < 0.08) discard;
    gl_FragColor = vec4(vC, a);
    #include <colorspace_fragment>
  }`;
const SVERT = `
  attribute vec3 aColor; attribute float aBirth; uniform float uGrow; varying vec3 vC; varying float vK;
  void main(){ vec3 n = normalize(normalMatrix * normal); vec4 mv = modelViewMatrix * vec4(position, 1.0);
    if (dot(n, -mv.xyz) < 0.0) n = -n; float key = 0.5 + 0.5 * dot(n, normalize(vec3(-0.35, 0.85, 0.55)));
    vC = aColor * (0.2 + 1.2 * key * key); vK = uGrow * 1.06 - aBirth - 0.04; gl_Position = projectionMatrix * mv; }`;
const SFRAG = `varying vec3 vC; varying float vK; void main(){ if (vK < 0.0) discard; gl_FragColor = vec4(vC, 1.0);
    #include <colorspace_fragment>
  }`;

export function createLetterBouquet({ name = 'Sara', quality = 1, tag = `for ${name}`, roses = 7 } = {}) {
  const atlas = makeAtlas(name), B = new Builder(atlas, quality), R = rng(7);
  const place = (pos, dir, s, spin = 0) => new THREE.Matrix4().compose(pos,
    new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().normalize()).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), spin)),
    new THREE.Vector3(s, s, s));
  const V = (x, y, z) => new THREE.Vector3(x, y, z), I = new THREE.Matrix4(), c = new THREE.Color();

  // Roses: one large rose in front, six around it in a honeycomb dome (center first, then the order they bloom)
  const heads = [{ p: V(0, 0.52, 0.5), d: V(0, 0.8, 0.85), s: 0.6 }];
  [[-0.47, 0.0, 0.5], [0.89, 0.5, 0.08], [0.44, 1.02, -0.12], [-0.89, 0.5, 0.08], [0.47, 0.0, 0.5], [-0.44, 1.02, -0.12]].slice(0, Math.max(0, roses - 1))
    .forEach(([x, y, z]) => heads.push({ p: V(x, y, z), d: V(x * 0.75, 0.62 + y * 0.45, 0.85 + z * 0.3), s: 0.47 }));
  heads.forEach((h, i) => addRose(B, place(h.p, h.d, h.s, i * 1.3), { petals: i ? 27 : 34, size: i ? 0.025 : 0.024, seed: 11 + i, t0: i ? 0.5 + i * 0.05 : 0.0, t1: i ? 0.64 + i * 0.05 : 0.3 }));

  // Stems
  heads.forEach((h, i) => {
    const curve = new THREE.QuadraticBezierCurve3(h.p.clone().add(V(0, -0.05, 0)), V(h.p.x * 0.5, -0.3, h.p.z * 0.4), V(h.p.x * 0.06, -1.35, h.p.z * 0.06));
    B.surface((u, v) => { const p = curve.getPoint(v), a = u * Math.PI; return p.add(V(Math.cos(a) * 0.022, 0, Math.sin(a) * 0.022)); },
      { M: I, su: 6, sv: 14, size: 0.03, solid: 0.35, color: (u, v) => c.copy(GREEN.light).lerp(GREEN.dark, v * 0.7), birth: (u, v) => 0.3 + 0.12 * v });
  });

  // Eucalyptus: round leaves on the outline
  for (let i = 0; i < 84; i++) {
    const a = i / 84 * TAU + R() * 0.12, rr = 0.8 + 0.27 * R(), low = smooth(0.1, -0.9, Math.sin(a));   // an outline in the picture plane, always behind the roses
    const pos = V(Math.cos(a) * 1.36 * rr * mix(1, 0.78, low), 0.5 + Math.sin(a) * mix(1.02, 0.86, low) * rr, -0.12 + 0.2 * R() - 0.1 * low);
    const M = place(pos, V(Math.cos(a) * 0.7 + R() - 0.5, 0.45 + R() * 0.7, 0.5 + R() * 0.7), 0.06 + 0.045 * R()), b0 = 0.34 + 0.16 * R();
    B.surface((u, v) => { const t = u * Math.PI, r = Math.max(0.02, v); return V(Math.cos(t) * r, 0.45 * r * r, Math.sin(t) * r * 0.9); },
      { M, su: 14, sv: 3, size: 0.026, solid: 0.45, color: (u, v) => c.copy(GREEN.dark).lerp(GREEN.light, 0.12 + 0.75 * v * v), birth: () => b0 });
  }

  // Baby's breath: small clusters of dots
  const n0 = Math.round(520 * quality), up = V(0, 0, 1), xx = V(1, 0, 0), yy = V(0, 1, 0);
  for (let i = 0; i < n0; i++) {
    const a = (R() * 1.24 - 0.12) * Math.PI, rr = 0.55 + 0.6 * Math.sqrt(R());
    const p = V(Math.cos(a) * 1.2 * rr, 0.5 + Math.sin(a) * 0.98 * rr, -0.35 + 0.3 * R()), b0 = 0.4 + 0.2 * R();
    for (let k = 0; k < 4; k++) B.letter(p.clone().add(V((R() - 0.5) * 0.05, (R() - 0.5) * 0.05, (R() - 0.5) * 0.05)), xx, yy, up, 0.011 + R() * 0.009, c.copy(CREAM.light).multiplyScalar(0.55 + 0.4 * R()), b0, atlas.dot);
  }

  // Wrapping paper: an open, pleated cone that flares under the roses, then a skirt under the ribbon
  const paper = (a0, spread, top, flare, folds) => (u, v) => {
    const a = a0 + u * spread, f = 0.045 * v * (Math.sin(a * folds) + 0.5 * Math.sin(a * folds * 0.5 + 1));
    const r = 0.12 + flare * Math.pow(v, 1.12) + f, y = -0.98 + v * (0.98 + top + 0.1 * Math.cos(u * 2.6) + 0.025 * Math.sin(u * 19));
    return V(Math.cos(a) * r, y, Math.sin(a) * r * 0.62);
  };
  const paperColor = (folds) => (u, v) => c.copy(CREAM.dark).lerp(CREAM.light, clamp01(0.18 + 0.42 * v + 0.34 * Math.sin(u * folds)));
  const sheet = (a0, spread, top, flare, folds, solid, b0) => B.surface(paper(a0, spread, top, flare, folds), { M: I, su: 70, sv: 16, size: 0.027, solid, color: paperColor(folds * spread), birth: (u, v) => b0 + 0.18 * v });
  sheet(-Math.PI / 2, 1.7, 0.62, 1.22, 11, 0.07, 0.34);
  sheet(Math.PI - 0.5, 0.9, -0.02, 1.0, 13, 0.1, 0.37);
  sheet(0.5, 0.9, -0.02, 1.0, 13, 0.1, 0.39);
  sheet(Math.PI / 2 + 0.2, 0.95, -0.4, 0.66, 15, 0.14, 0.41);
  B.surface((u, v) => { const a = u * Math.PI, r = 0.12 + 0.24 * Math.pow(v, 0.85) + 0.025 * Math.sin(a * 11) * v; return V(Math.cos(a) * r, -0.98 - v * (0.66 + 0.03 * Math.sin(a * 5)), Math.sin(a) * r * 0.75); },
    { M: I, su: 70, sv: 8, size: 0.027, solid: 0.14, flip: -1, color: (u, v) => c.copy(CREAM.dark).lerp(CREAM.light, clamp01(0.3 + 0.3 * Math.sin(u * 34.5) - 0.2 * v)), birth: (u, v) => 0.42 + 0.1 * v });

  // Satin ribbon: band, two loops, two tails
  const satin = (k) => (u, v) => c.copy(CREAM.light).multiplyScalar(clamp01(0.74 + 0.26 * Math.sin(v * k + u * 1.2)));
  B.surface((u, v) => { const a = u * Math.PI; return V(Math.cos(a) * 0.16, -0.91 - v * 0.14, Math.sin(a) * 0.13); }, { M: I, su: 24, sv: 3, size: 0.02, solid: 0.35, color: satin(3), birth: () => 0.5 });
  [-1, 1].forEach((s) => {
    // loop: a closed ribbon seen from the front; width runs up and down
    B.surface((u, v) => { const t = v * TAU, w = 0.06 + 0.1 * Math.sin(t / 2); const q = Math.sin(t / 2); return V(s * (0.29 * (1 - Math.cos(t)) - 0.03 * q), -0.97 + 0.04 * (1 - Math.cos(t)) + 0.15 * Math.sin(t) * (0.45 + 0.55 * q) + u * w * 0.62, 0.24 - 0.02 * Math.sin(t) + u * w * 0.8); },
      { M: I, su: 5, sv: 40, size: 0.02, solid: 0.4, color: satin(8), birth: (u, v) => 0.5 + 0.08 * v });
    B.surface((u, v) => V(s * (0.03 + 0.3 * v + 0.035 * Math.sin(v * 6)) + u * (0.05 + 0.02 * v), -0.98 - v * 0.88 + (v > 0.94 ? Math.abs(u) * -0.05 : 0), 0.22 + 0.05 * Math.sin(v * 7)), { M: I, su: 6, sv: 24, size: 0.02, solid: 0.4, color: satin(9), birth: (u, v) => 0.54 + 0.08 * v });
  });
  B.surface((u, v) => { const t = u * Math.PI, f = 0.05 + v * (Math.PI - 0.1); return V(Math.cos(t) * Math.sin(f) * 0.075, -0.97 + Math.cos(f) * 0.075, 0.24 + Math.sin(t) * Math.sin(f) * 0.05); }, { M: I, su: 14, sv: 8, size: 0.018, solid: 0.4, color: satin(4), birth: () => 0.6 });

  // GPU objects
  const uniforms = { uGrow: { value: 1 }, uTime: { value: 0 }, uMap: { value: atlas.tex }, uGrid: { value: new THREE.Vector2(atlas.cols, atlas.rows) } };
  const sg = new THREE.BufferGeometry();
  sg.setAttribute('position', new THREE.Float32BufferAttribute(B.S.p, 3)); sg.setAttribute('normal', new THREE.Float32BufferAttribute(B.S.n, 3));
  sg.setAttribute('aColor', new THREE.Float32BufferAttribute(B.S.c, 3)); sg.setAttribute('aBirth', new THREE.Float32BufferAttribute(B.S.b, 1)); sg.setIndex(B.S.i);
  // polygonOffset pushes the solid surface just behind its own letters, on both sides
  const solid = new THREE.Mesh(sg, new THREE.ShaderMaterial({ vertexShader: SVERT, fragmentShader: SFRAG, uniforms, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: 2, polygonOffsetUnits: 40 }));
  const count = B.L.b.length, lg = new THREE.PlaneGeometry(1, 1);
  lg.setAttribute('aColor', new THREE.InstancedBufferAttribute(new Float32Array(B.L.c), 3));
  lg.setAttribute('aGlyph', new THREE.InstancedBufferAttribute(new Float32Array(B.L.g), 1));
  lg.setAttribute('aBirth', new THREE.InstancedBufferAttribute(new Float32Array(B.L.b), 1));
  const letters = new THREE.InstancedMesh(lg, new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, uniforms, side: THREE.DoubleSide, transparent: true, depthWrite: false }), count);
  letters.instanceMatrix = new THREE.InstancedBufferAttribute(new Float32Array(B.L.m), 16);
  letters.frustumCulled = solid.frustumCulled = false; letters.renderOrder = 2;

  // Gift tag
  const tc = document.createElement('canvas'); tc.width = 512; tc.height = 220; const g = tc.getContext('2d');
  g.fillStyle = '#1a0610'; g.strokeStyle = '#ffe9dc'; g.lineWidth = 8; g.beginPath(); g.roundRect(10, 10, 492, 200, 34); g.fill(); g.stroke();
  g.beginPath(); g.arc(56, 110, 14, 0, TAU); g.stroke(); g.fillStyle = '#ffe9dc'; g.textAlign = 'center'; g.textBaseline = 'middle';
  let px = 64; g.font = `500 ${px}px ui-monospace, "DejaVu Sans Mono", monospace`; const tw = g.measureText(tag).width; if (tw > 380) g.font = `500 ${px * 380 / tw}px ui-monospace, "DejaVu Sans Mono", monospace`;
  g.fillText(tag, 280, 114);
  const tt = new THREE.CanvasTexture(tc); tt.colorSpace = THREE.SRGBColorSpace; tt.anisotropy = 4;
  const pivot = new THREE.Group(); pivot.position.set(0.06, -1.0, 0.32);
  const card = new THREE.Mesh(new THREE.PlaneGeometry(0.46, 0.2), new THREE.MeshBasicMaterial({ map: tt, transparent: true, side: THREE.DoubleSide })); card.position.set(0.47, -0.3, 0.06); card.rotation.z = -0.32;
  const string = new THREE.Line(new THREE.BufferGeometry().setFromPoints([V(0, 0, 0), V(0.12, -0.16, 0.05), V(0.29, -0.24, 0.06)]), new THREE.LineBasicMaterial({ color: '#ffe9dc' }));
  pivot.add(card, string);

  const group = new THREE.Group(); group.add(solid, letters, pivot);
  return {
    group, letterCount: count,
    setGrow(k) { uniforms.uGrow.value = k; const a = smooth(0.6, 0.68, k); pivot.visible = a > 0; card.material.opacity = a; },
    update(t) { uniforms.uTime.value = t; pivot.rotation.z = Math.sin(t * 1.3) * 0.06; },
    dispose() { sg.dispose(); lg.dispose(); solid.material.dispose(); letters.material.dispose(); letters.dispose(); atlas.tex.dispose(); tt.dispose(); card.geometry.dispose(); card.material.dispose(); string.geometry.dispose(); string.material.dispose(); },
  };
}
