export async function deriveKeys(
  material: string,
  salt: Uint8Array
): Promise<{ id: Uint8Array; aesKey: CryptoKey }> {
  const encoder = new TextEncoder()
  const keyMaterial = await globalThis.crypto.subtle.importKey(
    'raw',
    encoder.encode(material),
    'PBKDF2',
    false,
    ['deriveBits']
  )

  // Ensure salt is a plain ArrayBuffer-backed Uint8Array for SubtleCrypto compatibility
  const saltBuf = new Uint8Array(salt)

  const bits = await globalThis.crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      hash: 'SHA-512',
      iterations: 210_000,
      salt: saltBuf,
    },
    keyMaterial,
    64 * 8 // 64 bytes = 512 bits
  )

  const derived = new Uint8Array(bits)
  const id = derived.slice(0, 32)
  const keyBytes = derived.slice(32, 64)

  const aesKey = await globalThis.crypto.subtle.importKey(
    'raw',
    keyBytes,
    { name: 'AES-GCM', length: 256 },
    false,
    ['decrypt']
  )

  return { id, aesKey }
}
