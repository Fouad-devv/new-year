// The complete film in ONE canvas: login space -> flight -> days -> name -> bouquet -> tree -> midnight -> message -> back to login.
// Nothing is created or destroyed during the show, so there are no cuts, flashes or freezes.
//
// const film = createGiftFilm(container, { textures: '/textures/' });      // on page load: shows the login space
// film.setGuest({ name, days, lines: ['...'], christmas: true });          // when the guest is found (before play)
// film.play(() => audioCtx.currentTime - startTime, { onEnd });            // the song is the clock
// film.stop();   film.setExplore(true | false);   film.goHome();   film.dispose();
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { createLetterBouquet } from './letterBouquet.js';
import { createChristmasTree } from './christmasTree.js';
import { createChristmasSpace } from './christmasSpace.js';

const FOV = 32, TAN = Math.tan(FOV * Math.PI / 360), TAU = Math.PI * 2, V = (x, y, z) => new THREE.Vector3(x, y, z);
const cl = (x) => Math.min(1, Math.max(0, x)), mix = (a, b, t) => a + (b - a) * t, ease = (a, b, t) => { const x = cl((t - a) / (b - a)); return x * x * x * (x * (6 * x - 15) + 10); };
export const FILM_LENGTH = 97;
// One timeline. Change a cue here and every camera move, light and text follows it.
export const CUES = { flight: 0, days: 7, name: 18, bouquet: 27, tree: 47, midnight: 62, burst: 69, message: 74, back: 88 };

const CSS = `.gf{position:absolute;inset:0;overflow:hidden;background:#060a1c;touch-action:none}.gf canvas{display:block;width:100%;height:100%}
.gf-t{position:absolute;left:0;right:0;margin:auto;padding:0 max(18px,env(safe-area-inset-left));box-sizing:border-box;text-align:center;color:#fff6ee;font-family:Fraunces,Georgia,serif;text-shadow:0 0 18px rgba(4,6,24,.9),0 1px 4px rgba(4,6,24,.8);pointer-events:none;opacity:0;text-wrap:balance}
.gf-cap{bottom:calc(4.5svh + env(safe-area-inset-bottom));font-size:clamp(17px,min(5vw,3.6svh),30px);line-height:1.3;padding-inline:20px}.gf-head{top:calc(9svh + env(safe-area-inset-top));font-size:clamp(20px,min(5.6vw,4.6svh),38px);line-height:1.25}
.gf-num{bottom:calc(11svh + env(safe-area-inset-bottom));font-size:clamp(52px,min(19vw,15svh),128px);line-height:1;font-weight:600;color:#ffd98a;font-variant-numeric:tabular-nums}.gf-year{top:calc(5svh + env(safe-area-inset-top));font-size:clamp(20px,3.6svh,34px);color:#ffd98a;letter-spacing:.14em}
.gf-msg{top:calc(12.5svh + env(safe-area-inset-top));max-width:min(680px,92vw);font-size:clamp(16px,min(4.9vw,3.7svh),29px);line-height:1.38;opacity:1}.gf-msg p{margin:0 0 .5em;opacity:0;transition:none}.gf-msg p:last-child{font-style:italic;color:#ffd98a}
.gf-tag{position:absolute;transform:translate(-50%,0);color:#fff;font:500 15px Fraunces,Georgia,serif;text-shadow:0 0 10px #000,0 0 3px #000;pointer-events:none;opacity:0;transition:opacity .4s}`;

const NOISE = `float hh(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); } float ns(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hh(i), hh(i + vec2(1, 0)), f.x), mix(hh(i + vec2(0, 1)), hh(i + vec2(1, 1)), f.x), f.y); }
  float fbm(vec2 p){ float a = 0.5, s = 0.0; for (int i = 0; i < 5; i++) { s += a * ns(p); p = p * 2.03 + 11.3; a *= 0.5; } return s; }`;
const QUAD = 'varying vec2 v; void main(){ v = position.xy; gl_Position = vec4(position.xy, 0.0, 1.0); }';

