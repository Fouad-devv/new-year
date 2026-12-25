import type { AudioEngineInterface, MovementName } from '../types'
import {
  musicBox,
  pad,
  bell,
  boom as boomInstrument,
  chime as chimeInstrument,
  createReverb,
} from './instruments'
import { MELODY, BEAT_DURATION } from './auld-lang-syne'
import { startSugarPlum } from './movements/sugarPlum'
import { startWaltz } from './movements/waltz'
import { startJingle } from './movements/jingle'
import { startAuld } from './movements/auld'

type MovementStartFn = (ctx: AudioContext, out: GainNode, reverb: ConvolverNode) => () => void

export class AudioEngine implements AudioEngineInterface {
  private readonly ctx: AudioContext
  private readonly masterGain: GainNode
  private readonly muteGain: GainNode
  private readonly reverb: ConvolverNode
  private readonly compressor: DynamicsCompressorNode
  private readonly stereoPanner: StereoPannerNode
  private readonly panLFO: OscillatorNode
  private readonly panDepth: GainNode
  private readonly movementGains: Readonly<Record<MovementName, GainNode>>

  private padOscillators: OscillatorNode[] = []
  private melodyGains: GainNode[] = []
  private movementStop: (() => void) | null = null
  private currentMovement: MovementName | null = null

  constructor(ctx: AudioContext) {
    this.ctx = ctx

    // Signal chain: instruments → masterGain → compressor → muteGain → stereoPanner → destination
    this.compressor = ctx.createDynamicsCompressor()
    this.compressor.threshold.value = -3
    this.compressor.ratio.value = 8
    this.compressor.knee.value = 3

    this.muteGain = ctx.createGain()
    this.masterGain = ctx.createGain()
    this.masterGain.gain.value = 0.3

    // Stereo panner with slow LFO (0.1 Hz, ±0.3 depth)
    this.stereoPanner = ctx.createStereoPanner()
    this.panLFO = ctx.createOscillator()
    this.panDepth = ctx.createGain()
    this.panLFO.type = 'sine'
    this.panLFO.frequency.value = 0.1
    this.panDepth.gain.value = 0.3
    this.panLFO.connect(this.panDepth)
    this.panDepth.connect(this.stereoPanner.pan)
    this.panLFO.start()

    this.masterGain.connect(this.compressor)
    this.compressor.connect(this.muteGain)
    this.muteGain.connect(this.stereoPanner)
    this.stereoPanner.connect(ctx.destination)

    // Reverb — 1.5s synthetic impulse, feeds back into masterGain
    this.reverb = createReverb(ctx, 1.5)
    this.reverb.connect(this.masterGain)

    // Per-movement gain nodes (all start silent)
    const sg = ctx.createGain(); sg.gain.value = 0; sg.connect(this.masterGain)
    const wg = ctx.createGain(); wg.gain.value = 0; wg.connect(this.masterGain)
    const jg = ctx.createGain(); jg.gain.value = 0; jg.connect(this.masterGain)
    const ag = ctx.createGain(); ag.gain.value = 0; ag.connect(this.masterGain)
    this.movementGains = { sugarPlum: sg, waltz: wg, jingle: jg, auld: ag }
  }

  // ── Safety helper ──────────────────────────────────────────────────────────

