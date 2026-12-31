import { useEffect, useRef, useState } from 'react'
import type { CSSProperties } from 'react'
import type { GiftFilm } from './film/giftFilm'
import { lookupGuest } from './crypto/lookup'
import { isValidDate, daysAlive, isTodayBirthday, daysUntilBirthday } from './utils/dates'
import { AmbientPlayer } from './audio/SongPlayer'
import { loadSound, readySound } from './audio/loadSound'
import { playYearTicks } from './audio/yearTicks'
import { ANIMATION_SONG, LOGIN_SONG, COPY } from './config'
import type { DecryptedGuest } from './types'
import { CreatorOrnament } from './creator/CreatorOrnament'
import './film/loginPanel.css'

function buildMessageLines(guest: DecryptedGuest, today: Date): string[] {
  if (guest.texts) return guest.message.split('\n')

  const isBirthday = isTodayBirthday(guest.birthday, today)
  const daysUntil = daysUntilBirthday(guest.birthday, today)
  const birthYear = parseInt(guest.birthday.slice(0, 4), 10)
  const age2027 = 2027 - birthYear
  const lines = [`Happy New Year, ${guest.displayName}.`, ...guest.message.split('\n')]
  if (isBirthday) {
    lines.push('And happy birthday. This one is your day.')
  } else {
    lines.push(`In 2027 you turn ${age2027}. ${daysUntil} days until your birthday.`)
  }
  lines.push('\u2014 Fouad')
  return lines
}

const REEL = { src: '/reel.mp4', sound: '/audio/reel-audio.m4a', seconds: 9 }
const REEL_LEAD_IN = 2.6  // must match REEL_IN in giftFilm.js: seconds from CUES.reel to the first video frame

// The opening soundtrack, 20.5 s, timed to the film: second 0 of the file is second 0 of film.play
const WHOOSH = { sound: '/audio/opening-sound.mp3', start: 0, volume: 0.9 }

const prefersCalm = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

