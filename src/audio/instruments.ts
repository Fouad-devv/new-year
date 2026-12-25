export function createReverb(ctx: AudioContext, duration = 1.5): ConvolverNode {
  const length = Math.floor(ctx.sampleRate * duration)
  const buffer = ctx.createBuffer(2, length, ctx.sampleRate)
  for (let ch = 0; ch < 2; ch++) {
    const data = buffer.getChannelData(ch)
    for (let i = 0; i < length; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.exp(-3 * i / length)
    }
  }
  const convolver = ctx.createConvolver()
  convolver.buffer = buffer
  return convolver
}

/** Celesta-style note: sine with 0.01s attack and 0.6s exponential decay. */
export function celestaNote(ctx: AudioContext, freq: number, when: number, gain: number): GainNode {
  const osc = ctx.createOscillator()
  osc.type = 'sine'
  osc.frequency.value = freq

  const envelope = ctx.createGain()
  envelope.gain.setValueAtTime(0, when)
  envelope.gain.linearRampToValueAtTime(gain, when + 0.01)
  envelope.gain.exponentialRampToValueAtTime(0.0001, when + 0.6)

  osc.connect(envelope)
  osc.start(when)
  osc.stop(when + 0.7)

  return envelope
}

/** Harp-pluck: sine through bandpass filter, exponential 0.4s decay. */
export function harpPluck(ctx: AudioContext, freq: number, when: number, gain: number): GainNode {
  const osc = ctx.createOscillator()
  osc.type = 'sine'
  osc.frequency.value = freq

  const filter = ctx.createBiquadFilter()
  filter.type = 'bandpass'
  filter.frequency.value = 800
  filter.Q.value = 5

  const envelope = ctx.createGain()
  envelope.gain.setValueAtTime(0, when)
  envelope.gain.linearRampToValueAtTime(gain, when + 0.001)
  envelope.gain.exponentialRampToValueAtTime(0.0001, when + 0.4)

  osc.connect(filter)
  filter.connect(envelope)
  osc.start(when)
  osc.stop(when + 0.5)

  return envelope
}

export function musicBox(ctx: AudioContext, freq: number, when = ctx.currentTime, gain = 0.4): GainNode {
  const osc = ctx.createOscillator()
  osc.type = 'sine'
  osc.frequency.value = freq

  const envelope = ctx.createGain()
  envelope.gain.setValueAtTime(0, when)
  envelope.gain.linearRampToValueAtTime(gain, when + 0.001)
  envelope.gain.exponentialRampToValueAtTime(0.0001, when + 0.4)

  osc.connect(envelope)
  osc.start(when)
  osc.stop(when + 0.5)

  return envelope
}

export function pad(ctx: AudioContext, freq: number, when: number, duration: number, gain = 0.15): GainNode {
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
  gainNode.gain.linearRampToValueAtTime(gain, when + 0.4)
  gainNode.gain.setValueAtTime(gain, when + duration - 0.8)
  gainNode.gain.linearRampToValueAtTime(0, when + duration)

  osc1.connect(gainNode)
  osc2.connect(gainNode)

  osc1.start(when)
  osc2.start(when)
  osc1.stop(when + duration + 0.1)
  osc2.stop(when + duration + 0.1)

  return gainNode
}

export function bell(ctx: AudioContext, freq: number, when = ctx.currentTime, gain = 0.3): GainNode {
  const osc1 = ctx.createOscillator()
  osc1.type = 'sine'
  osc1.frequency.value = freq

  const osc2 = ctx.createOscillator()
  osc2.type = 'sine'
  osc2.frequency.value = freq * 2.76

  const gain1 = ctx.createGain()
  gain1.gain.value = 1
  const gain2 = ctx.createGain()
  gain2.gain.value = 0.3

  const gainNode = ctx.createGain()
  gainNode.gain.setValueAtTime(0, when)
  gainNode.gain.linearRampToValueAtTime(gain, when + 0.001)
  gainNode.gain.exponentialRampToValueAtTime(0.0001, when + 2.5)

  osc1.connect(gain1)
  osc2.connect(gain2)
  gain1.connect(gainNode)
  gain2.connect(gainNode)

  osc1.start(when)
  osc2.start(when)
  osc1.stop(when + 3)
  osc2.stop(when + 3)

  return gainNode
}

export function boom(ctx: AudioContext, when = ctx.currentTime, gain = 0.5): GainNode {
  const bufferSize = Math.floor(ctx.sampleRate * 0.6)
  const noiseBuffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate)
  const data = noiseBuffer.getChannelData(0)
  for (let i = 0; i < bufferSize; i++) {
    data[i] = Math.random() * 2 - 1
  }

  const source = ctx.createBufferSource()
  source.buffer = noiseBuffer

  const filter = ctx.createBiquadFilter()
  filter.type = 'lowpass'
  filter.frequency.value = 100

  const gainNode = ctx.createGain()
  gainNode.gain.setValueAtTime(0, when)
  gainNode.gain.linearRampToValueAtTime(gain, when + 0.01)
  gainNode.gain.exponentialRampToValueAtTime(0.0001, when + 0.5)

  source.connect(filter)
  filter.connect(gainNode)

  source.start(when)
  source.stop(when + 0.6)

  return gainNode
}

export function chime(ctx: AudioContext, freq: number, when = ctx.currentTime, gain = 0.08): GainNode {
  const osc1 = ctx.createOscillator()
  osc1.type = 'sine'
  osc1.frequency.value = freq

  const osc2 = ctx.createOscillator()
  osc2.type = 'sine'
  osc2.frequency.value = freq * 2.76

  const gain1 = ctx.createGain()
  gain1.gain.value = 1
  const gain2 = ctx.createGain()
  gain2.gain.value = 0.3

  const gainNode = ctx.createGain()
  gainNode.gain.setValueAtTime(0, when)
  gainNode.gain.linearRampToValueAtTime(gain, when + 0.001)
  gainNode.gain.exponentialRampToValueAtTime(0.0001, when + 0.25)

  osc1.connect(gain1)
  osc2.connect(gain2)
  gain1.connect(gainNode)
  gain2.connect(gainNode)

  osc1.start(when)
  osc2.start(when)
  osc1.stop(when + 0.3)
  osc2.stop(when + 0.3)

  return gainNode
}