  private resume(): void {
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume()
    }
  }

  private clearMelody(): void {
    for (const g of this.melodyGains) {
      try { g.disconnect() } catch { /* already disconnected */ }
    }
    this.melodyGains = []
  }

  // ── Existing ShowPage methods (kept intact) ────────────────────────────────

  startMusicBox(): void {
    this.resume()
    this.clearMelody()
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
    this.resume()
    this.clearMelody()
    const ctx = this.ctx
    const when = ctx.currentTime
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

    let time = when
    for (const note of MELODY) {
      const node = musicBox(ctx, note.freq, time, 0.2)
      node.connect(this.masterGain)
      this.melodyGains.push(node)
      time += note.beats * BEAT_DURATION
    }
  }

  startBells(): void {
    this.resume()
    this.clearMelody()
    const ctx = this.ctx
    const when = ctx.currentTime

    const bellFreqs = [392, 494, 587]
    for (const freq of bellFreqs) {
      const node = bell(ctx, freq, when, 0.2)
      node.connect(this.masterGain)
      this.melodyGains.push(node)
    }

    const bassNode = pad(ctx, 98, when, 7, 0.08)
    bassNode.connect(this.masterGain)
    this.melodyGains.push(bassNode)

    let time = when + 0.5
    for (const note of MELODY) {
      const node = bell(ctx, note.freq, time, 0.12)
      node.connect(this.masterGain)
      this.melodyGains.push(node)
      time += note.beats * BEAT_DURATION
    }
  }

  midnight(): void {
    this.resume()
    const ctx = this.ctx
    const when = ctx.currentTime

    this.boom()

    this.masterGain.gain.cancelScheduledValues(when)
    this.masterGain.gain.setValueAtTime(this.masterGain.gain.value, when)
    this.masterGain.gain.linearRampToValueAtTime(0.9, when + 0.1)

    const bellFreqs = [392, 494, 587, 784]
    for (const freq of bellFreqs) {
      const node = bell(ctx, freq, when, 0.5)
      node.connect(this.masterGain)
    }

    const chordFreqs = [98, 196, 294, 392]
    for (const freq of chordFreqs) {
      const node = pad(ctx, freq, when, 2.5, 0.25)
      node.connect(this.masterGain)
    }
  }

  message(): void {
    this.resume()
    this.clearMelody()
    const ctx = this.ctx
    const when = ctx.currentTime

    for (const osc of this.padOscillators) {
      try { osc.stop(when + 0.1) } catch { /* already stopped */ }
    }
    this.padOscillators = []

    this.masterGain.gain.cancelScheduledValues(when)
    this.masterGain.gain.setValueAtTime(this.masterGain.gain.value, when)
    this.masterGain.gain.linearRampToValueAtTime(0.4, when + 1)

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
    this.resume()
    const freq = 1200 + Math.random() * 800
    const node = chimeInstrument(this.ctx, freq, this.ctx.currentTime, 0.08)
    node.connect(this.masterGain)
  }

  boom(size?: 'small' | 'large'): void {
    this.resume()
    const gainValue = size === 'large' ? 0.8 : 0.5
    const delay = Math.random() * 0.05
    const node = boomInstrument(this.ctx, this.ctx.currentTime + delay, gainValue)
    node.connect(this.masterGain)
  }

  setTimeSource(_fn: () => number): void {
    // AudioEngine derives timing from AudioContext.currentTime directly
  }

  // ── New movement system ────────────────────────────────────────────────────

  private getMovementStart(name: MovementName): MovementStartFn {
    const starts: Record<MovementName, MovementStartFn> = {
      sugarPlum: startSugarPlum,
      waltz: startWaltz,
      jingle: startJingle,
      auld: startAuld,
    }
    return starts[name]
  }

  startMovement(name: MovementName): void {
    this.resume()

    // Stop previous movement if any
    if (this.movementStop) {
      this.movementStop()
      this.movementStop = null
    }
    // Silence old movement gain
    if (this.currentMovement) {
      const oldG = this.movementGains[this.currentMovement]
      oldG.gain.cancelScheduledValues(this.ctx.currentTime)
      oldG.gain.setValueAtTime(0, this.ctx.currentTime)
    }

    // Fade in new movement gain
    const gain = this.movementGains[name]
    gain.gain.cancelScheduledValues(this.ctx.currentTime)
    gain.gain.setValueAtTime(0, this.ctx.currentTime)
    gain.gain.linearRampToValueAtTime(1, this.ctx.currentTime + 0.1)

    this.movementStop = this.getMovementStart(name)(this.ctx, gain, this.reverb)
    this.currentMovement = name
  }

  transitionTo(name: MovementName, fadeMs = 800): void {
    if (this.currentMovement === name) return
    this.resume()
    const fadeS = fadeMs / 1000
    const now = this.ctx.currentTime

    // Fade out current movement
    if (this.currentMovement && this.currentMovement !== name) {
      const oldG = this.movementGains[this.currentMovement]
      oldG.gain.cancelScheduledValues(now)
      oldG.gain.setValueAtTime(oldG.gain.value, now)
      oldG.gain.linearRampToValueAtTime(0, now + fadeS)

      const prevStop = this.movementStop
      if (prevStop) {
        setTimeout(() => prevStop(), fadeMs + 100)
      }
      this.movementStop = null
    }

    // Fade in new movement
    const newG = this.movementGains[name]
    newG.gain.cancelScheduledValues(now)
    newG.gain.setValueAtTime(0, now)
    newG.gain.linearRampToValueAtTime(1, now + fadeS)

    this.movementStop = this.getMovementStart(name)(this.ctx, newG, this.reverb)
    this.currentMovement = name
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

  setWaltzIntensity(v: number): void {
    if (this.currentMovement !== 'waltz') return
    const waltzG = this.movementGains.waltz
    const target = 0.5 + v * 0.5
    waltzG.gain.cancelScheduledValues(this.ctx.currentTime)
    waltzG.gain.setValueAtTime(waltzG.gain.value, this.ctx.currentTime)
    waltzG.gain.linearRampToValueAtTime(target, this.ctx.currentTime + 0.1)
  }

  dispose(): void {
    if (this.movementStop) {
      this.movementStop()
      this.movementStop = null
    }
    for (const osc of this.padOscillators) {
      try { osc.stop() } catch { /* ok */ }
    }
    this.clearMelody()
    try { this.panLFO.stop() } catch { /* ok */ }
    try { this.panDepth.disconnect() } catch { /* ok */ }
    try { this.stereoPanner.disconnect() } catch { /* ok */ }
    try { this.masterGain.disconnect() } catch { /* ok */ }
  }
}

export function createAudioEngine(ctx: AudioContext): AudioEngine {
  return new AudioEngine(ctx)
}
