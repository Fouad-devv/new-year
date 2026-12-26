import type { AudioEngineInterface, MovementName } from '../types'
import {
  bell,
  boom as boomInstrument,
  chime as chimeInstrument,
  createReverb,
} from './instruments'
import { SongPlayer } from './SongPlayer'
import { ANIMATION_SONG } from '../config'

export class AudioEngine implements AudioEngineInterface {
  private readonly ctx: AudioContext
  private readonly masterGain: GainNode
  private readonly muteGain: GainNode
  private readonly reverb: ConvolverNode
  private readonly compressor: DynamicsCompressorNode
  private readonly stereoPanner: StereoPannerNode
  private readonly panLFO: OscillatorNode
  private readonly panDepth: GainNode
  private readonly song: SongPlayer

  private songStarted = false

  constructor(ctx: AudioContext) {
    this.ctx = ctx

    // Signal chain: masterGain → compressor → muteGain → stereoPanner → destination
    this.compressor = ctx.createDynamicsCompressor()
    this.compressor.threshold.value = -3
    this.compressor.ratio.value = 8
    this.compressor.knee.value = 3

    this.muteGain = ctx.createGain()
    this.masterGain = ctx.createGain()
    this.masterGain.gain.value = 0.85

    // Stereo panner with slow LFO (0.1 Hz, ±0.2 depth)
    this.stereoPanner = ctx.createStereoPanner()
    this.panLFO = ctx.createOscillator()
    this.panDepth = ctx.createGain()
    this.panLFO.type = 'sine'
    this.panLFO.frequency.value = 0.1
    this.panDepth.gain.value = 0.2
    this.panLFO.connect(this.panDepth)
    this.panDepth.connect(this.stereoPanner.pan)
    this.panLFO.start()

    this.masterGain.connect(this.compressor)
    this.compressor.connect(this.muteGain)
    this.muteGain.connect(this.stereoPanner)
    this.stereoPanner.connect(ctx.destination)

    // Reverb for SFX
    this.reverb = createReverb(ctx, 1.5)
    this.reverb.connect(this.masterGain)

    // Real mp3 track — connects directly to masterGain
    this.song = new SongPlayer(ctx, this.masterGain, ANIMATION_SONG)
  }

  private resume(): void {
    if (this.ctx.state === 'suspended') void this.ctx.resume()
  }

  // ── Music: single mp3 track replaces all synthesized movements ────────────

  startMusicBox(): void { this.ensureSongPlaying() }
  startPads(): void     { this.ensureSongPlaying() }
  startBells(): void    { this.ensureSongPlaying() }

  private ensureSongPlaying(): void {
    this.resume()
    if (!this.songStarted) {
      this.songStarted = true
      this.song.play(0)
    }
  }

  startMovement(_name: MovementName): void { this.ensureSongPlaying() }
  transitionTo(_name: MovementName, _fadeMs = 800): void { this.ensureSongPlaying() }
  setWaltzIntensity(_v: number): void { /* no-op with real track */ }

  // ── Scene cues ────────────────────────────────────────────────────────────

  midnight(): void {
    this.resume()
    this.boom()
    // Brief SFX bells on top of the track
    const when = this.ctx.currentTime
    const bellFreqs = [392, 494, 587, 784]
    for (const freq of bellFreqs) {
      const node = bell(this.ctx, freq, when, 0.5)
      node.connect(this.masterGain)
    }
  }

  message(): void {
    this.resume()
    // Soften the track slightly so text is easier to hear in a quiet room
    const when = this.ctx.currentTime
    this.masterGain.gain.cancelScheduledValues(when)
    this.masterGain.gain.setValueAtTime(this.masterGain.gain.value, when)
    this.masterGain.gain.linearRampToValueAtTime(0.6, when + 1)
  }

  fadeOut(): void {
    this.song.stop(5)
    const ctx = this.ctx
    this.masterGain.gain.cancelScheduledValues(ctx.currentTime)
    this.masterGain.gain.setValueAtTime(this.masterGain.gain.value, ctx.currentTime)
    this.masterGain.gain.linearRampToValueAtTime(0, ctx.currentTime + 5)
  }

  setMute(m: boolean): void {
    this.muteGain.gain.value = m ? 0 : 1
  }

  // ── SFX (synthesized, play on top of the real track) ─────────────────────

  chime(): void {
    this.resume()
    const freq = 1200 + Math.random() * 800
    const node = chimeInstrument(this.ctx, freq, this.ctx.currentTime, 0.08)
    node.connect(this.masterGain)
  }

  boom(size?: 'small' | 'large'): void {
    this.resume()
    const gainValue = size === 'large' ? 0.8 : 0.5
    const node = boomInstrument(this.ctx, this.ctx.currentTime + Math.random() * 0.05, gainValue)
    node.connect(this.masterGain)
  }

  sparkleChime(): void {
    this.resume()
    const freq = 800 + Math.random() * 1200
    const node = chimeInstrument(this.ctx, freq, this.ctx.currentTime, 0.06)
    node.connect(this.masterGain)
  }

  bellStrike(pitch = 523.25): void {
    this.resume()
    const node = bell(this.ctx, pitch, this.ctx.currentTime, 0.4)
    node.connect(this.masterGain)
  }

  setTimeSource(_fn: () => number): void { /* AudioEngine uses AudioContext.currentTime */ }

  dispose(): void {
    this.song.dispose()
    try { this.panLFO.stop() } catch { /* ok */ }
    try { this.panDepth.disconnect() } catch { /* ok */ }
    try { this.stereoPanner.disconnect() } catch { /* ok */ }
    try { this.masterGain.disconnect() } catch { /* ok */ }
  }
}

export function createAudioEngine(ctx: AudioContext): AudioEngine {
  return new AudioEngine(ctx)
}
