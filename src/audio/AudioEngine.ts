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
  private readonly masterGain: GainNode   // controls overall volume (fadeOut)
  private readonly muteGain: GainNode     // mute toggle
  private readonly sfxGain: GainNode      // SFX mix level (keeps SFX from ducking the mp3)
  private readonly reverb: ConvolverNode
  private readonly compressor: DynamicsCompressorNode
  private readonly song: SongPlayer

  private songStarted = false

  constructor(ctx: AudioContext) {
    this.ctx = ctx

    // Two-branch signal chain:
    //   mp3  → masterGain ─┐
    //   SFX  → sfxGain → compressor → masterGain ─┤
    //                                              └→ muteGain → destination
    //
    // The compressor only sits on the SFX path so the mp3 is never ducked
    // when bells / booms fire simultaneously.

    this.muteGain = ctx.createGain()
    this.muteGain.gain.value = 1

    this.masterGain = ctx.createGain()
    this.masterGain.gain.value = 1
    this.masterGain.connect(this.muteGain)
    this.muteGain.connect(ctx.destination)

    // SFX compressor (protects the mix from peaking when many SFX overlap)
    this.compressor = ctx.createDynamicsCompressor()
    this.compressor.threshold.value = -6
    this.compressor.ratio.value = 4
    this.compressor.knee.value = 6
    this.compressor.attack.value = 0.003
    this.compressor.release.value = 0.25

    this.sfxGain = ctx.createGain()
    this.sfxGain.gain.value = 0.35          // SFX sit below the mp3 track

    this.sfxGain.connect(this.compressor)
    this.compressor.connect(this.masterGain)

    // Reverb for SFX ambience
    this.reverb = createReverb(ctx, 1.5)
    this.reverb.connect(this.sfxGain)

    // mp3 track bypasses compressor — connects directly to masterGain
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
    this.boom('large')
    const when = this.ctx.currentTime
    const bellFreqs = [392, 494, 587, 784]
    for (const freq of bellFreqs) {
      const node = bell(this.ctx, freq, when, 0.3)
      node.connect(this.sfxGain)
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
    node.connect(this.sfxGain)
  }

  boom(size?: 'small' | 'large'): void {
    this.resume()
    const gainValue = size === 'large' ? 0.6 : 0.3
    const node = boomInstrument(this.ctx, this.ctx.currentTime + Math.random() * 0.05, gainValue)
    node.connect(this.sfxGain)
  }

  sparkleChime(): void {
    this.resume()
    const freq = 800 + Math.random() * 1200
    const node = chimeInstrument(this.ctx, freq, this.ctx.currentTime, 0.06)
    node.connect(this.sfxGain)
  }

  bellStrike(pitch = 523.25): void {
    this.resume()
    const node = bell(this.ctx, pitch, this.ctx.currentTime, 0.3)
    node.connect(this.sfxGain)
  }

  setTimeSource(_fn: () => number): void { /* AudioEngine uses AudioContext.currentTime */ }

  dispose(): void {
    this.song.dispose()
    try { this.sfxGain.disconnect() } catch { /* ok */ }
    try { this.compressor.disconnect() } catch { /* ok */ }
    try { this.masterGain.disconnect() } catch { /* ok */ }
    try { this.muteGain.disconnect() } catch { /* ok */ }
  }
}

export function createAudioEngine(ctx: AudioContext): AudioEngine {
  return new AudioEngine(ctx)
}