export function createGiftFilm(container, { textures = '/textures/', quality, font = 'Fraunces' } = {}) {
  const phone = matchMedia('(pointer: coarse)').matches || Math.min(innerWidth, innerHeight) < 500, q = quality || (phone ? 0.45 : 0.75);
  const el = document.createElement('div'); el.className = 'gf'; const css = document.createElement('style'); css.textContent = CSS; el.append(css); container.prepend(el);
  const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' }); renderer.toneMapping = THREE.ACESFilmicToneMapping; el.append(renderer.domElement);
  const div = (c) => { const d = document.createElement('div'); d.className = c; d.setAttribute('aria-hidden', 'true'); el.append(d); return d; };
  const ui = { cap: div('gf-t gf-cap'), head: div('gf-t gf-head'), num: div('gf-t gf-num'), year: div('gf-t gf-year'), msg: div('gf-t gf-msg'), tag: div('gf-tag') };
  const live = document.createElement('div'); live.setAttribute('aria-live', 'polite'); live.style.cssText = 'position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)'; el.append(live);

  const camera = new THREE.PerspectiveCamera(FOV, 1, 0.1, 2500), stage = new THREE.Scene(), space = createChristmasSpace({ textures, phone });
  const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(2, 2, { samples: phone ? 2 : 4, type: THREE.HalfFloatType })), pass = new RenderPass(space.scene, camera), bloom = new UnrealBloomPass(new THREE.Vector2(2, 2), 0.45, 0.6, 0.7);
  // One invalid pixel would turn the whole picture black through the glow, so it is removed here
  const hp = bloom.materialHighPassFilter; if (hp) { hp.fragmentShader = hp.fragmentShader.replace(/vec4 texel = texture2D\(\s*tDiffuse,\s*vUv\s*\);/, 'vec4 texel = texture2D( tDiffuse, vUv ); if (!(texel.r + texel.g + texel.b >= 0.0 && texel.r + texel.g + texel.b < 1000.0)) texel = vec4(0.0);'); hp.needsUpdate = true; }
  composer.addPass(pass); composer.addPass(bloom); composer.addPass(new OutputPass());
  const quadGeo = new THREE.PlaneGeometry(2, 2), T = { value: 0 }, PX = { value: 800 };

  // Clouds that cover the lens for a moment: this is how we enter and leave the Earth
  const cu = { c: { value: 0 }, z: { value: 0 }, r: { value: 1 }, uT: T };
  const cloudMat = new THREE.ShaderMaterial({ transparent: true, depthTest: false, depthWrite: false, toneMapped: false, uniforms: cu, vertexShader: QUAD,
    fragmentShader: `varying vec2 v; uniform float c, z, r, uT; ${NOISE} void main(){ vec2 p = v * vec2(r, 1.0) * (1.7 - z); float a = fbm(p * 1.5 + vec2(0.0, z * 0.8)), b = fbm(p * 3.2 + a * 1.6 + 5.0 + z); float d = a * 0.62 + b * 0.38, k = smoothstep(1.15 - c * 1.5, 1.75 - c * 1.5, d + 0.3 * c); vec3 col = mix(vec3(0.10, 0.15, 0.36), vec3(0.62, 0.70, 0.92), smoothstep(0.28, 0.74, d)); gl_FragColor = vec4(col * 0.62, k); }` });
  const cover = [space.scene, stage].map((s) => { const m = new THREE.Mesh(quadGeo, cloudMat); m.frustumCulled = false; m.renderOrder = 999; s.add(m); return m; });

  // Stage background
  const bu = { a: { value: new THREE.Color() }, b: { value: new THREE.Color() }, r: { value: 1 }, y: { value: 0.1 } };
  const bg = new THREE.Mesh(quadGeo, new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, toneMapped: false, uniforms: bu, vertexShader: QUAD, fragmentShader: `varying vec2 v; uniform vec3 a, b; uniform float r, y; ${NOISE} void main(){ float d = length(v * vec2(r, 1.0) - vec2(0.0, y)); gl_FragColor = vec4(mix(a, b, smoothstep(0.0, 1.6, d)) + (hh(gl_FragCoord.xy) - 0.5) / 180.0, 1.0); }` })); bg.frustumCulled = false; bg.renderOrder = -30; stage.add(bg);
  const C = (h) => new THREE.Color(h), SKY = { days: [C('#2a358c'), C('#121a4a')], name: [C('#43298a'), C('#181546')], wine: [C('#641036'), C('#260a22')], night: [C('#27398a'), C('#101a44')], midnight: [C('#4a2384'), C('#170f3c')], calm: [C('#2c3a86'), C('#111a46')] };

  // Aurora: wide, soft curtains far behind everything
  const au = { o: { value: 0 }, uT: T }, aurora = new THREE.Mesh(new THREE.PlaneGeometry(46, 15), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, uniforms: au, vertexShader: 'varying vec2 u; void main(){ u = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `varying vec2 u; uniform float o, uT; ${NOISE} float cur(float x, float s, float y0){ float w = y0 + 0.16 * sin(x * 3.1 + s + uT * 0.12) + 0.10 * fbm(vec2(x * 2.4 + s, uT * 0.06)); float h = u.y - w; float ray = 0.55 + 0.6 * ns(vec2(x * 38.0 + s * 9.0 + uT * 0.25, s)) * ns(vec2(x * 11.0 - uT * 0.1, s + 3.0)); return smoothstep(-0.035, 0.03, h) * exp(-max(h, 0.0) * 5.2) * ray; }
      void main(){ float x = u.x * 2.0; vec3 c = vec3(0.10, 0.85, 0.52) * cur(x, 0.0, 0.30) + vec3(0.12, 0.55, 0.95) * cur(x * 1.1, 2.4, 0.42) + vec3(0.55, 0.25, 0.98) * cur(x * 0.9, 4.9, 0.52); float e = smoothstep(0.0, 0.22, u.x) * smoothstep(1.0, 0.78, u.x) * smoothstep(1.0, 0.8, u.y); gl_FragColor = vec4(c * e * o, 1.0); }` })); aurora.position.set(0, 4.6, -16); aurora.renderOrder = -20; aurora.frustumCulled = false; stage.add(aurora);

  // Falling snow on the stage
  const SN = phone ? 500 : 1100, sp = new Float32Array(SN * 3).map(() => Math.random()), snu = { t: T, o: { value: 0 }, s: PX }, sng = new THREE.BufferGeometry(); sng.setAttribute('position', new THREE.BufferAttribute(sp, 3));
  const snow = new THREE.Points(sng, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: snu, vertexShader: 'uniform float t, s; varying float f; void main(){ vec3 p = position; float y = fract(p.y - t * (0.025 + 0.025 * p.x)); vec4 mv = modelViewMatrix * vec4((p.x - 0.5) * 14.0 + sin(t * 0.6 + p.z * 40.0) * 0.14, y * 10.0 - 0.2, (p.z - 0.5) * 10.0, 1.0); f = smoothstep(0.0, 0.08, y) * smoothstep(1.0, 0.9, y); gl_PointSize = clamp(s * 0.03 / -mv.z, 1.5, 9.0); gl_Position = projectionMatrix * mv; }',
    fragmentShader: 'uniform float o; varying float f; void main(){ float d = length(gl_PointCoord - 0.5) * 2.0; gl_FragColor = vec4(vec3(0.88, 0.92, 1.0), smoothstep(1.0, 0.2, d) * o * f * 0.8); }' })); snow.frustumCulled = false; stage.add(snow);

  // ---- stars: one per day lived. They become the name, the countdown and 2027 ----
  const SV = `attribute vec4 aA, aB; attribute vec3 aC; attribute float aS; uniform float uMix, uIgn, uT, uPx, uHome, uGlyph, uHue, uW; varying vec3 vC; varying float vK;
    void main(){ float d = aS * 0.45, m = smoothstep(d, d + 0.55, uMix); vec3 a = mix(position, aA.xyz, aA.w), b = mix(position, aB.xyz, aB.w), p = mix(a, b, m); float on = max(aA.w, aB.w), arc = sin(m * 3.14159) * on; p += vec3(sin(aS * 90.0 + m * 5.0), cos(aS * 70.0 + m * 4.0), sin(aS * 50.0)) * arc * 0.55;
      float g = mix(aA.w, aB.w, m), lit = smoothstep(aS * 0.96, aS * 0.96 + 0.04, uIgn), tw = 0.7 + 0.3 * sin(uT * (1.0 + aS * 2.0) + aS * 80.0); vec4 mv = modelViewMatrix * vec4(p, 1.0);
      float x = clamp(p.x / uW + 0.5 + 0.1 * sin(uT * 0.6), 0.0, 1.0); vec3 grad = x < 0.33 ? mix(vec3(1.0, 0.80, 0.36), vec3(1.0, 0.45, 0.38), x * 3.0) : x < 0.66 ? mix(vec3(1.0, 0.45, 0.38), vec3(1.0, 0.36, 0.72), x * 3.0 - 1.0) : mix(vec3(1.0, 0.36, 0.72), vec3(0.62, 0.52, 1.0), x * 3.0 - 2.0); grad = mix(grad, vec3(1.0, 0.80, 0.42), uHue);
      vC = mix(aC, grad * grad * 1.1, g); vK = lit * mix(uHome * tw, 0.5 * uGlyph * (0.8 + 0.2 * tw), g) * (1.0 + 2.5 * smoothstep(aS * 0.96 + 0.05, aS * 0.96, uIgn) * lit); gl_PointSize = clamp(uPx * mix(0.028 + 0.05 * fract(aS * 77.0) * fract(aS * 31.0), 0.045, g) / -mv.z, 1.2, 26.0); gl_Position = projectionMatrix * mv; }`;
  const SF = 'varying vec3 vC; varying float vK; void main(){ float r = length(gl_PointCoord - 0.5) * 2.0; if (r > 1.0) discard; float s = pow(max(0.0, 1.0 - r), 1.7) + 0.7 * smoothstep(0.45, 0.2, r); gl_FragColor = vec4(vC * s * vK, 1.0); }';
  const stu = { uMix: { value: 0 }, uIgn: { value: 0 }, uT: T, uPx: PX, uHome: { value: 1 }, uGlyph: { value: 1 }, uHue: { value: 0 }, uW: { value: 5 } };
  let stars = null, sets = {}, pair = '', guest = null, bouquet = null, tree = null, N = 0, order = null;
  function sampleText(lines, width, cy) { // glyph pixels -> star targets
    const c = document.createElement('canvas'), g = c.getContext('2d', { willReadFrequently: true }), px = 150, lh = px * 1.02, f = `600 ${px}px "${font}", Amiri, Georgia, serif`; g.font = f; const w = Math.ceil(Math.max(...lines.map((l) => g.measureText(l).width)) + 40), h = Math.ceil(lh * lines.length + 60); c.width = w; c.height = h; g.font = f; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#fff'; lines.forEach((l, i) => g.fillText(l, w / 2, 30 + lh * (i + 0.52)));
    const d = g.getImageData(0, 0, w, h).data, pts = []; let x0 = w, x1 = 0, y0 = h, y1 = 0; for (let y = 0; y < h; y += 2) for (let x = 0; x < w; x += 2) if (d[(y * w + x) * 4 + 3] > 120) { pts.push([x, y]); x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
    const s = width / (x1 - x0); return { pts: pts.map(([x, y]) => [(x - (x0 + x1) / 2) * s, cy - (y - (y0 + y1) / 2) * s]), h: (y1 - y0) * s, w: width };
  }
  function setFrom(list, share, z = 0.05) { const a = new Float32Array(N * 4), n = Math.min(N, Math.floor(N * share)); for (let i = 0; i < n; i++) { const p = list[Math.floor((i + Math.random()) / n * list.length)], k = order[i] * 4; a[k] = p[0]; a[k + 1] = p[1]; a[k + 2] = (p[2] || 0) + (Math.random() - 0.5) * z; a[k + 3] = 1; } return a; }
  const SKYY = 7.1; let nameBox = { w: 5, h: 1.6 };
  function buildTargets() {
    const tall = camera.aspect < 0.95, words = guest.name.trim().split(/\s+/); let lines = [guest.name.trim()]; if (words.length > 1 && (tall || guest.name.length > 16)) { const k = Math.ceil(words.length / 2); lines = [words.slice(0, k).join(' '), words.slice(k).join(' ')]; }
    const n = sampleText(lines, 5, 2.3); nameBox = n; if (n.h > 2.6) { const s = 2.6 / n.h; n.pts = n.pts.map(([x, y]) => [x * s, 2.3 + (y - 2.3) * s]); nameBox = { w: 5 * s, h: 2.6 }; }
    sets = { home: new Float32Array(N * 4), name: setFrom(n.pts, 0.72) }; sets.lift = sets.name.map((v, i) => i % 4 === 1 && sets.name[i + 2] ? 4.6 + (v - 2.3) * 0.9 + Math.random() * 1.6 : i % 4 === 0 ? v * 0.42 + (sets.name[i + 3] ? (Math.random() - 0.5) * 1.4 : 0) : v);
    const cone = Array.from({ length: 2600 }, () => { const h = Math.pow(Math.random(), 1.35), a = Math.random() * TAU, r = 1.15 * Math.pow(1 - h, 0.86) + 0.05; return [Math.cos(a) * r, 0.5 + h * 3.1, Math.sin(a) * r]; }); sets.tree = setFrom(cone, 0.5, 0.02);
    for (const d of '54321') sets[d] = setFrom(sampleText([d], 1.45 * (d === '1' ? 0.72 : 1), SKYY).pts, 0.5); sets.year = setFrom(sampleText(['2027'], 5, SKYY).pts, 0.75); pair = '';
  }

  // ---- fireworks: every spark is computed from the clock, so they always match the music ----
  const shells = [], fr = (() => { let s = 77; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); })(), FC = ['#ffd36e', '#ff5d73', '#6fe3c4', '#ff9a5c', '#b79bff', '#7cc8ff', '#ff7ac0'].map(C);
  const shell = (t, x, y, z, size, type) => shells.push({ t, p: V(x, y, z), size, type, c: FC[shells.length % FC.length], c2: FC[(shells.length + 3) % FC.length] });
  { const B = CUES.burst; shell(B, 0, SKYY, -1.5, 3.4, 'round'); shell(B + 0.45, -2.1, SKYY + 1.7, -2, 2.1, 'willow'); shell(B + 0.9, 2.2, SKYY + 1.4, -2, 2.2, 'round'); shell(B + 1.35, -1.6, SKYY - 1.7, -2, 1.7, 'ring'); shell(B + 1.8, 1.7, SKYY + 2.7, -3, 2.5, 'willow'); shell(B + 2.25, 0, SKYY + 2.1, -2, 1.5, 'heart'); shell(B + 2.75, -2.4, SKYY + 0.2, -3, 2.3, 'round'); shell(B + 3.2, 2.4, SKYY - 1.2, -2, 2, 'willow'); shell(B + 3.7, 0.3, SKYY + 3, -3, 2.6, 'round'); shell(B + 4.3, -1.5, SKYY + 2.4, -3, 2, 'ring');
    for (let t = CUES.message + 0.6; t < CUES.back + 0.6; t += 1.15) shell(t, (fr() - 0.5) * 9, 5.4 + fr() * 2.4, -9 - fr() * 3, 1.5 + fr() * 0.8, ['round', 'willow', 'ring'][Math.floor(fr() * 3)]); }
  { const per = phone ? 90 : 170, lag = phone ? 5 : 8, P = [], D = [], M = [], K = []; shells.forEach((s) => { for (let i = 0; i < per; i++) { let d; if (s.type === 'heart') { const a = i / per * TAU; d = V(0.062 * 16 * Math.sin(a) ** 3, 0.062 * (13 * Math.cos(a) - 5 * Math.cos(2 * a) - 2 * Math.cos(3 * a) - Math.cos(4 * a)), 0); } else if (s.type === 'ring') { const a = i / per * TAU; d = V(Math.cos(a), Math.sin(a) * 0.45, Math.sin(a) * 0.9).multiplyScalar(0.92 + fr() * 0.08); } else { const y = fr() * 2 - 1, a = fr() * TAU, r = Math.sqrt(1 - y * y); d = V(Math.cos(a) * r, y, Math.sin(a) * r).multiplyScalar(fr() < 0.7 ? 0.9 + fr() * 0.12 : 0.5 + fr() * 0.2); }
      const c = s.type === 'willow' ? FC[0] : fr() < 0.75 ? s.c : s.c2; for (let k = 0; k < lag; k++) { P.push(s.p.x, s.p.y, s.p.z); D.push(d.x * s.size, d.y * s.size, d.z * s.size, s.t); M.push(k / lag, fr(), s.type === 'willow' ? 1 : 0); K.push(c.r, c.g, c.b); } } for (let k = 0; k < 26; k++) { P.push(s.p.x, s.p.y, s.p.z); D.push(0, 0, 0, s.t); M.push(k / 26, fr(), 2); K.push(1, 0.8, 0.5); } });
    const g = new THREE.BufferGeometry(), at = (n, a, k) => g.setAttribute(n, new THREE.Float32BufferAttribute(a, k)); at('position', P, 3); at('aD', D, 4); at('aM', M, 3); at('aC', K, 3);
    var sparks = new THREE.Points(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uT: { value: 0 }, uPx: PX }, vertexShader: `attribute vec4 aD; attribute vec3 aM, aC; uniform float uT, uPx; varying vec3 vC; varying float vK; void main(){ vec3 p = position; float sz = 0.05, t; if (aM.z > 1.5) { t = (uT - aD.w) / 1.1 + 1.0 - aM.x * 0.16; float e = 1.0 - (1.0 - t) * (1.0 - t); p.y = mix(p.y - 4.5, p.y, e); p.x += sin(t * 9.0 + aM.y * 6.0) * 0.03 * aM.x; vK = step(0.0, t) * step(t, 1.0) * (1.0 - aM.x) * 0.9; vC = aC; }
      else { float will = aM.z, life = mix(1.9, 3.1, will); t = uT - aD.w - aM.x * mix(0.22, 0.5, will); float n = max(t, 0.0) / life; p += aD.xyz * (1.0 - exp(-max(t, 0.0) * 2.6)) ; p.y -= mix(0.16, 0.34, will) * t * t; vK = step(0.0, t) * pow(max(0.0, 1.0 - n), 1.4) * (1.0 - aM.x * 0.85); vK *= mix(1.0, 0.55 + 0.45 * sin(uT * 28.0 + aM.y * 90.0), smoothstep(0.45, 0.8, n)); vK *= smoothstep(-0.02, 0.22, t); vC = mix(vec3(1.0, 0.96, 0.88), aC, smoothstep(0.0, 0.16, n)) * 1.5; sz = 0.075 * (1.0 - 0.5 * aM.x); }
      vec4 mv = modelViewMatrix * vec4(p, 1.0); gl_PointSize = vK > 0.001 ? clamp(uPx * sz / -mv.z, 1.5, 22.0) : 0.0; gl_Position = vK > 0.001 ? projectionMatrix * mv : vec4(2.0, 2.0, 2.0, 1.0); }`, fragmentShader: 'varying vec3 vC; varying float vK; void main(){ float r = length(gl_PointCoord - 0.5) * 2.0; gl_FragColor = vec4(vC * pow(max(0.0, 1.0 - r), 1.6) * vK, 1.0); }' })); sparks.frustumCulled = false; stage.add(sparks); }

  // ---- responsive framing: fit a box of the scene into the free part of the screen ----
  let W = 1, H = 1, aspect = 1, res = 1, slowMs = 0; const shots = {};
  // box: center, width, height, depth. free: part of the screen kept empty at the top, bottom and sides (for text and buttons)
  const frame = (c, w, h, dep, dir, { top = 0.06, bottom = 0.06, side = 0.05 } = {}) => { const fh = 1 - top - bottom, d = Math.max(h / (2 * TAN * fh), w / (2 * TAN * aspect * (1 - 2 * side))) + dep / 2, vis = 2 * TAN * d, look = c.clone(); look.y += (bottom - top) / 2 * -vis; return { pos: look.clone().addScaledVector(dir.clone().normalize(), d), look }; };
  function computeShots() {
    const small = H < 520, capB = small ? 0.2 : 0.15; // room for the caption
    shots.daysA = { pos: V(0, 2.3, 5.5), look: V(0, 2.3, 0) }; shots.daysB = { pos: V(0, 2.3, 10), look: V(0, 2.3, 0) }; shots.name = frame(V(0, 2.3, 0), nameBox.w, nameBox.h, 0, V(0, 0, 1), { top: 0.12, bottom: 0.12, side: 0.09 }); if (shots.name.pos.z < 8) shots.name.pos.z = 8;
    shots.rose = frame(V(0, 2.5, 0.42), 1.42, 1.42, 0.3, V(0, 0.62, 1), { top: 0.05, bottom: 0.05, side: 0.03 }); shots.bouquet = frame(V(0, 1.77, 0), 2.95, 3.5, 0.9, V(0.03, 0.13, 1), { top: 0.05, bottom: capB, side: 0.04 });
    shots.tree = frame(V(0, 1.97, 0), 2.75, 4.0, 1.4, V(-0.05, 0.02, 1), { top: 0.05, bottom: capB, side: 0.04 }); shots.treeB = frame(V(0, 1.97, 0), 2.6, 3.95, 1.1, V(0.07, 0.05, 1), { top: 0.05, bottom: capB, side: 0.03 });
    shots.sky = frame(V(0, SKYY, 0), 5, 4.4, 0, V(0, -0.1, 1), { top: 0.08, bottom: 0.08, side: 0.08 }); const hv = Math.max(aspect > 1 ? 7.2 : 7.6, 3.0 / aspect), star = aspect > 1 ? 0.66 : 0.6, y = 3.72 + (star - 0.5) * hv; shots.msg = { pos: V(0, y - 0.3, hv / (2 * TAN)), look: V(0, y, 0) }; shots.rise = { pos: V(0, y + 3.4, hv / (2 * TAN) * 0.9), look: V(0, y + 5, 0) };
  }
  function resize() {
    W = container.clientWidth || innerWidth; H = container.clientHeight || innerHeight; aspect = W / H; const pr = Math.max(0.6, Math.min(devicePixelRatio || 1, phone ? 1.75 : 2) * res); renderer.setPixelRatio(pr); renderer.setSize(W, H, false); composer.setPixelRatio(pr); composer.setSize(W, H); camera.aspect = aspect; camera.updateProjectionMatrix();
    PX.value = H * pr / (2 * TAN); bu.r.value = cu.r.value = Math.min(1.7, aspect); space.layout(W, H, pr); tree?.setViewport(H * pr, FOV); if (guest) buildTargets(); computeShots();
  }

  // ---- login camera: orbit, zoom, fly, tap a planet ----
  const orb = { az: 0, pol: 0.1, dist: 30, target: V(0, 0, 0), focus: null }, goal = { az: 0, pol: 0.1, zoom: 1, target: V(0, 0, 0), dist: null }, vel = V(0, 0, 0), keys = {}, ptr = new Map(), par = { x: 0, y: 0, sx: 0, sy: 0 }; let explore = false, free = 0, moved = 0, pinch = 0, idle = 0;
  const cv = renderer.domElement, ray = new THREE.Raycaster(), typing = () => /INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName || '');
  const on = (o, e, f, x) => { o.addEventListener(e, f, x); off.push(() => o.removeEventListener(e, f, x)); }, off = [];
  on(cv, 'pointerdown', (e) => { if (mode !== 'login') return; ptr.set(e.pointerId, [e.clientX, e.clientY]); moved = 0; cv.setPointerCapture?.(e.pointerId); });
  on(window, 'pointermove', (e) => { par.x = e.clientX / W - 0.5; par.y = e.clientY / H - 0.5; const o = ptr.get(e.pointerId); if (!o || mode !== 'login') return; const dx = e.clientX - o[0], dy = e.clientY - o[1]; ptr.set(e.pointerId, [e.clientX, e.clientY]); moved += Math.abs(dx) + Math.abs(dy); idle = 0; if (ptr.size === 1) { goal.az -= dx * 0.0062; goal.pol = Math.min(1.35, Math.max(-1.2, goal.pol + dy * 0.0055)); } else { const [a, b] = [...ptr.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]); if (pinch) goal.zoom = Math.min(3, Math.max(0.22, goal.zoom * pinch / d)); pinch = d; } });
  const up = (e) => { if (!ptr.delete(e.pointerId)) return; pinch = 0; if (moved < 8 && explore && e.type === 'pointerup') { ray.setFromCamera(new THREE.Vector2(e.clientX / W * 2 - 1, 1 - e.clientY / H * 2), camera); const h = ray.intersectObjects(Object.values(space.planets).map((p) => p.mesh))[0]; if (h) focus(h.object.userData.planet); } }; on(window, 'pointerup', up); on(window, 'pointercancel', up);
  on(cv, 'wheel', (e) => { if (mode !== 'login') return; e.preventDefault(); goal.zoom = Math.min(3, Math.max(0.22, goal.zoom * Math.exp(e.deltaY * 0.0011))); idle = 0; }, { passive: false });
  on(window, 'keydown', (e) => { if (!typing() && explore) { keys[e.key.toLowerCase()] = 1; if (/arrow/i.test(e.key)) e.preventDefault(); } }); on(window, 'keyup', (e) => { keys[e.key.toLowerCase()] = 0; });
  function focus(n) { const p = space.planets[n]; orb.focus = n; goal.dist = n === 'Earth' ? null : p.radius * (aspect > 1 ? 7 : 9); goal.zoom = 1; ui.tag.textContent = n; ui.tag.style.opacity = 1; clearTimeout(focus.t); focus.t = setTimeout(() => { ui.tag.style.opacity = 0; }, 2600); }
  function goHome() { orb.focus = null; goal.dist = null; goal.zoom = 1; goal.az = Math.round(orb.az / TAU) * TAU; goal.pol = 0.1; goal.target.set(0, 0, 0); vel.set(0, 0, 0); }
  const dir = V(0, 0, 0), off2 = V(0, 0, 0), shiftOf = (k) => { const s = space.state.shift; if (k <= 0.0005) camera.clearViewOffset(); else camera.setViewOffset(W, H, -s[0] * W * k, -s[1] * H * k, W, H); };
  const orbitTo = (az, pol, d, target) => { dir.set(Math.sin(az) * Math.cos(pol), Math.sin(pol), Math.cos(az) * Math.cos(pol)); camera.position.copy(target).addScaledVector(dir, d); camera.lookAt(target); };
  function loginFrame(t, dt) {
    pass.scene = space.scene; cu.c.value = 0; bloom.threshold = 0.85; bloom.strength = 0.5; idle += dt; const k = 1 - Math.exp(-dt * 6), slow = 1 - Math.exp(-dt * 3.2);
    dir.set((keys.d || keys.arrowright ? 1 : 0) - (keys.a || keys.arrowleft ? 1 : 0), 0, (keys.s || keys.arrowdown ? 1 : 0) - (keys.w || keys.arrowup ? 1 : 0)); if (dir.lengthSq()) { orb.focus = null; idle = 0; dir.applyQuaternion(camera.quaternion).multiplyScalar(keys.shift ? 60 : 26); } vel.lerp(dir, k); goal.target.addScaledVector(vel, dt).clampLength(0, space.state.dist * 3);
    if (orb.focus) goal.target.copy(space.planets[orb.focus].mesh.position); par.sx += (par.x - par.sx) * slow; par.sy += (par.y - par.sy) * slow; free += ((explore ? 1 : 0) - free) * slow; const drift = Math.min(1, idle / 2.5);
    orb.az += (goal.az - orb.az) * k; orb.pol += (goal.pol - orb.pol) * k; orb.target.lerp(goal.target, slow); orb.dist += ((goal.dist || space.state.dist) * goal.zoom - orb.dist) * slow;
    const az = orb.az + drift * (aspect > 1 ? 0.13 : 0.07) * Math.sin(t * 0.3) - par.sx * 0.1, pol = orb.pol + drift * 0.03 * Math.sin(t * 0.37) + par.sy * 0.06; shiftOf(1 - free); orbitTo(az, pol, orb.dist * (1 + drift * 0.045 * Math.sin(t * 0.21)), orb.target);
    for (const n in space.planets) { const p = space.planets[n], q = p.mesh.position, d = camera.position.distanceTo(q); if (d < p.radius * 1.35) camera.position.sub(q).setLength(p.radius * 1.35).add(q); } space.setSpeed(-vel.length() * 0.0); space.update(t, camera);
    if (ui.tag.style.opacity > 0 && orb.focus) { off2.copy(space.planets[orb.focus].mesh.position); off2.y -= space.planets[orb.focus].radius * 1.25; off2.project(camera); ui.tag.style.left = (off2.x + 1) * W / 2 + 'px'; ui.tag.style.top = (1 - off2.y) * H / 2 + 'px'; }
    last.az = az; last.pol = pol; last.dist = orb.dist * (1 + drift * 0.045 * Math.sin(t * 0.21));
  }

  // ---- the show ----
  let mode = 'login', clock = null, onEnd = null, wall = 0, prev = performance.now(), dead = false, settle = prev + 4000, calm = false; const last = { az: 0, pol: 0.1, dist: 30 }, start = { az: 0, pol: 0.1, dist: 30, t: 0, target: V(0, 0, 0), free: 0 }, P = V(0, 0, 0), L = V(0, 0, 0), cA = new THREE.Color(), show = (e, o) => { e.style.opacity = o < 0.004 ? 0 : o.toFixed(3); }, win = (a, b, c, d, t) => Math.min(ease(a, b, t), 1 - ease(c, d, t));
  const soft = (a, b, c, d, t) => { const x = Math.min(cl((t - a) / (b - a)), 1 - cl((t - c) / (d - c))); return x * x * (3 - 2 * x) * 0.45 + x * 0.55; };
  const go = (s, a, b, t) => { const k = ease(a, b, t); if (k > 0) { P.lerp(s.pos, k); L.lerp(s.look, k); } }, tint = (list, t) => { bu.a.value.copy(SKY[list[0][0]][0]); bu.b.value.copy(SKY[list[0][0]][1]); for (const [n, a, b] of list.slice(1)) { const k = ease(a, b, t); bu.a.value.lerp(SKY[n][0], k); bu.b.value.lerp(SKY[n][1], k); } };
  const KEYS = [[0, 'home', 'home', 0, 1], [CUES.name + 0.3, 'home', 'name', 0, 3], [CUES.bouquet - 1.3, 'name', 'lift', 0, 3], [CUES.bouquet + 4, 'home', 'home', 0, 1], [CUES.midnight - 1.6, 'tree', 'tree', 0, 1], [CUES.midnight + 0.2, 'tree', '5', 0, 1.8], [CUES.midnight + 3, '5', '4', 0, 0.6], [CUES.midnight + 4, '4', '3', 0, 0.6], [CUES.midnight + 5, '3', '2', 0, 0.6], [CUES.midnight + 6, '2', '1', 0, 0.6], [CUES.burst, '1', 'year', 0, 0.9], [CUES.message + 2.4, 'home', 'home', 0, 1]];
  function pose(t) {
    T.value = t; const S = CUES, inSpace = t < 6.4 || t >= S.back + 3; pass.scene = inSpace ? space.scene : stage;
    cu.c.value = t < 20 ? soft(3.5, 6.3, 6.6, 9.8, t) : soft(S.back + 0.2, S.back + 2.9, S.back + 3.3, S.back + 6.8, t); cu.z.value = t < 20 ? ease(4.4, 9, t) : 1 - ease(S.back + 0.4, S.back + 5.4, t);
    if (inSpace) { // fly to the Earth, or away from it, along the same path
      bloom.threshold = 0.85; bloom.strength = 0.5; const st = wall0 + t; if (t < 20) { const k = ease(0, 6.9, t), d = start.dist * Math.pow(space.earthRadius * 1.4 / start.dist, Math.pow(k, 1.25)); shiftOf((1 - start.free) * (1 - ease(0, 4.5, t))); orbitTo(start.az + 0.55 * k, mix(start.pol, 0.42, k), d, off2.copy(start.target).lerp(V(0, 0, 0), ease(0, 2.5, t))); }
      else { const k = ease(S.back + 2.2, FILM_LENGTH, t), d = space.earthRadius * 1.7 * Math.pow(space.state.dist / (space.earthRadius * 1.7), Math.pow(k, 0.8)); shiftOf(ease(S.back + 4.6, FILM_LENGTH, t)); orbitTo(-0.55 * (1 - k), mix(0.42, 0.1, k), d, off2.set(0, 0, 0)); } space.update(st, camera);
    } else {
      camera.clearViewOffset(); P.copy(shots.daysA.pos); L.copy(shots.daysA.look); go(shots.daysB, 6.5, 17.5, t); go(shots.name, S.name - 1, S.name + 4, t); go(shots.rose, S.bouquet - 1.4, S.bouquet + 2.6, t); go(shots.bouquet, S.bouquet + 7, S.bouquet + 13.5, t); go(shots.tree, S.tree - 2.2, S.tree + 4, t); go(shots.treeB, S.tree + 6, S.midnight - 1.5, t); go(shots.sky, S.midnight - 0.6, S.midnight + 3.2, t); go(shots.msg, S.message - 0.9, S.message + 3.2, t); go(shots.rise, S.back - 0.8, S.back + 3.4, t);
      camera.position.copy(P); camera.lookAt(L); tint([['days'], ['name', S.name - 2, S.name + 2], ['wine', S.bouquet - 1.5, S.bouquet + 3], ['night', S.tree - 2, S.tree + 3], ['midnight', S.midnight - 1, S.midnight + 4], ['calm', S.message - 1, S.message + 4]], t); bloom.strength = 0.45; bloom.threshold = mix(0.62, 0.55, ease(S.bouquet, S.bouquet + 3, t)) + 0.33 * ease(S.tree - 2, S.tree + 3, t);
      au.o.value = 0.4 * win(7, 11, S.bouquet - 2, S.bouquet + 1.5, t) + 0.2 * win(S.message, S.message + 4, S.back, S.back + 3, t); snu.o.value = 0.9 * ease(S.tree - 1.5, S.tree + 4, t); aurora.position.y = t > 60 ? 7.4 : 4.6;
      // stars
      let K = KEYS[0]; for (const k of KEYS) if (t >= k[0]) K = k; const id = K[1] + K[2]; if (id !== pair) { pair = id; const g = stars.geometry; g.attributes.aA.array.set(sets[K[1]]); g.attributes.aB.array.set(sets[K[2]]); g.attributes.aA.needsUpdate = g.attributes.aB.needsUpdate = true; }
      stu.uMix.value = K[1] === K[2] ? 1 : cl((t - K[0]) / K[4]); stu.uIgn.value = cl((t - 7.2) / 8.6) * 1.05; stu.uHome.value = mix(1, 0.34, ease(S.name, S.name + 3, t)) * mix(1, 0.45, ease(S.bouquet - 1, S.bouquet + 2, t)) + 0.3 * ease(S.tree, S.tree + 4, t);
      stu.uGlyph.value = t < 40 ? 1 - ease(S.bouquet + 0.4, S.bouquet + 3.2, t) : ease(S.midnight - 1.5, S.midnight - 0.2, t) * (1 - ease(S.message - 1.6, S.message + 0.5, t)) * (1 + 0.9 * Math.exp(-Math.max(0, t - S.burst - 0.5) * 2.2) * (t > S.burst + 0.5 ? 1 : 0)); stu.uHue.value = t > 40 ? 1 - 0.65 * ease(S.burst + 0.8, S.burst + 2.5, t) : 0; stu.uW.value = t > 40 ? 5 : nameBox.w;
      // bouquet and tree overlap
      const leave = ease(S.tree - 2.4, S.tree + 2.8, t); bouquet.group.visible = t > S.bouquet - 1.9 && leave < 1; if (bouquet.group.visible) { bouquet.setGrow(leave > 0 ? 1 - leave : 0.31 * ease(S.bouquet - 1.9, S.bouquet + 5.6, t) + 0.69 * ease(S.bouquet + 6.8, S.bouquet + 15, t)); bouquet.update(t); bouquet.group.rotation.y = 0.15 * Math.sin((t - S.bouquet) * 0.42) * ease(S.bouquet + 5, S.bouquet + 9, t) + leave * 1.4; }
      tree.group.visible = t > S.tree - 1.7; if (tree.group.visible) { tree.setGrow(ease(S.tree - 1.7, S.tree + 5.2, t)); tree.setLights(ease(S.tree + 4, S.tree + 8, t) * (1 - 0.35 * win(S.midnight - 0.5, S.midnight + 1, S.message - 1, S.message + 2, t))); tree.update(t); tree.group.rotation.y = 0.14 * Math.sin((t - S.tree - 9) * 0.28); }
      sparks.visible = t > S.burst - 1.3; sparks.material.uniforms.uT.value = t;
    }
    // texts
    const count = Math.round(guest.days * Math.pow(cl((t - 7.4) / 7.9), 1.25)); ui.num.textContent = count.toLocaleString('en-US'); show(ui.head, win(8, 9.4, S.name - 1.2, S.name + 0.3, t)); show(ui.num, win(7.9, 9.3, S.name - 1.2, S.name + 0.3, t));
    ui.cap.textContent = t < S.tree ? guest.texts.bouquet : guest.texts.tree; show(ui.cap, Math.max(win(S.bouquet + 13, S.bouquet + 14.5, S.tree - 2.6, S.tree - 1.4, t), win(S.tree + 6.5, S.tree + 8, S.midnight - 1.6, S.midnight - 0.4, t))); show(ui.year, win(S.message + 1.4, S.message + 3, S.back - 0.5, S.back + 0.8, t)); const o = 1 - ease(S.back - 0.5, S.back + 0.8, t); [...ui.msg.children].forEach((p, i) => { const k = ease(S.message + 2 + i * 1.35, S.message + 3.4 + i * 1.35, t); p.style.opacity = (k * o).toFixed(3); p.style.transform = `translateY(${((1 - k) * 12).toFixed(1)}px)`; });
    const say = t < 7.6 ? '' : t < S.name ? guest.texts.days : t < S.bouquet ? guest.name : t < S.tree ? guest.texts.bouquet : t < S.midnight ? guest.texts.tree : t < S.message ? '2027. Happy New Year.' : guest.lines.join(' '); if (live.textContent !== say) live.textContent = say;
  }
  let wall0 = 0; const clearTexts = () => { for (const k of ['cap', 'head', 'num', 'year', 'tag']) ui[k].style.opacity = 0; ui.msg.textContent = ''; live.textContent = ''; };
  function release() { if (!guest) return; stage.remove(bouquet.group, tree.group, stars); bouquet.dispose(); tree.dispose(); stars.geometry.dispose(); stars.material.dispose(); bouquet = tree = stars = guest = null; sets = {}; }
  function finish() { mode = 'login'; cv.style.opacity = 1; clock = null; clearTexts(); wall = wall0 + FILM_LENGTH; Object.assign(orb, { az: 0, pol: 0.1, dist: space.state.dist, focus: null }); orb.target.set(0, 0, 0); free = 0; explore = false; idle = 0; goHome(); par.sx = par.sy = 0; const f = onEnd; onEnd = null; f?.(); setTimeout(() => { if (mode === 'login') release(); }, 300); }
  function tick(now) { if (dead) return; requestAnimationFrame(tick); const dt = Math.min(0.05, Math.max(0, (now - prev) / 1000)), raw = now - prev; prev = now; if (api.paused) return; if (raw < 250) { slowMs += (raw - slowMs) * 0.03; if (api.autoQuality && slowMs > 27 && res > 0.55 && now > settle) { res *= 0.82; slowMs = 16; settle = now + 2500; resize(); } } if (mode === 'login') { wall += dt; loginFrame(wall, dt); } else { const t = clock(); if (t >= FILM_LENGTH) { finish(); return; } if (calm) { let i = CALM.length - 1; while (i > 0 && t < CALM[i][0]) i--; const a = CALM[i][0], b = CALM[i + 1]?.[0] ?? FILM_LENGTH; cv.style.opacity = Math.min(1, (t - a) / 1.2, (b - t) / 1.2).toFixed(3); pose(CALM[i][1]); } else pose(Math.max(0, t)); } composer.render(); }
  const CALM = [[0, 9], [CUES.days, 15.8], [CUES.name, 23], [CUES.bouquet, 43], [CUES.tree, 59], [CUES.midnight, 71.2], [CUES.message, 86], [CUES.back, 96.9]];

  const api = {
    paused: false, autoQuality: true, el, renderer, FILM_LENGTH,
    // Call this while "Looking for your star..." is visible. It builds everything, so the show itself never freezes.
    setGuest({ name, days, lines = [], christmas = true, texts = {} }) {
      release(); guest = { name, days, lines, texts: { days: "Every star here is a day you've lived.", bouquet: 'Every petal is written with your name.', tree: christmas ? `Merry Christmas, ${name}` : 'Your lights are on.', ...texts } }; N = Math.max(3200, Math.min(phone ? 5200 : 9000, days)); order = Uint16Array.from({ length: N }, (_, i) => i); for (let i = N - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; }
      const g = new THREE.BufferGeometry(), p = [], c = [], s = [], K = ['#ffffff', '#bcd4ff', '#ffe2a8', '#ffb9cf', '#cdbbff'].map(C); for (let i = 0; i < N; i++) { const a = Math.random() * TAU, r = Math.pow(Math.random(), 0.6) * 9, z = -11 + Math.pow(Math.random(), 1.5) * 14; p.push(Math.cos(a) * r * 1.15, 2.6 + Math.sin(a) * r * 0.85 + Math.random() * 1.5, z); const k = K[Math.floor(Math.random() * K.length)]; c.push(k.r, k.g, k.b); s.push(Math.random()); }
      g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('aC', new THREE.Float32BufferAttribute(c, 3)); g.setAttribute('aS', new THREE.Float32BufferAttribute(s, 1)); for (const n of ['aA', 'aB']) g.setAttribute(n, new THREE.BufferAttribute(new Float32Array(N * 4), 4).setUsage(THREE.DynamicDrawUsage)); stars = new THREE.Points(g, new THREE.ShaderMaterial({ vertexShader: SV, fragmentShader: SF, uniforms: stu, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })); stars.frustumCulled = false; stars.renderOrder = 1;
      bouquet = createLetterBouquet({ name, quality: q }); bouquet.group.position.y = 1.9; tree = createChristmasTree({ renderer, name, quality: q }); stage.add(stars, bouquet.group, tree.group); ui.head.textContent = guest.texts.days; ui.year.textContent = '2027'; ui.msg.replaceChildren(...lines.map((l) => { const e = document.createElement('p'); e.textContent = l; return e; })); resize(); bouquet.group.visible = tree.group.visible = true; renderer.compile(stage, camera);
    },
    play(getTime, opt = {}) { start.az = last.az; start.pol = last.pol; start.dist = last.dist; start.target.copy(orb.target); start.free = free; wall0 = wall; onEnd = opt.onEnd || null; calm = !!opt.calm; clock = getTime; mode = 'show'; ptr.clear(); },
    stop() { if (mode === 'show') { wall0 = wall; finish(); } }, setExplore(v) { explore = v; if (!v) goHome(); }, goHome, focus, resize,
    seek(t) { api.paused = true; if (mode !== 'show') { loginFrame(wall, 0.016); api.play(() => t); } pose(t); composer.render(); }, seekLogin(t) { api.paused = true; mode = 'login'; idle = 99; wall = t; for (let i = 0; i < 90; i++) loginFrame(t, 0.05); composer.render(); },
    dispose() { dead = true; off.forEach((f) => f()); ro.disconnect(); release(); space.dispose(); stage.traverse((o) => { o.geometry?.dispose(); o.material?.dispose?.(); }); composer.dispose(); renderer.dispose(); el.remove(); },
  };
  const ro = new ResizeObserver(() => resize()); ro.observe(container); resize(); orb.dist = space.state.dist; requestAnimationFrame(tick); return api;
}
