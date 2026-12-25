// Beat = quarter note = 0.5s at ~120 BPM
export const BEAT_DURATION = 0.5

// Auld Lang Syne melody in G major — correct verse
// D4=293.66, G4=392.00, A4=440.00, B4=493.88, D5=587.33, E5=659.25, E4=329.63
// Structure: 1-beat D4 pickup, then 8 bars of 4 beats each
export const MELODY: Array<{ freq: number; beats: number }> = [
  // Pickup beat
  { freq: 293.66, beats: 1 },     // D4

  // Bar 1: G4(1.5) G4(.5) G4(1) B4(1)
  { freq: 392.00, beats: 1.5 },   // G4
  { freq: 392.00, beats: 0.5 },   // G4
  { freq: 392.00, beats: 1 },     // G4
  { freq: 493.88, beats: 1 },     // B4

  // Bar 2: A4(1.5) G4(.5) A4(1) B4(1)
  { freq: 440.00, beats: 1.5 },   // A4
  { freq: 392.00, beats: 0.5 },   // G4
  { freq: 440.00, beats: 1 },     // A4
  { freq: 493.88, beats: 1 },     // B4

  // Bar 3: G4(1.5) G4(.5) B4(1) D5(1)
  { freq: 392.00, beats: 1.5 },   // G4
  { freq: 392.00, beats: 0.5 },   // G4
  { freq: 493.88, beats: 1 },     // B4
  { freq: 587.33, beats: 1 },     // D5

  // Bar 4: E5(3) E5(1)
  { freq: 659.25, beats: 3 },     // E5
  { freq: 659.25, beats: 1 },     // E5

  // Bar 5: D5(1.5) B4(.5) B4(1) G4(1)
  { freq: 587.33, beats: 1.5 },   // D5
  { freq: 493.88, beats: 0.5 },   // B4
  { freq: 493.88, beats: 1 },     // B4
  { freq: 392.00, beats: 1 },     // G4

  // Bar 6: A4(1.5) G4(.5) A4(1) B4(1)
  { freq: 440.00, beats: 1.5 },   // A4
  { freq: 392.00, beats: 0.5 },   // G4
  { freq: 440.00, beats: 1 },     // A4
  { freq: 493.88, beats: 1 },     // B4

  // Bar 7: G4(1.5) E4(.5) E4(1) D4(1)
  { freq: 392.00, beats: 1.5 },   // G4
  { freq: 329.63, beats: 0.5 },   // E4
  { freq: 329.63, beats: 1 },     // E4
  { freq: 293.66, beats: 1 },     // D4

  // Bar 8: G4(3)
  { freq: 392.00, beats: 3 },     // G4
]
