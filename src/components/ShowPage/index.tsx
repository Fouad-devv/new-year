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
}: {
  guest: DecryptedGuest
  audioCtx: AudioContext
  onDone: () => void
}) {
  // Quality detection — run once at mount
  const qualityRef = useRef<Quality>(detectQuality())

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

  // Scene 7 visual state
  const [messageLines, setMessageLines] = useState<string[]>([])
  const [visibleLineCount, setVisibleLineCount] = useState(0)

  // Scene 8 visual state
  const [returnOverlayOpacity, setReturnOverlayOpacity] = useState(0)

  // Ref to the transitional star glow div; measured on mount for return-star target
  const starGlowRef = useRef<HTMLDivElement>(null)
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
    // Capture login star screen position for the return-star animation
    const rect = starGlowRef.current?.getBoundingClientRect()
    if (rect) {
      const cx = rect.left + rect.width / 2
      const cy = rect.top + rect.height / 2
      loginStarNDCRef.current = {
        x: (cx / window.innerWidth) * 2 - 1,
        y: -(( cy / window.innerHeight) * 2 - 1),
      }
    }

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
        const threeObjects = starFieldRef.current?.getScene()
        if (!threeObjects) {
          // WebGL not available — still fade in canvas overlay
          handleOpacity(1)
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
      import('../../three/flower').then(({ createFlower }) => {
        if (disposed) return
        const ctx3d = starFieldRef.current?.getScene()
        if (!ctx3d) return
        flowerHandle = createFlower(
          ctx3d.scene,
          ctx3d.camera,
          effectiveGuest.birthday,
          (progress) => audioEngineRef.current?.setWaltzIntensity(progress),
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

  // Scene 6: Midnight (55–67s)
  useEffect(() => {
    if (currentScene !== 'MIDNIGHT') return

    const reducedMotion = reducedMotionRef.current
    setLiveText('Midnight.')

    starFieldRef.current?.setTimeSource(() => audioCtx.currentTime)

    if (reducedMotion) {
      setMidnightYear('2026')
      setMidnightYearOpacity(1)
    } else {
      void starFieldRef.current?.formNumber('2026')
    }

    const sceneEntry = audioCtx.currentTime
    const sceneDurationS = SCENES.MIDNIGHT.end - SCENES.MIDNIGHT.start  // 12s
    let midnightFired = false
    let midRaf = 0

    function checkMidnight() {
      const elapsed = audioCtx.currentTime - sceneEntry

      if (!midnightFired && elapsed >= 5) {
        midnightFired = true

        if (reducedMotion) {
          setMidnightYearOpacity(0)
          setTimeout(() => {
            setMidnightYear('2027')
            setMidnightYearOpacity(1)
          }, 500)
        } else {
          void starFieldRef.current?.formNumber('2027')

          // Spawn 4 fireworks throttled: 2 now, 2 after 350ms
          const rndColor = () => COLORS.fireworks[Math.floor(Math.random() * COLORS.fireworks.length)]!
          const rndXY = (): [number, number] => [
            (Math.random() * 2 - 1) * 2,
            (Math.random() * 2 - 1) * 1.5,
          ]
          const [x1, y1] = rndXY()
          const [x2, y2] = rndXY()
          starFieldRef.current?.spawnFirework(x1, y1, 0, rndColor())
          starFieldRef.current?.spawnFirework(x2, y2, 0, rndColor())
          setTimeout(() => {
            const [x3, y3] = rndXY()
            const [x4, y4] = rndXY()
            starFieldRef.current?.spawnFirework(x3, y3, 0, rndColor())
            starFieldRef.current?.spawnFirework(x4, y4, 0, rndColor())
          }, 350)
        }

        audioEngineRef.current?.midnight()
        setLiveText('2027. Happy New Year.')
      }

      if (elapsed < sceneDurationS) {
        midRaf = requestAnimationFrame(checkMidnight)
      }
    }
    midRaf = requestAnimationFrame(checkMidnight)

    return () => { cancelAnimationFrame(midRaf) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentScene])

  // Scene 7: The Message (67–80s)
  useEffect(() => {
    if (currentScene !== 'MESSAGE') return

    // Clear the star field (2027 particles) so the message text renders on a clean canvas
    starFieldRef.current?.reset()

    const reducedMotion = reducedMotionRef.current
    setMidnightYearOpacity(0)

    const today = new Date()
    const lines = buildMessageLines(effectiveGuest, today)
    setMessageLines(lines)
    setVisibleLineCount(0)

    audioEngineRef.current?.message()

    // Birthday gold firework on enter
    if (!reducedMotion && isTodayBirthday(effectiveGuest.birthday, today)) {
      starFieldRef.current?.spawnFirework(0, 0.5, 0, COLORS.starGold, 80)
    }

    const sceneEntry = audioCtx.currentTime
    const sceneDurationS = SCENES.MESSAGE.end - SCENES.MESSAGE.start  // 13s
    const lineDelay = 1.3
    let lastVisibleLine = -1
    let lastFwInterval = -1
    let msgRaf = 0

    function animateMessage() {
      const elapsed = audioCtx.currentTime - sceneEntry

      // Reveal lines one at a time
      const lineIndex = Math.floor(elapsed / lineDelay)
      if (lineIndex > lastVisibleLine && lineIndex < lines.length) {
        lastVisibleLine = lineIndex
        setVisibleLineCount(lineIndex + 1)
        setLiveText(lines[lineIndex]!)
      }

      // Calmer fireworks: 1 every 3s
      if (!reducedMotion) {
        const fwInterval = Math.floor(elapsed / 3)
        if (fwInterval > lastFwInterval) {
          lastFwInterval = fwInterval
          const color = COLORS.fireworks[Math.floor(Math.random() * COLORS.fireworks.length)]!
          const x = (Math.random() * 2 - 1) * 2
          const y = (Math.random() * 2 - 1) * 1.5
          starFieldRef.current?.spawnFirework(x, y, 0, color)
        }
      }

      if (elapsed < sceneDurationS) {
        msgRaf = requestAnimationFrame(animateMessage)
      }
    }
    msgRaf = requestAnimationFrame(animateMessage)

    return () => { cancelAnimationFrame(msgRaf) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentScene])

  // Scene 8: Return (80–88s)
  useEffect(() => {
    if (currentScene !== 'RETURN') return

    setLiveText('Happy New Year!')
    audioEngineRef.current?.fadeOut()

    const reducedMotion = reducedMotionRef.current

    if (!reducedMotion) {
      starFieldRef.current?.setTimeSource(() => audioCtx.currentTime)
      starFieldRef.current?.fallAsSnow()
      const toNDC = loginStarNDCRef.current
      const fromNDC = { x: 0, y: 0 }
      starFieldRef.current?.spawnReturnStar(fromNDC, toNDC)
    }

    // Fade login overlay back in over 5s driven by audioCtx time
    const sceneEntry = audioCtx.currentTime
    const fadeDuration = 5
    let returnRaf = 0

    function animateReturn() {
      const elapsed = audioCtx.currentTime - sceneEntry
      const t = Math.min(elapsed / fadeDuration, 1)
      setReturnOverlayOpacity(t)
      if (t < 1) {
        returnRaf = requestAnimationFrame(animateReturn)
      }
    }
    returnRaf = requestAnimationFrame(animateReturn)

    return () => { cancelAnimationFrame(returnRaf) }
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
        <StarField ref={starFieldRef} quality={qualityRef.current} onNoWebGL={() => setNoWebGL(true)} />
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

      {/* Login page look that fades out in scene 1 */}
      <div
        className={styles.loginSnapshot}
        style={{ opacity: loginSnapshotOpacity }}
        aria-hidden="true"
      />

      {/* Star glow that shrinks in scene 1; also measured for return-star target */}
      <div
        ref={starGlowRef}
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
          style={{ top: '30%', fontSize: '24px', opacity: scene2Opacity }}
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
          style={{ top: '70%', fontSize: '24px', opacity: flowerTextOpacity }}
          aria-hidden="true"
        >
          One petal for every year of you.
        </div>

        {/* Scene 5: tree text — fades in at sceneElapsed ≈ 10s */}
        <div
          className={styles.sceneText}
          style={{ top: '15%', fontSize: '24px', opacity: treeTextOpacity }}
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
