// Natural fir tree with real needles, lights, ornaments and a star.
// Faithful TypeScript port of reference/premium/christmasTree.js
// Usage: const t = createChristmasTree({ renderer, name, quality });
//        scene.add(t.group); t.setGrow(0..1); t.setLights(0..1); t.update(seconds); t.dispose();
import * as THREE from 'three'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'

export interface TreeHandle {
  group: THREE.Group
  needleCount: number
  height: number
  setGrow(k: number): void
  setLights(k: number): void
  setViewport(heightPx: number, fov: number): void
  update(t: number): void
  dispose(): void
}

const TAU = Math.PI * 2, H = 3.1, BASE = 0.42
const clamp01 = (x: number): number => Math.min(1, Math.max(0, x))
const mix = (a: number, b: number, t: number): number => a + (b - a) * t
const smooth = (a: number, b: number, x: number): number => {
  const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t)
}
function rng(seed: number): () => number {
  let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296)
}
const reachAt = (h: number): number => 1.2 * Math.pow(1 - h, 0.86) + 0.05
const V = (x: number, y: number, z: number): THREE.Vector3 => new THREE.Vector3(x, y, z)

const NEEDLE_VS = /* glsl */`
  attribute vec3 aP, aD, aC, aG; attribute float aB; uniform float uGrow, uLights, uTime, uWidth; varying vec3 vC;
  void main(){
    float k = smoothstep(aB, aB + 0.07, uGrow * 1.08);
    vec3 p = aP + vec3(sin(uTime * 0.9 + aP.y * 3.0), 0.0, cos(uTime * 0.7 + aP.x * 3.0)) * 0.004 * length(aP.xz);
    vec4 a = modelViewMatrix * vec4(p, 1.0); vec3 d = mat3(modelViewMatrix) * aD * k;
    vec3 side = normalize(cross(d + vec3(1e-5), normalize(-a.xyz)));
    a.xyz += d * position.y + side * position.x * uWidth;
    vec3 n = normalize(vec3(aP.x, 0.35, aP.z) + aD * 6.0);
    float key = pow(0.5 + 0.5 * dot(n, normalize(vec3(-0.5, 0.75, 0.6))), 1.6);
    float cool = 0.5 + 0.5 * dot(n, normalize(vec3(0.8, 0.2, -0.5)));
    vC = aC * (0.10 + 1.15 * key * vec3(1.0, 0.95, 0.85) + 0.22 * cool * vec3(0.55, 0.75, 1.0)) * mix(0.65, 1.15, position.y);
    vC += aG * uLights * (0.35 + 0.65 * position.y);
    gl_Position = projectionMatrix * a; if (k <= 0.0) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
  }`
const NEEDLE_FS = /* glsl */`varying vec3 vC; void main(){ gl_FragColor = vec4(vC, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`
const LIGHT_VS = /* glsl */`attribute vec3 aC; attribute float aB, aS; uniform float uLights, uTime, uScale; varying vec3 vC; varying float vK;
  void main(){ vec4 mv = modelViewMatrix * vec4(position, 1.0); float on = smoothstep(aB, aB + 0.04, uLights * 1.05);
    vC = aC; vK = on * (0.72 + 0.28 * sin(uTime * 1.7 + aS * 40.0)); gl_PointSize = uScale * (0.13 + 0.05 * aS) / -mv.z; mv.z += 0.03; gl_Position = projectionMatrix * mv; }`
const LIGHT_FS = /* glsl */`varying vec3 vC; varying float vK; void main(){ float r = length(gl_PointCoord - 0.5) * 2.0; if (r > 1.0) discard;
    float halo = pow(1.0 - r, 2.6), core = smoothstep(0.17, 0.09, r); gl_FragColor = vec4((vC * halo * 0.8 + mix(vC, vec3(1.0), 0.65) * core * 1.6) * vK, 1.0); }`

