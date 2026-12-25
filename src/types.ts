export type AppState = 'login' | 'looking' | 'error' | 'show'
export type SceneName = 'LIGHTS_OUT' | 'YOUR_DAYS' | 'YOUR_NAME' | 'MIDNIGHT' | 'MESSAGE' | 'SNOW'

export interface DecryptedGuest {
  displayName: string
  birthday: string        // 'YYYY-MM-DD'
  message: string
}

// Shape of src/guests.generated.json
export interface GeneratedGuests {
  salt: string            // hex, 32 bytes
  entries: Record<string, { iv: string; ciphertext: string }>  // key = id hex
}

export interface AudioEngineInterface {
  startMusicBox(): void
  startPads(): void
  startBells(): void
  midnight(): void
  message(): void
  fadeOut(): void
  setMute(m: boolean): void
  chime(): void
  boom(): void
}
