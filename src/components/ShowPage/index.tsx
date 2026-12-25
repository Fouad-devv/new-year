import { useEffect, useRef, useState } from 'react'
import { SCENES, FONT_PRIMARY, FONT_FALLBACK, COPY, COLORS } from '../../config'
import type { AudioEngineInterface, DecryptedGuest, SceneName } from '../../types'
import { AudioEngine } from '../../audio/AudioEngine'
import { daysAlive, isTodayBirthday, isDecember24To26, daysUntilBirthday } from '../../utils/dates'
import { textToStarPositions } from '../../three/textToStars'
import { LiveRegion } from './LiveRegion'
import { ShowControls } from './ShowControls'
import StarField from '../../three/StarField'
import type { StarFieldHandle } from '../../three/StarField'
import type { AuroraHandle } from '../../three/aurora'
import type { SparklesHandle } from '../../three/sparkles'
import type { FlowerHandle } from '../../three/flower'
import type { TreeHandle } from '../../three/tree'
import type { FireworksHandle } from '../../three/fireworks'
import styles from './ShowPage.module.css'

// ---------------------------------------------------------------------------
// Quality detection
// ---------------------------------------------------------------------------

type Quality = 'high' | 'mid' | 'low'

export function detectQuality(): Quality {
  const cores = navigator.hardwareConcurrency ?? 4
  const mem = (navigator as { deviceMemory?: number }).deviceMemory ?? 4
  const dpr = window.devicePixelRatio ?? 1
  if (dpr >= 2 && cores >= 4) return 'high'
  if (cores <= 2 || mem <= 2) return 'low'
  return 'mid'
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function buildMessageLines(guest: DecryptedGuest, today: Date): string[] {
  const lines: string[] = []
  const isBirthday = isTodayBirthday(guest.birthday, today)
  const isChristmasPeriod = isDecember24To26(today)
  const daysUntil = daysUntilBirthday(guest.birthday, today)
  const birthYear = parseInt(guest.birthday.slice(0, 4), 10)
  const age2027 = 2027 - birthYear
  const greeting = isChristmasPeriod
    ? `Merry Christmas and Happy New Year, ${guest.displayName}.`
    : `Happy New Year, ${guest.displayName}.`
  lines.push(greeting)
  lines.push(...guest.message.split('\n'))
  if (isBirthday) {
    lines.push('And happy birthday. This one is your day.')
  } else {
    lines.push(`In 2027 you turn ${age2027}. ${daysUntil} days until your birthday.`)
  }
  lines.push(`\u2014 Fouad`)
  return lines
}

function getSceneForElapsed(elapsed: number): SceneName {
  if (elapsed < SCENES.YOUR_DAYS.start) return 'SHOOTING_STAR'
  if (elapsed < SCENES.YOUR_NAME.start) return 'YOUR_DAYS'
  if (elapsed < SCENES.FLOWER.start) return 'YOUR_NAME'
  if (elapsed < SCENES.TREE.start) return 'FLOWER'
  if (elapsed < SCENES.MIDNIGHT.start) return 'TREE'
  if (elapsed < SCENES.MESSAGE.start) return 'MIDNIGHT'
  if (elapsed < SCENES.RETURN.start) return 'MESSAGE'
  return 'RETURN'
}

export default function ShowPage({
  guest,
  audioCtx,
  onDone,
  loginStarNDC,
}: {
  guest: DecryptedGuest
  audioCtx: AudioContext
  onDone: () => void
  loginStarNDC?: { x: number; y: number }
}) {
  // Quality — state so changes propagate to StarField prop
  const [quality, setQuality] = useState<Quality>(() => detectQuality())

  // FPS monitor: auto-drop to 'low' once after 3s below 30fps
  const fpsDroppedRef = useRef(false)
  const fpsBufRef = useRef(new Float64Array(60))
  const fpsFrameIdxRef = useRef(0)
  const fpsBelowStartRef = useRef(-1)

  // Dev shortcuts: substitute fake guest when ?scene= or ?t= params present
  // import.meta.env.DEV is replaced with `false` in production — dead code is stripped
  let effectiveGuest = guest
  if (import.meta.env.DEV) {
    const devParams = new URLSearchParams(window.location.search)
    if (devParams.has('scene') || devParams.has('t')) {
      effectiveGuest = {
        displayName: 'Test',
        birthday: '1990-01-01',
        message: 'This is your message for testing.',
      }
    }
  }

  const [currentScene, setCurrentScene] = useState<SceneName>('SHOOTING_STAR')
  const [muted, setMuted] = useState(false)
  const mutedRef = useRef(false)
  const [skipping, setSkipping] = useState(false)
  const [liveText, setLiveText] = useState('')
  const [noWebGL, setNoWebGL] = useState(false)

  // Scene 1 visual state
  const [bgDark, setBgDark] = useState(false)
  const [loginSnapshotOpacity, setLoginSnapshotOpacity] = useState(1)
  const [starGlowDismissed, setStarGlowDismissed] = useState(false)

  // Scene 2 visual state
  const [scene2Opacity, setScene2Opacity] = useState(0)
  const [dayCounter, setDayCounter] = useState(0)

  // Scene 3 visual state
  const textPositionsRef = useRef<Array<{ x: number; y: number }> | null>(null)

  // Scene 4 visual state
  const [flowerTextOpacity, setFlowerTextOpacity] = useState(0)

  // Scene 5 visual state
  const [treeTextOpacity, setTreeTextOpacity] = useState(0)
  const flowerHandleRef = useRef<FlowerHandle | null>(null)

  // Scene 6 visual state (reduced-motion only year text)
  const [midnightYear, setMidnightYear] = useState('')
  const [midnightYearOpacity, setMidnightYearOpacity] = useState(0)
  const [countdownNum, setCountdownNum] = useState('')
  const [countdownOpacity, setCountdownOpacity] = useState(0)

  // Scene 7 visual state
  const [messageLines, setMessageLines] = useState<string[]>([])
  const [visibleLineCount, setVisibleLineCount] = useState(0)
  const [year2027Docked, setYear2027Docked] = useState(false)
  const [canvasBlurred, setCanvasBlurred] = useState(false)

  // Scene 8 visual state
  const [returnOverlayOpacity, setReturnOverlayOpacity] = useState(0)

  const loginStarNDCRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 })

  // Canvas overlay — starts opaque, fades out as scene 1 fires onOpacity
  const canvasOverlayRef = useRef<HTMLDivElement>(null)

  const rafRef = useRef<number>(0)
  const startOffsetRef = useRef<number>(audioCtx.currentTime)
  const enteredScenesRef = useRef<Set<SceneName>>(new Set())
  const contentRef = useRef<HTMLDivElement>(null)
  const starFieldRef = useRef<StarFieldHandle>(null)
  const audioEngineRef = useRef<AudioEngineInterface | null>(null)
  const auroraRef = useRef<AuroraHandle | null>(null)
  const sparklesRef = useRef<SparklesHandle | null>(null)

  // Computed once at mount; preference doesn't change mid-session
  const reducedMotionRef = useRef(window.matchMedia('(prefers-reduced-motion: reduce)').matches)

  // Derived from effectiveGuest — stable, no state needed
  const isArabicName = /[؀-ۿ]/.test(effectiveGuest.displayName)
  const nameFontFamily = isArabicName ? FONT_FALLBACK : FONT_PRIMARY
  const nameFontSize = Math.max(48, Math.min(64, 64 - Math.max(0, effectiveGuest.displayName.length - 12) * 2))

  void contentRef

  function startLoop() {
    function tick() {
      // FPS monitoring — auto-drop to 'low' once after 3s below 30fps
      if (!fpsDroppedRef.current) {
        const now = performance.now()
        const idx = fpsFrameIdxRef.current
        fpsBufRef.current[idx % 60] = now
        fpsFrameIdxRef.current++
        if (idx >= 60) {
          const oldest = fpsBufRef.current[(idx + 1) % 60]!
          const spanMs = now - oldest
          if (spanMs > 0) {
            const avgFps = 60000 / spanMs
            if (avgFps < 30) {
              if (fpsBelowStartRef.current < 0) {
                fpsBelowStartRef.current = now
              } else if (now - fpsBelowStartRef.current > 3000) {
                fpsDroppedRef.current = true
                setQuality('low')
              }
            } else {
              fpsBelowStartRef.current = -1
            }
          }
        }
      }

      const elapsed = audioCtx.currentTime - startOffsetRef.current
      const scene = getSceneForElapsed(elapsed)
      setCurrentScene(scene)

      if (!enteredScenesRef.current.has(scene)) {
        enteredScenesRef.current.add(scene)
      }

      if (elapsed >= SCENES.RETURN.end) {
        onDone()
        return
      }

      rafRef.current = requestAnimationFrame(tick)
    }
    rafRef.current = requestAnimationFrame(tick)
  }

  // Mount: start the rAF timeline
  useEffect(() => {
    // Use the NDC measured from LoginPage on submit
    loginStarNDCRef.current = loginStarNDC ?? { x: 0, y: 0 }

    // Preload Three.js chunks so they're ready by t=5s
    import('../../three/stars').catch(() => {})
    import('../../three/scene').catch(() => {})

    audioEngineRef.current = new AudioEngine(audioCtx)
    startOffsetRef.current = audioCtx.currentTime

    // Dev shortcuts: jump to scene or timestamp — STRIPPED in production build
    if (import.meta.env.DEV) {
      const params = new URLSearchParams(window.location.search)
      const sceneParam = params.get('scene')?.toUpperCase()
      const tParam = params.get('t')

      if (sceneParam && Object.prototype.hasOwnProperty.call(SCENES, sceneParam)) {
        const sceneName = sceneParam as SceneName
        startOffsetRef.current = audioCtx.currentTime - SCENES[sceneName].start
      } else if (tParam !== null) {
        const t = parseFloat(tParam)
        if (!isNaN(t)) {
          startOffsetRef.current = audioCtx.currentTime - t
        }
      }
    }

    startLoop()
    return () => {
      cancelAnimationFrame(rafRef.current)
      audioEngineRef.current?.dispose()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Visibility change: pause/resume
  useEffect(() => {
    function handleVisibility() {
      if (document.hidden) {
        audioCtx.suspend()
        cancelAnimationFrame(rafRef.current)
      } else {
        audioCtx.resume()
        startLoop()
      }
    }
    document.addEventListener('visibilitychange', handleVisibility)
    return () => document.removeEventListener('visibilitychange', handleVisibility)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [audioCtx])

  // Scene 1: Shooting Star (0–5s)
  useEffect(() => {
    if (currentScene !== 'SHOOTING_STAR') return
    setBgDark(true)
    setLoginSnapshotOpacity(0)
    setStarGlowDismissed(true)
    setLiveText('Lights out')
    audioEngineRef.current?.startMovement('sugarPlum')

    // Make canvas overlay opaque so Three.js fades in (not visible until scene1 animates it)
    if (canvasOverlayRef.current) canvasOverlayRef.current.style.opacity = '1'

    const reducedMotion = reducedMotionRef.current
    let scene1Disposed = false
    let scene1Handle: { dispose(): void } | null = null

    // onOpacity callback: 0→1 makes the overlay transparent (1→0)
    function handleOpacity(v: number): void {
      if (canvasOverlayRef.current) {
        canvasOverlayRef.current.style.opacity = String(1 - v)
      }
    }

    if (!reducedMotion) {
      import('../../three/scene1').then(({ createScene1 }) => {
        if (scene1Disposed) return

        function tryStart(retriesLeft: number) {
          if (scene1Disposed) return
          const threeObjects = starFieldRef.current?.getScene()
          if (!threeObjects) {
            if (retriesLeft > 0) {
              requestAnimationFrame(() => tryStart(retriesLeft - 1))
            } else {
              handleOpacity(1) // fallback after ~1s
            }
            return
          }
          const { scene, camera, renderer } = threeObjects
          const handle = createScene1(scene, camera, renderer, {
            onOpacity: handleOpacity,
            onLanding: () => { audioEngineRef.current?.chime() },
            reducedMotion: false,
          })
          scene1Handle = handle
          handle.start(loginStarNDCRef.current)
        }
        tryStart(60)
      }).catch(() => {
        // Import failed — snap overlay away
        handleOpacity(1)
      })
    } else {
      // Reduced motion: fade canvas in quickly over 1 s via rAF
      const fadeStart = performance.now()
      const fadeDuration = 1000
      let fadeRaf = 0
      function fadeInCanvas() {
        const t = Math.min((performance.now() - fadeStart) / fadeDuration, 1)
        handleOpacity(t)
        if (t < 1 && !scene1Disposed) {
          fadeRaf = requestAnimationFrame(fadeInCanvas)
        }
      }
      fadeRaf = requestAnimationFrame(fadeInCanvas)
      scene1Handle = { dispose() { cancelAnimationFrame(fadeRaf) } }
    }

    return () => {
      scene1Disposed = true
      scene1Handle?.dispose()
      handleOpacity(1)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentScene])

  // Scene 2: Your Days (5–16s)
  useEffect(() => {
    if (currentScene !== 'YOUR_DAYS') return

    const days = daysAlive(effectiveGuest.birthday, new Date())
    const reducedMotion = reducedMotionRef.current
    const sceneDurationS = SCENES.YOUR_DAYS.end - SCENES.YOUR_DAYS.start  // 11s
    const igniteDuration = reducedMotion ? 0.1 : sceneDurationS

    setScene2Opacity(1)
    setLiveText('Every star here is a day you have lived')

    starFieldRef.current?.igniteStars(days, igniteDuration)
    if (starFieldRef.current) {
      starFieldRef.current.onStarIgnited = () => audioEngineRef.current?.chime()
    }

    audioEngineRef.current?.startPads()

    // Aurora ribbons — load lazily so Three.js is already warm by t=5s
    let auroraImportCancelled = false
    if (!reducedMotion) {
      import('../../three/aurora').then(({ createAurora }) => {
        if (auroraImportCancelled) return  // scene exited before chunk resolved
        const ctx3d = starFieldRef.current?.getScene()
        if (!ctx3d) return
        auroraRef.current = createAurora(ctx3d.scene)
      }).catch(() => { /* aurora is non-critical */ })
    }

    // Capture scene entry time from AudioContext — survives tab-hidden pauses
    const sceneEntryAudioTime = audioCtx.currentTime
    let counterRaf = 0
    let cameraRaf = 0

    // Counter: 0 → days, finishes 1.5s before scene end then holds the final number
    const countDuration = sceneDurationS - 1.5
    function animateCounter() {
      const elapsed = audioCtx.currentTime - sceneEntryAudioTime
      const t = Math.min(elapsed / countDuration, 1)
      setDayCounter(Math.round(t * days))
      if (t < 1) {
        counterRaf = requestAnimationFrame(animateCounter)
      } else {
        setLiveText(days.toString() + ' days')
      }
    }
    counterRaf = requestAnimationFrame(animateCounter)

    // Camera pull-back: z 5 → 7 over the scene duration, driven by audioCtx time
    // Aurora is ticked here so it shares the same rAF cadence
    function animateCamera() {
      const elapsed = audioCtx.currentTime - sceneEntryAudioTime
      const t = Math.min(elapsed / sceneDurationS, 1)
      starFieldRef.current?.setCameraZ(5 + t * 2)
      auroraRef.current?.tick(elapsed)
      if (t < 1) {
        cameraRaf = requestAnimationFrame(animateCamera)
      }
    }
    cameraRaf = requestAnimationFrame(animateCamera)

    return () => {
      auroraImportCancelled = true
      cancelAnimationFrame(counterRaf)
      cancelAnimationFrame(cameraRaf)
      // Aurora persists into scene 3 — not disposed here
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentScene])

  // Scene 3: Your Name (16–25s)
  useEffect(() => {
    if (currentScene !== 'YOUR_NAME') return

    setScene2Opacity(0)
    setLiveText(effectiveGuest.displayName)

    // Audio: crossfade into waltz
    audioEngineRef.current?.transitionTo('waltz', 2000)

    const reducedMotion = reducedMotionRef.current
    const sceneEntry = audioCtx.currentTime
    let swirlRaf = 0
    let gradRaf = 0
    let disposed = false
    let gradientTimer: ReturnType<typeof setTimeout> | null = null

    async function run() {
      const positions = await textToStarPositions(
        effectiveGuest.displayName,
        nameFontFamily,
        window.innerWidth,
        window.innerHeight,
        undefined,
        starFieldRef.current?.getCameraZ() ?? 8,
      )
      textPositionsRef.current = positions

      if (disposed) return

      audioEngineRef.current?.startBells()

      if (reducedMotion) {
        starFieldRef.current?.formText(positions)
        return
      }

      // Swirl for 2s, then form the name
      const swirlStart = performance.now()
      const swirlMs = 2000
      starFieldRef.current?.swirl(0)

      function animateSwirl() {
        const elapsed = performance.now() - swirlStart
        const t = Math.min(elapsed / swirlMs, 1)
        starFieldRef.current?.swirl(t)

        if (t < 1 && !disposed) {
          swirlRaf = requestAnimationFrame(animateSwirl)
        } else if (!disposed) {
          starFieldRef.current?.formText(positions)
        }
      }
      swirlRaf = requestAnimationFrame(animateSwirl)
    }

    void run()

    // Start gradient and sparkles 2s into the scene (name is forming)
    gradientTimer = setTimeout(() => {
      if (disposed) return
      starFieldRef.current?.setNameGradient(true)

      if (!reducedMotion) {
        const namePositions = starFieldRef.current?.getNameStarPositions() ?? []
        if (namePositions.length > 0) {
          const ctx3d = starFieldRef.current?.getScene()
          if (ctx3d) {
            import('../../three/sparkles').then(({ createSparkles }) => {
              if (!disposed) {
                sparklesRef.current = createSparkles(ctx3d.scene, namePositions)
              }
            }).catch(console.warn)
          }
        }
      }
    }, 2000)

    // Ongoing rAF: tick gradient, sparkles, and aurora (which persists from scene 2)
    function animateGradient() {
      if (disposed) return
      const elapsed = audioCtx.currentTime - sceneEntry
      starFieldRef.current?.tickGradient(elapsed)
      sparklesRef.current?.tick(elapsed)
      auroraRef.current?.tick(elapsed)
      gradRaf = requestAnimationFrame(animateGradient)
    }
    gradRaf = requestAnimationFrame(animateGradient)

    return () => {
      disposed = true
      if (gradientTimer !== null) clearTimeout(gradientTimer)
      if (swirlRaf) cancelAnimationFrame(swirlRaf)
      cancelAnimationFrame(gradRaf)
      starFieldRef.current?.setNameGradient(false)
      sparklesRef.current?.dispose()
      sparklesRef.current = null
      // Begin aurora fade-out; it will be disposed when FLOWER scene exits
      auroraRef.current?.startFadeOut(2)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentScene])

  // Scene 4: Flower (25–40s)
  useEffect(() => {
    if (currentScene !== 'FLOWER') return

    // Clear the star-name from scene 3
    starFieldRef.current?.reset()

    setScene2Opacity(0)
    setLiveText('One petal for every year of you.')

    audioEngineRef.current?.transitionTo('waltz', 2000)

    const sceneEntry = audioCtx.currentTime
    const reducedMotion = reducedMotionRef.current
    let flowerHandle: FlowerHandle | null = null
    let flowerRaf = 0
    let disposed = false
    let textShown = false
    let textHidden = false

    // Reduced motion: skip 3D, show text immediately
    if (reducedMotion) {
      setFlowerTextOpacity(1)
      textShown = true
    }

    if (!reducedMotion) {
      // Camera Z scaled for portrait screens so the full flower fits
      const aspect = window.innerWidth / window.innerHeight
      const flowerCamZ = aspect < 1
        ? Math.max(5, 5 / aspect)   // portrait: increase z so flower fits
        : 5                           // landscape: default
      starFieldRef.current?.setCameraZ(flowerCamZ)

      import('../../three/flower').then(({ createFlower }) => {
        if (disposed) return
        const ctx3d = starFieldRef.current?.getScene()
        if (!ctx3d) return
        flowerHandle = createFlower(
          ctx3d.scene,
          ctx3d.camera,
          effectiveGuest.birthday,
          (progress) => audioEngineRef.current?.setWaltzIntensity(progress),
          flowerCamZ,
        )
      }).catch(() => {})
    }

    function animateFlower() {
      if (disposed) return
      const sceneElapsed = audioCtx.currentTime - sceneEntry
      const sceneDuration = SCENES.FLOWER.end - SCENES.FLOWER.start  // 15s
      flowerHandle?.tick(sceneElapsed)
      auroraRef.current?.tick(sceneElapsed)  // aurora still fading out

      // Text fade in at sceneElapsed=5s, fade out at 13s (CSS transition handles smoothing)
      if (!textShown && sceneElapsed >= 5) {
        textShown = true
        setFlowerTextOpacity(1)
      }
      if (textShown && !textHidden && sceneElapsed >= 13) {
        textHidden = true
        setFlowerTextOpacity(0)
      }

      if (sceneElapsed < sceneDuration) {
        flowerRaf = requestAnimationFrame(animateFlower)
      }
    }
    flowerRaf = requestAnimationFrame(animateFlower)

    return () => {
      disposed = true
      cancelAnimationFrame(flowerRaf)
      auroraRef.current?.dispose()
      auroraRef.current = null
      setFlowerTextOpacity(0)
      // Hand off flower handle to TREE scene; TREE scene disposes it
      if (flowerHandle) {
        flowerHandleRef.current = flowerHandle
      } else {
        flowerHandleRef.current = null
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentScene])

  // Scene 5: Tree (40–55s)
  useEffect(() => {
    if (currentScene !== 'TREE') return

    const sceneEntry       = audioCtx.currentTime
    const reducedMotion    = reducedMotionRef.current
    const sceneDurationS   = SCENES.TREE.end - SCENES.TREE.start  // 15s

    setLiveText(
      isDecember24To26(new Date())
        ? `Merry Christmas, ${effectiveGuest.displayName}`
        : 'Your lights are on.',
    )

    audioEngineRef.current?.transitionTo('jingle', 2000)

    let treeHandle: TreeHandle | null = null
    let treeRaf    = 0
    let disposed   = false
    let treeTextShown = false

    const flowerForSpiral = flowerHandleRef.current
    if (flowerForSpiral) {
      flowerForSpiral.startWindSpiral()
    }

    if (!reducedMotion) {
      import('../../three/tree').then(({ createTree }) => {
        if (disposed) return
        const ctx3d = starFieldRef.current?.getScene()
        if (!ctx3d) return
        treeHandle = createTree(
          ctx3d.scene,
          ctx3d.camera,
          effectiveGuest.displayName,
          effectiveGuest.birthday,
          () => audioEngineRef.current?.chime(),
          () => audioEngineRef.current?.boom(),
        )
        // Scale down on narrow portrait screens
        if (window.innerWidth < 400) {
          treeHandle.setScale(0.7)
        }
      }).catch(() => {})
    }

    if (reducedMotion) {
      setTreeTextOpacity(1)
      treeTextShown = true
    }

    function animateTree() {
      if (disposed) return
      const sceneElapsed = audioCtx.currentTime - sceneEntry
      treeHandle?.tick(sceneElapsed)

      // Tick flower spiral for first 4s, then dispose it
      if (sceneElapsed < 4) {
        flowerForSpiral?.tick(sceneElapsed)
      } else if (flowerForSpiral && flowerHandleRef.current === flowerForSpiral) {
        flowerForSpiral.dispose()
        flowerHandleRef.current = null
      }

      // Show tree text at sceneElapsed ≈ 10s
      if (!treeTextShown && sceneElapsed >= 10) {
        treeTextShown = true
        setTreeTextOpacity(1)
      }

      if (sceneElapsed < sceneDurationS) {
        treeRaf = requestAnimationFrame(animateTree)
      }
    }
    treeRaf = requestAnimationFrame(animateTree)

    return () => {
      disposed = true
      cancelAnimationFrame(treeRaf)
      treeHandle?.dispose()
      if (flowerHandleRef.current) {
        flowerHandleRef.current.dispose()
        flowerHandleRef.current = null
      }
      setTreeTextOpacity(0)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentScene])

  // Defensive: dispose flower handle if dev shortcut jumped past TREE
  useEffect(() => {
    if (currentScene === 'MIDNIGHT' || currentScene === 'MESSAGE' || currentScene === 'RETURN') {
      if (flowerHandleRef.current) {
        flowerHandleRef.current.dispose()
        flowerHandleRef.current = null
      }
    }
  }, [currentScene])

  // Scene 6: Midnight (55–67s)
  useEffect(() => {
    if (currentScene !== 'MIDNIGHT') return

    const reducedMotion = reducedMotionRef.current
    setLiveText('Midnight.')

    // Keep particle time source in sync
    starFieldRef.current?.setTimeSource(() => audioCtx.currentTime)

    // Audio: begin Auld Lang Syne crossfade immediately
    audioEngineRef.current?.transitionTo('auld', 2000)

    const sceneEntry      = audioCtx.currentTime
    const sceneDurationS  = SCENES.MIDNIGHT.end - SCENES.MIDNIGHT.start  // 12s
    let disposed          = false
    let midRaf            = 0
    const bellsFired      = [false, false, false, false, false]
    let midnightFired     = false
    let muteFired         = false
    let lastTickTime      = sceneEntry
    let lastFwSpawn       = -1
    let fireworksHandle: FireworksHandle | null = null

    // Camera for y-rise
    const ctx3d = starFieldRef.current?.getScene()
    const camera = ctx3d?.camera ?? null

    // Pending timeouts to clear on cleanup
    const pendingTimeouts: ReturnType<typeof setTimeout>[] = []

    // --- Form "2026" immediately ---
    if (!reducedMotion) {
      void (async () => {
        const positions = await textToStarPositions(
          '2026', FONT_PRIMARY, window.innerWidth, window.innerHeight, undefined,
          starFieldRef.current?.getCameraZ() ?? 8,
        )
        if (!disposed) starFieldRef.current?.formText(positions)
      })()
    } else {
      setMidnightYear('2026')
      setMidnightYearOpacity(1)
    }

    // --- Load fireworks engine ---
    if (!reducedMotion && ctx3d) {
      const capturedCtx = ctx3d
      import('../../three/fireworks').then(({ createFireworks }) => {
        if (disposed) return
        fireworksHandle = createFireworks(capturedCtx.scene)
      }).catch(() => { /* fireworks non-critical */ })
    }

    const bellTimes     = [4, 5, 6, 7, 8] as const
    const countdownNums = ['5', '4', '3', '2', '1'] as const
    const fireworkTypes = ['round', 'willow', 'ring', 'crackle', 'heart'] as const

    function checkScene() {
      if (disposed) return
      const now     = audioCtx.currentTime
      const dt      = now - lastTickTime
      lastTickTime  = now
      const elapsed = now - sceneEntry

      // Camera rise: y 0 → 3 over first 3s, look slightly downward
      if (camera && elapsed <= 3) {
        const tCam  = Math.min(elapsed / 3, 1)
        const eased = tCam * tCam * (3 - 2 * tCam)   // smoothstep
        camera.position.y = eased * 3
        camera.lookAt(0, -1, 0)
      }

      // Bell strikes + HTML countdown at elapsed 4–8
      for (let i = 0; i < 5; i++) {
        if (!bellsFired[i] && elapsed >= bellTimes[i]) {
          bellsFired[i] = true
          audioEngineRef.current?.bellStrike()
          setCountdownOpacity(0)
          const timeout = setTimeout(() => {
            if (!disposed) {
              setCountdownNum(countdownNums[i])
              setCountdownOpacity(1)
            }
          }, 150)
          pendingTimeouts.push(timeout)
        }
      }

      // Silence at elapsed 8.5
      if (!muteFired && elapsed >= 8.5) {
        muteFired = true
        audioEngineRef.current?.setMute(true)
      }

      // "2027" burst at elapsed 9
      if (!midnightFired && elapsed >= 9) {
        midnightFired = true
        if (!mutedRef.current) audioEngineRef.current?.setMute(false)
        audioEngineRef.current?.midnight()
        setCountdownNum('')
        setCountdownOpacity(0)
        setMidnightYear('2027')
        setMidnightYearOpacity(1)
        setLiveText('2027. Happy New Year.')

        if (!reducedMotion) {
          void (async () => {
            const positions = await textToStarPositions(
              '2027', FONT_PRIMARY, window.innerWidth, window.innerHeight, undefined,
              starFieldRef.current?.getCameraZ() ?? 8,
            )
            if (!disposed) starFieldRef.current?.formText(positions)
          })()
        }
      }

      // Fireworks: 3–4 per second from elapsed 9–12
      if (!reducedMotion && fireworksHandle !== null && elapsed >= 9) {
        const fwInterval = Math.floor((elapsed - 9) * 3.5)
        if (fwInterval > lastFwSpawn) {
          lastFwSpawn = fwInterval
          const x        = (Math.random() * 2 - 1) * 2.5
          const y        = (Math.random() * 2 - 1) * 1.5
          const colorHex = COLORS.fireworks[Math.floor(Math.random() * COLORS.fireworks.length)]!
          const type     = fireworkTypes[Math.floor(Math.random() * fireworkTypes.length)]
          const fw       = fireworksHandle
          switch (type) {
            case 'round':   fw.spawnRoundShell(x, y, 0, colorHex);  break
            case 'willow':  fw.spawnGoldenWillow(x, y, 0);           break
            case 'ring':    fw.spawnRing(x, y, 0, colorHex);         break
            case 'crackle': fw.spawnGlitterCrackle(x, y, 0);         break
            case 'heart':   fw.spawnHeart(x, y, 0, colorHex);        break
          }
        }
        fireworksHandle.tick(dt)
      }

      if (elapsed < sceneDurationS) {
        midRaf = requestAnimationFrame(checkScene)
      }
    }
    midRaf = requestAnimationFrame(checkScene)

    return () => {
      disposed = true
      cancelAnimationFrame(midRaf)
      for (const t of pendingTimeouts) clearTimeout(t)
      fireworksHandle?.dispose()
      fireworksHandle = null
      setCountdownNum('')
      setCountdownOpacity(0)
      // Reset camera position for subsequent scenes
      if (camera) {
        camera.position.y = 0
        camera.lookAt(0, 0, 0)
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentScene])

  // Scene 7: The Message (67–80s)
  useEffect(() => {
    if (currentScene !== 'MESSAGE') return

    const reducedMotion = reducedMotionRef.current

    // Blur canvas immediately
    setCanvasBlurred(true)

    // Audio
    audioEngineRef.current?.message()

    const today = new Date()
    const lines = buildMessageLines(effectiveGuest, today)
    setMessageLines(lines)

    if (reducedMotion) {
      // Skip camera animation + fireworks; show all lines at once
      setVisibleLineCount(lines.length)
      setMidnightYearOpacity(0)
      setYear2027Docked(true)
      setLiveText(lines[0] ?? '')
      return () => {
        setCanvasBlurred(false)
        setYear2027Docked(false)
      }
    }

    setVisibleLineCount(0)

    const sceneEntry = audioCtx.currentTime
    const sceneDurationS = SCENES.MESSAGE.end - SCENES.MESSAGE.start  // 13s
    const lineDelay = 1.3
    let disposed = false
    let msgRaf = 0
    let lastVisibleLine = -1
    let lastFwInterval = -1
    let lastTickTime = sceneEntry
    let yearDockedSet = false
    let fireworksHandle: FireworksHandle | null = null

    // Capture initial camera Z for the drift-back animation
    const initialCameraZ = starFieldRef.current?.getCameraZ() ?? 8

    // Load fireworks engine
    import('../../three/fireworks').then(({ createFireworks }) => {
      if (disposed) return
      const ctx3d = starFieldRef.current?.getScene()
      if (!ctx3d) return
      fireworksHandle = createFireworks(ctx3d.scene)
    }).catch(() => { /* fireworks non-critical */ })

    function animateMessage() {
      if (disposed) return
      const now = audioCtx.currentTime
      const dt = now - lastTickTime
      lastTickTime = now
      const elapsed = now - sceneEntry

      // Camera: drift back (z +2) and up (y +1.5) over first 2s — 2027 visually retreats
      if (elapsed <= 2) {
        const tCam = Math.min(elapsed / 2, 1)
        const eased = tCam * tCam * (3 - 2 * tCam)   // smoothstep
        starFieldRef.current?.setCameraZ(initialCameraZ + eased * 2)
        const camera = starFieldRef.current?.getScene()?.camera
        if (camera) camera.position.y = eased * 1.5
      }

      // At 2s: clear star field, hide HTML year, show docked "✦ 2027 ✦"
      if (!yearDockedSet && elapsed >= 2) {
        yearDockedSet = true
        starFieldRef.current?.reset()
        setMidnightYearOpacity(0)
        setYear2027Docked(true)
      }

      // Reveal message lines one at a time
      const lineIndex = Math.floor(elapsed / lineDelay)
      if (lineIndex > lastVisibleLine && lineIndex < lines.length) {
        lastVisibleLine = lineIndex
        setVisibleLineCount(lineIndex + 1)
        setLiveText(lines[lineIndex]!)
      }

      // Small distant fireworks: 1 every 4s
      if (fireworksHandle !== null) {
        const fwInterval = Math.floor(elapsed / 4)
        if (fwInterval > lastFwInterval) {
          lastFwInterval = fwInterval
          fireworksHandle.spawnRoundShell(
            (Math.random() * 2 - 1) * 2,
            Math.random() * 2,
            -15,
            COLORS.fireworks[Math.floor(Math.random() * COLORS.fireworks.length)]!,
          )
        }
        fireworksHandle.tick(dt)
      }

      if (elapsed < sceneDurationS) {
        msgRaf = requestAnimationFrame(animateMessage)
      }
    }
    msgRaf = requestAnimationFrame(animateMessage)

    return () => {
      disposed = true
      cancelAnimationFrame(msgRaf)
      fireworksHandle?.dispose()
      fireworksHandle = null
      setCanvasBlurred(false)
      setYear2027Docked(false)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentScene])

  // Scene 8: Return (80–88s)
  useEffect(() => {
    if (currentScene !== 'RETURN') return

    const reducedMotion = reducedMotionRef.current
    const maxStars = quality === 'high' ? 12000 : quality === 'mid' ? 6000 : 3000

    setLiveText('Happy New Year!')

    if (!reducedMotion) {
      starFieldRef.current?.setTimeSource(() => audioCtx.currentTime)
      // Restore star count so fallAsSnow has particles to work with
      starFieldRef.current?.setStarCount(maxStars)
      starFieldRef.current?.fallAsSnow()
    } else {
      setReturnOverlayOpacity(1)
    }

    audioEngineRef.current?.message()

    const sceneEntry = audioCtx.currentTime
    let spawnedReturnStar = false
    let audioFadedOut = false
    let loginFadeStarted = false
    let completed = false
    let returnRaf = 0

    function animateReturn() {
      const elapsed = audioCtx.currentTime - sceneEntry

      if (!reducedMotion) {
        // Fade stars 0–3s
        if (elapsed < 3) {
          starFieldRef.current?.setStarCount(Math.round((1 - elapsed / 3) * maxStars))
        } else {
          starFieldRef.current?.setStarCount(0)
        }

        // Spawn return star at t=3
        if (!spawnedReturnStar && elapsed >= 3) {
          spawnedReturnStar = true
          starFieldRef.current?.spawnReturnStar({ x: 0, y: 0 }, loginStarNDCRef.current)
        }
      }

      // Audio fadeout at t=5
      if (!audioFadedOut && elapsed >= 5) {
        audioFadedOut = true
        audioEngineRef.current?.fadeOut()
      }

      // Login fade-in t=7–8 (skip if reducedMotion — opacity already 1)
      if (!reducedMotion) {
        if (!loginFadeStarted && elapsed >= 7) {
          loginFadeStarted = true
        }
        if (loginFadeStarted && elapsed >= 7) {
          setReturnOverlayOpacity(Math.min((elapsed - 7) / 1, 1))
        }
      }

      // Complete at t=8
      if (!completed && elapsed >= 8) {
        completed = true
        audioEngineRef.current?.dispose()
        starFieldRef.current?.dispose()
        onDone()
        return
      }

      returnRaf = requestAnimationFrame(animateReturn)
    }
    returnRaf = requestAnimationFrame(animateReturn)

    return () => {
      cancelAnimationFrame(returnRaf)
      if (!completed) {
        audioEngineRef.current?.dispose()
        starFieldRef.current?.dispose()
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentScene])

  function handleSkip() {
    setSkipping(true)
    audioCtx.suspend()
    cancelAnimationFrame(rafRef.current)
    audioEngineRef.current?.dispose()
    starFieldRef.current?.dispose()
    setTimeout(() => onDone(), 500)
  }

  function handleMute() {
    setMuted(prev => {
      const next = !prev
      mutedRef.current = next
      audioEngineRef.current?.setMute(next)
      return next
    })
  }

  // Touch sparkle burst
  function handleTap(e: React.PointerEvent) {
    if (skipping) return
    const burst = document.createElement('div')
    burst.style.cssText = `position:fixed;left:${e.clientX}px;top:${e.clientY}px;pointer-events:none;z-index:999`
    for (let i = 0; i < 5; i++) {
      const dot = document.createElement('div')
      const angle = (i / 5) * 360
      dot.style.cssText = `position:absolute;width:6px;height:6px;border-radius:50%;background:#FFD36E;--angle:${angle}deg;animation:sparkle-burst 0.4s ease-out forwards`
      burst.appendChild(dot)
    }
    document.body.appendChild(burst)
    setTimeout(() => burst.remove(), 500)
    audioEngineRef.current?.sparkleChime()
  }

  const bgTransition = reducedMotionRef.current
    ? 'opacity 0.5s'
    : 'opacity 0.5s, background-color 2s ease'

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        opacity: skipping ? 0 : 1,
        transition: bgTransition,
        backgroundColor: bgDark ? '#0B1033' : '#0a1628',
      }}
      onPointerDown={handleTap}
    >
      {/* Star field — WebGL canvas, or fallback text if WebGL unavailable */}
      {noWebGL ? (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            pointerEvents: 'none',
          }}
          aria-hidden="true"
        >
          <span
            style={{
              fontFamily: 'Fraunces, serif',
              fontSize: '72px',
              color: '#ffffff',
              textAlign: 'center',
            }}
          >
            {effectiveGuest.displayName}
          </span>
        </div>
      ) : (
        <div style={{ position: 'fixed', inset: 0, filter: canvasBlurred ? 'blur(4px)' : 'none', transition: 'filter 0.5s' }}>
          <StarField ref={starFieldRef} quality={quality} onNoWebGL={() => setNoWebGL(true)} />
        </div>
      )}

      {/* Canvas overlay — set opaque by scene 1 useEffect, then faded out by onOpacity 0→1 */}
      <div
        ref={canvasOverlayRef}
        style={{
          position: 'fixed',
          inset: 0,
          background: '#0B1033',
          opacity: 0,
          pointerEvents: 'none',
        }}
        aria-hidden="true"
      />

      {/* Scene 7: dark gradient overlay — fades in during MESSAGE to frame the text */}
      <div
        className={styles.messageGradient}
        style={{ opacity: currentScene === 'MESSAGE' ? 1 : 0 }}
        aria-hidden="true"
      />

      {/* Scene 7: docked "✦ 2027 ✦" at top once the star field clears */}
      {year2027Docked && (
        <div
          style={{
            position: 'fixed',
            top: '5%',
            left: '50%',
            transform: 'translateX(-50%)',
            fontSize: '20px',
            color: COLORS.starGold,
            fontFamily: FONT_PRIMARY,
            pointerEvents: 'none',
            zIndex: 5,
          }}
          aria-hidden="true"
        >
          ✦ 2027 ✦
        </div>
      )}

      {/* Login page look that fades out in scene 1 */}
      <div
        className={styles.loginSnapshot}
        style={{ opacity: loginSnapshotOpacity }}
        aria-hidden="true"
      />

      {/* Star glow that shrinks in scene 1 */}
      <div
        className={
          starGlowDismissed
            ? `${styles.starGlowFading} ${styles.starGlowFadingDismissed}`
            : styles.starGlowFading
        }
        aria-hidden="true"
      />

      {/* Scene content overlay */}
      <div ref={contentRef} className={styles.sceneLayer}>
        {/* Scene 2: "Every star here is a day you've lived." */}
        <div
          className={styles.sceneText}
          style={{ top: '30%', opacity: scene2Opacity }}
        >
          {COPY.yourDaysText}
        </div>

        {/* Scene 2: day counter */}
        <div
          className={styles.dayCounter}
          style={{ opacity: scene2Opacity }}
          aria-hidden="true"
        >
          {dayCounter.toLocaleString()}
        </div>

        {/* Scene 4: flower text — fades in at t=5s, out at t=13s */}
        <div
          className={styles.sceneText}
          style={{ top: '70%', opacity: flowerTextOpacity }}
          aria-hidden="true"
        >
          One petal for every year of you.
        </div>

        {/* Scene 5: tree text — fades in at sceneElapsed ≈ 10s */}
        <div
          className={styles.sceneText}
          style={{ top: '15%', opacity: treeTextOpacity }}
          aria-hidden="true"
        >
          {isDecember24To26(new Date())
            ? `Merry Christmas, ${effectiveGuest.displayName}`
            : 'Your lights are on.'}
        </div>

        {/* Scene 3: name watermark — screen-reader only; visual name is rendered by WebGL particles */}
        <div
          className={styles.nameWatermark}
          aria-hidden="false"
          style={{
            fontSize: `${nameFontSize}px`,
            fontFamily: nameFontFamily,
          }}
        >
          {effectiveGuest.displayName}
        </div>

        {/* Scene 6: countdown numbers */}
        <div
          className={styles.countdownNum}
          style={{ opacity: countdownOpacity }}
          aria-live="assertive"
        >
          {countdownNum}
        </div>

        {/* Scene 6: year text (reduced-motion only) */}
        <div
          className={styles.midnightYear}
          style={{ opacity: midnightYearOpacity }}
          aria-hidden="true"
        >
          {midnightYear}
        </div>

        {/* Scene 7: message lines */}
        <div className={styles.messageOverlay} aria-hidden="true">
          {messageLines.map((line, i) => (
            <div
              key={i}
              className={`${styles.messageLine}${i === messageLines.length - 1 ? ` ${styles.messageSign}` : ''}`}
              style={{ opacity: i < visibleLineCount ? 1 : 0 }}
            >
              {line}
            </div>
          ))}
        </div>
      </div>

      {/* Scene 8: return overlay — login page fades back in */}
      <div
        className={styles.loginSnapshot}
        style={{ opacity: returnOverlayOpacity, transition: 'none' }}
        aria-hidden="true"
      />

      <ShowControls muted={muted} onMute={handleMute} onSkip={handleSkip} />
      <LiveRegion text={liveText} />
    </div>
  )
}
