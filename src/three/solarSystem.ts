import * as THREE from 'three'

export interface SolarSystemHandle {
  dispose(): void
  setFormFocused(focused: boolean): void
  flyToEarth(): void
  startFlight(onApproachEarth: () => void): void
  onPlanetLabel?: (name: string, opacity: number) => void
}

const INIT_CAM_POS = new THREE.Vector3(25, 8, 55)
const INIT_CAM_TARGET = new THREE.Vector3(0, 0, 20)

const PLANETS_DATA = [
  { name: 'Mercury', orbitR: 20,  radius: 0.4, segs: 16, tex: '2k_mercury.jpg',      angle: 0 },
  { name: 'Venus',   orbitR: 32,  radius: 0.7, segs: 16, tex: '2k_venus_surface.jpg', angle: Math.PI * 2 / 9 },
  { name: 'Earth',   orbitR: 46,  radius: 1.0, segs: 32, tex: '2k_earth_daymap.jpg',  angle: Math.PI * 4 / 9 },
  { name: 'Mars',    orbitR: 62,  radius: 0.6, segs: 16, tex: '2k_mars.jpg',          angle: Math.PI * 6 / 9 },
  { name: 'Jupiter', orbitR: 90,  radius: 3.5, segs: 16, tex: '2k_jupiter.jpg',       angle: Math.PI * 8 / 9 },
  { name: 'Saturn',  orbitR: 120, radius: 2.8, segs: 16, tex: '2k_saturn.jpg',        angle: Math.PI * 10 / 9 },
  { name: 'Uranus',  orbitR: 148, radius: 1.4, segs: 8,  tex: '2k_uranus.jpg',        angle: Math.PI * 12 / 9 },
  { name: 'Neptune', orbitR: 170, radius: 1.3, segs: 8,  tex: '2k_neptune.jpg',       angle: Math.PI * 14 / 9 },
] as const

function makeSunGlowSprite(THREE_ref: typeof THREE): THREE.Sprite {
  const size = 256
  const cv = document.createElement('canvas')
  cv.width = size; cv.height = size
  const ctx = cv.getContext('2d')!
  const grad = ctx.createRadialGradient(size/2, size/2, 0, size/2, size/2, size/2)
  grad.addColorStop(0, 'rgba(255, 240, 180, 0.8)')
  grad.addColorStop(0.3, 'rgba(255, 200, 80, 0.3)')
  grad.addColorStop(1, 'rgba(255, 150, 0, 0)')
  ctx.fillStyle = grad
  ctx.fillRect(0, 0, size, size)
  const tex = new THREE_ref.CanvasTexture(cv)
  const mat = new THREE_ref.SpriteMaterial({ map: tex, transparent: true, depthWrite: false })
  const sprite = new THREE_ref.Sprite(mat)
  sprite.scale.set(40, 40, 1)
  return sprite
}