// Browsers only allow this during a tap, click or key press. iPhones do not have it at all.
async function goFullscreen(): Promise<void> {
  if (document.fullscreenElement) return
  await document.documentElement.requestFullscreen?.({ navigationUI: 'hide' })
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
  const audioCtxRef  = useRef<AudioContext | null>(null)
  const submittingRef = useRef(false)
  const panelRef     = useRef<HTMLFormElement>(null)

  // Show song — direct AudioContext nodes for precise timing scheduling
  const showSrcRef  = useRef<AudioBufferSourceNode | null>(null)
  const showGainRef = useRef<GainNode | null>(null)   // has the volume/fade schedule
  const showMuteRef = useRef<GainNode | null>(null)   // 1 = unmuted, 0 = muted
  const reelSrcRef  = useRef<AudioBufferSourceNode | null>(null)
  const whooshSrcRef = useRef<AudioBufferSourceNode | null>(null)
  const stopTicksRef = useRef<(() => void) | null>(null)
  const mutedRef    = useRef(false)

  // Film timing constants, populated when the film module loads
  const cuesRef       = useRef<Record<string, number>>({ burst: 85 })
  const filmLengthRef = useRef(0)  // 0 = not yet loaded; always read from FILM_LENGTH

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

    void import('./film/giftFilm').then(({ createGiftFilm, CUES }) => {
      if (cancelled || !containerRef.current || filmRef.current) return
      cuesRef.current = CUES
      try {
        filmRef.current = createGiftFilm(containerRef.current, {
          textures: '/textures/',
          reel: { src: REEL.src, seconds: REEL.seconds },
        })
        // Read FILM_LENGTH from the instance: createGiftFilm updates it when reel is set
        filmLengthRef.current = filmRef.current.FILM_LENGTH
      } catch {
        // No WebGL — form still works without background
      }

      if (import.meta.env.DEV) {
        const params = new URLSearchParams(location.search)
        const tParam = params.get('t')
        if (tParam !== null) {
          const sec = parseFloat(tParam)
          if (!isNaN(sec) && filmRef.current) {
            filmRef.current.setGuest({
              name: 'Test',
              birthday: '2001-12-15',
              days: 9999,
              lines: [
                'Happy New Year, Test.',
                'Your message goes here.',
                'In 2027 you turn 30.',
                '\u2014 Fouad',
              ],
              texts: { tree: 'Happy New Year, Test' },
            })
            filmRef.current.seek(sec)
          }
        }
      }
    })

    const ambient = new AmbientPlayer(LOGIN_SONG.file, LOGIN_SONG.volume, LOGIN_SONG.fadeIn)
    ambientRef.current = ambient

    // Ready before the guest presses Enter, so the opening and the show song start on time
    if (!prefersCalm()) loadSound(WHOOSH.sound).catch(() => {})
    loadSound(ANIMATION_SONG.file).catch(() => {})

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
        ambientRef.current?.setPaused(true)
      } else {
        if (filmRef.current) filmRef.current.paused = false
        void audioCtxRef.current?.resume()
        ambientRef.current?.setPaused(false)
      }
    }
    document.addEventListener('visibilitychange', onVisibility)
    return () => document.removeEventListener('visibilitychange', onVisibility)
  }, [])

  // Full screen on the first tap or key. Stops once accepted, so a guest who leaves it is not forced back.
  useEffect(() => {
    const stop = () => {
      document.removeEventListener('click', onFirstUse)
      document.removeEventListener('keydown', onFirstUse)
    }
    function onFirstUse() {
      goFullscreen().then(stop).catch(() => {})
    }
    document.addEventListener('click', onFirstUse)
    document.addEventListener('keydown', onFirstUse)
    return stop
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

  function stopShowAudio() {
    stopTicksRef.current?.()
    stopTicksRef.current = null
    ambientRef.current?.dispose()
    ambientRef.current = null

    const src  = showSrcRef.current;  showSrcRef.current  = null
    const reel = reelSrcRef.current;  reelSrcRef.current  = null
    const whoosh = whooshSrcRef.current; whooshSrcRef.current = null
    const gain = showGainRef.current; showGainRef.current = null
    const mute = showMuteRef.current; showMuteRef.current = null

    try { src?.stop() }  catch { /* already stopped */ }
    try { reel?.stop() } catch { /* already stopped */ }
    try { whoosh?.stop() } catch { /* already stopped */ }
    // Delay disconnect slightly to avoid a click on abrupt stop
    setTimeout(() => {
      try { gain?.disconnect() } catch {}
      try { mute?.disconnect() } catch {}
    }, 100)
  }

  function scheduleShowAudio(ctx: AudioContext, startTime: number, birthYear: number, calm: boolean) {
    const cues     = cuesRef.current
    const BURST    = cues.burst ?? 85
    const FILM_LEN = filmLengthRef.current
    if (!FILM_LEN) return  // film not yet loaded (should never happen in practice)

    // Gain chain: song → volumeGain → duckGain → muteGain → destination, opening, ticks and reel → muteGain
    const muteGain = ctx.createGain()
    const duckGain = ctx.createGain()
    muteGain.gain.value = mutedRef.current ? 0 : 1
    duckGain.connect(muteGain)
    muteGain.connect(ctx.destination)
    showMuteRef.current = muteGain

    // stopShowAudio clears showMuteRef, so a sound that loads after its show ended is dropped
    const showEnded = () => showMuteRef.current !== muteGain

    if (!calm) {
      const playOpening = (openingBuf: AudioBuffer) => {
        if (showEnded()) return

        // If loading was late, join it where it should be by now
        const start = startTime + WHOOSH.start
        const from  = Math.max(start, ctx.currentTime)

        const gain = ctx.createGain()
        gain.gain.value = WHOOSH.volume
        gain.connect(muteGain)

        const src = ctx.createBufferSource()
        src.buffer = openingBuf
        src.connect(gain)
        src.start(from, from - start)
        whooshSrcRef.current = src
      }
      const opening = readySound(WHOOSH.sound)
      if (opening) playOpening(opening)
      else loadSound(WHOOSH.sound).then(playOpening).catch(err => console.warn('Opening sound failed to load:', err))

      // Old browsers can lack a node the ticks need: the film must start anyway
      try {
        stopTicksRef.current = playYearTicks(ctx, muteGain, startTime, birthYear)
      } catch (err) {
        console.warn('Year ticks failed:', err)
      }
    }

    loadSound(ANIMATION_SONG.file)
      .then(audioBuf => {
        if (showEnded()) return

        const songDur = audioBuf.duration
        // If the song is longer than burst, start at 0 without loop at burst.
        // The calm version has no opening sound, so the song starts with the film
        const filmSongStart = !calm && songDur <= BURST ? BURST - songDur : 0
        const loopAtBurst   = songDur <= BURST

        const now          = ctx.currentTime
        const songCtxStart = startTime + filmSongStart
        const isLate       = now > songCtxStart + 0.1  // a song that starts with the film is not late

        const volumeGain = ctx.createGain()
        if (isLate) {
          // Buffer loaded after the song should have started — play at full volume immediately
          volumeGain.gain.setValueAtTime(ANIMATION_SONG.volume, now)
        } else {
          volumeGain.gain.setValueAtTime(0, now)
          volumeGain.gain.linearRampToValueAtTime(
            ANIMATION_SONG.volume,
            songCtxStart + ANIMATION_SONG.fadeIn
          )
        }

        // Schedule fade-out for last 4 seconds of the film.
        // If the song would start again inside that fade, finish at its natural end instead
        const filmEnd     = startTime + FILM_LEN
        const lastRestart = songCtxStart + Math.floor((filmEnd - songCtxStart) / songDur) * songDur
        const songEnd     = filmEnd - lastRestart < 4 ? lastRestart : filmEnd
        volumeGain.gain.setValueAtTime(ANIMATION_SONG.volume, songEnd - 4)
        volumeGain.gain.linearRampToValueAtTime(0, songEnd)
        volumeGain.connect(duckGain)
        showGainRef.current = volumeGain

        const src = ctx.createBufferSource()
        src.buffer = audioBuf
        src.loop   = loopAtBurst
        src.connect(volumeGain)

        // If loading was late, skip forward into the song to stay in sync
        const startOffset = isLate ? (now - songCtxStart) % songDur : 0
        const startWhen   = isLate ? now + 0.001 : songCtxStart
        src.start(startWhen, startOffset)
        src.stop(songEnd + 0.1)
        showSrcRef.current = src
      })
      .catch(err => console.warn('Show song failed to load:', err))

    // The engine sets back === reel when it could not load the video, and skips the scene
    if (cues.back <= cues.reel) return

    // The <video> stays muted: iPhones refuse to autoplay it with sound outside a tap
    loadSound(REEL.sound)
      .then(reelBuf => {
        if (showEnded()) return

        const sceneStart = startTime + cues.reel
        const videoStart = sceneStart + REEL_LEAD_IN
        const videoEnd   = videoStart + REEL.seconds

        const reelSrc = ctx.createBufferSource()
        reelSrc.buffer = reelBuf
        reelSrc.connect(muteGain)
        reelSrc.start(videoStart, Math.max(0, ctx.currentTime - videoStart))
        reelSrcRef.current = reelSrc

        // Song down 60% for the whole scene, back up when the video ends
        duckGain.gain.setValueAtTime(1, sceneStart)
        duckGain.gain.linearRampToValueAtTime(0.4, sceneStart + 1)
        duckGain.gain.setValueAtTime(0.4, videoEnd)
        duckGain.gain.linearRampToValueAtTime(1, videoEnd + 1)
      })
      .catch(err => console.warn('Reel sound failed to load:', err))
  }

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

    // Go fullscreen — must be inside the user gesture, before any await
    void goFullscreen().catch(() => {})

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
      .then(async guest => {
        if (!guest) {
          submittingRef.current = false
          // Never reveal which field (name or birthday) is wrong
          if (noteRef.current) noteRef.current.textContent = COPY.loginError
          return
        }

        // The name is drawn on canvas, which does not wait for a font to download
        await document.fonts.load('600 100px Amiri', guest.displayName).catch(() => {})

        const today    = new Date()
        const days     = daysAlive(guest.birthday, today)
        const lines    = buildMessageLines(guest, today)

        // Build geometry while "Looking for your star…" is still visible.
        // birthday is required for the moon-phase scene.
        filmRef.current?.setGuest({
          name: guest.displayName,
          birthday: guest.birthday,
          days,
          lines,
          texts: { tree: `Happy New Year, ${guest.displayName}`, ...guest.texts },
        })

        // Panel fades out now; film starts 350 ms later (matches CSS transition).
        // The login song fades with the panel: it must be off when the opening sound starts.
        setShowMode(true)
        ambientRef.current?.fadeOut(0.3)
        submittingRef.current = false

        const ctx = audioCtxRef.current!

        setTimeout(() => {
          // iPhones ignore volume changes and slow phones miss frames, so do not rely on the fade alone
          ambientRef.current?.dispose()
          ambientRef.current = null

          // Slightly ahead, so the opening sound is not cut while the first frame is drawn
          const startTime = ctx.currentTime + 0.1
          // Keep FILM_LENGTH in sync (createGiftFilm sets it; reel option may update it)
          if (filmRef.current) filmLengthRef.current = filmRef.current.FILM_LENGTH

          // Load and schedule the song and the reel's sound in background — film plays immediately
          const calm = prefersCalm()
          scheduleShowAudio(ctx, startTime, parseInt(guest.birthday.slice(0, 4), 10), calm)

          filmRef.current?.play(
            () => ctx.currentTime - startTime,
            {
              calm,
              onEnd: () => {
                stopShowAudio()
                setShowMode(false)
                setExploreActive(false)
                setMuted(false)
                mutedRef.current = false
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
    stopShowAudio()          // stop audio immediately
    filmRef.current?.stop()  // calls onEnd after exit animation; onEnd is idempotent
  }

  function handleMute() {
    const next = !muted
    setMuted(next)
    mutedRef.current = next
    ambientRef.current?.setMuted(next)
    const ctx = audioCtxRef.current
    if (ctx && showMuteRef.current) {
      showMuteRef.current.gain.setValueAtTime(next ? 0 : 1, ctx.currentTime)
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
