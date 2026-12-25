import { useEffect, useRef, useState } from 'react'
import { SCENES, FONT_PRIMARY, FONT_FALLBACK, COPY } from '../../config'
import type { AudioEngineInterface, DecryptedGuest, SceneName } from '../../types'
import { daysAlive } from '../../utils/dates'
import { textToStarPositions } from '../../three/textToStars'
import { LiveRegion } from './LiveRegion'
import { ShowControls } from './ShowControls'
import StarField from '../../three/StarField'
import type { StarFieldHandle } from '../../three/StarField'
import styles from './ShowPage.module.css'

function getSceneForElapsed(elapsed: number): SceneName {
  if (elapsed < SCENES.YOUR_DAYS.start) return 'LIGHTS_OUT'
  if (elapsed < SCENES.YOUR_NAME.start) return 'YOUR_DAYS'
  if (elapsed < SCENES.MIDNIGHT.start) return 'YOUR_NAME'
  if (elapsed < SCENES.MESSAGE.start) return 'MIDNIGHT'
  if (elapsed < SCENES.SNOW.start) return 'MESSAGE'
  return 'SNOW'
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
  const [currentScene, setCurrentScene] = useState<SceneName>('LIGHTS_OUT')
  const [muted, setMuted] = useState(false)
  const [skipping, setSkipping] = useState(false)
  const [liveText, setLiveText] = useState('')

  // Scene 1 visual state
  const [bgDark, setBgDark] = useState(false)
  const [loginSnapshotOpacity, setLoginSnapshotOpacity] = useState(1)
  const [starGlowDismissed, setStarGlowDismissed] = useState(false)

  // Scene 2 visual state
  const [scene2Opacity, setScene2Opacity] = useState(0)
  const [dayCounter, setDayCounter] = useState(0)

  // Scene 3 visual state
  const [nameWatermarkOpacity, setNameWatermarkOpacity] = useState(0)
  const textPositionsRef = useRef<Array<{ x: number; y: number }> | null>(null)

  const rafRef = useRef<number>(0)
  const startOffsetRef = useRef<number>(audioCtx.currentTime)
  const enteredScenesRef = useRef<Set<SceneName>>(new Set())
  const contentRef = useRef<HTMLDivElement>(null)
  const starFieldRef = useRef<StarFieldHandle>(null)
  const audioEngineRef = useRef<AudioEngineInterface | null>(null)

  // Computed once at mount; preference doesn't change mid-session
  const reducedMotionRef = useRef(window.matchMedia('(prefers-reduced-motion: reduce)').matches)

  // Derived from prop — stable, no state needed
  const isArabicName = /[؀-ۿ]/.test(guest.displayName)
  const nameFontFamily = isArabicName ? FONT_FALLBACK : FONT_PRIMARY
  const nameFontSize = Math.max(48, Math.min(64, 64 - Math.max(0, guest.displayName.length - 12) * 2))

  void contentRef

  function startLoop() {
    function tick() {
      const elapsed = audioCtx.currentTime - startOffsetRef.current
      const scene = getSceneForElapsed(elapsed)
      setCurrentScene(scene)

      if (!enteredScenesRef.current.has(scene)) {
        enteredScenesRef.current.add(scene)
      }

      if (elapsed >= SCENES.SNOW.end) {
        onDone()
        return
      }

      rafRef.current = requestAnimationFrame(tick)
    }
    rafRef.current = requestAnimationFrame(tick)
  }

  // Mount: start the rAF timeline
  useEffect(() => {
    startOffsetRef.current = audioCtx.currentTime
    startLoop()
    return () => {
      cancelAnimationFrame(rafRef.current)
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

  // Scene 1: Lights Out (0–4s)
  useEffect(() => {
    if (currentScene !== 'LIGHTS_OUT') return
    setBgDark(true)
    setLoginSnapshotOpacity(0)
    setStarGlowDismissed(true)
    setLiveText('Lights out')
    audioEngineRef.current?.startMusicBox()
  }, [currentScene])

  // Scene 2: Your Days (4–13s)
  useEffect(() => {
    if (currentScene !== 'YOUR_DAYS') return

    const days = daysAlive(guest.birthday, new Date())
    const reducedMotion = reducedMotionRef.current
    const igniteDuration = reducedMotion ? 0.1 : 9

    setScene2Opacity(1)
    setLiveText('Every star here is a day you have lived')

    starFieldRef.current?.igniteStars(days, igniteDuration)
    if (starFieldRef.current) {
      starFieldRef.current.onStarIgnited = () => audioEngineRef.current?.chime()
    }

    audioEngineRef.current?.startPads()

    // Capture scene entry time from AudioContext — survives tab-hidden pauses
    const sceneEntryAudioTime = audioCtx.currentTime
    const sceneDurationS = 9
    let counterRaf = 0
    let cameraRaf = 0

    // Counter: 0 → days driven by audioCtx time so it pauses when tab is hidden
    function animateCounter() {
      const elapsed = audioCtx.currentTime - sceneEntryAudioTime
      const t = Math.min(elapsed / sceneDurationS, 1)
      setDayCounter(Math.round(t * days))
      if (t < 1) {
        counterRaf = requestAnimationFrame(animateCounter)
      } else {
        setLiveText(days.toString() + ' days')
      }
    }
    counterRaf = requestAnimationFrame(animateCounter)

    // Camera pull-back: z 5 → 8 over 9s, driven by audioCtx time
    function animateCamera() {
      const elapsed = audioCtx.currentTime - sceneEntryAudioTime
      const t = Math.min(elapsed / sceneDurationS, 1)
      starFieldRef.current?.setCameraZ(5 + t * 3)
      if (t < 1) {
        cameraRaf = requestAnimationFrame(animateCamera)
      }
    }
    cameraRaf = requestAnimationFrame(animateCamera)

    return () => {
      cancelAnimationFrame(counterRaf)
      cancelAnimationFrame(cameraRaf)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentScene])

  // Scene 3: Your Name (13–20s)
  useEffect(() => {
    if (currentScene !== 'YOUR_NAME') return

    setScene2Opacity(0)
    setLiveText(guest.displayName)

    const reducedMotion = reducedMotionRef.current
    let swirlRaf = 0
    let disposed = false

    async function run() {
      const positions = await textToStarPositions(
        guest.displayName,
        nameFontFamily,
        window.innerWidth,
        window.innerHeight,
      )
      textPositionsRef.current = positions

      if (disposed) return

      audioEngineRef.current?.startBells()

      if (reducedMotion) {
        starFieldRef.current?.formText(positions)
        setNameWatermarkOpacity(0.15)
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
          setNameWatermarkOpacity(0.15)
        }
      }
      swirlRaf = requestAnimationFrame(animateSwirl)
    }

    void run()

    return () => {
      disposed = true
      if (swirlRaf) cancelAnimationFrame(swirlRaf)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentScene])

  // Later scenes — Tasks 10+ add effects here
  useEffect(() => {
    if (currentScene === 'MIDNIGHT') setLiveText('Midnight.')
  }, [currentScene])

  useEffect(() => {
    if (currentScene === 'MESSAGE') setLiveText('A message for you.')
  }, [currentScene])

  useEffect(() => {
    if (currentScene === 'SNOW') setLiveText('Happy New Year!')
  }, [currentScene])

  function handleSkip() {
    setSkipping(true)
    audioCtx.suspend()
    cancelAnimationFrame(rafRef.current)
    setTimeout(() => onDone(), 500)
  }

  function handleMute() {
    setMuted(prev => {
      const next = !prev
      audioEngineRef.current?.setMute(next)
      return next
    })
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
        backgroundColor: bgDark ? '#000000' : '#0a1628',
      }}
    >
      {/* Star field — Task 8 */}
      <StarField ref={starFieldRef} />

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

        {/* Scene 3: name watermark (accessibility fallback + subtle visual) */}
        <div
          className={styles.nameWatermark}
          style={{
            fontSize: `${nameFontSize}px`,
            opacity: nameWatermarkOpacity,
            fontFamily: nameFontFamily,
          }}
        >
          {guest.displayName}
        </div>
      </div>

      <ShowControls muted={muted} onMute={handleMute} onSkip={handleSkip} />
      <LiveRegion text={liveText} />
    </div>
  )
}
