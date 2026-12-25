// Jingle Bells movement
// Bell timbre: PeriodicWave with harmonics [1, 0, 0.5, 0, 0.1], fast decay 0.8s
// Bass pluck: sine, every beat
// Jingle ostinato: G4-A4-G4-E4 triplet (0.167s each), every 2 beats

const BEAT = 0.5 // 120 bpm
const TRIPLET = 0.167 // 1/3 of a beat

// G4-A4-G4-E4 triplet figure
const JINGLE_OSTINATO = [392.00, 440.00, 392.00, 329.63] as const

function bellNote(
  ctx: AudioContext,
  out: GainNode,
  reverb: ConvolverNode,
  freq: number,
  when: number,
  gain: number,
): void {
  // Bell timbre: PeriodicWave with harmonics [fund, 0, 3rd, 0, 5th]
  // real[0]=DC=0, real[1]=fund=1, real[2]=2nd=0, real[3]=3rd=0.5, real[4]=4th=0, real[5]=5th=0.1
  const real = new Float32Array([0, 1, 0, 0.5, 0, 0.1])
  const imag = new Float32Array(6)
  const wave = ctx.createPeriodicWave(real, imag, { disableNormalization: false })

  const osc = ctx.createOscillator()
  osc.setPeriodicWave(wave)
  osc.frequency.value = freq

  const envelope = ctx.createGain()
  envelope.gain.setValueAtTime(0, when)
  envelope.gain.linearRampToValueAtTime(gain, when + 0.001)
  envelope.gain.exponentialRampToValueAtTime(0.0001, when + 0.8)

  osc.connect(envelope)
  envelope.connect(out)

  const rvGain = ctx.createGain()
  rvGain.gain.value = 0.25
  envelope.connect(rvGain)
  rvGain.connect(reverb)

  osc.start(when)
  osc.stop(when + 0.9)
}

function bassNote(
  ctx: AudioContext,
  out: GainNode,
  freq: number,
  when: number,
): void {
  const osc = ctx.createOscillator()
  osc.type = 'sine'
  osc.frequency.value = freq / 2 // octave below

  const envelope = ctx.createGain()
  envelope.gain.setValueAtTime(0, when)
  envelope.gain.linearRampToValueAtTime(0.25, when + 0.005)
  envelope.gain.exponentialRampToValueAtTime(0.0001, when + 0.35)

  osc.connect(envelope)
  envelope.connect(out)

  osc.start(when)
  osc.stop(when + 0.4)
}

export function startJingle(
  ctx: AudioContext,
  out: GainNode,
  reverb: ConvolverNode,
): () => void {
  let running = true
  const timeouts: ReturnType<typeof setTimeout>[] = []
  const stringOscs: OscillatorNode[] = []
  const stringGains: GainNode[] = []

  // --- String layer: 3 detuned sawtooth oscillators, brighter cutoff ---
  const STRING_FREQS = [392, 494, 587] as const // G4, B4, D5
  for (let i = 0; i < STRING_FREQS.length; i++) {
    const freq = STRING_FREQS[i]!
    const osc = ctx.createOscillator()
    const filter = ctx.createBiquadFilter()
    const gainNode = ctx.createGain()

    osc.type = 'sawtooth'
    osc.frequency.value = freq
    osc.detune.value = (i - 1) * 4

    filter.type = 'lowpass'
    filter.frequency.value = 2200

    gainNode.gain.setValueAtTime(0, ctx.currentTime)
    gainNode.gain.linearRampToValueAtTime(0.04, ctx.currentTime + 0.4)

    osc.connect(filter)
    filter.connect(gainNode)
    gainNode.connect(out)

    osc.start()
    stringOscs.push(osc)
    stringGains.push(gainNode)
  }

  // Pattern: 2 beats = 1.0s
  // Beat 1: bass + bell figure starts
  // Beat 2: bass
  // Every 2 beats: G4-A4-G4-E4 triplet figure
  const PATTERN_DURATION = BEAT * 2 // 1.0s

  function schedulePattern(startAudioTime: number): void {
    if (!running) return

    // Bass on beat 1
    const beat1 = startAudioTime
    const beat2 = startAudioTime + BEAT
    if (beat1 >= ctx.currentTime - 0.1) {
      bassNote(ctx, out, 392.00, beat1) // G3 (octave below G4)
    }
    if (beat2 >= ctx.currentTime - 0.1) {
      bassNote(ctx, out, 440.00, beat2) // A3
    }

    // Jingle ostinato starting on beat 1
    for (let n = 0; n < JINGLE_OSTINATO.length; n++) {
      const freq = JINGLE_OSTINATO[n]!
      const when = startAudioTime + n * TRIPLET
      if (when >= ctx.currentTime - 0.1) {
        bellNote(ctx, out, reverb, freq, when, 0.3)
      }
    }

    const nextStart = startAudioTime + PATTERN_DURATION
    const msUntilNext = (nextStart - ctx.currentTime) * 1000
    const tid = setTimeout(() => {
      if (running) schedulePattern(nextStart)
    }, Math.max(50, msUntilNext - 100))
    timeouts.push(tid)
  }

  schedulePattern(ctx.currentTime)

  return () => {
    running = false
    for (const t of timeouts) clearTimeout(t)
    for (const g of stringGains) {
      g.gain.cancelScheduledValues(ctx.currentTime)
      g.gain.setValueAtTime(g.gain.value, ctx.currentTime)
      g.gain.linearRampToValueAtTime(0, ctx.currentTime + 0.2)
    }
    for (const osc of stringOscs) {
      try { osc.stop(ctx.currentTime + 0.25) } catch { /* ok */ }
    }
  }
}
