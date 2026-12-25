import { bell, pad, musicBox } from '../instruments'
import { MELODY, BEAT_DURATION } from '../auld-lang-syne'

// Auld Lang Syne movement
// Verse 1: bells + pads + bass (full arrangement)
// Verse 2: music-box only (after message() is called externally)

export function startAuld(
  ctx: AudioContext,
  out: GainNode,
  reverb: ConvolverNode,
): () => void {
  let running = true
  const timeouts: ReturnType<typeof setTimeout>[] = []
  const oscillators: OscillatorNode[] = []
  const gainNodes: GainNode[] = []

  // Calculate total melody duration
  const melodyDuration = MELODY.reduce((sum, n) => sum + n.beats * BEAT_DURATION, 0)

  function scheduleVerse(startAudioTime: number, musicBoxMode: boolean): void {
    if (!running) return

    // Sustained pad chord: G4-B4-D5 for the verse duration
    if (!musicBoxMode) {
      const padFreqs = [392.0, 493.88, 587.33] // G4, B4, D5
      for (const freq of padFreqs) {
        const padNode = pad(ctx, freq, startAudioTime, melodyDuration - 0.5, 0.06)
        padNode.connect(out)
        padNode.connect(reverb)
        gainNodes.push(padNode)
      }

      // Bass note G3 (196 Hz) sustained
      const bassNode = pad(ctx, 196, startAudioTime, melodyDuration - 0.5, 0.08)
      bassNode.connect(out)
      gainNodes.push(bassNode)
    }

    // Melody notes
    let time = startAudioTime
    for (const note of MELODY) {
      const when = time
      time += note.beats * BEAT_DURATION

      if (when < ctx.currentTime - 0.1) continue

      if (musicBoxMode) {
        const node = musicBox(ctx, note.freq, when, 0.25)
        node.connect(out)
        gainNodes.push(node)
      } else {
        const node = bell(ctx, note.freq, when, 0.15)
        node.connect(out)
        const rvGain = ctx.createGain()
        rvGain.gain.value = 0.3
        node.connect(rvGain)
        rvGain.connect(reverb)
        gainNodes.push(node)
      }
    }

    // Schedule verse 2 (music-box) after verse 1 finishes
    if (!musicBoxMode) {
      const verse2Start = startAudioTime + melodyDuration
      const msUntilVerse2 = (verse2Start - ctx.currentTime) * 1000
      const tid = setTimeout(() => {
        if (running) scheduleVerse(verse2Start, true)
      }, Math.max(50, msUntilVerse2 - 100))
      timeouts.push(tid)
    }
  }

  scheduleVerse(ctx.currentTime, false)

  return () => {
    running = false
    for (const t of timeouts) clearTimeout(t)
    for (const osc of oscillators) {
      try { osc.stop(ctx.currentTime + 0.1) } catch { /* ok */ }
    }
    for (const g of gainNodes) {
      try { g.disconnect() } catch { /* ok */ }
    }
  }
}
