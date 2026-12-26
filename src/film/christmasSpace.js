// The login background: a bright solar system with small Christmas details.
// Planets are placed by SCREEN position, so the view is composed correctly on every screen size.
import * as THREE from 'three';

const TAU = Math.PI * 2, FOV_T = Math.tan(16 * Math.PI / 180), V = (x, y, z) => new THREE.Vector3(x, y, z);
const NOISE = `float hh(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float ns(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hh(i), hh(i + vec2(1, 0)), f.x), mix(hh(i + vec2(0, 1)), hh(i + vec2(1, 1)), f.x), f.y); }
  float fbm(vec2 p){ float a = 0.5, s = 0.0; for (int i = 0; i < 5; i++) { s += a * ns(p); p = p * 2.03 + 11.3; a *= 0.5; } return s; }`;

// Used only when an image is missing: a painted planet, never a black ball
function painted(kind) {
  const w = 512, h = 256, c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'), im = g.createImageData(w, h), d = im.data;
  const P = { mars: [[120, 48, 26], [214, 122, 72]], jupiter: [[150, 98, 66], [240, 220, 190]], saturn: [[176, 142, 92], [240, 220, 170]], venus: [[190, 120, 50], [250, 220, 150]], mercury: [[80, 74, 70], [170, 160, 150]], uranus: [[130, 200, 210], [180, 235, 238]], neptune: [[38, 70, 190], [110, 150, 250]] }[kind] || [[70, 80, 110], [190, 200, 220]];
  const n = (x, y, f) => { const X = x / w * f, q = (i, j) => { const v = Math.sin(((i % f) + f) % f * 127.1 + j * 311.7 + kind.length * 17) * 43758.5453; return v - Math.floor(v); }, i = Math.floor(X), Y = y / w * f, j = Math.floor(Y), s = (t) => t * t * (3 - 2 * t), u = s(X - i), v = s(Y - j); return (q(i, j) * (1 - u) + q(i + 1, j) * u) * (1 - v) + (q(i, j + 1) * (1 - u) + q(i + 1, j + 1) * u) * v; };
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const t = 0.5 * n(x, y, 8) + 0.28 * n(x, y, 16) + 0.15 * n(x, y, 32) + 0.07 * n(x, y, 64), band = /jup|sat|ven|ura|nep/.test(kind); const k = Math.min(1, Math.max(0, band ? 0.5 + 0.42 * Math.sin(y * 0.16 + t * 3.2) * (0.6 + 0.4 * Math.sin(y * 0.05)) + (t - 0.5) * 0.5 : (t - 0.28) * 2.1)), i = (y * w + x) * 4; for (let m = 0; m < 3; m++) d[i + m] = P[0][m] + (P[1][m] - P[0][m]) * k; d[i + 3] = 255; }
  g.putImageData(im, 0, 0); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = THREE.RepeatWrapping; return t;
}
function glowTexture(stops) { const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d'), r = g.createRadialGradient(128, 128, 0, 128, 128, 128); for (let i = 0; i <= 12; i++) { const k = i / 12; r.addColorStop(k, `rgba(${stops},${Math.pow(1 - k, 2.6).toFixed(4)})`); } g.fillStyle = r; g.fillRect(0, 0, 256, 256); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; }

function sleighTexture() { // a small golden silhouette: four reindeer, the sleigh and Santa
  const c = document.createElement('canvas'); c.width = 1024; c.height = 256; const g = c.getContext('2d'); g.strokeStyle = g.fillStyle = '#ffdf9c'; g.lineCap = g.lineJoin = 'round';
  const line = (w, ...p) => { g.lineWidth = w; g.beginPath(); g.moveTo(p[0], p[1]); for (let i = 2; i < p.length; i += 2) g.lineTo(p[i], p[i + 1]); g.stroke(); };
  const curve = (w, x0, y0, a, b, c2, d, x, y) => { g.lineWidth = w; g.beginPath(); g.moveTo(x0, y0); g.bezierCurveTo(a, b, c2, d, x, y); g.stroke(); };
  const deer = (x, y, k) => { g.save(); g.translate(x, y); g.beginPath(); g.ellipse(0, 0, 38, 17, -0.08, 0, TAU); g.fill(); curve(15, 28, -6, 40, -16, 44, -28, 50, -42); g.beginPath(); g.ellipse(60, -48, 16, 8.5, 0.35, 0, TAU); g.fill(); line(4, 48, -52, 40, -60);
    curve(4.5, 50, -54, 46, -70, 34, -76, 32, -92); line(3.6, 42, -72, 50, -88); line(3.6, 36, -80, 24, -86); curve(4, 55, -55, 58, -72, 52, -80, 58, -96); line(3.4, 56, -76, 68, -86);
    line(7, 26, 8, 48 + k, 22, 66 + k, 14); line(7, 20, 10, 38 - k, 32, 54 - k, 38); line(7, -28, 8, -46 - k, 24, -66 - k, 22); line(7, -22, 10, -34 + k, 34, -54 + k, 44); line(5, -37, -6, -46, -14); g.restore(); };
  deer(900, 104, 4); deer(752, 116, -4); deer(604, 128, 4); deer(456, 140, -4); line(3, 940, 88, 300, 150); line(3, 880, 112, 300, 168);
  g.beginPath(); g.moveTo(96, 96); g.bezierCurveTo(70, 104, 84, 176, 130, 186); g.lineTo(282, 186); g.bezierCurveTo(318, 180, 324, 140, 300, 122); g.bezierCurveTo(296, 150, 262, 156, 236, 146); g.bezierCurveTo(190, 146, 160, 140, 128, 96); g.closePath(); g.fill();
  curve(7, 78, 214, 180, 222, 260, 222, 318, 212); curve(7, 318, 212, 344, 206, 346, 178, 326, 176); line(6, 140, 186, 134, 216); line(6, 262, 186, 268, 216);
  g.beginPath(); g.ellipse(206, 112, 32, 38, 0, 0, TAU); g.fill(); g.beginPath(); g.arc(212, 66, 18, 0, TAU); g.fill(); g.beginPath(); g.moveTo(192, 58); g.quadraticCurveTo(200, 28, 168, 30); g.quadraticCurveTo(212, 14, 232, 56); g.closePath(); g.fill(); g.beginPath(); g.arc(166, 32, 7, 0, TAU); g.fill(); curve(12, 226, 100, 250, 104, 262, 112, 280, 118);
  g.beginPath(); g.ellipse(132, 92, 34, 32, -0.3, 0, TAU); g.fill();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}

const BULB_VS = `attribute vec3 aC; attribute float aS; uniform float uT, uPx, uSize; varying vec3 vC; varying float vK;
  void main(){ vec4 mv = modelViewMatrix * vec4(position, 1.0); vC = aC; vK = 0.62 + 0.38 * sin(uT * (1.2 + aS) + aS * 40.0); gl_PointSize = max(3.0, uPx * uSize / -mv.z); gl_Position = projectionMatrix * mv; }`;
const BULB_FS = `varying vec3 vC; varying float vK; void main(){ float r = length(gl_PointCoord - 0.5) * 2.0; if (r > 1.0) discard; float halo = pow(max(0.0, 1.0 - r), 2.4), core = smoothstep(0.24, 0.1, r);
  gl_FragColor = vec4((vC * halo + mix(vC, vec3(1.0), 0.6) * core * 1.7) * vK, 1.0); }`;

export function createChristmasSpace({ textures = '/textures/', phone = false } = {}) {
  const scene = new THREE.Scene(), junk = [], keep = (x) => (junk.push(x), x), T = { value: 0 }, PX = { value: 800 }, loader = new THREE.TextureLoader();
  const sunDir = V(0.78, 0.22, 0.6).normalize(), planets = {}, R = (() => { let s = 9; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); })();
  const src = (n) => typeof textures === 'string' ? textures + n : textures[n];
  const load = (name, set, srgb = true) => { const u = src(name); if (u) loader.load(u, (t) => { if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; t.wrapS = THREE.RepeatWrapping; set(keep(t)); }, undefined, () => {}); };
  const ball = keep(new THREE.SphereGeometry(1, phone ? 64 : 96, phone ? 48 : 64)), halo = keep(glowTexture('255,255,255'));

  // Sky: Milky Way, three star layers and colored nebula clouds
  const skyMat = keep(new THREE.MeshBasicMaterial({ color: '#05070f', side: THREE.BackSide, depthWrite: false, toneMapped: false })), sky = new THREE.Mesh(ball, skyMat); sky.scale.setScalar(900); sky.rotation.set(0.5, 1.1, 0.4); sky.renderOrder = -20; scene.add(sky);
  load('2k_stars_milky_way.jpg', (t) => { skyMat.map = t; skyMat.color.setRGB(1.5, 1.6, 2.5); skyMat.needsUpdate = true; });
  const starLayers = [[phone ? 900 : 1700, 1.3, 520], [phone ? 260 : 520, 2.3, 420], [phone ? 40 : 80, 4.2, 330]].map(([n, size, rad]) => {
    const p = [], c = [], s = []; for (let i = 0; i < n; i++) { const a = R() * TAU, y = R() * 2 - 1, q = Math.sqrt(1 - y * y); p.push(Math.cos(a) * q * rad, y * rad, Math.sin(a) * q * rad); const k = R(); c.push(...(k < 0.2 ? [1, 0.82, 0.6] : k < 0.45 ? [0.66, 0.8, 1] : [1, 1, 1])); s.push(R()); }
    const g = keep(new THREE.BufferGeometry()); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('aC', new THREE.Float32BufferAttribute(c, 3)); g.setAttribute('aS', new THREE.Float32BufferAttribute(s, 1));
    const m = new THREE.Points(g, keep(new THREE.ShaderMaterial({ vertexShader: BULB_VS, fragmentShader: BULB_FS, uniforms: { uT: T, uPx: PX, uSize: { value: size } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }))); m.renderOrder = -15; m.frustumCulled = false; scene.add(m); return m;
  });
  const nebula = new THREE.Mesh(ball, keep(new THREE.ShaderMaterial({ side: THREE.BackSide, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uT: T },
    vertexShader: 'varying vec3 p; void main(){ p = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `varying vec3 p; uniform float uT; ${NOISE} void main(){ vec3 w = abs(normalize(p)); w = w * w * w; w /= w.x + w.y + w.z; float s1 = uT * 0.004, s2 = 7.0 - uT * 0.003; float a = fbm(p.zy * 2.9 + s1) * w.x + fbm(p.xz * 2.9 + 3.1 + s1) * w.y + fbm(p.xy * 2.9 + 5.7 + s1) * w.z, b = fbm(p.zy * 4.2 + s2) * w.x + fbm(p.xz * 4.2 + s2) * w.y + fbm(p.xy * 4.2 + 1.9 + s2) * w.z; float d = (0.16 + smoothstep(0.36, 0.78, a)) * smoothstep(1.15, 0.2, abs(p.y)); vec3 c = mix(vec3(0.16, 0.10, 0.42), vec3(0.50, 0.12, 0.34), smoothstep(0.35, 0.7, b)); c = mix(c, vec3(0.05, 0.28, 0.42), smoothstep(0.55, 0.8, 1.0 - b)); gl_FragColor = vec4(c * d * 0.62, 1.0); }` }))); nebula.scale.setScalar(800); nebula.renderOrder = -18; scene.add(nebula);

  // Light comes from the Sun side but slightly from the front, so every planet is bright and still has a shadow side
  const key = new THREE.DirectionalLight('#fff3df', 3.4); key.position.copy(sunDir); const fill = new THREE.HemisphereLight('#8ea6ff', '#3a2a50', 0.55); scene.add(key, fill);
  const add = (name, mesh, spin) => { planets[name] = { name, mesh, spin, radius: 1 }; scene.add(mesh); mesh.userData.planet = name; return mesh; };

  const sunMat = keep(new THREE.MeshBasicMaterial({ color: '#ffb347' })), sun = add('Sun', new THREE.Mesh(ball, sunMat), 0.03); load('2k_sun.jpg', (t) => { sunMat.map = t; sunMat.color.setRGB(2.1, 1.55, 1.05); sunMat.needsUpdate = true; });
  const corona = new THREE.Sprite(keep(new THREE.SpriteMaterial({ map: halo, color: '#ff9b3d', blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, opacity: 0.85 }))); scene.add(corona);

  // Earth: day, night lights, ocean shine, clouds and a blue atmosphere
  const eu = { day: { value: null }, night: { value: null }, has: { value: 0 }, hasN: { value: 0 }, wave: { value: 999 }, gold: { value: 0 }, sun: { value: sunDir } };
  const earth = add('Earth', new THREE.Mesh(ball, keep(new THREE.ShaderMaterial({ uniforms: eu,
    vertexShader: 'varying vec2 u; varying vec3 n, w; void main(){ u = uv; n = normalize(mat3(modelMatrix) * normal); vec4 q = modelMatrix * vec4(position, 1.0); w = q.xyz; gl_Position = projectionMatrix * viewMatrix * q; }',
    fragmentShader: `uniform sampler2D day, night; uniform float has, hasN, wave, gold; uniform vec3 sun; varying vec2 u; varying vec3 n, w; void main(){ vec3 N = normalize(n), E = normalize(cameraPosition - w); vec3 d = has > 0.5 ? texture2D(day, u).rgb : vec3(0.03, 0.12, 0.32);
      float l = dot(N, sun), k = smoothstep(-0.22, 0.55, l); float sea = smoothstep(0.0, 0.10, d.b - d.r); vec3 c = d * (0.08 + 1.12 * k); c += sea * pow(max(dot(reflect(-sun, N), E), 0.0), 9.0) * vec3(1.0, 0.86, 0.66) * 0.2;
      if (hasN > 0.5) c += texture2D(night, u).rgb * vec3(1.5, 1.15, 0.7) * (1.0 - smoothstep(-0.12, 0.2, l)) * 1.6; if (gold > 0.0) { float lon = (u.x - 0.5) * 360.0, past = smoothstep(wave - 3.0, wave + 9.0, lon), line = exp(-abs(lon - wave) * 0.22); vec3 lights = hasN > 0.5 ? texture2D(night, u).rgb : vec3(0.0); c = c * mix(1.0, 0.75, gold) + d * vec3(0.055, 0.072, 0.15) * gold; c += lights * vec3(1.9, 1.25, 0.55) * past * gold + vec3(1.0, 0.66, 0.26) * line * (0.16 + 1.3 * lights.r) * gold; }
      float f = pow(clamp(1.0 - dot(N, E), 0.0, 1.0), 3.0); c += vec3(0.25, 0.55, 1.0) * f * (0.25 + 0.9 * k); gl_FragColor = vec4(c, 1.0);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }` }))), 0.11);
  load('2k_earth_daymap.jpg', (t) => { eu.day.value = t; eu.has.value = 1; }); load('2k_earth_nightmap.jpg', (t) => { eu.night.value = t; eu.hasN.value = 1; });
  const cu = { map: { value: null }, has: { value: 0 }, sun: { value: sunDir }, uT: T }, clouds = new THREE.Mesh(ball, keep(new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: cu,
    vertexShader: 'varying vec2 u; varying vec3 n, p; void main(){ u = uv; p = position; n = normalize(mat3(modelMatrix) * normal); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `uniform sampler2D map; uniform float has, uT; uniform vec3 sun; varying vec2 u; varying vec3 n, p; ${NOISE} void main(){ float a; if (has > 0.5) a = texture2D(map, u).r; else { vec2 q = p.xy * 3.0 + p.z * vec2(2.1, 1.3); a = smoothstep(0.5, 0.82, fbm(q + fbm(q * 1.4 + uT * 0.01) * 1.4)); } float k = smoothstep(-0.2, 0.5, dot(normalize(n), sun)); gl_FragColor = vec4(vec3(1.0, 0.98, 0.96) * (0.06 + 1.15 * k), a * 0.82);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }` }))); load('2k_earth_clouds.jpg', (t) => { cu.map.value = t; cu.has.value = 1; }, false); scene.add(clouds);
  const air = new THREE.Mesh(ball, keep(new THREE.ShaderMaterial({ side: THREE.BackSide, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { sun: { value: sunDir } },
    vertexShader: 'varying vec3 n, w; void main(){ n = normalize(mat3(modelMatrix) * normal); vec4 q = modelMatrix * vec4(position, 1.0); w = q.xyz; gl_Position = projectionMatrix * viewMatrix * q; }',
    fragmentShader: 'uniform vec3 sun; varying vec3 n, w; void main(){ vec3 E = normalize(cameraPosition - w); float f = pow(clamp(-dot(normalize(n), E) * 2.2, 0.0, 1.0), 3.0); gl_FragColor = vec4(vec3(0.22, 0.52, 1.0) * f * (0.25 + 0.95 * smoothstep(-0.4, 0.6, dot(normalize(n), sun))), 1.0); }' }))); scene.add(air);

  // Moon with a Santa hat
  const std = (o) => keep(new THREE.MeshStandardMaterial({ roughness: 0.95, metalness: 0, ...o })), moonMat = std({ color: '#d9d9e2' }), moon = add('Moon', new THREE.Mesh(ball, moonMat), 0.05);
  load('2k_moon.jpg', (t) => { state.moonTexture = t; moonMat.map = moonMat.bumpMap = t; moonMat.bumpScale = 1.6; moonMat.color.set('#ffffff'); moonMat.needsUpdate = true; });
  const hat = new THREE.Group(), red = std({ color: '#d0142c', roughness: 0.75, emissive: '#5a0410', emissiveIntensity: 0.6 }), fur = std({ color: '#ffffff', emissive: '#8b8fa8', emissiveIntensity: 0.35 });
  { const path = new THREE.CatmullRomCurve3([V(0, 0.62, 0), V(0, 1.05, 0), V(0.1, 1.5, 0), V(0.46, 1.72, 0.05), V(0.88, 1.5, 0.1)]), g = keep(new THREE.TubeGeometry(path, 40, 1, 28, false)), q = g.attributes.position, pt = V(); for (let i = 0; i <= 40; i++) { path.getPointAt(i / 40, pt); const r = 0.8 * Math.pow(1 - i / 40, 0.8) + 0.05; for (let j = 0; j <= 28; j++) { const k = i * 29 + j; q.setXYZ(k, pt.x + (q.getX(k) - pt.x) * r, pt.y + (q.getY(k) - pt.y) * r, pt.z + (q.getZ(k) - pt.z) * r); } } g.computeVertexNormals();
    const band = new THREE.Mesh(keep(new THREE.TorusGeometry(0.76, 0.17, 16, 40)), fur); band.rotation.x = Math.PI / 2; band.position.y = 0.62; const pom = new THREE.Mesh(ball, fur); pom.scale.setScalar(0.2); pom.position.set(0.94, 1.42, 0.1); hat.add(new THREE.Mesh(g, red), band, pom); } scene.add(hat);

  const mk = (name, file, kind, spin, bump) => { const m = std({ map: keep(painted(kind)) }), mesh = add(name, new THREE.Mesh(ball, m), spin); load(file, (t) => { m.map = t; if (bump) { m.bumpMap = t; m.bumpScale = bump; } m.needsUpdate = true; }); return mesh; };
  mk('Mars', '2k_mars.jpg', 'mars', 0.12, 1.8); mk('Jupiter', '2k_jupiter.jpg', 'jupiter', 0.16); mk('Saturn', '2k_saturn.jpg', 'saturn', 0.14); mk('Venus', '2k_venus_surface.jpg', 'venus', 0.06); mk('Mercury', '2k_mercury.jpg', 'mercury', 0.05, 1.5); mk('Uranus', '2k_uranus.jpg', 'uranus', 0.1); mk('Neptune', '2k_neptune.jpg', 'neptune', 0.1);
  const dust = new THREE.Sprite(keep(new THREE.SpriteMaterial({ map: halo, color: '#ff7a45', blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, opacity: 0.22 }))); scene.add(dust);

  // Saturn's rings, dressed with warm string lights
  const rings = new THREE.Group(), rg = keep(new THREE.RingGeometry(1.35, 2.35, 128, 1)), ru = { map: { value: null }, has: { value: 0 } }; { const p = rg.attributes.position, u = rg.attributes.uv; for (let i = 0; i < p.count; i++) u.setXY(i, (Math.hypot(p.getX(i), p.getY(i)) - 1.35), 0.5); }
  rings.add(new THREE.Mesh(rg, keep(new THREE.ShaderMaterial({ side: THREE.DoubleSide, transparent: true, depthWrite: false, uniforms: ru, vertexShader: 'varying vec2 u; void main(){ u = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `uniform sampler2D map; uniform float has; varying vec2 u; void main(){ float b = 0.55 + 0.25 * sin(u.x * 60.0) + 0.2 * sin(u.x * 143.0); float gap = 1.0 - smoothstep(0.02, 0.0, abs(u.x - 0.62)); vec4 t = has > 0.5 ? texture2D(map, vec2(u.x, 0.5)) : vec4(vec3(0.95, 0.84, 0.64), b * gap); gl_FragColor = vec4(mix(vec3(0.95, 0.82, 0.62), t.rgb, 0.5) * 1.15, t.a * 0.85 * smoothstep(0.0, 0.05, u.x) * smoothstep(1.0, 0.94, u.x));
      #include <colorspace_fragment>
    }` })))); load('2k_saturn_ring_alpha.png', (t) => { ru.map.value = t; ru.has.value = 1; });
  const COL = ['#ffd28a', '#ff4d4d', '#ffd28a', '#4fe08a', '#ffd28a', '#5fb4ff', '#ff7ac0'].map((x) => new THREE.Color(x));
  const bulbs = (pts, size, cols = COL) => { const g = keep(new THREE.BufferGeometry()); g.setAttribute('position', new THREE.Float32BufferAttribute(pts.flatMap((p) => p.toArray()), 3)); g.setAttribute('aC', new THREE.Float32BufferAttribute(pts.flatMap((_, i) => cols[i % cols.length].toArray()), 3)); g.setAttribute('aS', new THREE.Float32BufferAttribute(pts.map(() => R()), 1)); const m = new THREE.Points(g, keep(new THREE.ShaderMaterial({ vertexShader: BULB_VS, fragmentShader: BULB_FS, uniforms: { uT: T, uPx: PX, uSize: { value: size } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }))); m.frustumCulled = false; return m; };
  const ringBulbs = bulbs(Array.from({ length: 46 }, (_, i) => V(Math.cos(i / 46 * TAU) * 2.42, Math.sin(i / 46 * TAU) * 2.42, 0)), 1, [COL[0]]); rings.add(ringBulbs); scene.add(rings);

  // A garland of colored lights in orbit around the Earth
  const garland = new THREE.Group(), at = (a) => { const r = 1.27 + 0.012 * Math.sin(a * 11); return V(Math.cos(a) * r, 0.05 * Math.sin(a * 11 + 1.2), Math.sin(a) * r); };
  const loop = new THREE.CatmullRomCurve3(Array.from({ length: 140 }, (_, i) => at(i / 140 * TAU)), true); garland.add(new THREE.Mesh(keep(new THREE.TubeGeometry(loop, 420, 0.0045, 6, true)), std({ color: '#1f7a45', emissive: '#0d3d22' }))); const gBulbs = bulbs(Array.from({ length: 70 }, (_, i) => at(i / 70 * TAU)), 1); garland.add(gBulbs); scene.add(garland);

  // Santa's sleigh passes in front of the Moon and leaves golden dust
  const sleigh = new THREE.Mesh(keep(new THREE.PlaneGeometry(4, 1)), keep(new THREE.MeshBasicMaterial({ map: keep(sleighTexture()), transparent: true, depthWrite: false, toneMapped: false }))); sleigh.renderOrder = 6; scene.add(sleigh);
  const DN = phone ? 260 : 520, du = { uT: T, uPx: PX, uPh: { value: 0 }, uM: { value: V(0, 0, 0) }, uR: { value: V(1, 0, 0) }, uU: { value: V(0, 1, 0) }, uS: { value: 1 } }, dg = keep(new THREE.BufferGeometry()); dg.setAttribute('position', new THREE.Float32BufferAttribute(Array.from({ length: DN * 3 }, () => R()), 3));
  const trail = new THREE.Points(dg, keep(new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: du,
    vertexShader: 'uniform float uT, uPx, uPh, uS; uniform vec3 uM, uR, uU; varying float k; void main(){ float lag = position.x * position.x * 0.3, ph = uPh - lag; float x = (ph - 0.5) * 17.0 - 1.7, y = 0.4 - 0.05 * x * x * 0.35 + (position.y - 0.5) * (0.2 + lag * 5.0) - lag * 1.2; vec3 p = uM + (uR * x + uU * y) * uS; vec4 mv = viewMatrix * vec4(p, 1.0); k = (1.0 - position.x) * smoothstep(0.0, 0.03, ph) * step(ph, 1.0) * (0.55 + 0.45 * sin(uT * 9.0 + position.z * 60.0)); gl_PointSize = uPx * uS * 0.13 * (0.5 + position.z) / -mv.z; gl_Position = projectionMatrix * mv; }',
    fragmentShader: 'varying float k; void main(){ float r = length(gl_PointCoord - 0.5) * 2.0; gl_FragColor = vec4(vec3(1.0, 0.76, 0.36) * pow(max(0.0, 1.0 - r), 1.8) * k * 1.5, 1.0); }' }))); trail.frustumCulled = false; trail.renderOrder = 5; scene.add(trail);

  // Golden comet
  const comet = new THREE.Mesh(keep(new THREE.PlaneGeometry(1, 1)), keep(new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, uniforms: { o: { value: 0 } }, vertexShader: 'varying vec2 u; void main(){ u = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: 'uniform float o; varying vec2 u; void main(){ float y = abs(u.y - 0.5) * 2.0, t = pow(max(u.x, 0.0), 2.2) * smoothstep(0.75 * u.x + 0.04, 0.0, y), h = smoothstep(0.35, 0.0, length((u - vec2(0.955, 0.5)) * vec2(9.0, 2.0))); gl_FragColor = vec4((vec3(1.0, 0.72, 0.36) * t * 0.9 + vec3(1.0, 0.95, 0.8) * h * 1.8) * o * step(u.x, 0.995), 1.0); }' }))); comet.frustumCulled = false; scene.add(comet);

  // Fine snow and star dust that streams past the camera, so movement is always visible
  const SN = phone ? 340 : 800, su = { uT: T, uPx: PX, uC: { value: V(0, 0, 0) }, uB: { value: 40 }, uV: { value: 0 } }, sg = keep(new THREE.BufferGeometry()); sg.setAttribute('position', new THREE.Float32BufferAttribute(Array.from({ length: SN * 3 }, () => R()), 3));
  const snow = new THREE.Points(sg, keep(new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: su,
    vertexShader: 'uniform float uT, uPx, uB, uV; uniform vec3 uC; varying float k; void main(){ vec3 d = vec3(0.012, -0.032, 0.05) * uT + vec3(0.0, 0.0, uV); vec3 p = fract(position + d - uC / uB) - 0.5; vec4 mv = viewMatrix * vec4(uC + p * uB, 1.0); float z = -mv.z; k = smoothstep(0.5, 3.0, z) * smoothstep(uB * 0.5, uB * 0.25, z) * (0.5 + 0.5 * position.x); gl_PointSize = clamp(uPx * 0.045 / z, 1.5, 9.0); gl_Position = projectionMatrix * mv; }',
    fragmentShader: 'varying float k; void main(){ float r = length(gl_PointCoord - 0.5) * 2.0; gl_FragColor = vec4(vec3(0.9, 0.95, 1.0), smoothstep(1.0, 0.1, r) * k * 0.85); }' }))); snow.frustumCulled = false; snow.renderOrder = 8; scene.add(snow);

  // "Midnight around the world": city lights turn gold and small fireworks rise when the New Year arrives
  const onGlobe = (lat, lon, r = 1) => { const p = (lon + 180) * Math.PI / 180, q = (90 - lat) * Math.PI / 180; return V(-Math.cos(p) * Math.sin(q) * r, Math.cos(q) * r, Math.sin(p) * Math.sin(q) * r); };
  const wu = { uT: { value: -1 }, uPx: PX }, world = new THREE.Group(); let cities = [];
  function setCities(list) { // [{ name, lat, lon, at, big }], at: second of the film
    world.children.forEach((o) => { if (o.isPoints) o.geometry.dispose(); o.material.dispose(); }); world.clear(); cities = list.map((c) => ({ ...c, dir: onGlobe(c.lat, c.lon) })); const P = [], D = [], M = [], K = [], per = phone ? 46 : 80, lag = phone ? 4 : 6, cols = ['#ffd36e', '#ffb14a', '#ff7d8f', '#fff0c2', '#8fe6d0'].map((x) => new THREE.Color(x));
    cities.forEach((c) => { const n = c.big ? 11 : 6, side = V(0, 1, 0).cross(c.dir).normalize(), north = c.dir.clone().cross(side); for (let s = 0; s < n; s++) { const a = R() * TAU, q = s ? 0.03 + R() * (c.big ? 0.1 : 0.065) : 0, t0 = c.at + s * (c.big ? 0.42 : 0.38), size = (c.big ? 0.15 : 0.1) * (0.75 + R() * 0.5), o = c.dir.clone().addScaledVector(side, Math.cos(a) * q).addScaledVector(north, Math.sin(a) * q).normalize().multiplyScalar(1.06 + R() * 0.05), col = cols[Math.floor(R() * cols.length)];
      for (let i = 0; i < per; i++) { const y = R() * 2 - 1, b = R() * TAU, k = Math.sqrt(1 - y * y), d = V(Math.cos(b) * k, y, Math.sin(b) * k).multiplyScalar(size * (0.75 + R() * 0.3)); for (let l = 0; l < lag; l++) { P.push(o.x, o.y, o.z); D.push(d.x, d.y, d.z, t0); M.push(l / lag, R(), c.dir.x); K.push(col.r, col.g, col.b); } } } });
    const g = new THREE.BufferGeometry(), at = (k, a, n) => g.setAttribute(k, new THREE.Float32BufferAttribute(a, n)); at('position', P, 3); at('aD', D, 4); at('aM', M, 3); at('aC', K, 3);
    const m = new THREE.Points(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: wu, vertexShader: `attribute vec4 aD; attribute vec3 aM, aC; uniform float uT, uPx; varying vec3 vC; varying float vK; void main(){ float t = uT - aD.w - aM.x * 0.2, n = clamp(t / 1.7, 0.0, 1.0); vec3 p = position + aD.xyz * (1.0 - exp(-max(t, 0.0) * 2.8)) - normalize(position) * 0.022 * t * t; vK = step(0.0, t) * smoothstep(0.0, 0.12, t) * pow(max(0.0, 1.0 - n), 1.3) * (1.0 - aM.x * 0.85); vC = mix(vec3(1.0, 0.86, 0.62), aC, smoothstep(0.0, 0.16, n)) * 0.95;
      vec4 mv = modelViewMatrix * vec4(p, 1.0); gl_PointSize = clamp(uPx * 0.075 / -mv.z, 1.6, 14.0); gl_Position = vK > 0.001 ? projectionMatrix * mv : vec4(2.0, 2.0, 2.0, 1.0); }`, fragmentShader: 'varying vec3 vC; varying float vK; void main(){ float r = length(gl_PointCoord - 0.5) * 2.0; gl_FragColor = vec4(vC * pow(max(0.0, 1.0 - r), 1.5) * vK, 1.0); }' })); m.frustumCulled = false; m.renderOrder = 7; world.add(m);
    for (const c of cities) { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: halo, color: '#ffc46a', blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, depthTest: true, opacity: 0 })); s.position.copy(c.dir).multiplyScalar(1.03); s.scale.setScalar(c.big ? 0.5 : 0.3); s.userData.city = c; world.add(s); }
  }
  const DAY = sunDir.clone(); planets.Earth.mesh.add(world); world.visible = false;

  const E = 4, state = { home: V(0, 0, 30), phoneLayout: false, scale: 1 }, tmp = V(), right = V(), up = V(), fwd = V();
  // sx, sy: position on the login screen (0..1). r: radius as a part of the shorter side. z: how far behind the Earth.
  const WIDE = { Earth: [0.69, 0.51, 0.3], Jupiter: [0.45, 0.17, 0.085, 2.2], Saturn: [0.905, 0.235, 0.062, 1.9], Mars: [0.47, 0.8, 0.07, 1.6], Sun: [1.0, 0.87, 0.2, 1.9], Venus: [0.61, 0.075, 0.025, 2.0], Neptune: [0.375, 0.5, 0.03, 3.2], Uranus: [0.8, 0.88, 0.03, 2.4], Mercury: [0.875, 0.71, 0.017, 1.8] };
  const TALL = { Earth: [0.5, 0.235, 0.25], Jupiter: [0.42, 0.055, 0.07, 1.6], Saturn: [0.86, 0.36, 0.055, 1.7], Mars: [0.17, 0.42, 0.055, 1.5], Sun: [-0.04, 0.27, 0.13, 1.7], Venus: [0.31, 0.1, 0.02, 1.8], Neptune: [0.93, 0.17, 0.028, 2.0], Uranus: [0.62, 0.43, 0.026, 2.9], Mercury: [0.57, 0.095, 0.016, 1.5] };
  function layout(w, h, dpr) {
    PX.value = h * dpr / (2 * FOV_T); const L = w / h > 0.95 ? WIDE : TALL, f = h / (2 * FOV_T), m = Math.min(w, h), [ex, ey, er] = L.Earth, dist = E * f / (er * m);
    state.home.set(0, dist * 0.1, dist).setLength(dist); state.shift = [ex - 0.5, ey - 0.5]; state.dist = dist; state.wide = L === WIDE;
    fwd.copy(state.home).negate().normalize(); right.crossVectors(fwd, V(0, 1, 0)).normalize(); up.crossVectors(right, fwd);
    for (const n in planets) { const p = planets[n]; if (n === 'Earth') { p.radius = E; p.mesh.position.set(0, 0, 0); } else if (n !== 'Moon') { const [sx, sy, r, z] = L[n], d = dist * z; p.radius = r * m / f * d; p.mesh.position.copy(state.home).addScaledVector(fwd, d).addScaledVector(right, (sx - ex) * w / f * d).addScaledVector(up, -(sy - ey) * h / f * d); } p.mesh.scale.setScalar(p.radius); }
    planets.Moon.radius = 1.05; planets.Moon.mesh.scale.setScalar(1.05); planets.Earth.mesh.rotation.z = -0.41; clouds.scale.setScalar(E * 1.012); air.scale.setScalar(E * 1.1); garland.scale.setScalar(E); gBulbs.material.uniforms.uSize.value = 0.5 * Math.sqrt(dist / 25);
    const S = planets.Saturn; rings.position.copy(S.mesh.position); rings.scale.setScalar(S.radius); rings.rotation.set(-1.18, 0.28, 0.1); ringBulbs.material.uniforms.uSize.value = S.radius * 0.55; corona.position.copy(planets.Sun.mesh.position); corona.scale.setScalar(planets.Sun.radius * 5.5); dust.position.copy(planets.Mars.mesh.position); dust.scale.setScalar(planets.Mars.radius * 3.1); su.uB.value = dist * 1.6;
  }
  layout(1366, 650, 1);
  return {
    scene, planets, state, earthRadius: E, layout, setCities, cities: () => cities,
    // Call right after update(): turns the Earth to its night side and lets the New Year pass over it
    night(t, wave, dir, camera) {
      const e = planets.Earth.mesh; e.rotation.set(0, 0, 0); clouds.rotation.set(0, 0.9 + t * 0.004, 0); world.visible = true; wu.uT.value = t; eu.wave.value = wave; eu.gold.value = 1; planets.Sun.mesh.visible = corona.visible = garland.visible = hat.visible = planets.Moon.mesh.visible = sleigh.visible = trail.visible = comet.visible = false;
      camera.matrixWorld.extractBasis(right, up, fwd); sunDir.copy(fwd).multiplyScalar(-0.82).addScaledVector(right, -0.5).addScaledVector(up, 0.34).normalize(); world.children.forEach((s) => { const c = s.userData.city; if (c) { const a = t - c.at; s.material.opacity = a < 0 ? 0 : Math.min(1, a * 4) * (0.16 + 0.42 * Math.exp(-a * 1.3)); } });
    }, setSpeed(v) { su.uV.value = v; },
    update(t, camera) {
      T.value = t; sunDir.copy(DAY); eu.gold.value = 0; world.visible = false; planets.Sun.mesh.visible = corona.visible = garland.visible = hat.visible = planets.Moon.mesh.visible = trail.visible = comet.visible = true; for (const n in planets) if (n !== 'Moon') planets[n].mesh.rotation.y = t * planets[n].spin + 2.2; clouds.rotation.set(0, t * 0.14 + 1, -0.41); garland.rotation.set(0.42, t * 0.16, -0.3); sky.rotation.y = 1.1 + t * 0.006; nebula.rotation.y = t * 0.008; starLayers.forEach((s, i) => { s.rotation.y = t * (0.004 + 0.003 * i); });
      const a = t * 0.2 + 2.35, M = planets.Moon.mesh, mr = E * 1.62; M.position.set(Math.cos(a) * mr, E * 0.62 + Math.sin(a) * 0.5, Math.sin(a) * mr); M.rotation.y = t * 0.05; hat.position.copy(M.position); hat.scale.setScalar(1.05); hat.rotation.set(0.12, 0.35, -0.3 + 0.05 * Math.sin(t));
      camera.matrixWorld.extractBasis(right, up, fwd); const ph = ((t + 6) % 20) / 11; let sc = (state.wide ? 0.95 : 1.1); tmp.copy(M.position).sub(camera.position); { const z = -tmp.dot(fwd), want = Math.max(1.5, Math.min(z - 1.9, camera.position.length() - E * 1.5)); sc *= want / z; tmp.multiplyScalar(want / z).add(camera.position); } du.uM.value.copy(tmp); du.uR.value.copy(right); du.uU.value.copy(up); du.uPh.value = ph; du.uS.value = sc;
      const x = (ph - 0.5) * 17; sleigh.visible = ph > 0 && ph < 1; sleigh.position.copy(tmp).addScaledVector(right, x * sc).addScaledVector(up, (0.4 - 0.05 * x * x * 0.35 + 0.05 * Math.sin(t * 6)) * sc); sleigh.quaternion.copy(camera.quaternion); sleigh.rotateZ(-x * 0.035); sleigh.scale.setScalar(0.92 * sc); sleigh.material.opacity = Math.min(1, ph * 8, (1 - ph) * 8);
      const c = ((t + 3) % 14) / 2.6; comet.material.uniforms.o.value = c < 1 ? Math.sin(c * Math.PI) : 0; if (c < 1) { const d = state.dist * 1.9, k = d * FOV_T; comet.position.copy(camera.position).addScaledVector(fwd, -d).addScaledVector(right, (0.9 - 1.5 * c) * k * camera.aspect).addScaledVector(up, (0.86 - 0.5 * c) * k); comet.quaternion.copy(camera.quaternion); comet.rotateZ(Math.PI + Math.atan2(0.5, 1.5 * camera.aspect)); comet.scale.set(k * 0.75, k * 0.07, 1); }
      su.uC.value.copy(camera.position);
    },
    dispose() { junk.forEach((x) => x.dispose()); world.traverse((o) => { if (o.isPoints) o.geometry.dispose(); o.material?.dispose?.(); }); },
  };
}