export function createChristmasTree({ renderer, name = 'Sara', quality = 1 }: {
  renderer: THREE.WebGLRenderer
  name?: string
  quality?: number
}): TreeHandle {
  const R = rng(5), group = new THREE.Group()
  const junk: Array<{ dispose(): void }> = []
  const keep = <T extends { dispose(): void }>(x: T): T => { junk.push(x); return x }
  const needles = { p: [] as number[], d: [] as number[], c: [] as number[], b: [] as number[] }
  const tips: Array<{ p: THREE.Vector3; h: number; a: number }> = []
  const c = new THREE.Color()
  const twigs: Array<[THREE.Vector3, THREE.Vector3, THREE.Vector3, number]> = []
  const DARK = new THREE.Color('#0a2413'), MID = new THREE.Color('#1f5a2c')
  const TIP = new THREE.Color('#5c9a4a'), SNOW = new THREE.Color('#dfeaf5')
  const step = 0.021 / quality
  const up = V(0, 1, 0), t1v = V(0, 0, 0), t2v = V(0, 0, 0), dirv = V(0, 0, 0), pv = V(0, 0, 0)

  const needleRow = (from: THREE.Vector3, to: THREE.Vector3, h: number, t0: number, tEnd: number, snowy: number): void => {
    dirv.copy(to).sub(from); const len = dirv.length(); if (len < 0.01) return; dirv.divideScalar(len)
    t1v.crossVectors(dirv, up).normalize(); t2v.crossVectors(t1v, dirv)
    const n = Math.max(2, Math.round(len / step))
    for (let i = 0; i <= n; i++) for (let k = 0; k < 3; k++) {
      const f = i / n, a = R() * TAU, out = mix(t0, tEnd, f)
      const L = (0.05 + 0.022 * R()) * mix(1, 0.72, h) * (f > 0.93 ? 0.8 : 1)
      pv.copy(from).addScaledVector(dirv, f * len)
      const nx = Math.cos(a), ny = Math.sin(a) * 0.75 + 0.12
      needles.p.push(pv.x, pv.y, pv.z)
      needles.d.push(
        (t1v.x * nx + t2v.x * ny + dirv.x * 0.95) * L * 0.72,
        (t1v.y * nx + t2v.y * ny + dirv.y * 0.95) * L * 0.72,
        (t1v.z * nx + t2v.z * ny + dirv.z * 0.95) * L * 0.72,
      )
      c.copy(DARK).lerp(MID, smooth(0.25, 0.85, out)).lerp(TIP, smooth(0.8, 1, out) * 0.55 * f).multiplyScalar(0.8 + 0.4 * R())
      if (ny > 0.35 && R() < snowy * smooth(0.45, 0.95, out)) c.lerp(SNOW, 0.75 + 0.2 * R())
      needles.c.push(c.r, c.g, c.b); needles.b.push(clamp01(h * 0.78 + out * 0.16))
    }
  }

  const levels = 31
  for (let l = 0; l < levels; l++) {
    const h = Math.pow(l / (levels - 1), 0.93), count = Math.round(mix(13, 5, h)), spin = l * 2.4
    for (let b = 0; b < count; b++) {
      const a = spin + (b + (R() - 0.5) * 0.5) / count * TAU
      const L = reachAt(h) * (0.84 + 0.24 * R()), y0 = BASE + h * H + (R() - 0.5) * 0.06
      const rise = mix(0.1, 0.75, h * h), droop = mix(0.42, 0.18, h) * (0.8 + 0.4 * R()), ca = Math.cos(a), sa = Math.sin(a)
      const at = (t: number): THREE.Vector3 => V(ca * L * t, y0 + L * (rise * t - droop * t * t + 0.14 * Math.pow(t, 4)), sa * L * t)
      const snowy = 0.16 + 0.3 * R(), seg = 6
      for (let i = 0; i < seg; i++) needleRow(at(i / seg), at((i + 1) / seg), h, i / seg, (i + 1) / seg, snowy)
      twigs.push([at(0), at(0.5), at(1), 0.011 * (1 - h) + 0.004])
      const nB = Math.max(2, Math.round(L / 0.075))
      for (let i = 1; i <= nB; i++) for (const sv of [-1, 1]) {
        const t = 0.12 + 0.82 * (i - 0.5 + R() * 0.3) / nB, from = at(t)
        const ls = (0.4 * L * Math.pow(1 - t, 0.8) + 0.055) * (0.8 + 0.4 * R()), sp = 0.85 + 0.2 * R()
        const f = V(ca * Math.cos(sp) - sv * sa * Math.sin(sp), -0.16 - 0.16 * R(), sa * Math.cos(sp) + sv * ca * Math.sin(sp))
        const to = from.clone().addScaledVector(f, ls)
        needleRow(from, to, h, t, Math.min(1, t + 0.3), snowy)
        if (t > 0.45 && R() < 0.5) tips.push({ p: to, h, a: Math.atan2(to.z, to.x) })
      }
      tips.push({ p: at(1), h, a })
    }
  }

  // Lights
  const palette = ['#ffd9a0', '#ffd9a0', '#ffcf86', '#ff3b3b', '#38d26b', '#4aa3ff', '#ffb52e', '#ff5fa8'].map((x) => new THREE.Color(x))
  const lights: Array<{ p: THREE.Vector3; h: number; c: THREE.Color }> = []
  const far = (list: typeof lights, q: THREE.Vector3, d: number): boolean => list.every((o) => o.p.distanceToSquared(q) > d * d)
  for (let i = 0; i < 9000 && lights.length < 330; i++) {
    const t = tips[Math.floor(R() * tips.length)]!
    if (far(lights, t.p, 0.125)) lights.push({ p: t.p.clone().add(V(0, 0.012, 0)), h: t.h, c: palette[Math.floor(R() * palette.length)]! })
  }

  // Needle glow from nearby bulbs
  const nCount = needles.b.length, glow = new Float32Array(nCount * 3)
  const G = 0.16
  const key = (x: number, y: number, z: number): string => `${Math.floor(x / G)},${Math.floor(y / G)},${Math.floor(z / G)}`
  const grid = new Map<string, typeof lights>()
  lights.forEach((l) => {
    for (let x = -1; x <= 1; x++) for (let y = -1; y <= 1; y++) for (let z = -1; z <= 1; z++) {
      const k = key(l.p.x + x * G, l.p.y + y * G, l.p.z + z * G)
      const existing = grid.get(k); if (existing) existing.push(l); else grid.set(k, [l])
    }
  })
  for (let i = 0; i < nCount; i++) {
    const x = needles.p[i * 3]!, y = needles.p[i * 3 + 1]!, z = needles.p[i * 3 + 2]!
    for (const l of grid.get(key(x, y, z)) ?? []) {
      const e = 0.5 * Math.exp(-((x - l.p.x) ** 2 + (y - l.p.y) ** 2 + (z - l.p.z) ** 2) / 0.0042)
      glow[i * 3] += l.c.r * e; glow[i * 3 + 1] += l.c.g * e; glow[i * 3 + 2] += l.c.b * e
    }
  }

  const uniforms = {
    uGrow: { value: 1 }, uLights: { value: 1 }, uTime: { value: 0 },
    uWidth: { value: 0.0032 / Math.sqrt(quality) }, uScale: { value: 1000 },
  }
  const ng = keep(new THREE.InstancedBufferGeometry()); ng.instanceCount = nCount
  ng.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, 0, 1, 0], 3))
  const inst = (n: string, a: Float32Array | number[]): void =>
    void ng.setAttribute(n, new THREE.InstancedBufferAttribute(a instanceof Float32Array ? a : new Float32Array(a), n === 'aB' ? 1 : 3))
  inst('aP', needles.p); inst('aD', needles.d); inst('aC', needles.c); inst('aB', needles.b); inst('aG', glow)
  const foliage = new THREE.Mesh(ng, keep(new THREE.ShaderMaterial({
    vertexShader: NEEDLE_VS, fragmentShader: NEEDLE_FS, uniforms, side: THREE.DoubleSide,
  }))); foliage.frustumCulled = false; group.add(foliage)

  // Trunk, twigs, dark core
  const bark = keep(new THREE.MeshStandardMaterial({ color: '#4a3020', roughness: 1 }))
  const trunk = new THREE.Mesh(keep(new THREE.CylinderGeometry(0.02, 0.1, H + BASE, 14)), bark)
  trunk.position.y = (H + BASE) / 2; group.add(trunk)
  const core = new THREE.Mesh(keep(new THREE.ConeGeometry(0.62, H * 0.93, 20)), keep(new THREE.MeshBasicMaterial({ color: '#030a05' })))
  core.position.y = BASE + H * 0.5; group.add(core)
  const wood = new THREE.InstancedMesh(keep(new THREE.CylinderGeometry(0.6, 1, 1, 5)), bark, twigs.length * 2)
  const m4 = new THREE.Matrix4(), q4 = new THREE.Quaternion(); let wi = 0
  twigs.forEach(([a2, b2, _d, r]) => {
    [[a2, b2], [b2, _d]].forEach(([s2, e2], ii) => {
      const v2 = e2.clone().sub(s2); const len2 = v2.length()
      q4.setFromUnitVectors(up, v2.divideScalar(len2))
      wood.setMatrixAt(wi++, m4.compose(s2.clone().add(e2).multiplyScalar(0.5), q4, V(r * (ii ? 0.6 : 1), len2, r * (ii ? 0.6 : 1))))
    })
  }); group.add(wood)

  // Environment for reflective materials
  const pm = new THREE.PMREMGenerator(renderer)
  const room = new RoomEnvironment()
  const env = keep(pm.fromScene(room, 0.03)).texture
  pm.dispose(); room.dispose()
  const shiny = (color: string | number, rough = 0.16, metal = 0.85): THREE.MeshPhysicalMaterial =>
    keep(new THREE.MeshPhysicalMaterial({ color, roughness: rough, metalness: metal, clearcoat: 1, clearcoatRoughness: 0.08, envMap: env, envMapIntensity: 0.75 }))
  const pops: Array<{ g: THREE.Group; b: number }> = []
  const ball = keep(new THREE.SphereGeometry(1, 40, 28)), cap = keep(new THREE.CylinderGeometry(0.2, 0.24, 0.26, 14))
  const gold = shiny('#f2b83c', 0.22, 1)
  const mats = [shiny('#b3122a'), shiny('#d8a22e', 0.2), shiny('#9aa6b2', 0.14), shiny('#8c0f3a', 0.3), shiny('#0f6b57', 0.18), shiny('#b99f7c', 0.3, 0.75)]
  const hang = (pos: THREE.Vector3, r2: number, mat: THREE.MeshPhysicalMaterial, h: number): THREE.Mesh => {
    const g2 = new THREE.Group(), s2 = new THREE.Mesh(ball, mat), k2 = new THREE.Mesh(cap, gold)
    s2.scale.setScalar(r2); k2.scale.setScalar(r2); k2.position.y = r2 * 1.08; g2.add(s2, k2)
    g2.position.copy(pos); g2.position.y -= r2 * 1.1; group.add(g2); pops.push({ g: g2, b: 0.3 + h * 0.62 }); return s2
  }
  const balls: Array<{ p: THREE.Vector3 }> = []
  const big = tips.filter((t) => t.h > 0.26 && t.h < 0.36 && Math.abs(t.a - Math.PI / 2) < 0.22).sort((x2, y2) => y2.p.z - x2.p.z)[0]
  if (big) balls.push({ p: big.p })
  for (let i = 0; i < 6000 && balls.length < 74; i++) {
    const t = tips[Math.floor(R() * tips.length)]!
    if (t.h < 0.9 && t.h > 0.05 && far(balls as typeof lights, t.p, balls.length < 30 ? 0.36 : 0.25) && (!big || t.p.distanceTo(big.p) > 0.42))
      { balls.push({ p: t.p }); hang(t.p.clone().multiply(V(1.03, 1, 1.03)), mix(0.082, 0.042, t.h) * (0.8 + 0.4 * R()), mats[Math.floor(R() * mats.length)]!, t.h) }
  }
  if (big) {
    const cv = document.createElement('canvas'); cv.width = 1024; cv.height = 512
    const gx = cv.getContext('2d')!
    gx.fillStyle = '#a30f28'; gx.fillRect(0, 0, 1024, 512)
    gx.fillStyle = '#ffd98a'; gx.fillRect(0, 158, 1024, 7); gx.fillRect(0, 347, 1024, 7)
    gx.textAlign = 'center'; gx.textBaseline = 'middle'
    let npx = 130; gx.font = `600 ${npx}px Fraunces, Georgia, serif`
    const nw = gx.measureText(name).width
    if (nw > 330) gx.font = `600 ${npx * 330 / nw}px Fraunces, Georgia, serif`
    gx.fillText(name, 256, 258); gx.fillText(name, 768, 258)
    const tex = keep(new THREE.CanvasTexture(cv)); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8
    const nmat = shiny('#ffffff', 0.3, 0.2); nmat.map = tex; nmat.envMapIntensity = 0.4
    hang(big.p.clone().add(V(0, 0.02, 0.1)), 0.155, nmat, big.h).rotation.y = -Math.PI
  }

  // Bead garland
  const beads: Array<{ p: THREE.Vector3; h: number }> = []
  const nb = 620
  for (let i = 0; i < nb; i++) {
    const f = i / nb, h = 0.03 + 0.9 * f, a = f * 7.5 * TAU, sag = Math.abs(Math.sin(a * 3.5))
    const r2 = reachAt(h) * (0.9 + 0.06 * sag)
    beads.push({ p: V(Math.cos(a) * r2, BASE + h * H + reachAt(h) * -0.22 - 0.05 * (1 - sag) + 0.05, Math.sin(a) * r2), h })
  }
  const garland = new THREE.InstancedMesh(keep(new THREE.SphereGeometry(0.0135, 10, 8)), gold, nb)
  beads.forEach((bead, i) => garland.setMatrixAt(i, m4.makeTranslation(bead.p.x, bead.p.y, bead.p.z)))
  garland.frustumCulled = false; group.add(garland)

  // Light bulb points
  const lbg = keep(new THREE.BufferGeometry())
  lbg.setAttribute('position', new THREE.Float32BufferAttribute(lights.flatMap((l) => [l.p.x, l.p.y, l.p.z]), 3))
  lbg.setAttribute('aC', new THREE.Float32BufferAttribute(lights.flatMap((l) => [l.c.r, l.c.g, l.c.b]), 3))
  lbg.setAttribute('aB', new THREE.Float32BufferAttribute(lights.map((l) => l.h * 0.95), 1))
  lbg.setAttribute('aS', new THREE.Float32BufferAttribute(lights.map(() => R()), 1))
  const bulbs = new THREE.Points(lbg, keep(new THREE.ShaderMaterial({
    vertexShader: LIGHT_VS, fragmentShader: LIGHT_FS, uniforms,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  }))); bulbs.renderOrder = 3; bulbs.frustumCulled = false; group.add(bulbs)

  // Star on top
  const shape = new THREE.Shape()
  for (let i = 0; i < 10; i++) {
    const a2 = i / 10 * TAU + Math.PI / 2, r2 = i % 2 ? 0.075 : 0.18
    if (i === 0) shape.moveTo(Math.cos(a2) * r2, Math.sin(a2) * r2)
    else shape.lineTo(Math.cos(a2) * r2, Math.sin(a2) * r2)
  }
  const starMat = keep(new THREE.MeshPhysicalMaterial({ color: '#ffcf5a', emissive: '#ff9d1e', emissiveIntensity: 0.6, metalness: 0.9, roughness: 0.25, envMap: env }))
  const sgeo = keep(new THREE.ExtrudeGeometry(shape, { depth: 0.03, bevelEnabled: true, bevelThickness: 0.035, bevelSize: 0.02, bevelSegments: 2 }))
  sgeo.center()
  const star = new THREE.Mesh(sgeo, starMat); star.position.y = BASE + H + 0.2
  const hc = document.createElement('canvas'); hc.width = hc.height = 256
  const hg = hc.getContext('2d')!
  const gr = hg.createRadialGradient(128, 128, 0, 128, 128, 128)
  for (let i = 0; i <= 10; i++) { const r2 = i / 10; gr.addColorStop(r2, `rgba(255,190,95,${(0.42 * Math.pow(1 - r2, 3)).toFixed(4)})`) }
  hg.fillStyle = gr; hg.fillRect(0, 0, 256, 256)
  const halo = new THREE.Sprite(keep(new THREE.SpriteMaterial({ map: keep(new THREE.CanvasTexture(hc)), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true })))
  halo.position.copy(star.position); group.add(star, halo)

  // Snow ground
  const sc = document.createElement('canvas'); sc.width = sc.height = 512
  const sx = sc.getContext('2d')!
  const gr2 = sx.createRadialGradient(256, 256, 0, 256, 256, 256)
  gr2.addColorStop(0, '#5a5f78'); gr2.addColorStop(0.2, '#8f98b8'); gr2.addColorStop(0.45, '#b9c4e2')
  gr2.addColorStop(0.75, 'rgba(120,135,185,.55)'); gr2.addColorStop(1, 'rgba(60,70,120,0)')
  sx.fillStyle = gr2; sx.fillRect(0, 0, 512, 512)
  const st = keep(new THREE.CanvasTexture(sc)); st.colorSpace = THREE.SRGBColorSpace
  const snow = new THREE.Mesh(keep(new THREE.CircleGeometry(3.2, 64)), keep(new THREE.MeshStandardMaterial({ map: st, transparent: true, roughness: 1 })))
  snow.rotation.x = -Math.PI / 2; group.add(snow)

  // Gift boxes
  const box = keep(new THREE.BoxGeometry(1, 1, 1))
  const wrap = (x: string | number): THREE.MeshPhysicalMaterial => keep(new THREE.MeshPhysicalMaterial({ color: x, roughness: 0.42, metalness: 0.15, sheen: 1, envMap: env, envMapIntensity: 0.6 }));
  ([[-0.78, 0.62, 0.42, 0.3, 0.36, '#a5142c', '#f2c35a', 0.3], [-0.3, 0.98, 0.3, 0.2, 0.3, '#12604a', '#f7ead2', -0.25], [0.34, 0.92, 0.36, 0.34, 0.32, '#e8dcc6', '#b3122a', 0.2], [0.84, 0.6, 0.44, 0.24, 0.34, '#1d2f6f', '#f2c35a', -0.4], [0.02, 1.26, 0.2, 0.15, 0.2, '#c78f2a', '#a5142c', 0.6]] as [number, number, number, number, number, string, string, number][]).forEach(([gx, gz, w, hg2, d, ac, rc, ry], ii) => {
    const gg = new THREE.Group(), rib = wrap(rc)
    const add = (sx2: number, sy: number, sz: number, mt: THREE.MeshPhysicalMaterial, y = hg2 / 2): void => { const o = new THREE.Mesh(box, mt); o.scale.set(sx2, sy, sz); o.position.y = y; gg.add(o) }
    add(w, hg2, d, wrap(ac)); add(w * 1.012, hg2 * 1.012, 0.045, rib); add(0.045, hg2 * 1.012, d * 1.012, rib)
    for (const sv of [-1, 1]) { const o = new THREE.Mesh(keep(new THREE.TorusGeometry(0.052, 0.014, 8, 20)), rib); o.scale.set(1.25, 0.8, 1.6); o.position.set(sv * 0.06, hg2 + 0.035, 0); o.rotation.z = sv * 0.45; gg.add(o) }
    gg.position.set(gx, 0, gz); gg.rotation.y = ry; group.add(gg); pops.push({ g: gg, b: 0.05 + ii * 0.05 })
  })

  // Lighting
  const sun = new THREE.DirectionalLight('#fff0da', 1.7); sun.position.set(-3, 5, 4)
  const sky = new THREE.HemisphereLight('#8fa8ff', '#2a1a20', 0.9)
  const warm = new THREE.PointLight('#ffb35c', 1.8, 6); warm.position.set(0, 1.2, 1.9)
  group.add(sun, sky, warm)

  const api: TreeHandle = {
    group, needleCount: nCount, height: BASE + H + 0.4,
    setGrow(k: number) {
      uniforms.uGrow.value = k
      core.scale.setScalar(Math.max(0.001, smooth(0.25, 0.95, k)))
      trunk.scale.y = Math.max(0.001, 0.12 * smooth(0, 0.1, k) + 0.88 * clamp01((k - 0.08) / 0.92))
      snow.material.opacity = smooth(0, 0.3, k)
      trunk.position.y = trunk.scale.y * (H + BASE) / 2
      wood.visible = k > 0.85
      pops.forEach((o) => { const f = clamp01((k - o.b) / 0.08); o.g.scale.setScalar(Math.max(0.001, f < 1 ? f * (1 + 0.6 * Math.sin(f * Math.PI)) : 1)) })
      garland.count = Math.floor(nb * smooth(0.35, 1, k))
      star.scale.setScalar(Math.max(0.001, smooth(0.93, 1, k)))
    },
    setLights(k: number) {
      uniforms.uLights.value = k
      warm.intensity = 1.8 * k
      halo.scale.setScalar(0.001 + 1.5 * smooth(0.9, 1, k))
      starMat.emissiveIntensity = 0.15 + 0.6 * smooth(0.9, 1, k)
    },
    setViewport(heightPx: number, fov: number) {
      uniforms.uScale.value = heightPx / (2 * Math.tan(fov * Math.PI / 360))
    },
    update(t: number) {
      uniforms.uTime.value = t
      star.rotation.y = Math.sin(t * 0.5) * 0.35
    },
    dispose() {
      junk.forEach((x) => x.dispose())
      wood.dispose(); garland.dispose()
    },
  }
  api.setGrow(1); api.setLights(1); return api
}
