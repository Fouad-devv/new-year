import { useEffect, useRef, useState } from 'react'
import { lookupGuest } from '../../crypto/lookup'
import { isValidDate } from '../../utils/dates'
import { COPY, LOGIN_SONG } from '../../config'
import type { AudioEngineInterface, DecryptedGuest } from '../../types'
import { AudioEngine } from '../../audio/AudioEngine'
import { AmbientPlayer } from '../../audio/SongPlayer'
import { BirthdayInput } from './BirthdayInput'
import { StarGlow } from './StarGlow'
import styles from './LoginPage.module.css'

interface LoginPageProps {
  onGuestFound: (guest: DecryptedGuest, audioCtx: AudioContext, audioEngine: AudioEngineInterface, starNDC: { x: number; y: number }) => void
  state: 'idle' | 'looking' | 'error'
}

export function LoginPage({ onGuestFound, state }: LoginPageProps) {
  const [name, setName] = useState('')
  const [localState, setLocalState] = useState<'idle' | 'looking' | 'error'>('idle')
  const [flickering, setFlickering] = useState(false)
  const [flightOverlay, setFlightOverlay] = useState(0)
  const [exploreMode, setExploreMode] = useState(false)
  const flightRafRef = useRef(0)
  const [planetLabel, setPlanetLabel] = useState('')
  const [planetLabelOpacity, setPlanetLabelOpacity] = useState(0)
  const [showHint, setShowHint] = useState(true)

  const ddRef = useRef('')
  const mmRef = useRef('')
  const yyyyRef = useRef('')
  const audioCtxRef = useRef<AudioContext | null>(null)
  const starRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const solarRef = useRef<import('../../three/solarSystem').SolarSystemHandle | null>(null)
  const ambientRef = useRef<AmbientPlayer | null>(null)

  // Use prop state to drive flicker when parent signals error
  const effectiveState = localState !== 'idle' ? localState : state

  // Trigger flicker whenever effectiveState transitions to 'error'
  const prevEffectiveRef = useRef(effectiveState)
  useEffect(() => {
    if (effectiveState === 'error' && prevEffectiveRef.current !== 'error') {
      setFlickering(true)
    }
    prevEffectiveRef.current = effectiveState
  }, [effectiveState])

  const isLooking = effectiveState === 'looking'
  const isError = effectiveState === 'error'

  // Hide hint after 4s
  useEffect(() => {
    const t = setTimeout(() => setShowHint(false), 4000)
    return () => clearTimeout(t)
  }, [])

  // Start ambient music on mount. AmbientPlayer tries autoplay immediately
  // and retries on the first gesture if blocked. Cleanup disposes on unmount
  // (or on StrictMode double-mount so the second mount starts a fresh player).
  useEffect(() => {
    const player = new AmbientPlayer(LOGIN_SONG.file, LOGIN_SONG.volume, LOGIN_SONG.fadeIn)
    ambientRef.current = player
    return () => {
      player.dispose()
      if (ambientRef.current === player) ambientRef.current = null
    }
  }, [])

  // Solar system
  useEffect(() => {
    if (!canvasRef.current) return
    let disposed = false
    import('../../three/solarSystem').then(({ createSolarSystem }) => {
      if (disposed || !canvasRef.current) return
      const handle = createSolarSystem(canvasRef.current)
      handle.onPlanetLabel = (name, opacity) => {
        setPlanetLabel(name)
        setPlanetLabelOpacity(opacity)
      }
      solarRef.current = handle
    }).catch(console.warn)
    return () => {
      disposed = true
      cancelAnimationFrame(flightRafRef.current)
      solarRef.current?.dispose()
      solarRef.current = null
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  function handleBirthdayChange(dd: string, mm: string, yyyy: string) {
    ddRef.current = dd
    mmRef.current = mm
    yyyyRef.current = yyyy
  }

  function handleSubmit() {
    if (isLooking) return

    // 1. Create/resume AudioContext SYNCHRONOUSLY — before any await
    if (!audioCtxRef.current) {
      audioCtxRef.current = new AudioContext()
    }
    void audioCtxRef.current.resume()

    // 2. Parse birthday fields
    const dd = parseInt(ddRef.current, 10)
    const mm = parseInt(mmRef.current, 10)
    const yyyy = parseInt(yyyyRef.current, 10)

    // 3. Validate date
    if (!isValidDate(dd, mm, yyyy)) {
      setLocalState('error')
      return
    }

    // 4. Format birthday as YYYY-MM-DD
    const birthday = `${yyyy}-${String(mm).padStart(2, '0')}-${String(dd).padStart(2, '0')}`

    // 5. Set looking state and do async lookup
    setLocalState('looking')
    lookupGuest(name, birthday).then(guest => {
      if (guest) {
        const rect = starRef.current?.getBoundingClientRect()
        const starNDC = rect ? {
          x: (rect.left + rect.width / 2) / window.innerWidth * 2 - 1,
          y: -((rect.top + rect.height / 2) / window.innerHeight * 2 - 1),
        } : { x: 0, y: 0 }

        ambientRef.current?.fadeOut(1.5)
        ambientRef.current = null

        const capturedGuest = guest
        const capturedCtx = audioCtxRef.current!
        const capturedNDC = starNDC

        // Create AudioEngine and start the main mp3 immediately so it plays
        // during the flight animation before ShowPage mounts.
        const audioEngine = new AudioEngine(capturedCtx)
        audioEngine.startMovement('sugarPlum')

        function onApproachEarth() {
          // Fade to white over 1.4s, then hand off to ShowPage
          const start = performance.now()
          const dur = 1400
          function fadeWhite() {
            const p = Math.min((performance.now() - start) / dur, 1)
            setFlightOverlay(p)
            if (p < 1) {
              flightRafRef.current = requestAnimationFrame(fadeWhite)
            } else {
              solarRef.current?.dispose()
              solarRef.current = null
              onGuestFound(capturedGuest, capturedCtx, audioEngine, capturedNDC)
            }
          }
          flightRafRef.current = requestAnimationFrame(fadeWhite)
        }

        if (solarRef.current) {
          solarRef.current.startFlight(onApproachEarth)
        } else {
          onGuestFound(capturedGuest, capturedCtx, audioEngine, capturedNDC)
        }
      } else {
        setLocalState('error')
      }
    }).catch((err: unknown) => {
      console.error(err)
      setLocalState('error')
    })
  }

  function handleFocus() { solarRef.current?.setFormFocused(true) }
  function handleBlur()  { solarRef.current?.setFormFocused(false) }

  return (
    // eslint-disable-next-line jsx-a11y/no-static-element-interactions
    <div className={styles.root}>
      {/* Solar system canvas — full screen behind everything */}
      <canvas ref={canvasRef} className={styles.solarCanvas} aria-hidden="true" />

      {/* Flight overlay — fades white as camera dives into Earth */}
      {flightOverlay > 0 && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: '#ffffff',
            opacity: flightOverlay,
            pointerEvents: 'none',
            zIndex: 100,
          }}
          aria-hidden="true"
        />
      )}

      {/* Planet name label */}
      {planetLabel && (
        <div
          className={styles.planetLabel}
          style={{ opacity: planetLabelOpacity }}
          aria-hidden="true"
        >
          {planetLabel}
        </div>
      )}

      {/* Back to Earth button */}
      <button
        className={styles.backToEarth}
        onClick={() => solarRef.current?.flyToEarth()}
        aria-label="Back to Earth view"
      >
        ⊕ Back to Earth
      </button>

      {/* Explore / Enter toggle */}
      <button
        className={styles.exploreBtn}
        onClick={() => setExploreMode(prev => !prev)}
      >
        {exploreMode ? 'Enter my sky' : 'Explore'}
      </button>

      {/* First-time hint */}
      {showHint && (
        <div className={styles.firstHint} aria-hidden="true">
          Drag to look around. Tap a planet.
        </div>
      )}

      {/* Credit link */}
      <a
        href="https://www.solarsystemscope.com/textures/"
        target="_blank"
        rel="noopener noreferrer"
        className={styles.creditLink}
      >
        Planet textures: Solar System Scope (CC BY 4.0)
      </a>

      {/* Skip link for accessibility */}
      <a href="#main-form" className={styles.skipLink}>Skip to form</a>

      {/* Form glass panel */}
      <div
        className={`${styles.formPanel}${exploreMode ? ` ${styles.formPanelHidden}` : ''}`}
        onFocus={handleFocus}
        onBlur={handleBlur}
      >
        <StarGlow
          ref={starRef}
          flicker={flickering}
          onFlickerDone={() => setFlickering(false)}
        />
        {/* eslint-disable-next-line jsx-a11y/no-static-element-interactions */}
        <div
          id="main-form"
          className={styles.form}
          onKeyDown={(e) => { if (e.key === 'Enter') handleSubmit() }}
        >
          <h1 className={styles.title}>{COPY.loginTitle}</h1>
          <p className={styles.subtitle}>{COPY.loginSubtitle}</p>

          <div className={styles.fieldGroup}>
            <label className={styles.label} htmlFor="login-name">
              Name
            </label>
            <input
              id="login-name"
              type="text"
              className={styles.nameInput}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Your name"
              autoComplete="given-name"
              disabled={isLooking}
            />
          </div>

          <div className={styles.fieldGroup}>
            <label className={styles.label}>
              Birthday
            </label>
            <BirthdayInput onChange={handleBirthdayChange} disabled={isLooking} />
          </div>

          <button
            type="button"
            className={styles.submitBtn}
            onClick={handleSubmit}
            disabled={isLooking}
          >
            {COPY.loginButton}
          </button>

          {isLooking && (
            <p className={styles.lookingText}>{COPY.loginLooking}</p>
          )}

          {isError && !isLooking && (
            <span role="alert" className={styles.errorText}>
              {COPY.loginError}
            </span>
          )}
        </div>
      </div>
    </div>
  )
}
