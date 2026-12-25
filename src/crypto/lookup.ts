import { normalize } from '../normalize'
import { deriveKeys } from './derive'
import { bytesToHex, hexToBytes } from './hex'
import type { DecryptedGuest, GeneratedGuests } from '../types'

export async function lookupGuest(name: string, birthday: string): Promise<DecryptedGuest | null> {
  const normalizedName = normalize(name)
  const material = normalizedName + '|' + birthday

  const data = (await import('../guests.generated.json')) as GeneratedGuests

  const { id, aesKey } = await deriveKeys(material, hexToBytes(data.salt))
  const idHex = bytesToHex(id)

  const entry = data.entries[idHex]
  if (!entry) return null

  try {
    const iv = new Uint8Array(hexToBytes(entry.iv))
    const ciphertext = new Uint8Array(hexToBytes(entry.ciphertext))
    const decrypted = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv },
      aesKey,
      ciphertext
    )
    return JSON.parse(new TextDecoder().decode(decrypted)) as DecryptedGuest
  } catch {
    return null
  }
}
