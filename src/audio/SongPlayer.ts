import type { SongConfig } from '../config'

/**
 * Loads and plays a single mp3 file through an AudioContext.
 * Defers playback until the buffer is decoded — no silent drops.
 */
export class SongPlayer {
  private readonly ctx: AudioContext
  private readonly cfg: SongConfig

  private buf: AudioBuffer | null = null
  private source: AudioBufferSourceNode | null = null
  private gainNode: GainNode
  private disposed = false
  private startedAt = 0
  private pausedOffset = 0

  // Set by play() before the buffer is ready; cleared once playback starts
  private pendingPlay = false
  private pendingOffset = 0
  private pendingPlaySince: number | null = null

  constructor(ctx: AudioContext, out: AudioNode, cfg: SongConfig) {
    this.ctx = ctx
    this.cfg = cfg

    this.gainNode = ctx.createGain()
    this.gainNode.gain.value = 0
    this.gainNode.connect(out)

    void this.load()
  }

  private async load(): Promise<void> {
    try {
      const res = await fetch(this.cfg.file)
      const ct = res.headers.get('content-type') ?? ''
      if (!ct.includes('audio') && !ct.includes('octet-stream')) {
        console.warn(`SongPlayer: ${this.cfg.file} returned "${ct}" — not audio, skipping`)
        return
      }
      const arrayBuf = await res.arrayBuffer()
      if (this.disposed) return
      this.buf = await this.ctx.decodeAudioData(arrayBuf)
      // If play() was called while we were loading, start now
      if (this.pendingPlay && !this.disposed) {
        this.pendingPlay = false
        const elapsed = this.ctx.currentTime - (this.pendingPlaySince ?? this.ctx.currentTime)
        this.pendingPlaySince = null
        this.playNow(this.pendingOffset + Math.max(0, elapsed))
      }
    } catch (e) {
      console.warn(`SongPlayer: failed to load ${this.cfg.file}`, e)
    }
  }

  /** Start playback with a fade-in. If the buffer hasn't loaded yet, plays as soon as it's ready. */
  play(offsetSec = this.pausedOffset): void {
    if (this.disposed) return
    if (!this.buf) {
      this.pendingPlay = true
      this.pendingOffset = offsetSec
      if (this.pendingPlaySince === null) this.pendingPlaySince = this.ctx.currentTime
      return
    }
    if (this.source) return
    this.playNow(offsetSec)
  }

  private playNow(offsetSec: number): void {
    if (this.disposed || !this.buf || this.source) return
    // Resume context if iOS suspended it
    if (this.ctx.state === 'suspended') void this.ctx.resume()

    const src = this.ctx.createBufferSource()
    src.buffer = this.buf
    src.loop = this.cfg.loop ?? false
    src.connect(this.gainNode)
    src.start(0, Math.max(0, offsetSec))
    this.source = src
    this.startedAt = this.ctx.currentTime - offsetSec

    const gain = this.gainNode.gain
    gain.cancelScheduledValues(this.ctx.currentTime)
    gain.setValueAtTime(0, this.ctx.currentTime)
    gain.linearRampToValueAtTime(this.cfg.volume, this.ctx.currentTime + this.cfg.fadeIn)
  }

  /** Play as a looping ambient track. */
  playLoop(offsetSec = 0): void {
    if (this.disposed || !this.buf) {
      const wait = setInterval(() => {
        if (this.disposed) { clearInterval(wait); return }
        if (this.buf) { clearInterval(wait); this.playLoopNow(offsetSec) }
      }, 200)
      return
    }
    this.playLoopNow(offsetSec)
  }

  private playLoopNow(offsetSec: number): void {
    if (this.disposed || this.source) return
    const src = this.ctx.createBufferSource()
    src.buffer = this.buf!
    src.loop = true
    src.connect(this.gainNode)
    src.start(0, offsetSec)
    this.source = src
    this.startedAt = this.ctx.currentTime - offsetSec

    const gain = this.gainNode.gain
    gain.cancelScheduledValues(this.ctx.currentTime)
    gain.setValueAtTime(0, this.ctx.currentTime)
    gain.linearRampToValueAtTime(this.cfg.volume, this.ctx.currentTime + this.cfg.fadeIn)
  }

  get currentTime(): number {
    if (!this.source) return this.pausedOffset
    return this.ctx.currentTime - this.startedAt
  }

  stop(fadeSec = this.cfg.fadeOut): void {
    if (!this.source) return
    const gain = this.gainNode.gain
    gain.cancelScheduledValues(this.ctx.currentTime)
    gain.setValueAtTime(gain.value, this.ctx.currentTime)
    gain.linearRampToValueAtTime(0, this.ctx.currentTime + fadeSec)

    const src = this.source
    this.pausedOffset = this.currentTime
    setTimeout(() => {
      try { src.stop() } catch { /* already stopped */ }
    }, fadeSec * 1000 + 50)
    this.source = null
  }

