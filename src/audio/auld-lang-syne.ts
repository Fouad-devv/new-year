// Beat = quarter note = 0.5s at ~120 BPM
export const BEAT_DURATION = 0.5

// Auld Lang Syne melody in G major
// G4=392Hz, A4=440Hz, B4=494Hz, C5=523Hz, D5=587Hz, E5=659Hz, G5=784Hz
export const MELODY: Array<{ freq: number; beats: number }> = [
  // "Should auld acquaintance be forgot"
  { freq: 392, beats: 1 },   // G4
  { freq: 392, beats: 0.5 }, // G4
  { freq: 587, beats: 1.5 }, // D5
  { freq: 494, beats: 1 },   // B4
  { freq: 392, beats: 1 },   // G4
  { freq: 494, beats: 1 },   // B4
  { freq: 440, beats: 2 },   // A4
  // "and never brought to mind"
  { freq: 392, beats: 1 },   { freq: 392, beats: 0.5 },
  { freq: 587, beats: 1.5 }, { freq: 494, beats: 1 },
  { freq: 523, beats: 1 },   { freq: 659, beats: 2 },
  // "should auld acquaintance be forgot"
  { freq: 659, beats: 1 },   { freq: 659, beats: 0.5 },
  { freq: 784, beats: 1.5 }, { freq: 659, beats: 1 },
  { freq: 523, beats: 1 },   { freq: 494, beats: 1 }, { freq: 440, beats: 1 },
  // "and auld lang syne"
  { freq: 392, beats: 1 },   { freq: 392, beats: 0.5 },
  { freq: 494, beats: 1.5 }, { freq: 440, beats: 1 },
  { freq: 392, beats: 1 },   { freq: 440, beats: 1 },
  { freq: 587, beats: 3 },
]
