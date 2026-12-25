/**
 * Render audio preview WAV files for each movement.
 * Uses pure PCM synthesis (no Web Audio API — not available in Node.js).
 * Output: audio-preview/1-sugarplum.wav, 2-waltz.wav, 3-jingle.wav, 4-auld.wav
 *
 * Run with: npx tsx scripts/render-audio-preview.ts
 */

import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const SAMPLE_RATE = 44100
const OUTPUT_DIR = join(process.cwd(), 'audio-preview')

// ── WAV encoding ──────────────────────────────────────────────────────────────

function writeWAV(filePath: string, samples: Float32Array): void {
  const int16 = new Int16Array(samples.length)
  for (let i = 0; i < samples.length; i++) {
    const clamped = Math.max(-1, Math.min(1, samples[i] as number))
    int16[i] = Math.round(clamped * 32767)
  }

  const dataBytes = int16.length * 2
  const header = Buffer.alloc(44)

  header.write('RIFF', 0)
  header.writeUInt32LE(36 + dataBytes, 4)
  header.write('WAVE', 8)

  header.write('fmt ', 12)
  header.writeUInt32LE(16, 16)         // sub-chunk size
  header.writeUInt16LE(1, 20)          // PCM
  header.writeUInt16LE(1, 22)          // mono
  header.writeUInt32LE(SAMPLE_RATE, 24)
  header.writeUInt32LE(SAMPLE_RATE * 2, 28)  // byte rate
  header.writeUInt16LE(2, 32)          // block align
  header.writeUInt16LE(16, 34)         // bits per sample

  header.write('data', 36)
  header.writeUInt32LE(dataBytes, 40)

  const dataBuffer = Buffer.from(int16.buffer)
  writeFileSync(filePath, Buffer.concat([header, dataBuffer]))
  console.log(`  wrote ${filePath} (${(dataBytes / 1024).toFixed(0)} KB)`)
}

// ── PCM synthesizer helpers ───────────────────────────────────────────────────

/** Add a note to the buffer using a phase accumulator. */
function addNote(
  buf: Float32Array,
  freq: number,
  startS: number,
  durationS: number,
  amp: number,
  waveType: 'sine' | 'sawtooth',
  attackS = 0.01,
  decayRateK = 8,       // controls exponential decay speed
  vibratoHz = 0,
  vibratoDepth = 0,     // in Hz
): void {
  const startSample = Math.floor(startS * SAMPLE_RATE)
  const endSample = Math.min(buf.length, Math.floor((startS + durationS) * SAMPLE_RATE))
  const attackSamples = Math.floor(attackS * SAMPLE_RATE)
  let phase = 0

  for (let i = startSample; i < endSample; i++) {
    const iRel = i - startSample
    const t = iRel / SAMPLE_RATE

    // Vibrato
    const instFreq = freq + (vibratoHz > 0 ? vibratoDepth * Math.sin(2 * Math.PI * vibratoHz * t) : 0)
    phase = (phase + instFreq / SAMPLE_RATE) % 1

    let wave: number
    if (waveType === 'sine') {
      wave = Math.sin(2 * Math.PI * phase)
    } else {
      wave = 2 * phase - 1
    }

    // Envelope: linear attack, exponential decay
    let env: number
    if (iRel < attackSamples) {
      env = iRel / (attackSamples || 1)
    } else {
      env = Math.exp(-decayRateK * (t - attackS))
    }

    buf[i] = (buf[i] as number) + wave * amp * env
  }
}

/** Add a bell note (sine + harmonics). */
function addBell(
  buf: Float32Array,
  freq: number,
  startS: number,
  durationS: number,
  amp: number,
): void {
  addNote(buf, freq, startS, durationS, amp, 'sine', 0.001, 4)
  addNote(buf, freq * 3, startS, durationS, amp * 0.5, 'sine', 0.001, 4)
  addNote(buf, freq * 5, startS, durationS, amp * 0.1, 'sine', 0.001, 4)
}

/** Normalize buffer peak to targetAmp. */
function normalize(buf: Float32Array, targetAmp = 0.8): void {
  let peak = 0
  for (let i = 0; i < buf.length; i++) peak = Math.max(peak, Math.abs(buf[i] as number))
  if (peak < 0.001) return
  const scale = targetAmp / peak
  for (let i = 0; i < buf.length; i++) buf[i] = (buf[i] as number) * scale
}

// ── Movement renderers ────────────────────────────────────────────────────────

function renderSugarPlum(): Float32Array {
  const durationS = 25
  const buf = new Float32Array(Math.floor(durationS * SAMPLE_RATE))

  // E4=329.63, B3=246.94, C4=261.63, G#3=207.65
  const motif = [329.63, 246.94, 261.63, 246.94, 207.65, 246.94, 329.63]
  const eighth = 0.25
  const loopDuration = motif.length * eighth // 1.75s

  // Celesta motif loops
  let loopStart = 0
  while (loopStart < durationS) {
    for (let n = 0; n < motif.length; n++) {
      const when = loopStart + n * eighth
      if (when >= durationS) break
      addNote(buf, motif[n] as number, when, 0.65, 0.35, 'sine', 0.01, 10)
    }
    loopStart += loopDuration
  }

  // Pad: 3 detuned sawtooth oscillators at B3
  const padFreqs = [246.94 * Math.pow(2, -5 / 1200), 246.94, 246.94 * Math.pow(2, 5 / 1200)]
  for (const f of padFreqs) {
    addNote(buf, f, 0, durationS, 0.025, 'sawtooth', 1.5, 0.05)
  }

  normalize(buf)
  return buf
}

