import { celestaNote } from '../instruments'

// Dance of the Sugar Plum Fairy
// Motif: E4-B3-C4-B3-G#3-B3-E4 at 8th note = 0.25s (120 bpm), looping
const MOTIF_FREQS = [329.63, 246.94, 261.63, 246.94, 207.65, 246.94, 329.63] as const
const EIGHTH = 0.25 // 8th note duration at 120 bpm
const LOOP_DURATION = MOTIF_FREQS.length * EIGHTH // 1.75s

export function startSugarPlum(
  ctx: AudioContext,
  out: GainNode,
  reverb: ConvolverNode,
): () => void {
  let running = true
  const timeouts: ReturnType<typeof setTimeout>[] = []
  const oscillators: OscillatorNode[] = []

  // --- Pad layer: 3 detuned sawtooth oscillators, slow attack 1.5s, heavy reverb ---
  const padGain = ctx.createGain()
  padGain.gain.setValueAtTime(0, ctx.currentTime)
  padGain.gain.linearRampToValueAtTime(0.05, ctx.currentTime + 1.5)
  padGain.connect(reverb)
  padGain.connect(out)

  // 3 oscillators detuned -5 / 0 / +5 cents around B3
  for (const detune of [-5, 0, 5]) {
    const osc = ctx.createOscillator()
    osc.type = 'sawtooth'
    osc.frequency.value = 246.94 // B3
    osc.detune.value = detune
    osc.connect(padGain)
    osc.start(ctx.currentTime)
    oscillators.push(osc)
  }

  // --- Celesta motif loop ---
  function scheduleMotif(startAudioTime: number): void {
    if (!running) return

    for (let i = 0; i < MOTIF_FREQS.length; i++) {
      const freq = MOTIF_FREQS[i]!
      const when = startAudioTime + i * EIGHTH
      if (when < ctx.currentTime - 0.1) continue // skip past notes

      const noteGain = celestaNote(ctx, freq, when, 0.4)
      noteGain.connect(out)

      // Reverb send
      const rvGain = ctx.createGain()
      rvGain.gain.value = 0.3
      noteGain.connect(rvGain)
      rvGain.connect(reverb)
    }

    // Schedule next loop
    const nextStart = startAudioTime + LOOP_DURATION
    const msUntilNext = (nextStart - ctx.currentTime) * 1000
    const tid = setTimeout(() => {
      if (running) scheduleMotif(nextStart)
    }, Math.max(50, msUntilNext - 100))
    timeouts.push(tid)
  }

  scheduleMotif(ctx.currentTime)

  return () => {
    running = false
    for (const t of timeouts) clearTimeout(t)
    padGain.gain.cancelScheduledValues(ctx.currentTime)
    padGain.gain.setValueAtTime(padGain.gain.value, ctx.currentTime)
    padGain.gain.linearRampToValueAtTime(0, ctx.currentTime + 0.1)
    for (const osc of oscillators) {
      try { osc.stop(ctx.currentTime + 0.15) } catch { /* ok */ }
    }
  }
}
