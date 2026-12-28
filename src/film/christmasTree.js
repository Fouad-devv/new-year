// A natural fir tree: trunk, branches, side twigs and tens of thousands of real needles, with lights that tint them.
// Usage: const t = createChristmasTree({ renderer, name: 'Sara', quality: 1 });
//        scene.add(t.group);  t.setGrow(0..1);  t.setLights(0..1);  t.update(seconds);  t.dispose();
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

const TAU = Math.PI * 2, H = 3.1, BASE = 0.42;                       // H: height of the green part, BASE: visible trunk
const clamp01 = (x) => Math.min(1, Math.max(0, x)), mix = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, x) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };
function rng(seed) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }
const reachAt = (h) => 1.2 * Math.pow(1 - h, 0.86) + 0.05;           // branch length at height h (0 bottom, 1 top)
const V = (x, y, z) => new THREE.Vector3(x, y, z);

const NEEDLE_VS = `
  attribute vec3 aP, aD, aC, aG; attribute float aB; uniform float uGrow, uLights, uTime, uWidth; varying vec3 vC;
  void main(){
    float k = smoothstep(aB, aB + 0.07, uGrow * 1.08);
    vec3 p = aP + vec3(sin(uTime * 0.9 + aP.y * 3.0), 0.0, cos(uTime * 0.7 + aP.x * 3.0)) * 0.004 * length(aP.xz);   // light breeze
    vec4 a = modelViewMatrix * vec4(p, 1.0); vec3 d = mat3(modelViewMatrix) * aD * k;
    vec3 side = cross(d + vec3(1e-4, 2e-4, 0.0), normalize(-a.xyz)); side /= max(length(side), 1e-6);
    a.xyz += d * position.y + side * position.x * uWidth;
    vec3 n = normalize(vec3(aP.x, 0.35, aP.z) + aD * 6.0);
    float key = pow(max(0.0, 0.5 + 0.5 * dot(n, normalize(vec3(-0.5, 0.75, 0.6)))), 1.6);
    float cool = 0.5 + 0.5 * dot(n, normalize(vec3(0.8, 0.2, -0.5)));
    vC = aC * (0.10 + 1.15 * key * vec3(1.0, 0.95, 0.85) + 0.22 * cool * vec3(0.55, 0.75, 1.0)) * mix(0.65, 1.15, position.y);
    vC += aG * uLights * (0.35 + 0.65 * position.y);
    gl_Position = projectionMatrix * a; if (k <= 0.0) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
  }`;
