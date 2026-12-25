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
