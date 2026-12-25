import * as THREE from 'three'
import vertShader from './shaders/stars.vert.glsl?raw'
import fragShader from './shaders/stars.frag.glsl?raw'
import { textToStarPositions } from './textToStars'
import { getPixelRatio } from '../utils/performance'

export interface StarFieldHandle {
  igniteStars(count: number, durationSeconds: number): void
  swirl(progress: number): void
  formText(positions: Array<{ x: number; y: number }>): void
  formNumber(text: string): Promise<void>
  fallAsSnow(): void
  reset(): void
  setStarCount(n: number): void
  setCameraZ(z: number): void
  getCameraZ(): number
  tick(time: number, delta: number): void
  spawnFirework(x: number, y: number, z: number, color: string, particleCount?: number): void
  spawnReturnStar(fromNDC: { x: number; y: number }, toNDC: { x: number; y: number }): void
  setTimeSource(fn: () => number): void
  getScene(): { scene: THREE.Scene; camera: THREE.PerspectiveCamera } | null
  dispose(): void
  onStarIgnited: (() => void) | null
  setNameGradient(active: boolean): void
  tickGradient(time: number): void
  getNameStarPositions(): { x: number; y: number; z: number }[]
}

const MAX_STARS = 12000

function rand(min: number, max: number): number {
  return Math.random() * (max - min) + min
}

function randomSpherePoint(radius: number): [number, number, number] {
  const theta = Math.random() * Math.PI * 2
  const phi = Math.acos(2 * Math.random() - 1)
  const r = radius * Math.cbrt(Math.random())
  return [
    r * Math.sin(phi) * Math.cos(theta),
    r * Math.sin(phi) * Math.sin(theta),
    r * Math.cos(phi),
  ]
}

type AnimationType = 'none' | 'ignite' | 'formText' | 'fallAsSnow'

interface Animation {
  type: AnimationType
  startTime: number
  duration: number
  // For ignite: per-star stagger offsets
  staggerOffsets?: Float32Array
  // For formText: per-star target positions
  textTargets?: Float32Array
  textTargetZ?: Float32Array
  // Track which stars have fired onStarIgnited (ignite only)
  ignitedFlags?: Uint8Array
}

