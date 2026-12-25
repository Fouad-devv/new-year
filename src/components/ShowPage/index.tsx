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
import styles from './ShowPage.module.css'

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

  // Scene 4 visual state (reduced-motion only year text)
  const [midnightYear, setMidnightYear] = useState('')
  const [midnightYearOpacity, setMidnightYearOpacity] = useState(0)

  // Scene 5 visual state
  const [messageLines, setMessageLines] = useState<string[]>([])
  const [visibleLineCount, setVisibleLineCount] = useState(0)

  // Scene 6 visual state
  const [snowOverlayOpacity, setSnowOverlayOpacity] = useState(0)

  // Ref to the transitional star glow div; measured on mount for return-star target
  const starGlowRef = useRef<HTMLDivElement>(null)
  const loginStarNDCRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 })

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

    // Preload Three.js chunks so they're ready by t=4s
    import('../../three/stars').catch(() => {})
    import('../../three/scene').catch(() => {})

    audioEngineRef.current = new AudioEngine(audioCtx)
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

    // Counter: 0 → days, finishes 1.5s before scene end then holds the final number
    const countDuration = sceneDurationS - 1.5  // finish at 7.5s, hold for 1.5s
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

    return () => {
      disposed = true
      if (swirlRaf) cancelAnimationFrame(swirlRaf)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentScene])

  // Scene 4: Midnight (20–27s)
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
    const sceneDurationS = SCENES.MIDNIGHT.end - SCENES.MIDNIGHT.start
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

  // Scene 5: The Message (27–38s)
  useEffect(() => {
    if (currentScene !== 'MESSAGE') return

    // Clear the star field (2027 particles) so the message text renders on a clean canvas
    starFieldRef.current?.reset()

    const reducedMotion = reducedMotionRef.current
    setMidnightYearOpacity(0)

    const today = new Date()
    const lines = buildMessageLines(guest, today)
    setMessageLines(lines)
    setVisibleLineCount(0)

    audioEngineRef.current?.message()

    // Birthday gold firework on enter
    if (!reducedMotion && isTodayBirthday(guest.birthday, today)) {
      starFieldRef.current?.spawnFirework(0, 0.5, 0, COLORS.starGold, 80)
    }

    const sceneEntry = audioCtx.currentTime
    const sceneDurationS = SCENES.MESSAGE.end - SCENES.MESSAGE.start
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

  // Scene 6: Snow (38–45s)
  useEffect(() => {
    if (currentScene !== 'SNOW') return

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
    let snowRaf = 0

    function animateSnow() {
      const elapsed = audioCtx.currentTime - sceneEntry
      const t = Math.min(elapsed / fadeDuration, 1)
      setSnowOverlayOpacity(t)
      if (t < 1) {
        snowRaf = requestAnimationFrame(animateSnow)
      }
    }
    snowRaf = requestAnimationFrame(animateSnow)

    return () => { cancelAnimationFrame(snowRaf) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentScene])

  function handleSkip() {
    setSkipping(true)
    audioCtx.suspend()
    cancelAnimationFrame(rafRef.current)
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
            {guest.displayName}
          </span>
        </div>
      ) : (
        <StarField ref={starFieldRef} onNoWebGL={() => setNoWebGL(true)} />
      )}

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

        {/* Scene 3: name watermark — screen-reader only; visual name is rendered by WebGL particles */}
        <div
          className={styles.nameWatermark}
          aria-hidden="false"
          style={{
            fontSize: `${nameFontSize}px`,
            fontFamily: nameFontFamily,
          }}
        >
          {guest.displayName}
        </div>

        {/* Scene 4: year text (reduced-motion only) */}
        <div
          className={styles.midnightYear}
          style={{ opacity: midnightYearOpacity }}
          aria-hidden="true"
        >
          {midnightYear}
        </div>

        {/* Scene 5: message lines */}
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

      {/* Scene 6: snow overlay — login page fades back in */}
      <div
        className={styles.loginSnapshot}
        style={{ opacity: snowOverlayOpacity, transition: 'none' }}
        aria-hidden="true"
      />


      <ShowControls muted={muted} onMute={handleMute} onSkip={handleSkip} />
      <LiveRegion text={liveText} />
    </div>
  )
}
