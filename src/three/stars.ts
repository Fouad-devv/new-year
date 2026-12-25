import * as THREE from 'three'
import vertShader from './shaders/stars.vert.glsl?raw'
import fragShader from './shaders/stars.frag.glsl?raw'
import { textToStarPositions } from './textToStars'

export interface StarFieldHandle {
  igniteStars(count: number, durationSeconds: number): void
  swirl(progress: number): void
  formText(positions: Array<{ x: number; y: number }>): void
  formNumber(text: string, viewportWidth: number, viewportHeight: number): Promise<void>
  fallAsSnow(): void
  reset(): void
  setStarCount(n: number): void
  setCameraZ(z: number): void
  tick(time: number, delta: number): void
  onStarIgnited: (() => void) | null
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

    // ~15% gold, rest white
    if (Math.random() < 0.15) {
      colors[i * 3] = 1.0
      colors[i * 3 + 1] = 0.843
      colors[i * 3 + 2] = 0.0
    } else {
      colors[i * 3] = 0.91
      colors[i * 3 + 1] = 0.956
      colors[i * 3 + 2] = 1.0
    }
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
    posAttr.needsUpdate = true
    progressAttr.needsUpdate = true

    currentAnim = {
      type: 'formText',
      startTime: -1,
      duration: 2.0,
      textTargets,
      textTargetZ: undefined,
    }
  }

  async function formNumber(
    text: string,
    viewportWidth: number,
    viewportHeight: number,
  ): Promise<void> {
    const positions2d = await textToStarPositions(
      text,
      'Fraunces, Amiri, sans-serif',
      viewportWidth,
      viewportHeight,
      activeCount,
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
      for (let i = 0; i < activeCount; i++) {
        const offset = staggerOffsets[i] ?? 0
        const starElapsed = elapsed - offset
        if (starElapsed <= 0) continue

        const rawT = Math.min(starElapsed / (duration - offset), 1)
        // Ease-in: first 60% slow (Math.pow), last 40% linear rush
        let eased: number
        if (rawT < 0.6) {
          eased = Math.pow(rawT / 0.6, 3) * 0.6
        } else {
          eased = 0.6 + (rawT - 0.6) / 0.4 * 0.4
        }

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

  const handle: StarFieldHandle = {
    igniteStars,
    swirl,
    formText,
    formNumber,
    fallAsSnow,
    reset,
    setStarCount,
    setCameraZ(z: number) { camera.position.z = z },
    tick,
    get onStarIgnited() {
      return handle_onStarIgnited
    },
    set onStarIgnited(v: (() => void) | null) {
      handle_onStarIgnited = v
    },
  }

  return handle
}