export function createSolarSystem(canvas: HTMLCanvasElement): SolarSystemHandle {
  // --- Renderer ---
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance', alpha: false })
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
  renderer.setSize(window.innerWidth, window.innerHeight)
  renderer.shadowMap.enabled = false

  // --- Scene ---
  const scene = new THREE.Scene()

  // --- Camera ---
  const camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.1, 1200)
  camera.position.copy(INIT_CAM_POS)
  camera.lookAt(INIT_CAM_TARGET)

  // Keep camera's yaw/pitch in euler angles for manual control
  // We'll track spherical direction manually via a look-at target
  const camYaw = { value: 0 }
  const camPitch = { value: 0 }

  // Compute initial yaw/pitch from initial camera direction
  const initDir = INIT_CAM_TARGET.clone().sub(INIT_CAM_POS).normalize()
  camYaw.value = Math.atan2(initDir.x, initDir.z)
  camPitch.value = Math.asin(Math.min(1, Math.max(-1, initDir.y)))

  // --- Lights ---
  const sunLight = new THREE.PointLight(0xffffff, 2.5, 500)
  sunLight.position.set(0, 0, 0)
  scene.add(sunLight)
  const ambient = new THREE.AmbientLight(0x111122, 0.3)
  scene.add(ambient)

  // --- Texture loader ---
  const loader = new THREE.TextureLoader()
  const basePath = '/textures/'
  function loadTex(name: string, cb?: (t: THREE.Texture) => void): THREE.Texture {
    const t = loader.load(basePath + name, cb)
    t.colorSpace = THREE.SRGBColorSpace
    return t
  }

  // --- Background Milky Way ---
  const bgGeo = new THREE.SphereGeometry(900, 32, 16)
  const bgMat = new THREE.MeshBasicMaterial({ map: loadTex('2k_stars_milky_way.jpg'), side: THREE.BackSide })
  scene.add(new THREE.Mesh(bgGeo, bgMat))

  // --- Sun ---
  const sunGeo = new THREE.SphereGeometry(8, 32, 32)
  const sunMat = new THREE.MeshBasicMaterial({ map: loadTex('2k_sun.jpg'), color: 0xffffcc })
  const sunMesh = new THREE.Mesh(sunGeo, sunMat)
  scene.add(sunMesh)
  const glowSprite = makeSunGlowSprite(THREE)
  scene.add(glowSprite)

  // --- Earth shader ---
  const earthVertGLSL = `
varying vec2 vUv;
varying vec3 vNormal;
varying vec3 vWorldPos;
void main() {
  vUv = uv;
  vNormal = normalize(normalMatrix * normal);
  vWorldPos = (modelMatrix * vec4(position, 1.0)).xyz;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`

  const earthFragGLSL = `
uniform sampler2D uDayMap;
uniform sampler2D uNightMap;
uniform sampler2D uClouds;
uniform vec3 uSunPos;
uniform float uCloudOffset;
varying vec2 vUv;
varying vec3 vNormal;
varying vec3 vWorldPos;
void main() {
  vec3 toSun = normalize(uSunPos - vWorldPos);
  float sunDot = dot(vNormal, toSun);
  float dayFactor = smoothstep(-0.1, 0.4, sunDot);
  vec4 dayColor = texture2D(uDayMap, vUv);
  vec4 nightColor = texture2D(uNightMap, vUv);
  vec2 cloudUv = vec2(vUv.x + uCloudOffset, vUv.y);
  float cloud = texture2D(uClouds, cloudUv).r;
  vec4 base = mix(nightColor * 0.3, dayColor, dayFactor);
  base.rgb = mix(base.rgb, vec3(1.0, 1.0, 0.95), cloud * dayFactor * 0.4);
  gl_FragColor = vec4(base.rgb, 1.0);
}`

  const earthDayTex   = loadTex('2k_earth_daymap.jpg')
  const earthNightTex = loadTex('2k_earth_nightmap.jpg')
  const earthCloudTex = loadTex('2k_earth_clouds.jpg')
  let cloudOffset = 0

  const earthMat = new THREE.ShaderMaterial({
    uniforms: {
      uDayMap:      { value: earthDayTex },
      uNightMap:    { value: earthNightTex },
      uClouds:      { value: earthCloudTex },
      uSunPos:      { value: new THREE.Vector3(0, 0, 0) },
      uCloudOffset: { value: 0 },
    },
    vertexShader: earthVertGLSL,
    fragmentShader: earthFragGLSL,
  })

  // --- Planet meshes ---
  type PlanetEntry = { mesh: THREE.Mesh; name: string; radius: number }
  const planetMeshes: PlanetEntry[] = []

  let earthMesh!: THREE.Mesh
  let saturnMesh!: THREE.Mesh
  let moonMesh!: THREE.Mesh
  let moonAngle = 1.2

  for (const pd of PLANETS_DATA) {
    const x = Math.sin(pd.angle) * pd.orbitR
    const z = Math.cos(pd.angle) * pd.orbitR

    if (pd.name === 'Earth') {
      const geo = new THREE.SphereGeometry(pd.radius, pd.segs, pd.segs)
      earthMesh = new THREE.Mesh(geo, earthMat)
      earthMesh.position.set(x, 0, z)
      scene.add(earthMesh)
      planetMeshes.push({ mesh: earthMesh, name: 'Earth', radius: pd.radius })

      // Moon
      const moonGeo = new THREE.SphereGeometry(0.27, 16, 16)
      const moonMat = new THREE.MeshStandardMaterial({ map: loadTex('2k_moon.jpg') })
      moonMesh = new THREE.Mesh(moonGeo, moonMat)
      scene.add(moonMesh)
      planetMeshes.push({ mesh: moonMesh, name: 'Moon', radius: 0.27 })
      continue
    }

    if (pd.name === 'Saturn') {
      const geo = new THREE.SphereGeometry(pd.radius, pd.segs, pd.segs)
      const mat = new THREE.MeshStandardMaterial({ map: loadTex(pd.tex) })
      saturnMesh = new THREE.Mesh(geo, mat)
      saturnMesh.position.set(x, 0, z)
      scene.add(saturnMesh)
      planetMeshes.push({ mesh: saturnMesh, name: 'Saturn', radius: pd.radius })

      // Rings
      const ringGeo = new THREE.RingGeometry(3.5, 6.5, 64)
      // Fix RingGeometry UVs so the texture maps radially
      const pos = ringGeo.attributes.position as THREE.BufferAttribute
      const uv  = ringGeo.attributes.uv as THREE.BufferAttribute
      const v3  = new THREE.Vector3()
      for (let i = 0; i < pos.count; i++) {
        v3.fromBufferAttribute(pos, i)
        uv.setXY(i, (v3.length() - 3.5) / 3, 0.5)
      }
      const ringTex = loadTex('2k_saturn_ring_alpha.png')
      ringTex.colorSpace = THREE.NoColorSpace
      const ringMat = new THREE.MeshBasicMaterial({
        map: ringTex, alphaMap: ringTex, transparent: true,
        side: THREE.DoubleSide, depthWrite: false,
      })
      const ring = new THREE.Mesh(ringGeo, ringMat)
      ring.rotation.x = -Math.PI * 0.4
      saturnMesh.add(ring)
      continue
    }

    const geo = new THREE.SphereGeometry(pd.radius, pd.segs, pd.segs)
    const mat = new THREE.MeshStandardMaterial({ map: loadTex(pd.tex) })
    const mesh = new THREE.Mesh(geo, mat)
    mesh.position.set(x, 0, z)
    scene.add(mesh)
    planetMeshes.push({ mesh, name: pd.name, radius: pd.radius })
  }

  // --- Controls state ---
  let formFocused = false
  const keys: Record<string, boolean> = {}
  let isDragging = false
  let dragStartX = 0
  let dragStartY = 0
  let totalDragDist = 0
  let lastInputTime = performance.now()
  let driftActive = false

  // Fly animation state (planet-click, 2s)
  let flyActive = false
  let flyStartPos = new THREE.Vector3()
  let flyTargetPos = new THREE.Vector3()
  let flyStartYaw = 0
  let flyStartPitch = 0
  let flyTargetYaw = 0
  let flyTargetPitch = 0
  let flyProgress = 0
  const FLY_DURATION = 2.0  // seconds

  // Cinematic flight state (login → Earth dive, 5.5s)
  let cinActive = false
  let cinStartTime = 0
  const CIN_DURATION = 5.5
  let cinOnApproach: (() => void) | null = null
  let cinApproachFired = false
  const cinStartPos = new THREE.Vector3()
  const cinCtrl1 = new THREE.Vector3()
  const cinCtrl2 = new THREE.Vector3()
  const cinEarthPos = new THREE.Vector3()

  let labelTimeout: ReturnType<typeof setTimeout> | null = null

  const handle: SolarSystemHandle = {
    onPlanetLabel: undefined,
    dispose,
    setFormFocused(f) { formFocused = f },
    flyToEarth() {
      startFly(INIT_CAM_POS, INIT_CAM_TARGET)
    },
    startFlight(onApproachEarth) {
      flyActive = false
      cinActive = true
      cinApproachFired = false
      cinStartTime = performance.now()
      cinOnApproach = onApproachEarth

      cinStartPos.copy(camera.position)
      cinEarthPos.copy(earthMesh.position)

      // Control point 1: arc upward between start and Earth
      cinCtrl1.set(
        cinStartPos.x * 0.55 + cinEarthPos.x * 0.45,
        Math.max(cinStartPos.y, 5) + 12,
        cinStartPos.z * 0.55 + cinEarthPos.z * 0.45,
      )
      // Control point 2: approach Earth from above-front (10 units out)
      const toEarth = cinEarthPos.clone().sub(cinStartPos).normalize()
      cinCtrl2.copy(cinEarthPos).addScaledVector(toEarth, -10).add(new THREE.Vector3(0, 3, 0))
    },
  }

  function startFly(targetPos: THREE.Vector3, lookAt: THREE.Vector3) {
    flyStartPos = camera.position.clone()
    flyTargetPos = targetPos.clone()
    const dir = lookAt.clone().sub(targetPos).normalize()
    flyTargetYaw   = Math.atan2(dir.x, dir.z)
    flyTargetPitch = Math.asin(Math.min(1, Math.max(-1, dir.y)))
    flyStartYaw    = camYaw.value
    flyStartPitch  = camPitch.value
    flyProgress    = 0
    flyActive      = true
    lastInputTime  = performance.now()
  }

  function showLabel(name: string) {
    handle.onPlanetLabel?.(name, 1)
    if (labelTimeout) clearTimeout(labelTimeout)
    labelTimeout = setTimeout(() => handle.onPlanetLabel?.(name, 0), 3000)
  }

  // --- Input handlers ---
  function onKeyDown(e: KeyboardEvent) {
    keys[e.key.toLowerCase()] = true
    lastInputTime = performance.now()
    driftActive = false
  }
  function onKeyUp(e: KeyboardEvent) {
    keys[e.key.toLowerCase()] = false
  }

  function onMouseDown(e: MouseEvent) {
    if (e.button !== 0) return
    isDragging = true
    dragStartX = e.clientX
    dragStartY = e.clientY
    totalDragDist = 0
    lastInputTime = performance.now()
    driftActive = false
  }
  function onMouseMove(e: MouseEvent) {
    if (!isDragging) return
    const dx = e.clientX - dragStartX
    const dy = e.clientY - dragStartY
    totalDragDist += Math.abs(dx) + Math.abs(dy)
    camYaw.value   -= dx * 0.002
    camPitch.value  = Math.max(-Math.PI/2 + 0.05, Math.min(Math.PI/2 - 0.05, camPitch.value - dy * 0.002))
    dragStartX = e.clientX
    dragStartY = e.clientY
    lastInputTime = performance.now()
    driftActive = false
    flyActive = false
  }
  function onMouseUp(e: MouseEvent) {
    if (!isDragging) return
    isDragging = false
    if (totalDragDist < 5) {
      doRaycast(e.clientX, e.clientY)
    }
  }

  function onWheel(e: WheelEvent) {
    e.preventDefault()
    const speed = 0.08 * 20
    const dir = new THREE.Vector3(
      Math.sin(camYaw.value) * Math.cos(camPitch.value),
      Math.sin(camPitch.value),
      Math.cos(camYaw.value) * Math.cos(camPitch.value)
    )
    camera.position.addScaledVector(dir, -e.deltaY * speed * 0.01)
    lastInputTime = performance.now()
    driftActive = false
    flyActive = false
  }

  // Touch
  let touches: Touch[] = []
  let lastPinchDist = 0
  let touchDragDist = 0
  let touchStartX = 0
  let touchStartY = 0

  function onTouchStart(e: TouchEvent) {
    touches = Array.from(e.touches)
    if (touches.length === 1) {
      touchStartX = touches[0]!.clientX
      touchStartY = touches[0]!.clientY
      touchDragDist = 0
    } else if (touches.length === 2) {
      lastPinchDist = Math.hypot(
        touches[0]!.clientX - touches[1]!.clientX,
        touches[0]!.clientY - touches[1]!.clientY
      )
    }
    lastInputTime = performance.now()
    driftActive = false
    flyActive = false
  }

  function onTouchMove(e: TouchEvent) {
    e.preventDefault()
    const newTouches = Array.from(e.touches)
    if (newTouches.length === 1 && touches.length === 1) {
      const dx = newTouches[0]!.clientX - touchStartX
      const dy = newTouches[0]!.clientY - touchStartY
      touchDragDist += Math.abs(newTouches[0]!.clientX - touches[0]!.clientX) + Math.abs(newTouches[0]!.clientY - touches[0]!.clientY)
      camYaw.value   -= dx * 0.002
      camPitch.value  = Math.max(-Math.PI/2 + 0.05, Math.min(Math.PI/2 - 0.05, camPitch.value - dy * 0.002))
      touchStartX = newTouches[0]!.clientX
      touchStartY = newTouches[0]!.clientY
      lastInputTime = performance.now()
    } else if (newTouches.length === 2 && touches.length === 2) {
      const pinchDist = Math.hypot(
        newTouches[0]!.clientX - newTouches[1]!.clientX,
        newTouches[0]!.clientY - newTouches[1]!.clientY
      )
      const delta = lastPinchDist - pinchDist
      const dir = new THREE.Vector3(
        Math.sin(camYaw.value) * Math.cos(camPitch.value),
        Math.sin(camPitch.value),
        Math.cos(camYaw.value) * Math.cos(camPitch.value)
      )
      camera.position.addScaledVector(dir, -delta * 0.1)
      lastPinchDist = pinchDist
      lastInputTime = performance.now()
    }
    touches = newTouches
  }

  function onTouchEnd(e: TouchEvent) {
    if (e.changedTouches.length === 1 && touches.length === 1 && touchDragDist < 10) {
      doRaycast(touches[0]!.clientX, touches[0]!.clientY)
    }
    touches = Array.from(e.touches)
  }

  // Raycasting
  const raycaster = new THREE.Raycaster()
  function doRaycast(clientX: number, clientY: number) {
    const ndc = new THREE.Vector2(
      (clientX / window.innerWidth) * 2 - 1,
      -((clientY / window.innerHeight) * 2 - 1)
    )
    raycaster.setFromCamera(ndc, camera)
    const hits = raycaster.intersectObjects(planetMeshes.map(p => p.mesh))
    if (hits.length > 0) {
      const hit = hits[0]!
      const entry = planetMeshes.find(p => p.mesh === hit.object)
      if (entry) {
        const offset = camera.position.clone().sub(entry.mesh.position).normalize()
        const targetPos = entry.mesh.position.clone().add(offset.multiplyScalar(entry.radius * 5))
        startFly(targetPos, entry.mesh.position)
        showLabel(entry.name)
      }
    }
  }

  // Resize
  function onResize() {
    camera.aspect = window.innerWidth / window.innerHeight
    camera.updateProjectionMatrix()
    renderer.setSize(window.innerWidth, window.innerHeight)
  }

  canvas.addEventListener('mousedown', onMouseDown)
  canvas.addEventListener('mousemove', onMouseMove)
  canvas.addEventListener('mouseup', onMouseUp)
  canvas.addEventListener('wheel', onWheel, { passive: false })
  canvas.addEventListener('touchstart', onTouchStart, { passive: false })
  canvas.addEventListener('touchmove', onTouchMove, { passive: false })
  canvas.addEventListener('touchend', onTouchEnd)
  window.addEventListener('keydown', onKeyDown)
  window.addEventListener('keyup', onKeyUp)
  window.addEventListener('resize', onResize)

  // --- Animation loop ---
  let rafId = 0
  let lastTime = performance.now()

  function tick() {
    rafId = requestAnimationFrame(tick)
    const now = performance.now()
    const dt = Math.min((now - lastTime) / 1000, 0.1)  // seconds, capped
    lastTime = now

    // Cinematic flight (login → Earth)
    if (cinActive) {
      const elapsed = (now - cinStartTime) / 1000
      const t = Math.min(elapsed / CIN_DURATION, 1)
      // Ease: smoothstep for the first half, power curve for the final dive
      const te = t < 0.6 ? t * t * (3 - 2 * t) : 0.648 + (t - 0.6) * (t - 0.6) * 2.5 * (1 / 0.4)
      const tClamped = Math.min(te, 1)
      const mt = 1 - tClamped

      // Cubic bezier P0→P1→P2→P3
      camera.position.set(
        mt*mt*mt*cinStartPos.x + 3*mt*mt*tClamped*cinCtrl1.x + 3*mt*tClamped*tClamped*cinCtrl2.x + tClamped*tClamped*tClamped*cinEarthPos.x,
        mt*mt*mt*cinStartPos.y + 3*mt*mt*tClamped*cinCtrl1.y + 3*mt*tClamped*tClamped*cinCtrl2.y + tClamped*tClamped*tClamped*cinEarthPos.y,
        mt*mt*mt*cinStartPos.z + 3*mt*mt*tClamped*cinCtrl1.z + 3*mt*tClamped*tClamped*cinCtrl2.z + tClamped*tClamped*tClamped*cinEarthPos.z,
      )
      camera.lookAt(cinEarthPos)

      if (!cinApproachFired && t >= 0.65) {
        cinApproachFired = true
        cinOnApproach?.()
        cinOnApproach = null
      }

      if (t >= 1) cinActive = false

      // Keep planets animated but skip regular controls and collision guard
      sunMesh.rotation.y += 0.0003
      earthMesh.rotation.y += 0.0004
      cloudOffset += 0.00005
      ;(earthMat.uniforms['uCloudOffset'] as { value: number }).value = cloudOffset
      ;(earthMat.uniforms['uSunPos'] as { value: THREE.Vector3 }).value.copy(sunMesh.position)
      moonAngle += 0.002
      moonMesh.position.set(
        earthMesh.position.x + Math.cos(moonAngle) * 3,
        earthMesh.position.y,
        earthMesh.position.z + Math.sin(moonAngle) * 3,
      )
      saturnMesh.rotation.y += 0.0002
      renderer.render(scene, camera)
      return
    }

    // Auto-drift
    const timeSinceInput = (now - lastInputTime) / 1000
    if (!flyActive && timeSinceInput > 5) {
      driftActive = true
    }

    if (!flyActive) {
      // Keyboard movement
      if (!formFocused) {
        const speed = (keys['shift'] ? 2 : 1) * 0.08
        const forward = new THREE.Vector3(
          Math.sin(camYaw.value) * Math.cos(camPitch.value),
          Math.sin(camPitch.value),
          Math.cos(camYaw.value) * Math.cos(camPitch.value)
        )
        const right = new THREE.Vector3().crossVectors(forward, new THREE.Vector3(0,1,0)).normalize()

        if (keys['w'] || keys['arrowup'])    camera.position.addScaledVector(forward, speed)
        if (keys['s'] || keys['arrowdown'])  camera.position.addScaledVector(forward, -speed)
        if (keys['a'] || keys['arrowleft'])  camYaw.value += 0.02
        if (keys['d'] || keys['arrowright']) camYaw.value -= 0.02
        void right  // unused lateral movement — keeping it simple per spec

        const anyKey = ['w','s','a','d','arrowup','arrowdown','arrowleft','arrowright'].some(k => keys[k])
        if (anyKey) lastInputTime = now
      }

      // Drift
      if (driftActive) {
        camYaw.value += 0.00015
      }

      // Apply camera orientation
      const lookDir = new THREE.Vector3(
        Math.sin(camYaw.value) * Math.cos(camPitch.value),
        Math.sin(camPitch.value),
        Math.cos(camYaw.value) * Math.cos(camPitch.value)
      )
      camera.lookAt(camera.position.clone().add(lookDir))
    } else {
      // Fly animation
      flyProgress = Math.min(flyProgress + dt / FLY_DURATION, 1)
      const t = flyProgress * flyProgress * (3 - 2 * flyProgress)  // smoothstep
      camera.position.lerpVectors(flyStartPos, flyTargetPos, t)
      camYaw.value   = flyStartYaw   + (flyTargetYaw   - flyStartYaw)   * t
      camPitch.value = flyStartPitch + (flyTargetPitch - flyStartPitch) * t
      const lookDir = new THREE.Vector3(
        Math.sin(camYaw.value) * Math.cos(camPitch.value),
        Math.sin(camPitch.value),
        Math.cos(camYaw.value) * Math.cos(camPitch.value)
      )
      camera.lookAt(camera.position.clone().add(lookDir))
      if (flyProgress >= 1) flyActive = false
    }

    // Collision guard — keep camera outside all planets
    for (const p of planetMeshes) {
      const dist = camera.position.distanceTo(p.mesh.position)
      const minDist = p.radius * 1.5
      if (dist < minDist) {
        const away = camera.position.clone().sub(p.mesh.position).normalize()
        camera.position.copy(p.mesh.position).addScaledVector(away, minDist)
      }
    }

    // Sun rotation
    sunMesh.rotation.y += 0.0003

    // Earth rotation + cloud drift
    earthMesh.rotation.y += 0.0004
    cloudOffset += 0.00005
    ;(earthMat.uniforms['uCloudOffset'] as { value: number }).value = cloudOffset
    ;(earthMat.uniforms['uSunPos'] as { value: THREE.Vector3 }).value.copy(sunMesh.position)

    // Moon orbit
    moonAngle += 0.002
    moonMesh.position.set(
      earthMesh.position.x + Math.cos(moonAngle) * 3,
      earthMesh.position.y,
      earthMesh.position.z + Math.sin(moonAngle) * 3
    )

    // Saturn slow tilt rotation
    saturnMesh.rotation.y += 0.0002

    renderer.render(scene, camera)
  }
  tick()

  function dispose() {
    cancelAnimationFrame(rafId)
    if (labelTimeout) clearTimeout(labelTimeout)
    canvas.removeEventListener('mousedown', onMouseDown)
    canvas.removeEventListener('mousemove', onMouseMove)
    canvas.removeEventListener('mouseup', onMouseUp)
    canvas.removeEventListener('wheel', onWheel)
    canvas.removeEventListener('touchstart', onTouchStart)
    canvas.removeEventListener('touchmove', onTouchMove)
    canvas.removeEventListener('touchend', onTouchEnd)
    window.removeEventListener('keydown', onKeyDown)
    window.removeEventListener('keyup', onKeyUp)
    window.removeEventListener('resize', onResize)
    scene.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.geometry.dispose()
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material]
        for (const m of mats) {
          if (m.map) m.map.dispose()
          if (m.alphaMap) m.alphaMap.dispose()
          m.dispose()
        }
      }
    })
    renderer.dispose()
  }

  return handle
}
