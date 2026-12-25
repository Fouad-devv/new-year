import { harpPluck } from '../instruments'

// Waltz of the Flowers
// Harp arpeggio D4-F#4-A4 on beats 1-2-3 (3/4 time, beat=0.5s at 120bpm)
// String layer: 4 sawtooth osc detuned ±3 cents, attack 0.4s, vibrato LFO 5Hz ±4 cents

const BEAT = 0.5 // 120 bpm quarter note
const BAR = BEAT * 3   // 3/4 time = 1.5s per bar

const WALTZ_PATTERN = [
  { freq: 293.66, gain: 0.35 }, // D4, beat 1 (strong)
  { freq: 369.99, gain: 0.18 }, // F#4, beat 2
  { freq: 440.00, gain: 0.18 }, // A4, beat 3
] as const

export function startWaltz(
  ctx: AudioContext,
  out: GainNode,
  reverb: ConvolverNode,
): () => void {
  let running = true
  const timeouts: ReturnType<typeof setTimeout>[] = []
  const stringOscs: OscillatorNode[] = []
  const lfoOscs: OscillatorNode[] = []

  // --- String layer: 4 sawtooth oscillators on D4, attack 0.4s ---
  const stringGain = ctx.createGain()
  stringGain.gain.setValueAtTime(0, ctx.currentTime)
  stringGain.gain.linearRampToValueAtTime(0.12, ctx.currentTime + 0.4)
  stringGain.connect(out)
  stringGain.connect(reverb)

  const D4 = 293.66
  for (const detune of [-3, -1, 1, 3]) {
    const osc = ctx.createOscillator()
    osc.type = 'sawtooth'
    osc.frequency.value = D4
    osc.detune.value = detune

    // Vibrato LFO: 5Hz, ±4 cents (4 cents ≈ freq * 0.00231)
    const lfo = ctx.createOscillator()
    lfo.type = 'sine'
    lfo.frequency.value = 5

    const lfoGain = ctx.createGain()
    lfoGain.gain.value = D4 * 0.00231 // 4 cents depth in Hz

    lfo.connect(lfoGain)
    lfoGain.connect(osc.frequency)

    osc.connect(stringGain)

    osc.start(ctx.currentTime)
    lfo.start(ctx.currentTime)

    stringOscs.push(osc)
    lfoOscs.push(lfo)
  }

  // --- Horn accent: square osc at G3 on beat 1 of each bar ---
  function playHorn(when: number): void {
    const osc = ctx.createOscillator()
    const filter = ctx.createBiquadFilter()
    const gain = ctx.createGain()
    osc.type = 'square'
    osc.frequency.value = 196 // G3
    filter.type = 'lowpass'
    filter.frequency.value = 600
    gain.gain.setValueAtTime(0, when)
    gain.gain.linearRampToValueAtTime(0.08, when + 0.05)
    gain.gain.exponentialRampToValueAtTime(0.001, when + 0.4)
    osc.connect(filter)
    filter.connect(gain)
    gain.connect(out)
    osc.start(when)
    osc.stop(when + 0.45)
  }

  // --- Harp arpeggio loop ---
  function scheduleBar(barStart: number): void {
    if (!running) return

    // Horn on beat 1
    if (barStart >= ctx.currentTime - 0.1) playHorn(barStart)

    for (let beat = 0; beat < WALTZ_PATTERN.length; beat++) {
      const { freq, gain } = WALTZ_PATTERN[beat]!
      const when = barStart + beat * BEAT
      if (when < ctx.currentTime - 0.1) continue

      const node = harpPluck(ctx, freq, when, gain)
      node.connect(out)

      const rvGain = ctx.createGain()
      rvGain.gain.value = 0.2
      node.connect(rvGain)
      rvGain.connect(reverb)
    }

    const nextBar = barStart + BAR
    const msUntilNext = (nextBar - ctx.currentTime) * 1000
    const tid = setTimeout(() => {
      if (running) scheduleBar(nextBar)
    }, Math.max(50, msUntilNext - 100))
    timeouts.push(tid)
  }

  scheduleBar(ctx.currentTime)

  return () => {
    running = false
    for (const t of timeouts) clearTimeout(t)
    stringGain.gain.cancelScheduledValues(ctx.currentTime)
    stringGain.gain.setValueAtTime(stringGain.gain.value, ctx.currentTime)
    stringGain.gain.linearRampToValueAtTime(0, ctx.currentTime + 0.3)
    for (const osc of stringOscs) {
      try { osc.stop(ctx.currentTime + 0.35) } catch { /* ok */ }
    }
    for (const lfo of lfoOscs) {
      try { lfo.stop(ctx.currentTime + 0.35) } catch { /* ok */ }
    }
  }
}