  setVolume(v: number, rampSec = 0.1): void {
    if (this.disposed) return
    this.gainNode.gain.cancelScheduledValues(this.ctx.currentTime)
    this.gainNode.gain.setValueAtTime(this.gainNode.gain.value, this.ctx.currentTime)
    this.gainNode.gain.linearRampToValueAtTime(v, this.ctx.currentTime + rampSec)
  }

  get isReady(): boolean { return this.buf !== null }

  dispose(): void {
    this.disposed = true
    this.pendingPlay = false
    this.stop(0.05)
    setTimeout(() => {
      try { this.gainNode.disconnect() } catch { /* ok */ }
    }, 100)
  }
}

// ---------------------------------------------------------------------------
// Login-page ambient player — HTMLAudioElement, loops without decoding the
// entire file.
//
// Design principles:
//   • Gesture listener is registered SYNCHRONOUSLY in the constructor so a fast
//     user interaction (before any play() promise resolves) is never missed.
//   • `keydown` is included so audio starts the moment the user types their name.
//   • dispose() removes DOM listeners immediately — prevents StrictMode's
//     artificial first-cleanup from leaking handlers onto the second mount.
//
// Autoplay tiers (most permissive → least):
//   1. volume=0, no mute  — Chrome may allow this silently; fades in with no click.
//   2. muted=true          — universally allowed; gesture handler unmutes + fades in.
//   3. gesture-only        — strict iOS fallback; plays on first tap/key/click.
// ---------------------------------------------------------------------------
export class AmbientPlayer {
  private el: HTMLAudioElement
  private disposed = false
  private gestureHandler: (() => void) | null = null
  private started = false   // true once audible playback has been committed

  constructor(file: string, volume: number, fadeInSec: number) {
    this.el = new Audio(file)
    this.el.loop = true
    this.el.volume = 0
    this.el.preload = 'auto'

    // ── Register gesture listener NOW, synchronously, before any async work ──
    // This prevents the race condition where the user interacts while play() is
    // still pending and the listener hasn't been added yet.
    this.registerGestureHandler(() => {
      if (this.started || this.disposed) return
      this.started = true
      this.el.muted = false
      if (this.el.paused) {
        // Audio hasn't started (muted play also failed) — start inside gesture
        void this.el.play()
          .then(() => { if (!this.disposed) this.fadeInVolume(volume, fadeInSec) })
          .catch(() => {})
      } else {
        // Audio is playing muted — just unmute and fade in
        this.fadeInVolume(volume, fadeInSec)
      }
    })

    // ── Tier 1: unmuted, volume=0 (Chrome may allow as silent autoplay) ──────
    void this.el.play().then(() => {
      if (this.started || this.disposed) return
      this.started = true
      this.clearGestureHandler()   // no longer need a gesture
      this.fadeInVolume(volume, fadeInSec)
    }).catch(() => {
      if (this.disposed) return
      // ── Tier 2: muted=true (universally allowed without gesture) ────────────
      this.el.muted = true
      void this.el.play()
        .then(() => { /* playing muted — gesture handler will unmute */ })
        .catch(() => {
          // ── Tier 3: even muted blocked — gesture handler plays from scratch ──
          if (!this.disposed) this.el.muted = false
        })
    })
  }

  private registerGestureHandler(fn: () => void): void {
    const handler = () => { this.clearGestureHandler(); fn() }
    this.gestureHandler = handler
    document.addEventListener('pointerdown', handler, { once: true })
    document.addEventListener('touchstart',  handler, { once: true, passive: true })
    document.addEventListener('click',       handler, { once: true })
    document.addEventListener('keydown',     handler, { once: true })
  }

  private clearGestureHandler(): void {
    if (!this.gestureHandler) return
    const h = this.gestureHandler
    this.gestureHandler = null
    document.removeEventListener('pointerdown', h)
    document.removeEventListener('touchstart',  h)
    document.removeEventListener('click',       h)
    document.removeEventListener('keydown',     h)
  }

  private fadeInVolume(target: number, durationSec: number): void {
    const start = performance.now()
    const dur = durationSec * 1000
    const tick = () => {
      if (this.disposed) return
      const t = Math.min((performance.now() - start) / dur, 1)
      this.el.volume = t * target
      if (t < 1) requestAnimationFrame(tick)
    }
    requestAnimationFrame(tick)
  }

  fadeOut(durationSec = 1.5): void {
    if (this.disposed) return
    const start = performance.now()
    const startVol = this.el.volume
    const dur = durationSec * 1000
    const tick = () => {
      if (this.disposed) return
      const t = Math.min((performance.now() - start) / dur, 1)
      this.el.volume = startVol * (1 - t)
      if (t < 1) requestAnimationFrame(tick)
      else this.dispose()
    }
    requestAnimationFrame(tick)
  }

  dispose(): void {
    this.disposed = true
    this.clearGestureHandler()   // remove DOM listeners immediately
    this.el.pause()
    this.el.src = ''
  }
}