function renderWaltz(): Float32Array {
  const durationS = 15
  const buf = new Float32Array(Math.floor(durationS * SAMPLE_RATE))

  // Harp arpeggio D4-F#4-A4
  const arpPattern = [
    { freq: 293.66, gain: 0.35 }, // D4, beat 1
    { freq: 369.99, gain: 0.18 }, // F#4
    { freq: 440.00, gain: 0.18 }, // A4
  ]
  const beat = 0.5
  const bar = beat * 3

  let barStart = 0
  while (barStart < durationS) {
    for (let b = 0; b < arpPattern.length; b++) {
      const { freq, gain } = arpPattern[b] as { freq: number; gain: number }
      const when = barStart + b * beat
      if (when >= durationS) break
      addNote(buf, freq, when, 0.4, gain, 'sine', 0.001, 8)
    }
    barStart += bar
  }

  // String layer: 4 sawtooth osc on D4, attack 0.4s, vibrato 5Hz
  const D4 = 293.66
  const vibratoDepth = D4 * 0.00231 // 4 cents in Hz
  for (const detune of [-3, -1, 1, 3]) {
    const f = D4 * Math.pow(2, detune / 1200)
    addNote(buf, f, 0, durationS, 0.06, 'sawtooth', 0.4, 0.1, 5, vibratoDepth)
  }

  normalize(buf)
  return buf
}

function renderJingle(): Float32Array {
  const durationS = 15
  const buf = new Float32Array(Math.floor(durationS * SAMPLE_RATE))

  const beat = 0.5
  const triplet = 0.167
  const pattern = [392.00, 440.00, 392.00, 329.63] // G4-A4-G4-E4

  let patternStart = 0
  while (patternStart < durationS) {
    // Bell figure
    for (let n = 0; n < pattern.length; n++) {
      const when = patternStart + n * triplet
      if (when >= durationS) break
      addBell(buf, pattern[n] as number, when, 0.85, 0.28)
    }
    // Bass pluck: beat 1 and beat 2
    for (let b = 0; b < 2; b++) {
      const when = patternStart + b * beat
      if (when < durationS) {
        addNote(buf, (pattern[b] as number) / 2, when, 0.35, 0.22, 'sine', 0.005, 7)
      }
    }
    patternStart += beat * 2
  }

  normalize(buf)
  return buf
}

// Auld Lang Syne melody (G major, BEAT_DURATION=0.5s)
interface MelodyNote { freq: number; beats: number }
const AULD_MELODY: MelodyNote[] = [
  { freq: 293.66, beats: 1 },
  { freq: 392.00, beats: 1.5 }, { freq: 392.00, beats: 0.5 }, { freq: 392.00, beats: 1 }, { freq: 493.88, beats: 1 },
  { freq: 440.00, beats: 1.5 }, { freq: 392.00, beats: 0.5 }, { freq: 440.00, beats: 1 }, { freq: 493.88, beats: 1 },
  { freq: 392.00, beats: 1.5 }, { freq: 392.00, beats: 0.5 }, { freq: 493.88, beats: 1 }, { freq: 587.33, beats: 1 },
  { freq: 659.25, beats: 3 }, { freq: 659.25, beats: 1 },
  { freq: 587.33, beats: 1.5 }, { freq: 493.88, beats: 0.5 }, { freq: 493.88, beats: 1 }, { freq: 392.00, beats: 1 },
  { freq: 440.00, beats: 1.5 }, { freq: 392.00, beats: 0.5 }, { freq: 440.00, beats: 1 }, { freq: 493.88, beats: 1 },
  { freq: 392.00, beats: 1.5 }, { freq: 329.63, beats: 0.5 }, { freq: 329.63, beats: 1 }, { freq: 293.66, beats: 1 },
  { freq: 392.00, beats: 3 },
]
const BEAT_DUR = 0.5

function renderAuld(): Float32Array {
  const durationS = 33
  const buf = new Float32Array(Math.floor(durationS * SAMPLE_RATE))

  const melodyDuration = AULD_MELODY.reduce((s, n) => s + n.beats * BEAT_DUR, 0)

  // Verse 1: bells + pads + bass (0 to melodyDuration)
  let time = 0
  for (const note of AULD_MELODY) {
    if (time >= durationS) break
    addBell(buf, note.freq, time, 2.5, 0.2)
    time += note.beats * BEAT_DUR
  }

  // Pad chords: G4-B4-D5 sustained under verse 1
  for (const freq of [392.0, 493.88, 587.33]) {
    addNote(buf, freq, 0, melodyDuration - 0.5, 0.05, 'sawtooth', 0.4, 0.05)
  }
  // Bass G3
  addNote(buf, 196, 0, melodyDuration - 0.5, 0.07, 'sine', 0.3, 0.05)

  // Verse 2: music box (melodyDuration to end)
  time = melodyDuration
  for (const note of AULD_MELODY) {
    if (time >= durationS) break
    addNote(buf, note.freq, time, 0.45, 0.3, 'sine', 0.001, 7)
    time += note.beats * BEAT_DUR
  }

  normalize(buf)
  return buf
}

// ── Main ─────────────────────────────────────────────────────────────────────

mkdirSync(OUTPUT_DIR, { recursive: true })

const movements: Array<{ name: string; render: () => Float32Array }> = [
  { name: '1-sugarplum.wav', render: renderSugarPlum },
  { name: '2-waltz.wav', render: renderWaltz },
  { name: '3-jingle.wav', render: renderJingle },
  { name: '4-auld.wav', render: renderAuld },
]

for (const { name, render } of movements) {
  process.stdout.write(`Rendering ${name}...`)
  const samples = render()
  const filePath = join(OUTPUT_DIR, name)
  writeWAV(filePath, samples)
}

console.log('Done.')
