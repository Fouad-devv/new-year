import { useEffect, useRef, useState } from 'react'
import type { CSSProperties } from 'react'
import type { GiftFilm } from './film/giftFilm'
import { lookupGuest } from './crypto/lookup'
import { isValidDate, daysAlive, isDecember24To26, isTodayBirthday, daysUntilBirthday } from './utils/dates'
import { AmbientPlayer, SongPlayer } from './audio/SongPlayer'
import { ANIMATION_SONG, LOGIN_SONG, COPY } from './config'
import type { DecryptedGuest } from './types'
import { CreatorOrnament } from './creator/CreatorOrnament'
import './film/loginPanel.css'

function buildMessageLines(guest: DecryptedGuest, today: Date): string[] {
  const isBirthday = isTodayBirthday(guest.birthday, today)
  const isChristmasPeriod = isDecember24To26(today)
  const daysUntil = daysUntilBirthday(guest.birthday, today)
  const birthYear = parseInt(guest.birthday.slice(0, 4), 10)
  const age2027 = 2027 - birthYear
  const greeting = isChristmasPeriod
    ? `Merry Christmas and Happy New Year, ${guest.displayName}.`
    : `Happy New Year, ${guest.displayName}.`
  const lines = [greeting, ...guest.message.split('\n')]
  if (isBirthday) {
    lines.push('And happy birthday. This one is your day.')
  } else {
    lines.push(`In 2027 you turn ${age2027}. ${daysUntil} days until your birthday.`)
  }
  lines.push('\u2014 Fouad')
  return lines
}

const LIGHT_COLORS = ['#ffcf7a', '#ff5a5a', '#5fe39a', '#6cb8ff', '#ff86c4']
const LIGHTS = Array.from({ length: 13 }, (_, i) => ({
  key: i,
  style: {
    '--c': LIGHT_COLORS[i % 5],
    '--d': `${-(i * 0.37).toFixed(2)}s`,
    '--y': `${(5 * Math.sin((i % 4) / 3 * Math.PI)).toFixed(1)}px`,
  } as CSSProperties,
}))

