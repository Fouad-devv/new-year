// A tick for every year that goes by in "The night you were born". The times are calculated from the friend's own birth year,
// with the same curve that turns the year on screen, so sound and picture always match. The pitch goes down with the years.
const FROM = 8.4, TO = 13.4 // same values as back(t) in giftFilm.js
const curve = (x: number) => x * x * x * (x * (6 * x - 15) + 10)

/** Film seconds at which the year on screen changes. */
export function yearChangeTimes(birthYear: number, thisYear = new Date().getFullYear()): number[] {
  const years = Math.max(0, thisYear - birthYear), out: number[] = []
  for (let k = 1; k <= years; k++) {
    const goal = (k - 0.5) / years
    let a = 0, b = 1
    for (let i = 0; i < 40; i++) { const m = (a + b) / 2; if (curve(m) < goal) a = m; else b = m }
    out.push(FROM + (TO - FROM) * b)
  }
  return out
}

function makeTick(ctx: BaseAudioContext): AudioBuffer {
  const n = Math.round(ctx.sampleRate * 0.09), buf = ctx.createBuffer(1, n, ctx.sampleRate), d = buf.getChannelData(0)
  let seed = 7
  for (let i = 0; i < n; i++) {
    const t = i / ctx.sampleRate; seed = (seed * 16807) % 2147483647
    const click = (seed / 1073741823.5 - 1) * Math.exp(-t * 900) * 0.5
    const wood = Math.sin(2 * Math.PI * 1150 * t) * Math.exp(-t * 95) * 0.6 + Math.sin(2 * Math.PI * 2870 * t) * Math.exp(-t * 170) * 0.3
    d[i] = (click + wood) * Math.min(1, t / 0.0006) * Math.min(1, (n - i) / 200)
  }
  return buf
}

/** Call once when the film starts. filmStart is the AudioContext time of film second 0. Returns a function that stops the ticks. */
export function playYearTicks(ctx: BaseAudioContext, destination: AudioNode, filmStart: number, birthYear: number, volume = 0.35, thisYear?: number): () => void {
  const times = yearChangeTimes(birthYear, thisYear), tick = makeTick(ctx), out = ctx.createGain(), playing: AudioBufferSourceNode[] = []
  out.gain.value = volume; out.connect(destination)
  let previous = -1
  times.forEach((t, i) => {
    const isLast = i === times.length - 1
    if (filmStart + t < ctx.currentTime || (t - previous < 0.03 && !isLast)) return // very old friends: keep the ticks separate
    const gap = t - previous; previous = t
    const src = ctx.createBufferSource(), g = ctx.createGain(), pan = ctx.createStereoPanner(), p = times.length > 1 ? i / (times.length - 1) : 1
    src.buffer = tick; src.playbackRate.value = 1.55 - 0.85 * p; pan.pan.value = i % 2 ? 0.22 : -0.22
    g.gain.value = isLast ? 1.3 : Math.min(1, 0.45 + gap * 2.2)
    src.connect(g).connect(pan).connect(out); src.start(filmStart + t); playing.push(src)
  })
  return () => { playing.forEach((s) => { try { s.stop() } catch { /* not started or already finished */ } }); out.disconnect() }
}
