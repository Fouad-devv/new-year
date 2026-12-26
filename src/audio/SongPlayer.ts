import type { SongConfig } from '../config'

/**
 * Loads and plays a single mp3 file through an AudioContext.
 * Uses AudioBufferSourceNode so the track plays through the same
 * signal chain as synthesized SFX (reverb, compressor, mute, etc.).
 */
export class SongPlayer {
  private readonly ctx: AudioContext
  private readonly out: AudioNode          // connect output here
  private readonly cfg: SongConfig

  private buf: AudioBuffer | null = null
  private source: AudioBufferSourceNode | null = null
  private gainNode: GainNode
  private disposed = false
  private startedAt = 0                    // ctx.currentTime when playback began
  private pausedOffset = 0                 // seconds into the buffer when paused

  constructor(ctx: AudioContext, out: AudioNode, cfg: SongConfig) {
    this.ctx = ctx
    this.out = out
    this.cfg = cfg

    this.gainNode = ctx.createGain()
    this.gainNode.gain.value = 0            // start silent; fade in on play()
    this.gainNode.connect(out)

    this.load()
  }

  private async load(): Promise<void> {
    try {
      const res = await fetch(this.cfg.file)
      // Guard against dev-server HTML 200 fallback for missing files
      const ct = res.headers.get('content-type') ?? ''
      if (!ct.includes('audio') && !ct.includes('octet-stream')) {
        console.warn(`SongPlayer: ${this.cfg.file} returned ${ct} — not audio, skipping`)
        return
      }
      const arrayBuf = await res.arrayBuffer()
      if (this.disposed) return
      this.buf = await this.ctx.decodeAudioData(arrayBuf)
    } catch (e) {
      console.warn(`SongPlayer: failed to load ${this.cfg.file}`, e)
    }
  }

  /** Start or resume playback with a fade-in. */
  play(offsetSec = this.pausedOffset): void {
    if (this.disposed || !this.buf) return
    if (this.source) return                 // already playing

    const src = this.ctx.createBufferSource()
    src.buffer = this.buf
    src.loop = false
    src.connect(this.gainNode)
    src.start(0, Math.max(0, offsetSec))
    this.source = src
    this.startedAt = this.ctx.currentTime - offsetSec

    // Fade in
    const gain = this.gainNode.gain
    gain.cancelScheduledValues(this.ctx.currentTime)
    gain.setValueAtTime(0, this.ctx.currentTime)
    gain.linearRampToValueAtTime(this.cfg.volume, this.ctx.currentTime + this.cfg.fadeIn)
  }

  /** Play as a looping ambient track (login page). */
  playLoop(offsetSec = 0): void {
    if (this.disposed || !this.buf) {
      // Buffer not ready yet — retry once it's loaded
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

  /** Current playback position in seconds. */
  get currentTime(): number {
    if (!this.source) return this.pausedOffset
    return this.ctx.currentTime - this.startedAt
  }

  /** Fade out and stop. Does not dispose. */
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

  /** Set volume immediately (overrides config volume). */
  setVolume(v: number, rampSec = 0.1): void {
    if (this.disposed) return
    this.gainNode.gain.cancelScheduledValues(this.ctx.currentTime)
    this.gainNode.gain.setValueAtTime(this.gainNode.gain.value, this.ctx.currentTime)
    this.gainNode.gain.linearRampToValueAtTime(v, this.ctx.currentTime + rampSec)
  }

  /** True if the buffer has loaded and is ready to play. */
  get isReady(): boolean { return this.buf !== null }

  dispose(): void {
    this.disposed = true
    this.stop(0.05)
    setTimeout(() => {
      this.gainNode.disconnect()
    }, 100)
  }
}

// ---------------------------------------------------------------------------
// Login page ambient player — standalone, uses HTMLAudioElement so it can
// loop without needing to fully decode the buffer (saves memory).
// MUST be called from a user-gesture handler (click/touch) for iOS.
// ---------------------------------------------------------------------------
export class AmbientPlayer {
  private el: HTMLAudioElement
  private disposed = false

  constructor(file: string, volume: number, fadeInSec: number) {
    this.el = new Audio(file)
    this.el.loop = true
    this.el.volume = 0
    this.el.preload = 'auto'

    void this.el.play().then(() => {
      // Fade in via rAF
      const start = performance.now()
      const dur = fadeInSec * 1000
      const tick = () => {
        if (this.disposed) return
        const t = Math.min((performance.now() - start) / dur, 1)
        this.el.volume = t * volume
        if (t < 1) requestAnimationFrame(tick)
      }
      requestAnimationFrame(tick)
    }).catch(() => {
      // Autoplay blocked — will be unblocked by user gesture elsewhere
    })
  }

  fadeOut(durationSec = 1.5): void {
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
    this.el.pause()
    this.el.src = ''
  }
}
