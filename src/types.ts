import type { GiftFilmGuest } from './film/giftFilm'

export type AppState = 'login' | 'looking' | 'error' | 'show'
export type SceneName = 'SHOOTING_STAR' | 'YOUR_DAYS' | 'YOUR_NAME' | 'FLOWER' | 'TREE' | 'MIDNIGHT' | 'MESSAGE' | 'RETURN'

export interface DecryptedGuest {
  displayName: string
  birthday: string        // 'YYYY-MM-DD'
  message: string
  texts?: GiftFilmGuest['texts']  // own film texts; message is then shown exactly as written
}

// Shape of src/guests.generated.json
export interface GeneratedGuests {
  salt: string            // hex, 32 bytes
  entries: Record<string, { iv: string; ciphertext: string }>  // key = id hex
}

export type MovementName = 'sugarPlum' | 'waltz' | 'jingle' | 'auld'

export interface AudioEngineInterface {
  startMusicBox(): void
  startPads(): void
  startBells(): void
  midnight(): void
  message(): void
  fadeOut(): void
  setMute(m: boolean): void
  chime(): void
  boom(size?: 'small' | 'large'): void
  setTimeSource(fn: () => number): void
  // New movement system
  startMovement(name: MovementName): void
  transitionTo(name: MovementName, fadeMs?: number): void
  sparkleChime(): void
  bellStrike(pitch?: number): void
  setWaltzIntensity(v: number): void
  dispose(): void
}