const NEEDLE_FS = `varying vec3 vC; void main(){ gl_FragColor = vec4(vC, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;
const LIGHT_VS = `attribute vec3 aC; attribute float aB, aS; uniform float uLights, uTime, uScale; varying vec3 vC; varying float vK;
  void main(){ vec4 mv = modelViewMatrix * vec4(position, 1.0); float on = smoothstep(aB, aB + 0.04, uLights * 1.05);
    vC = aC; vK = on * (0.72 + 0.28 * sin(uTime * 1.7 + aS * 40.0)); gl_PointSize = uScale * (0.13 + 0.05 * aS) / -mv.z; mv.z += 0.03; gl_Position = projectionMatrix * mv; }`;
const LIGHT_FS = `varying vec3 vC; varying float vK; void main(){ float r = length(gl_PointCoord - 0.5) * 2.0; if (r > 1.0) discard;
    float halo = pow(max(0.0, 1.0 - r), 2.6), core = smoothstep(0.17, 0.09, r); gl_FragColor = vec4((vC * halo * 0.8 + mix(vC, vec3(1.0), 0.65) * core * 1.6) * vK, 1.0); }`;

export function createChristmasTree({ renderer, name = 'Sara', quality = 1 } = {}) {
  const R = rng(5), group = new THREE.Group(), junk = [], keep = (x) => (junk.push(x), x);
  const needles = { p: [], d: [], c: [], b: [] }, tips = [], c = new THREE.Color(), twigs = [];
  const DARK = new THREE.Color('#0a2413'), MID = new THREE.Color('#1f5a2c'), TIP = new THREE.Color('#5c9a4a'), SNOW = new THREE.Color('#dfeaf5');
  const step = 0.021 / quality, up = V(0, 1, 0), t1 = V(), t2 = V(), dir = V(), p = V();

  const needleRow = (from, to, h, t0, tEnd, snowy) => {              // needles all around one twig
    dir.copy(to).sub(from); const len = dir.length(); if (len < 0.01) return; dir.divideScalar(len);
    t1.crossVectors(dir, up).normalize(); t2.crossVectors(t1, dir);
    const n = Math.max(2, Math.round(len / step));
    for (let i = 0; i <= n; i++) for (let k = 0; k < 3; k++) {
      const f = i / n, a = R() * TAU, out = mix(t0, tEnd, f), L = (0.05 + 0.022 * R()) * mix(1, 0.72, h) * (f > 0.93 ? 0.8 : 1);
      p.copy(from).addScaledVector(dir, f * len);
      const nx = Math.cos(a), ny = Math.sin(a) * 0.75 + 0.12;
      needles.p.push(p.x, p.y, p.z);
      needles.d.push((t1.x * nx + t2.x * ny + dir.x * 0.95) * L * 0.72, (t1.y * nx + t2.y * ny + dir.y * 0.95) * L * 0.72, (t1.z * nx + t2.z * ny + dir.z * 0.95) * L * 0.72);
      c.copy(DARK).lerp(MID, smooth(0.25, 0.85, out)).lerp(TIP, smooth(0.8, 1, out) * 0.55 * f).multiplyScalar(0.8 + 0.4 * R());
      if (ny > 0.35 && R() < snowy * smooth(0.45, 0.95, out)) c.lerp(SNOW, 0.75 + 0.2 * R());
      needles.c.push(c.r, c.g, c.b); needles.b.push(clamp01(h * 0.78 + out * 0.16));
    }
  };

  const levels = 31;
  for (let l = 0; l < levels; l++) {
    const h = Math.pow(l / (levels - 1), 0.93), count = Math.round(mix(13, 5, h)), spin = l * 2.4;
    for (let b = 0; b < count; b++) {
      const a = spin + (b + (R() - 0.5) * 0.5) / count * TAU, L = reachAt(h) * (0.84 + 0.24 * R()), y0 = BASE + h * H + (R() - 0.5) * 0.06;
      const rise = mix(0.1, 0.75, h * h), droop = mix(0.42, 0.18, h) * (0.8 + 0.4 * R()), ca = Math.cos(a), sa = Math.sin(a);
      const at = (t) => V(ca * L * t, y0 + L * (rise * t - droop * t * t + 0.14 * Math.pow(t, 4)), sa * L * t);
      const snowy = 0.16 + 0.3 * R(), seg = 6;
      for (let i = 0; i < seg; i++) needleRow(at(i / seg), at((i + 1) / seg), h, i / seg, (i + 1) / seg, snowy);
      twigs.push([at(0), at(0.5), at(1), 0.011 * (1 - h) + 0.004]);
      const n = Math.max(2, Math.round(L / 0.075));
      for (let i = 1; i <= n; i++) for (const s of [-1, 1]) {
        const t = 0.12 + 0.82 * (i - 0.5 + R() * 0.3) / n, from = at(t), ls = (0.4 * L * Math.pow(1 - t, 0.8) + 0.055) * (0.8 + 0.4 * R()), sp = 0.85 + 0.2 * R();
        const f = V(ca * Math.cos(sp) - s * sa * Math.sin(sp), -0.16 - 0.16 * R(), sa * Math.cos(sp) + s * ca * Math.sin(sp));
        const to = from.clone().addScaledVector(f, ls); needleRow(from, to, h, t, Math.min(1, t + 0.3), snowy);
        if (t > 0.45 && R() < 0.5) tips.push({ p: to, h, a: Math.atan2(to.z, to.x) });
      }
      tips.push({ p: at(1), h, a });
    }
  }

  // Lights, chosen so they are spread evenly
  const palette = ['#ffd9a0', '#ffd9a0', '#ffcf86', '#ff3b3b', '#38d26b', '#4aa3ff', '#ffb52e', '#ff5fa8'].map((x) => new THREE.Color(x));
  const lights = [], far = (list, q, d) => list.every((o) => o.p.distanceToSquared(q) > d * d);
  for (let i = 0; i < 9000 && lights.length < 330; i++) { const t = tips[Math.floor(R() * tips.length)]; if (far(lights, t.p, 0.125)) lights.push({ p: t.p.clone().add(V(0, 0.012, 0)), h: t.h, c: palette[Math.floor(R() * palette.length)] }); }

  // Each needle receives color from the bulbs close to it
  const count = needles.b.length, glow = new Float32Array(count * 3), grid = new Map(), G = 0.16, key = (x, y, z) => `${Math.floor(x / G)},${Math.floor(y / G)},${Math.floor(z / G)}`;
  lights.forEach((l) => { for (let x = -1; x <= 1; x++) for (let y = -1; y <= 1; y++) for (let z = -1; z <= 1; z++) { const k = key(l.p.x + x * G, l.p.y + y * G, l.p.z + z * G); (grid.get(k) || grid.set(k, []).get(k)).push(l); } });
  for (let i = 0; i < count; i++) {
    const x = needles.p[i * 3], y = needles.p[i * 3 + 1], z = needles.p[i * 3 + 2];
    for (const l of grid.get(key(x, y, z)) || []) { const e = 0.5 * Math.exp(-((x - l.p.x) ** 2 + (y - l.p.y) ** 2 + (z - l.p.z) ** 2) / 0.0042); glow[i * 3] += l.c.r * e; glow[i * 3 + 1] += l.c.g * e; glow[i * 3 + 2] += l.c.b * e; }
  }
  const uniforms = { uGrow: { value: 1 }, uLights: { value: 1 }, uTime: { value: 0 }, uWidth: { value: 0.0032 / Math.sqrt(quality) }, uScale: { value: 1000 } };
  const ng = keep(new THREE.InstancedBufferGeometry()); ng.instanceCount = count;
  ng.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, 0, 1, 0], 3));
  const inst = (n, a) => ng.setAttribute(n, new THREE.InstancedBufferAttribute(a instanceof Float32Array ? a : new Float32Array(a), n === 'aB' ? 1 : 3));
  inst('aP', needles.p); inst('aD', needles.d); inst('aC', needles.c); inst('aB', needles.b); inst('aG', glow);
  const foliage = new THREE.Mesh(ng, keep(new THREE.ShaderMaterial({ vertexShader: NEEDLE_VS, fragmentShader: NEEDLE_FS, uniforms, side: THREE.DoubleSide }))); foliage.frustumCulled = false; group.add(foliage);

  // Trunk, twigs and a dark core, so the sky never shows through the middle
  const bark = keep(new THREE.MeshStandardMaterial({ color: '#4a3020', roughness: 1 }));
  const trunk = new THREE.Mesh(keep(new THREE.CylinderGeometry(0.02, 0.1, H + BASE, 14)), bark); trunk.position.y = (H + BASE) / 2; group.add(trunk);
  const core = new THREE.Mesh(keep(new THREE.ConeGeometry(0.62, H * 0.93, 20)), keep(new THREE.MeshBasicMaterial({ color: '#030a05' }))); core.position.y = BASE + H * 0.5; group.add(core);
  const wood = new THREE.InstancedMesh(keep(new THREE.CylinderGeometry(0.6, 1, 1, 5)), bark, twigs.length * 2), m = new THREE.Matrix4(), q = new THREE.Quaternion(); let wi = 0;
  twigs.forEach(([a, b, d, r]) => [[a, b], [b, d]].forEach(([s, e], i) => { const v = e.clone().sub(s), len = v.length(); q.setFromUnitVectors(up, v.divideScalar(len)); wood.setMatrixAt(wi++, m.compose(s.clone().add(e).multiplyScalar(0.5), q, V(r * (i ? 0.6 : 1), len, r * (i ? 0.6 : 1)))); })); group.add(wood);

  // Reflections for glass and gold
  const pm = new THREE.PMREMGenerator(renderer), room = new RoomEnvironment(), env = keep(pm.fromScene(room, 0.03)).texture; pm.dispose(); room.dispose();
  const shiny = (color, rough = 0.16, metal = 0.85) => keep(new THREE.MeshPhysicalMaterial({ color, roughness: rough, metalness: metal, clearcoat: 1, clearcoatRoughness: 0.08, envMap: env, envMapIntensity: 0.75 }));
  const pops = [], ball = keep(new THREE.SphereGeometry(1, 40, 28)), cap = keep(new THREE.CylinderGeometry(0.2, 0.24, 0.26, 14)), gold = shiny('#f2b83c', 0.22, 1);
  const mats = [shiny('#b3122a'), shiny('#d8a22e', 0.2), shiny('#9aa6b2', 0.14), shiny('#8c0f3a', 0.3), shiny('#0f6b57', 0.18), shiny('#b99f7c', 0.3, 0.75)];
  const hang = (pos, r, mat, h) => { const g = new THREE.Group(), s = new THREE.Mesh(ball, mat), k = new THREE.Mesh(cap, gold); s.scale.setScalar(r); k.scale.setScalar(r); k.position.y = r * 1.08; g.add(s, k); g.position.copy(pos); g.position.y -= r * 1.1; group.add(g); pops.push({ g, b: 0.3 + h * 0.62 }); return s; };
  const balls = [], big = tips.filter((t) => t.h > 0.26 && t.h < 0.36 && Math.abs(t.a - Math.PI / 2) < 0.22).sort((x, y) => y.p.z - x.p.z)[0];
  if (big) balls.push({ p: big.p });
  for (let i = 0; i < 6000 && balls.length < 74; i++) { const t = tips[Math.floor(R() * tips.length)]; if (t.h < 0.9 && t.h > 0.05 && far(balls, t.p, balls.length < 30 ? 0.36 : 0.25) && (!big || t.p.distanceTo(big.p) > 0.42)) { balls.push({ p: t.p }); hang(t.p.clone().multiply(V(1.03, 1, 1.03)), mix(0.082, 0.042, t.h) * (0.8 + 0.4 * R()), mats[Math.floor(R() * mats.length)], t.h); } }
  if (big) { // the ornament that carries the name
    const cv = document.createElement('canvas'); cv.width = 1024; cv.height = 512; const g = cv.getContext('2d'); g.fillStyle = '#a30f28'; g.fillRect(0, 0, 1024, 512); g.fillStyle = '#ffd98a'; g.fillRect(0, 158, 1024, 7); g.fillRect(0, 347, 1024, 7);
    g.textAlign = 'center'; g.textBaseline = 'middle'; let px = 130; g.font = `600 ${px}px Fraunces, Amiri, Georgia, serif`; const w = g.measureText(name).width; if (w > 330) g.font = `600 ${px * 330 / w}px Fraunces, Amiri, Georgia, serif`;
    g.fillText(name, 256, 258); g.fillText(name, 768, 258); const tex = keep(new THREE.CanvasTexture(cv)); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
    const mat = shiny('#ffffff', 0.3, 0.2); mat.map = tex; mat.envMapIntensity = 0.4; hang(big.p.clone().add(V(0, 0.02, 0.1)), 0.155, mat, big.h).rotation.y = -Math.PI;
  }

  // Bead garland: follows the branch tips and hangs a little between them
  const beads = [], turns = 7.5, nb = 620; for (let i = 0; i < nb; i++) { const f = i / nb, h = 0.03 + 0.9 * f, a = f * turns * TAU, sag = Math.abs(Math.sin(a * 3.5)); const r = reachAt(h) * (0.9 + 0.06 * sag); beads.push({ p: V(Math.cos(a) * r, BASE + h * H + reachAt(h) * -0.22 - 0.05 * (1 - sag) + 0.05, Math.sin(a) * r), h }); }
  const garland = new THREE.InstancedMesh(keep(new THREE.SphereGeometry(0.0135, 10, 8)), gold, nb); beads.forEach((b, i) => garland.setMatrixAt(i, m.makeTranslation(b.p.x, b.p.y, b.p.z))); garland.frustumCulled = false; group.add(garland);

  // Light bulbs with a soft halo
  const lg = keep(new THREE.BufferGeometry()); lg.setAttribute('position', new THREE.Float32BufferAttribute(lights.flatMap((l) => [l.p.x, l.p.y, l.p.z]), 3)); lg.setAttribute('aC', new THREE.Float32BufferAttribute(lights.flatMap((l) => [l.c.r, l.c.g, l.c.b]), 3));
  lg.setAttribute('aB', new THREE.Float32BufferAttribute(lights.map((l) => l.h * 0.95), 1)); lg.setAttribute('aS', new THREE.Float32BufferAttribute(lights.map(() => R()), 1));
  const bulbs = new THREE.Points(lg, keep(new THREE.ShaderMaterial({ vertexShader: LIGHT_VS, fragmentShader: LIGHT_FS, uniforms, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }))); bulbs.renderOrder = 3; bulbs.frustumCulled = false; group.add(bulbs);

  // Star
  const shape = new THREE.Shape(); for (let i = 0; i < 10; i++) { const a = i / 10 * TAU + Math.PI / 2, r = i % 2 ? 0.075 : 0.18; shape[i ? 'lineTo' : 'moveTo'](Math.cos(a) * r, Math.sin(a) * r); }
  const starMat = keep(new THREE.MeshPhysicalMaterial({ color: '#ffcf5a', emissive: '#ff9d1e', emissiveIntensity: 0.6, metalness: 0.9, roughness: 0.25, envMap: env })), sgeo = keep(new THREE.ExtrudeGeometry(shape, { depth: 0.03, bevelEnabled: true, bevelThickness: 0.035, bevelSize: 0.02, bevelSegments: 2 })); sgeo.center();
  const star = new THREE.Mesh(sgeo, starMat); star.position.y = BASE + H + 0.2;
  const hc = document.createElement('canvas'); hc.width = hc.height = 256; const hg = hc.getContext('2d'); let gr = hg.createRadialGradient(128, 128, 0, 128, 128, 128); for (let i = 0; i <= 10; i++) { const r = i / 10; gr.addColorStop(r, `rgba(255,190,95,${(0.42 * Math.pow(1 - r, 3)).toFixed(4)})`); } hg.fillStyle = gr; hg.fillRect(0, 0, 256, 256);
  const halo = new THREE.Sprite(keep(new THREE.SpriteMaterial({ map: keep(new THREE.CanvasTexture(hc)), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }))); halo.position.copy(star.position); group.add(star, halo);

  // Snowy ground and gifts
  const sc = document.createElement('canvas'); sc.width = sc.height = 512; const sx = sc.getContext('2d'); gr = sx.createRadialGradient(256, 256, 0, 256, 256, 256); gr.addColorStop(0, '#5a5f78'); gr.addColorStop(0.2, '#8f98b8'); gr.addColorStop(0.45, '#b9c4e2'); gr.addColorStop(0.75, 'rgba(120,135,185,.55)'); gr.addColorStop(1, 'rgba(60,70,120,0)'); sx.fillStyle = gr; sx.fillRect(0, 0, 512, 512);
  const st = keep(new THREE.CanvasTexture(sc)); st.colorSpace = THREE.SRGBColorSpace; const snow = new THREE.Mesh(keep(new THREE.CircleGeometry(3.2, 64)), keep(new THREE.MeshStandardMaterial({ map: st, transparent: true, roughness: 1 }))); snow.rotation.x = -Math.PI / 2; group.add(snow);
  const box = keep(new THREE.BoxGeometry(1, 1, 1)), wrap = (x) => keep(new THREE.MeshPhysicalMaterial({ color: x, roughness: 0.42, metalness: 0.15, sheen: 1, envMap: env, envMapIntensity: 0.6 }));
  [[-0.78, 0.62, 0.42, 0.3, 0.36, '#a5142c', '#f2c35a', 0.3], [-0.3, 0.98, 0.3, 0.2, 0.3, '#12604a', '#f7ead2', -0.25], [0.34, 0.92, 0.36, 0.34, 0.32, '#e8dcc6', '#b3122a', 0.2], [0.84, 0.6, 0.44, 0.24, 0.34, '#1d2f6f', '#f2c35a', -0.4], [0.02, 1.26, 0.2, 0.15, 0.2, '#c78f2a', '#a5142c', 0.6]].forEach(([x, z, w, h, d, a, r, ry], i) => {
    const g = new THREE.Group(), rib = wrap(r), add = (sx, sy, sz, mt, y = h / 2) => { const o = new THREE.Mesh(box, mt); o.scale.set(sx, sy, sz); o.position.y = y; g.add(o); }; add(w, h, d, wrap(a)); add(w * 1.012, h * 1.012, 0.045, rib); add(0.045, h * 1.012, d * 1.012, rib);
    for (const s of [-1, 1]) { const o = new THREE.Mesh(keep(new THREE.TorusGeometry(0.052, 0.014, 8, 20)), rib); o.scale.set(1.25, 0.8, 1.6); o.position.set(s * 0.06, h + 0.035, 0); o.rotation.z = s * 0.45; g.add(o); }
    g.position.set(x, 0, z); g.rotation.y = ry; group.add(g); pops.push({ g, b: 0.05 + i * 0.05 });
  });
  const sun = new THREE.DirectionalLight('#fff0da', 1.7); sun.position.set(-3, 5, 4); const sky = new THREE.HemisphereLight('#8fa8ff', '#2a1a20', 0.9), warm = new THREE.PointLight('#ffb35c', 1.8, 6); warm.position.set(0, 1.2, 1.9); group.add(sun, sky, warm);

  const api = {
    group, needleCount: count, height: BASE + H + 0.4,
    setGrow(k) { uniforms.uGrow.value = k; core.scale.setScalar(Math.max(0.001, smooth(0.25, 0.95, k))); trunk.scale.y = Math.max(0.001, 0.12 * smooth(0, 0.1, k) + 0.88 * clamp01((k - 0.08) / 0.92)); snow.material.opacity = smooth(0, 0.3, k); trunk.position.y = trunk.scale.y * (H + BASE) / 2; wood.visible = k > 0.85; pops.forEach((o) => { const f = clamp01((k - o.b) / 0.08); o.g.scale.setScalar(Math.max(0.001, f < 1 ? f * (1 + 0.6 * Math.sin(f * Math.PI)) : 1)); }); garland.count = Math.floor(nb * smooth(0.35, 1, k)); star.scale.setScalar(Math.max(0.001, smooth(0.93, 1, k))); },
    setLights(k) { uniforms.uLights.value = k; warm.intensity = 1.8 * k; halo.scale.setScalar(0.001 + 1.5 * smooth(0.9, 1, k)); starMat.emissiveIntensity = 0.15 + 0.6 * smooth(0.9, 1, k); },
    setViewport(heightPx, fov) { uniforms.uScale.value = heightPx / (2 * Math.tan(fov * Math.PI / 360)); },   // call on every resize
    update(t) { uniforms.uTime.value = t; star.rotation.y = Math.sin(t * 0.5) * 0.35; },
    dispose() { junk.forEach((x) => x.dispose()); wood.dispose(); garland.dispose(); },
  };
  api.setGrow(1); api.setLights(1); return api;
}