export default function App() {
  const containerRef = useRef<HTMLDivElement>(null)
  const filmRef      = useRef<GiftFilm | null>(null)
  const ambientRef   = useRef<AmbientPlayer | null>(null)
  const songRef      = useRef<SongPlayer | null>(null)
  const audioCtxRef  = useRef<AudioContext | null>(null)
  const submittingRef = useRef(false)
  const panelRef     = useRef<HTMLFormElement>(null)

  const nameRef  = useRef<HTMLInputElement>(null)
  const ddRef    = useRef<HTMLInputElement>(null)
  const mmRef    = useRef<HTMLInputElement>(null)
  const yyyyRef  = useRef<HTMLInputElement>(null)
  const noteRef  = useRef<HTMLParagraphElement>(null)

  const [showMode, setShowMode]       = useState(false)
  const [exploreActive, setExploreActive] = useState(false)
  const [muted, setMuted]             = useState(false)

  // Create film once — StrictMode-safe via cancelled flag
  useEffect(() => {
    let cancelled = false

    void import('./film/giftFilm').then(({ createGiftFilm }) => {
      if (cancelled || !containerRef.current || filmRef.current) return
      try {
        filmRef.current = createGiftFilm(containerRef.current, { textures: '/textures/' })
      } catch {
        // No WebGL — form still works without background
      }

      if (import.meta.env.DEV) {
        const params = new URLSearchParams(location.search)
        const tParam = params.get('t')
        if (tParam !== null) {
          const sec = parseFloat(tParam)
          if (!isNaN(sec) && filmRef.current) {
            const today = new Date()
            filmRef.current.setGuest({
              name: 'Test',
              days: 9999,
              lines: [
                'Happy New Year, Test.',
                'Your message goes here.',
                'In 2027 you turn 30.',
                '\u2014 Fouad',
              ],
              christmas: isDecember24To26(today),
            })
            filmRef.current.seek(sec)
          }
        }
      }
    })

    const ambient = new AmbientPlayer(LOGIN_SONG.file, LOGIN_SONG.volume, LOGIN_SONG.fadeIn)
    ambientRef.current = ambient

    return () => {
      cancelled = true
      filmRef.current?.dispose()
      filmRef.current = null
      ambientRef.current?.dispose()
      ambientRef.current = null
    }
  }, [])

  // Pause/resume film + audio when tab is hidden/shown
  useEffect(() => {
    function onVisibility() {
      if (document.hidden) {
        if (filmRef.current) filmRef.current.paused = true
        audioCtxRef.current?.suspend()
      } else {
        if (filmRef.current) filmRef.current.paused = false
        void audioCtxRef.current?.resume()
      }
    }
    document.addEventListener('visibilitychange', onVisibility)
    return () => document.removeEventListener('visibilitychange', onVisibility)
  }, [])

  // Keep form above phone keyboard
  useEffect(() => {
    const vv = window.visualViewport
    if (!vv) return
    function onVvResize() {
      const kb = Math.max(0, innerHeight - vv!.height - vv!.offsetTop)
      panelRef.current?.style.setProperty('--kb', (kb > 80 ? Math.max(0, kb - 24) : 0) + 'px')
    }
    vv.addEventListener('resize', onVvResize)
    return () => vv.removeEventListener('resize', onVvResize)
  }, [])

  function handleDateInput(
    e: React.FormEvent<HTMLInputElement>,
    nextRef?: React.RefObject<HTMLInputElement | null>,
  ) {
    const input = e.currentTarget
    input.value = input.value.replace(/\D/g, '')
    if (input.value.length === input.maxLength && nextRef?.current) {
      nextRef.current.focus()
    }
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (submittingRef.current) return

    // AudioContext MUST be created synchronously before any await (iOS)
    if (!audioCtxRef.current) audioCtxRef.current = new AudioContext()
    void audioCtxRef.current.resume()

    const name = nameRef.current?.value.trim() ?? ''
    const dd   = parseInt(ddRef.current?.value   ?? '', 10)
    const mm   = parseInt(mmRef.current?.value   ?? '', 10)
    const yyyy = parseInt(yyyyRef.current?.value ?? '', 10)

    if (!name || !isValidDate(dd, mm, yyyy)) {
      if (noteRef.current) noteRef.current.textContent = COPY.loginError
      return
    }

    const birthday = `${yyyy}-${String(mm).padStart(2, '0')}-${String(dd).padStart(2, '0')}`
    submittingRef.current = true
    if (noteRef.current) noteRef.current.textContent = COPY.loginLooking

    lookupGuest(name, birthday)
      .then(guest => {
        if (!guest) {
          submittingRef.current = false
          // Never reveal which field (name or birthday) is wrong
          if (noteRef.current) noteRef.current.textContent = COPY.loginError
          return
        }

        const today    = new Date()
        const days     = daysAlive(guest.birthday, today)
        const christmas = isDecember24To26(today)
        const lines    = buildMessageLines(guest, today)

        // Build geometry while "Looking for your star…" is still visible
        filmRef.current?.setGuest({ name: guest.displayName, days, lines, christmas })

        // Fade login ambient
        ambientRef.current?.fadeOut(1.5)
        ambientRef.current = null

        // Panel fade starts now; film starts 350 ms later (matches CSS transition)
        setShowMode(true)
        submittingRef.current = false

        const ctx = audioCtxRef.current!

        setTimeout(() => {
          // Start song and film at exactly the same moment
          const song = new SongPlayer(ctx, ctx.destination, ANIMATION_SONG)
          song.play()
          songRef.current = song
          const startTime = ctx.currentTime

          filmRef.current?.play(
            () => ctx.currentTime - startTime,
            {
              calm: window.matchMedia('(prefers-reduced-motion: reduce)').matches,
              onEnd: () => {
                songRef.current?.stop()
                songRef.current = null
                setShowMode(false)
                setExploreActive(false)
                setMuted(false)
                if (noteRef.current) noteRef.current.textContent = ''
                panelRef.current?.reset()
                // Restart login ambient
                ambientRef.current = new AmbientPlayer(LOGIN_SONG.file, LOGIN_SONG.volume, LOGIN_SONG.fadeIn)
              },
            }
          )
        }, 350)
      })
      .catch(() => {
        submittingRef.current = false
        // Never reveal which field is wrong
        if (noteRef.current) noteRef.current.textContent = COPY.loginError
      })
  }

  function handleSkip() {
    filmRef.current?.stop()
    songRef.current?.stop()
    songRef.current = null
  }

  function handleMute() {
    const next = !muted
    setMuted(next)
    if (next) {
      songRef.current?.setVolume(0)
    } else {
      songRef.current?.setVolume(ANIMATION_SONG.volume)
    }
  }

  function handleExplore() {
    const next = !exploreActive
    setExploreActive(next)
    filmRef.current?.setExplore(next)
  }

  return (
    <div ref={containerRef} style={{ position: 'fixed', inset: 0 }}>
      <form
        ref={panelRef}
        className={showMode || exploreActive ? 'panel away' : 'panel'}
        onSubmit={handleSubmit}
        autoComplete="off"
      >
        <svg className="snowcap" viewBox="0 0 400 34" preserveAspectRatio="none" aria-hidden="true">
          <path
            d="M4 19C2 9 14 5 28 8 50 1 78 4 104 7 132 1 160 8 190 5 222 1 252 8 282 4 312 1 344 8 366 5 386 3 400 9 396 19 394 28 382 25 374 21 364 19 360 30 350 29 340 28 340 19 326 19 306 18 302 25 290 24 280 23 276 18 258 18 240 18 238 27 226 27 214 27 214 18 196 18 176 18 172 23 160 23 148 23 146 18 126 18 108 18 106 29 94 28 84 27 84 19 66 19 48 19 46 25 34 25 22 26 6 29 4 19Z"
            fill="#f4f8ff"
          />
          <path
            d="M8 17C40 12 80 14 110 13 160 10 220 14 280 12 330 10 370 13 392 16"
            fill="none"
            stroke="#cfdcf7"
            strokeWidth="2"
            opacity=".6"
          />
        </svg>

        <div className="lights" aria-hidden="true">
          {LIGHTS.map(l => <i key={l.key} style={l.style} />)}
        </div>

        <h1>{COPY.loginTitle}</h1>
        <p className="sub">{COPY.loginSubtitle}</p>

        <label htmlFor="gf-name">Name</label>
        <input id="gf-name" ref={nameRef} placeholder="Your name" />

        <fieldset>
          <legend>Birthday</legend>
          <div className="date">
            <input
              ref={ddRef}
              aria-label="Day"
              inputMode="numeric"
              maxLength={2}
              placeholder="DD"
              onInput={e => handleDateInput(e, mmRef)}
            />
            <input
              ref={mmRef}
              aria-label="Month"
              inputMode="numeric"
              maxLength={2}
              placeholder="MM"
              onInput={e => handleDateInput(e, yyyyRef)}
            />
            <input
              ref={yyyyRef}
              aria-label="Year"
              inputMode="numeric"
              maxLength={4}
              placeholder="YYYY"
            />
          </div>
        </fieldset>

        <button type="submit">{COPY.loginButton}</button>
        <p className="note" ref={noteRef} role="status" />
      </form>

      <CreatorOrnament
        photo="/creator.webp"
        name="Fouad"
        message="I made this sky for you. Happy New Year!"
        hidden={exploreActive || showMode}
      />

      {/* Explore / Enter my sky — visible during login/explore */}
      <button
        className="gift-btn gift-top"
        onClick={handleExplore}
        hidden={showMode}
      >
        {exploreActive ? 'Enter my sky' : 'Explore'}
      </button>

      {/* Back to Earth — visible only during explore mode */}
      <button
        className="gift-btn gift-top2"
        onClick={() => filmRef.current?.goHome()}
        hidden={!exploreActive || showMode}
      >
        Back to Earth
      </button>

      {/* Skip — visible during show */}
      <button
        className="gift-btn gift-top"
        onClick={handleSkip}
        hidden={!showMode}
      >
        Skip
      </button>

      {/* Mute — visible during show */}
      <button
        className="gift-btn gift-top2"
        onClick={handleMute}
        hidden={!showMode}
      >
        {muted ? 'Unmute' : 'Mute'}
      </button>

      <span className="credit" hidden={showMode}>
        Planet images: Solar System Scope (CC BY 4.0)
      </span>
    </div>
  )
}
