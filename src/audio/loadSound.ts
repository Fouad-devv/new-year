const sounds = new Map<string, Promise<AudioBuffer>>()
const ready = new Map<string, AudioBuffer>()

/** The sound if it is already decoded. A promise would answer too late for a sound that must start right now. */
export const readySound = (url: string): AudioBuffer | undefined => ready.get(url)

/**
 * Downloads and decodes a sound once, and keeps it for the next guest.
 * An OfflineAudioContext can decode before the first tap, when a real AudioContext is not allowed yet.
 */
export function loadSound(url: string): Promise<AudioBuffer> {
  let sound = sounds.get(url)
  if (!sound) {
    sound = fetch(url, { priority: 'low' })
      .then(r => r.arrayBuffer())
      .then(data => new OfflineAudioContext(2, 1, 48000).decodeAudioData(data))
    sounds.set(url, sound)
    // A failed download is tried again on the next call
    sound.then(buffer => ready.set(url, buffer), () => sounds.delete(url))
  }
  return sound
}
