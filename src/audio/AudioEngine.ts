import type { AudioEngineInterface } from '../types'
import {
  musicBox,
  pad,
  bell,
  boom as boomInstrument,
  chime as chimeInstrument,
  createReverb,
} from './instruments'
import { MELODY, BEAT_DURATION } from './auld-lang-syne'

export class AudioEngine implements AudioEngineInterface {
  private ctx: AudioContext
  private masterGain: GainNode
  private muteGain: GainNode
  private reverb: ConvolverNode
  private padOscillators: OscillatorNode[] = []
  private melodyGains: GainNode[] = []

  constructor(ctx: AudioContext) {
    this.ctx = ctx
    this.masterGain = ctx.createGain()
    this.muteGain = ctx.createGain()
    this.masterGain.connect(this.muteGain)
    this.muteGain.connect(ctx.destination)
    this.masterGain.gain.value = 0.3
    this.reverb = createReverb(ctx)
    this.reverb.connect(this.masterGain)
  }

  private clearMelody(): void {
    for (const g of this.melodyGains) {
      try { g.disconnect() } catch { /* already disconnected */ }
    }
    this.melodyGains = []
  }

  startMusicBox(): void {
    this.clearMelody()
    // Play first 8 notes of MELODY, solo music box, soft
    let time = this.ctx.currentTime
    for (let i = 0; i < 8 && i < MELODY.length; i++) {
      const note = MELODY[i]!
      const node = musicBox(this.ctx, note.freq, time, 0.3)
      node.connect(this.masterGain)
      this.melodyGains.push(node)
      time += note.beats * BEAT_DURATION
    }
  }

  startPads(): void {
    this.clearMelody()
    const ctx = this.ctx
    const when = ctx.currentTime
    // Sustained pads on G/B/D chord tones (G3=196, B3=247, D4=294), looping softly
    const chordFreqs = [196, 247, 294]
    for (const freq of chordFreqs) {
      const osc1 = ctx.createOscillator()
      const osc2 = ctx.createOscillator()
      osc1.type = 'sine'
      osc2.type = 'sine'
      osc1.frequency.value = freq
      osc2.frequency.value = freq
      osc1.detune.value = 4
      osc2.detune.value = -4

      const gainNode = ctx.createGain()
      gainNode.gain.setValueAtTime(0, when)
      gainNode.gain.linearRampToValueAtTime(0.1, when + 0.4)
      gainNode.gain.setValueAtTime(0.1, when + 8)
      gainNode.gain.linearRampToValueAtTime(0, when + 9)

      osc1.connect(gainNode)
      osc2.connect(gainNode)
      gainNode.connect(this.masterGain)

      osc1.start(when)
      osc2.start(when)
      osc1.stop(when + 10)
      osc2.stop(when + 10)

      this.padOscillators.push(osc1, osc2)
    }

    // Continue melody over the pads
    let time = when
    for (const note of MELODY) {
      const node = musicBox(ctx, note.freq, time, 0.2)
      node.connect(this.masterGain)
      this.melodyGains.push(node)
      time += note.beats * BEAT_DURATION
    }
  }

  startBells(): void {
    this.clearMelody()
    const ctx = this.ctx
    const when = ctx.currentTime

    // Bell tones on chord tones
    const bellFreqs = [392, 494, 587]
    for (const freq of bellFreqs) {
      const node = bell(ctx, freq, when, 0.2)
      node.connect(this.masterGain)
      this.melodyGains.push(node)
    }

    // Bass note G2 (98Hz) pad, slightly louder
    const bassNode = pad(ctx, 98, when, 7, 0.08)
    bassNode.connect(this.masterGain)
    this.melodyGains.push(bassNode)

    // Continue melody with bell tones
    let time = when + 0.5
    for (const note of MELODY) {
      const node = bell(ctx, note.freq, time, 0.12)
      node.connect(this.masterGain)
      this.melodyGains.push(node)
      time += note.beats * BEAT_DURATION
    }
  }

  midnight(): void {
    const ctx = this.ctx
    const when = ctx.currentTime

    this.boom()

    // Ramp masterGain to 0.9 over 0.1s
    this.masterGain.gain.cancelScheduledValues(when)
    this.masterGain.gain.setValueAtTime(this.masterGain.gain.value, when)
    this.masterGain.gain.linearRampToValueAtTime(0.9, when + 0.1)

    // All instruments at max intensity — bells across the range
    const bellFreqs = [392, 494, 587, 784]
    for (const freq of bellFreqs) {
      const node = bell(ctx, freq, when, 0.5)
      node.connect(this.masterGain)
    }

    // Full chord pads — short duration so they self-terminate before message() at ~t=27s
    const chordFreqs = [98, 196, 294, 392]
    for (const freq of chordFreqs) {
      const node = pad(ctx, freq, when, 2.5, 0.25)
      node.connect(this.masterGain)
    }
  }

  message(): void {
    this.clearMelody()
    const ctx = this.ctx
    const when = ctx.currentTime

    // Stop pad oscillators
    for (const osc of this.padOscillators) {
      try { osc.stop(when + 0.1) } catch { /* already stopped */ }
    }
    this.padOscillators = []

    // Reduce masterGain to 0.4 over 1s
    this.masterGain.gain.cancelScheduledValues(when)
    this.masterGain.gain.setValueAtTime(this.masterGain.gain.value, when)
    this.masterGain.gain.linearRampToValueAtTime(0.4, when + 1)

    // Calm music box melody
    let time = when
    for (const note of MELODY) {
      const node = musicBox(ctx, note.freq, time, 0.2)
      node.connect(this.masterGain)
      this.melodyGains.push(node)
      time += note.beats * BEAT_DURATION
    }
  }

  fadeOut(): void {
    const ctx = this.ctx
    this.masterGain.gain.cancelScheduledValues(ctx.currentTime)
    this.masterGain.gain.setValueAtTime(this.masterGain.gain.value, ctx.currentTime)
    this.masterGain.gain.linearRampToValueAtTime(0, ctx.currentTime + 5)
  }

  setMute(m: boolean): void {
    this.muteGain.gain.value = m ? 0 : 1
  }

  chime(): void {
    const freq = 1200 + Math.random() * 800 // 1200–2000 Hz
    const node = chimeInstrument(this.ctx, freq, this.ctx.currentTime, 0.08)
    node.connect(this.masterGain)
  }

  boom(): void {
    const delay = Math.random() * 0.05
    const node = boomInstrument(this.ctx, this.ctx.currentTime + delay, 0.5)
    node.connect(this.masterGain)
  }
}

export function createAudioEngine(ctx: AudioContext): AudioEngine {
  return new AudioEngine(ctx)
}