export function createStars(scene: THREE.Scene, camera: THREE.PerspectiveCamera): StarFieldHandle {
  // Allocate all buffers up front
  const positions = new Float32Array(MAX_STARS * 3)
  const targets = new Float32Array(MAX_STARS * 3)
  const sizes = new Float32Array(MAX_STARS)
  const colors = new Float32Array(MAX_STARS * 3)
  const progresses = new Float32Array(MAX_STARS)
  const initialPositions = new Float32Array(MAX_STARS * 3)

  // 4 color tints by index hash — stars ignite from white toward their tint
  const tints: [number, number, number][] = [
    [0.659, 0.847, 1.0],   // ice blue  #A8D8FF
    [1.0, 0.827, 0.431],   // gold      #FFD36E
    [1.0, 0.549, 0.380],   // rose      #FF8C61
    [0.627, 0.420, 1.0],   // violet    #A06BFF
  ]

  // Fill initial random positions
  for (let i = 0; i < MAX_STARS; i++) {
    const [x, y, z] = randomSpherePoint(5)
    positions[i * 3] = x
    positions[i * 3 + 1] = y
    positions[i * 3 + 2] = z
    initialPositions[i * 3] = x
    initialPositions[i * 3 + 1] = y
    initialPositions[i * 3 + 2] = z

    targets[i * 3] = x
    targets[i * 3 + 1] = y
    targets[i * 3 + 2] = z

    sizes[i] = rand(1.5, 4.0)
    progresses[i] = 0

    const tint = tints[i % 4]!
    colors[i * 3]     = tint[0]
    colors[i * 3 + 1] = tint[1]
    colors[i * 3 + 2] = tint[2]
  }

  const geometry = new THREE.BufferGeometry()
  const posAttr = new THREE.BufferAttribute(positions, 3)
  posAttr.setUsage(THREE.DynamicDrawUsage)
  geometry.setAttribute('position', posAttr)

  const targetAttr = new THREE.BufferAttribute(targets, 3)
  targetAttr.setUsage(THREE.DynamicDrawUsage)
  geometry.setAttribute('aTarget', targetAttr)

  const sizeAttr = new THREE.BufferAttribute(sizes, 1)
  geometry.setAttribute('aSize', sizeAttr)

  const colorAttr = new THREE.BufferAttribute(colors, 3)
  geometry.setAttribute('aColor', colorAttr)

  const progressAttr = new THREE.BufferAttribute(progresses, 1)
  progressAttr.setUsage(THREE.DynamicDrawUsage)
  geometry.setAttribute('aProgress', progressAttr)

  const uniforms = {
    uTime: { value: 0 },
    uPixelRatio: { value: getPixelRatio() },
    uNameActive: { value: false },
    uGradientTime: { value: 0 },
  }

  const material = new THREE.ShaderMaterial({
    vertexShader: vertShader,
    fragmentShader: fragShader,
    uniforms,
    transparent: true,
    depthWrite: false,
  })

  const points = new THREE.Points(geometry, material)
  scene.add(points)

  let activeCount = 0
  let currentAnim: Animation | null = null
  let handle_onStarIgnited: (() => void) | null = null
  let isDisposed = false
  // Time source injected from ShowPage so animations use audioCtx.currentTime
  let getTime: () => number = () => performance.now() / 1000
  // Track last text star positions for sparkles
  let lastTextTargets: Float32Array | null = null
  let lastTextStarCount = 0

  function setTimeSource(fn: () => number): void {
    getTime = fn
  }

  // Tracks which stars have fired onStarIgnited (across tick calls)
  let ignitedCountRef = 0

  function igniteStars(count: number, durationSeconds: number): void {
    const n = Math.min(count, MAX_STARS)
    activeCount = n

    const staggerOffsets = new Float32Array(n)
    for (let i = 0; i < n; i++) {
      // Set random target within sphere radius 4.5
      const [x, y, z] = randomSpherePoint(4.5)
      targets[i * 3] = x
      targets[i * 3 + 1] = y
      targets[i * 3 + 2] = z

      // Staggered start: each star starts at a slightly different time
      staggerOffsets[i] = rand(0, durationSeconds * 0.6)
    }
    targetAttr.needsUpdate = true

    ignitedCountRef = 0
    currentAnim = {
      type: 'ignite',
      startTime: -1, // will be set on first tick
      duration: durationSeconds,
      staggerOffsets,
      ignitedFlags: new Uint8Array(n),
    }
  }

  function swirl(progress: number): void {
    // Clear any running ignite animation so swirl takes over
    if (currentAnim?.type === 'ignite') currentAnim = null
    const n = activeCount
    for (let i = 0; i < n; i++) {
      const angle = (i / n) * Math.PI * 6 + progress * Math.PI * 2
      const radius = 2.5 * (1 - progress * 0.3)
      const height = (i / n - 0.5) * 4

      targets[i * 3] = Math.cos(angle) * radius
      targets[i * 3 + 1] = height
      targets[i * 3 + 2] = Math.sin(angle) * radius

      progresses[i] = progress
    }
    targetAttr.needsUpdate = true
    progressAttr.needsUpdate = true
  }

  function formText(textPositions: Array<{ x: number; y: number }>): void {
    const n = Math.min(textPositions.length, activeCount)
    const textTargets = new Float32Array(n * 3)
    for (let i = 0; i < n; i++) {
      const p = textPositions[i]!
      textTargets[i * 3] = p.x
      textTargets[i * 3 + 1] = p.y
      textTargets[i * 3 + 2] = 0
    }
    // Store for getNameStarPositions
    lastTextTargets = textTargets
    lastTextStarCount = n

    // Copy current progress values into positions (blend from where they are)
    for (let i = 0; i < n; i++) {
      const cp = progresses[i]!
      const tx = targets[i * 3]!
      const ty = targets[i * 3 + 1]!
      const tz = targets[i * 3 + 2]!
      positions[i * 3] = positions[i * 3]! * (1 - cp) + tx * cp
      positions[i * 3 + 1] = positions[i * 3 + 1]! * (1 - cp) + ty * cp
      positions[i * 3 + 2] = positions[i * 3 + 2]! * (1 - cp) + tz * cp
      progresses[i] = 0
    }

    // Scatter remaining stars to random sky positions so they don't form a visible spiral
    for (let i = n; i < activeCount; i++) {
      const cp = progresses[i]!
      const tx = targets[i * 3]!
      const ty = targets[i * 3 + 1]!
      const tz = targets[i * 3 + 2]!
      positions[i * 3] = positions[i * 3]! * (1 - cp) + tx * cp
      positions[i * 3 + 1] = positions[i * 3 + 1]! * (1 - cp) + ty * cp
      positions[i * 3 + 2] = positions[i * 3 + 2]! * (1 - cp) + tz * cp
      progresses[i] = 0
      // Random sky position: spread across visible frustum, z behind text plane
      targets[i * 3] = (Math.random() * 2 - 1) * 5
      targets[i * 3 + 1] = (Math.random() * 2 - 1) * 3
      targets[i * 3 + 2] = -(2 + Math.random() * 6)
    }
    posAttr.needsUpdate = true
    targetAttr.needsUpdate = true
    progressAttr.needsUpdate = true

    currentAnim = {
      type: 'formText',
      startTime: -1,
      duration: 2.0,
      textTargets,
      textTargetZ: undefined,
    }
  }

  async function formNumber(text: string): Promise<void> {
    const positions2d = await textToStarPositions(
      text,
      'Fraunces, Amiri, sans-serif',
      window.innerWidth,
      window.innerHeight,
      activeCount,
      camera.position.z,
    )
    formText(positions2d)
  }

  function fallAsSnow(): void {
    const n = activeCount
    for (let i = 0; i < n; i++) {
      const cp = progresses[i]!
      const tx = targets[i * 3]!
      const ty = targets[i * 3 + 1]!
      const tz = targets[i * 3 + 2]!
      positions[i * 3] = positions[i * 3]! * (1 - cp) + tx * cp
      positions[i * 3 + 1] = positions[i * 3 + 1]! * (1 - cp) + ty * cp
      positions[i * 3 + 2] = positions[i * 3 + 2]! * (1 - cp) + tz * cp
      progresses[i] = 0

      // Target: same x ± small random, y = -3 (below screen), random z
      targets[i * 3] = positions[i * 3]! + rand(-0.3, 0.3)
      targets[i * 3 + 1] = -3
      targets[i * 3 + 2] = rand(-2, 2)
    }
    posAttr.needsUpdate = true
    targetAttr.needsUpdate = true
    progressAttr.needsUpdate = true

    currentAnim = {
      type: 'fallAsSnow',
      startTime: -1,
      duration: 7.0,
    }
  }

  function reset(): void {
    currentAnim = null
    activeCount = 0
    ignitedCountRef = 0
    for (let i = 0; i < MAX_STARS; i++) {
      progresses[i] = 0
      positions[i * 3] = initialPositions[i * 3]!
      positions[i * 3 + 1] = initialPositions[i * 3 + 1]!
      positions[i * 3 + 2] = initialPositions[i * 3 + 2]!
      targets[i * 3] = initialPositions[i * 3]!
      targets[i * 3 + 1] = initialPositions[i * 3 + 1]!
      targets[i * 3 + 2] = initialPositions[i * 3 + 2]!
    }
    posAttr.needsUpdate = true
    targetAttr.needsUpdate = true
    progressAttr.needsUpdate = true
  }

  function setStarCount(n: number): void {
    activeCount = Math.min(n, MAX_STARS)
    geometry.setDrawRange(0, activeCount)
  }

  function tick(time: number, _delta: number): void {
    uniforms.uTime.value = time

    if (!currentAnim) return

    // Set startTime on first tick
    if (currentAnim.startTime < 0) {
      currentAnim.startTime = time
    }

    const elapsed = time - currentAnim.startTime
    const { type, duration } = currentAnim

    if (type === 'ignite') {
      const { staggerOffsets, ignitedFlags } = currentAnim
      if (!staggerOffsets || !ignitedFlags) return

      let needsProgressUpdate = false
      let allDone = true
      for (let i = 0; i < activeCount; i++) {
        const offset = staggerOffsets[i] ?? 0
        const starElapsed = elapsed - offset
        if (starElapsed <= 0) {
          allDone = false
          continue
        }

        const rawT = Math.min(starElapsed / (duration - offset), 1)
        // Ease-in: first 60% slow (Math.pow), last 40% linear rush
        let eased: number
        if (rawT < 0.6) {
          eased = Math.pow(rawT / 0.6, 3) * 0.6
        } else {
          eased = 0.6 + (rawT - 0.6) / 0.4 * 0.4
        }

        if (eased < 1) allDone = false
        progresses[i] = eased
        needsProgressUpdate = true

        // Fire onStarIgnited every 25 stars when they cross 0.5
        if (eased > 0.5 && ignitedFlags[i] === 0) {
          ignitedFlags[i] = 1
          ignitedCountRef++
          if (ignitedCountRef % 25 === 0 && handle_onStarIgnited) {
            handle_onStarIgnited()
          }
        }
      }
      if (needsProgressUpdate) progressAttr.needsUpdate = true
      if (allDone) currentAnim = null

    } else if (type === 'formText') {
      const { textTargets } = currentAnim
      if (!textTargets) return

      const t = Math.min(elapsed / duration, 1)
      // Smooth ease-in-out
      const eased = t < 0.5 ? 2 * t * t : -1 + (4 - 2 * t) * t
      const n = Math.min(textTargets.length / 3, activeCount)

      for (let i = 0; i < n; i++) {
        const tx = textTargets[i * 3]!
        const ty = textTargets[i * 3 + 1]!
        const tz = textTargets[i * 3 + 2]!
        targets[i * 3] = tx
        targets[i * 3 + 1] = ty
        targets[i * 3 + 2] = tz ?? 0
        progresses[i] = eased
      }
      targetAttr.needsUpdate = true
      progressAttr.needsUpdate = true

      if (t >= 1) currentAnim = null

    } else if (type === 'fallAsSnow') {
      const t = Math.min(elapsed / duration, 1)
      const eased = t < 0.5 ? 2 * t * t : -1 + (4 - 2 * t) * t

      for (let i = 0; i < activeCount; i++) {
        progresses[i] = eased
      }
      progressAttr.needsUpdate = true

      if (t >= 1) currentAnim = null
    }
  }

  // Inline shaders for firework Points (separate from main star shader so opacity is independent)
  const FW_VERT = `
    attribute float aSize;
    attribute vec3 aColor;
    attribute vec3 aTarget;
    attribute float aProgress;
    uniform float uGlobalAlpha;
    uniform float uPixelRatio;
    varying vec3 vColor;
    varying float vAlpha;
    void main() {
      vec3 pos = mix(position, aTarget, aProgress);
      vec4 mvPos = modelViewMatrix * vec4(pos, 1.0);
      gl_Position = projectionMatrix * mvPos;
      gl_PointSize = max(aSize * (8.0 * uPixelRatio / -mvPos.z), 1.0);
      vColor = aColor;
      vAlpha = uGlobalAlpha;
    }
  `
  const FW_FRAG = `
    varying vec3 vColor;
    varying float vAlpha;
    void main() {
      float d = length(gl_PointCoord - vec2(0.5));
      if (d > 0.5) discard;
      float alpha = (1.0 - smoothstep(0.2, 0.5, d)) * vAlpha;
      gl_FragColor = vec4(vColor, alpha);
    }
  `

  function spawnFirework(x: number, y: number, z: number, color: string, particleCount = 120): void {
    const col = new THREE.Color(color)
    const count = particleCount

    const fwPos = new Float32Array(count * 3)
    const fwTarget = new Float32Array(count * 3)
    const fwColors = new Float32Array(count * 3)
    const fwSizes = new Float32Array(count)
    const fwProgArr = new Float32Array(count)

    for (let i = 0; i < count; i++) {
      fwPos[i * 3] = x
      fwPos[i * 3 + 1] = y
      fwPos[i * 3 + 2] = z

      const theta = Math.random() * Math.PI * 2
      const phi = Math.acos(2 * Math.random() - 1)
      const r = 4.0  // doubled velocity spread
      fwTarget[i * 3] = x + r * Math.sin(phi) * Math.cos(theta)
      fwTarget[i * 3 + 1] = y + r * Math.sin(phi) * Math.sin(theta)
      fwTarget[i * 3 + 2] = z + r * Math.cos(phi)

      fwColors[i * 3] = col.r
      fwColors[i * 3 + 1] = col.g
      fwColors[i * 3 + 2] = col.b
      fwSizes[i] = 3.75  // size × 1.5
    }

    const fwGeo = new THREE.BufferGeometry()
    const fwPosAttr = new THREE.BufferAttribute(fwPos, 3)
    fwPosAttr.setUsage(THREE.DynamicDrawUsage)
    fwGeo.setAttribute('position', fwPosAttr)
    fwGeo.setAttribute('aTarget', new THREE.BufferAttribute(fwTarget, 3))
    fwGeo.setAttribute('aSize', new THREE.BufferAttribute(fwSizes, 1))
    fwGeo.setAttribute('aColor', new THREE.BufferAttribute(fwColors, 3))
    const fwProgAttr = new THREE.BufferAttribute(fwProgArr, 1)
    fwProgAttr.setUsage(THREE.DynamicDrawUsage)
    fwGeo.setAttribute('aProgress', fwProgAttr)

    const fwMat = new THREE.ShaderMaterial({
      vertexShader: FW_VERT,
      fragmentShader: FW_FRAG,
      uniforms: { uGlobalAlpha: { value: 0.0 }, uPixelRatio: { value: getPixelRatio() } },
      transparent: true,
      depthWrite: false,
    })

    const fwPoints = new THREE.Points(fwGeo, fwMat)
    scene.add(fwPoints)

    // Core flash: single bright point at origin that fades in 0.3s then disappears
    const corePos = new Float32Array([x, y, z])
    const coreProg = new Float32Array([0])
    const coreGeo = new THREE.BufferGeometry()
    const corePosAttr = new THREE.BufferAttribute(corePos, 3)
    coreGeo.setAttribute('position', corePosAttr)
    coreGeo.setAttribute('aTarget', new THREE.BufferAttribute(corePos.slice(), 3))
    coreGeo.setAttribute('aSize', new THREE.BufferAttribute(new Float32Array([40]), 1))
    coreGeo.setAttribute('aColor', new THREE.BufferAttribute(new Float32Array([col.r, col.g, col.b]), 3))
    const coreProgAttr = new THREE.BufferAttribute(coreProg, 1)
    coreProgAttr.setUsage(THREE.DynamicDrawUsage)
    coreGeo.setAttribute('aProgress', coreProgAttr)
    const coreMat = new THREE.ShaderMaterial({
      vertexShader: FW_VERT,
      fragmentShader: FW_FRAG,
      uniforms: { uGlobalAlpha: { value: 1.0 }, uPixelRatio: { value: getPixelRatio() } },
      transparent: true,
      depthWrite: false,
    })
    const corePoints = new THREE.Points(coreGeo, coreMat)
    scene.add(corePoints)

    const expandDuration = 1.5
    const fadeDuration = 0.5
    const totalDuration = expandDuration + fadeDuration
    const coreFlashDuration = 0.3
    const startS = getTime()

    function animateFw() {
      const elapsed = getTime() - startS
      if (isDisposed || elapsed >= totalDuration) {
        scene.remove(fwPoints)
        fwGeo.dispose()
        fwMat.dispose()
        return
      }
      if (elapsed < expandDuration) {
        const rawT = elapsed / expandDuration
        // cubic ease-out: 1 - (1-t)^3
        const eased = 1 - Math.pow(1 - rawT, 3)
        for (let i = 0; i < count; i++) fwProgArr[i] = eased
        fwProgAttr.needsUpdate = true
        fwMat.uniforms.uGlobalAlpha.value = 1.0
      } else {
        // fully expanded, fade out
        for (let i = 0; i < count; i++) fwProgArr[i] = 1.0
        fwProgAttr.needsUpdate = true
        fwMat.uniforms.uGlobalAlpha.value = 1.0 - (elapsed - expandDuration) / fadeDuration
      }
      requestAnimationFrame(animateFw)
    }
    requestAnimationFrame(animateFw)

    function animateCore() {
      const elapsed = getTime() - startS
      if (isDisposed || elapsed >= coreFlashDuration) {
        scene.remove(corePoints)
        coreGeo.dispose()
        coreMat.dispose()
        return
      }
      // Fade in then out within 0.3s: peak at 0.15s
      const t = elapsed / coreFlashDuration
      const alpha = t < 0.5 ? t * 2 : (1 - t) * 2
      coreMat.uniforms.uGlobalAlpha.value = alpha
      requestAnimationFrame(animateCore)
    }
    requestAnimationFrame(animateCore)
  }

  function ndcToWorld(ndc: { x: number; y: number }, worldZ: number): THREE.Vector3 {
    const v = new THREE.Vector3(ndc.x, ndc.y, -1)
    v.unproject(camera)
    const camPos = camera.position
    const dir = new THREE.Vector3().subVectors(v, camPos).normalize()
    const tParam = dir.z !== 0 ? (worldZ - camPos.z) / dir.z : 0
    return new THREE.Vector3(
      camPos.x + dir.x * tParam,
      camPos.y + dir.y * tParam,
      worldZ,
    )
  }

  function spawnReturnStar(fromNDC: { x: number; y: number }, toNDC: { x: number; y: number }): void {
    const targetZ = 3
    // Convert both NDC positions to world coordinates at the same z plane
    const from = ndcToWorld(fromNDC, targetZ)
    const to = ndcToWorld(toNDC, targetZ)

    const sx = from.x
    const sy = from.y
    const sz = from.z
    const tx = to.x
    const ty = to.y
    const tz = to.z

    const rsPos = new Float32Array([sx, sy, sz])
    const rsTarget = new Float32Array([tx, ty, tz])
    const rsGeo = new THREE.BufferGeometry()
    const rsPosAttr = new THREE.BufferAttribute(rsPos, 3)
    rsPosAttr.setUsage(THREE.DynamicDrawUsage)
    rsGeo.setAttribute('position', rsPosAttr)
    rsGeo.setAttribute('aTarget', new THREE.BufferAttribute(rsTarget, 3))
    rsGeo.setAttribute('aSize', new THREE.BufferAttribute(new Float32Array([5.0]), 1))
    const col = new THREE.Color('#ffd700')
    rsGeo.setAttribute('aColor', new THREE.BufferAttribute(new Float32Array([col.r, col.g, col.b]), 3))
    const rsProg = new Float32Array([0])
    const rsProgAttr = new THREE.BufferAttribute(rsProg, 1)
    rsProgAttr.setUsage(THREE.DynamicDrawUsage)
    rsGeo.setAttribute('aProgress', rsProgAttr)

    const rsMat = new THREE.ShaderMaterial({
      vertexShader: vertShader,
      fragmentShader: fragShader,
      uniforms: { uTime: { value: 0 }, uNameActive: { value: false }, uGradientTime: { value: 0 } },
      transparent: true,
      depthWrite: false,
    })

    const rsPoints = new THREE.Points(rsGeo, rsMat)
    scene.add(rsPoints)

    const duration = 5.0
    const startS = getTime()

    function animateReturn() {
      const elapsed = getTime() - startS
      const t = Math.min(elapsed / duration, 1)
      // cubic ease-out
      rsProg[0] = 1 - Math.pow(1 - t, 3)
      rsProgAttr.needsUpdate = true
      rsMat.uniforms.uTime.value = elapsed
      if (!isDisposed && t < 1) {
        requestAnimationFrame(animateReturn)
      } else {
        scene.remove(rsPoints)
        rsGeo.dispose()
        rsMat.dispose()
      }
    }
    requestAnimationFrame(animateReturn)
  }

  function setNameGradient(active: boolean): void {
    uniforms.uNameActive.value = active
  }

  function tickGradient(time: number): void {
    uniforms.uGradientTime.value = time
  }

  function getNameStarPositions(): { x: number; y: number; z: number }[] {
    if (!lastTextTargets) return []
    const result: { x: number; y: number; z: number }[] = []
    for (let i = 0; i < lastTextStarCount; i++) {
      result.push({
        x: lastTextTargets[i * 3]!,
        y: lastTextTargets[i * 3 + 1]!,
        z: lastTextTargets[i * 3 + 2]!,
      })
    }
    return result
  }

  function dispose(): void {
    isDisposed = true
    currentAnim = null
    scene.remove(points)
    geometry.dispose()
    material.dispose()
  }

  const handle: StarFieldHandle = {
    igniteStars,
    swirl,
    formText,
    formNumber,
    fallAsSnow,
    reset,
    setStarCount,
    setCameraZ(z: number) { camera.position.z = z },
    getCameraZ() { return camera.position.z },
    tick,
    spawnFirework,
    spawnReturnStar: (fromNDC: { x: number; y: number }, toNDC: { x: number; y: number }) => spawnReturnStar(fromNDC, toNDC),
    setTimeSource,
    getScene() { return { scene, camera } },
    dispose,
    setNameGradient,
    tickGradient,
    getNameStarPositions,
    get onStarIgnited() {
      return handle_onStarIgnited
    },
    set onStarIgnited(v: (() => void) | null) {
      handle_onStarIgnited = v
    },
  }

  return handle
}
