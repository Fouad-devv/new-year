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

// Phones only allow sound once a touch ends: pointerdown and touchstart do not count.
const UNLOCK_EVENTS = ['pointerup', 'touchend', 'click', 'keydown'] as const

/** Login-page ambient player: an HTMLAudioElement, so the whole file is never decoded. */
export class AmbientPlayer {
  private el: HTMLAudioElement
  private disposed = false
  private started = false   // true once the browser has accepted playback
  private readonly volume: number
  private readonly fadeInSec: number

  constructor(file: string, volume: number, fadeInSec: number) {
    this.volume = volume
    this.fadeInSec = fadeInSec
    this.el = new Audio(file)
    this.el.loop = true
    this.el.volume = 0
    this.el.preload = 'auto'

    for (const type of UNLOCK_EVENTS) document.addEventListener(type, this.tryStart)
    this.tryStart()
  }

  // The listeners stay until play() succeeds, so a refused attempt is retried on the next touch
  private tryStart = (): void => {
    if (this.started || this.disposed) return
    this.el.play().then(() => {
      if (this.started || this.disposed) return
      this.started = true
      this.removeUnlockListeners()
      this.fadeInVolume(this.volume, this.fadeInSec)
    }).catch(() => {})
  }

  private removeUnlockListeners(): void {
    for (const type of UNLOCK_EVENTS) document.removeEventListener(type, this.tryStart)
  }

  setMuted(muted: boolean): void {
    this.el.muted = muted
  }

  setPaused(paused: boolean): void {
    if (!this.started || this.disposed) return
    if (paused) this.el.pause()
    else void this.el.play().catch(() => {})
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
    this.removeUnlockListeners()
    this.el.pause()
    this.el.src = ''
  }
}
