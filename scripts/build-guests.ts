import { webcrypto } from 'node:crypto'
if (!(globalThis as any).crypto) (globalThis as any).crypto = webcrypto

import { readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { normalize } from '../src/normalize.ts'
import { deriveKeys } from '../src/crypto/derive.ts'
import { bytesToHex } from '../src/crypto/hex.ts'

const __dirname = fileURLToPath(new URL('.', import.meta.url))
const projectRoot = resolve(__dirname, '..')

interface GuestEntry {
  displayName: string
  aliases: string[]
  birthday: string
  message: string
  texts?: Record<string, string>
}

const guests: GuestEntry[] = JSON.parse(
  readFileSync(resolve(projectRoot, 'guests.private.json'), 'utf-8')
)

const salt = new Uint8Array(32)
globalThis.crypto.getRandomValues(salt)

const entries: Record<string, { iv: string; ciphertext: string }> = {}

for (const guest of guests) {
  for (const alias of guest.aliases) {
    const normalizedAlias = normalize(alias)
    const material = normalizedAlias + '|' + guest.birthday

    console.log(`Deriving keys for alias: ${normalizedAlias} ...`)

    // Derive id from deriveKeys (uses decrypt usage internally)
    const { id } = await deriveKeys(material, salt)

    // For encryption we need the same 64-byte derived bits, last 32 bytes as encrypt key
    // We re-use deriveBits manually here (build script only) so we can use ['encrypt']
    const encoder = new TextEncoder()
    const km = await globalThis.crypto.subtle.importKey(
      'raw',
      encoder.encode(material),
      'PBKDF2',
      false,
      ['deriveBits']
    )
    const bits = await globalThis.crypto.subtle.deriveBits(
      { name: 'PBKDF2', hash: 'SHA-512', iterations: 210_000, salt },
      km,
      64 * 8
    )
    const keyBytes = new Uint8Array(bits).slice(32, 64)
    const encryptKey = await globalThis.crypto.subtle.importKey(
      'raw',
      keyBytes,
      { name: 'AES-GCM', length: 256 },
      false,
      ['encrypt']
    )

    const plaintext = JSON.stringify({
      displayName: guest.displayName,
      birthday: guest.birthday,
      message: guest.message,
      texts: guest.texts,
    })

    const iv = new Uint8Array(12)
    globalThis.crypto.getRandomValues(iv)

    const ciphertextBuf = await globalThis.crypto.subtle.encrypt(
      { name: 'AES-GCM', iv },
      encryptKey,
      encoder.encode(plaintext)
    )

    const idHex = bytesToHex(id)
    entries[idHex] = {
      iv: bytesToHex(iv),
      ciphertext: bytesToHex(new Uint8Array(ciphertextBuf)),
    }
    console.log(`  → entry key: ${idHex.slice(0, 16)}...`)
  }
}

const output = {
  salt: bytesToHex(salt),
  entries,
}

const outputPath = resolve(projectRoot, 'src', 'guests.generated.json')
writeFileSync(outputPath, JSON.stringify(output, null, 2))
console.log(`\nWrote ${outputPath}`)
console.log(`Total entries: ${Object.keys(entries).length}`)
