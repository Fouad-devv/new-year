export function bytesToHex(b: Uint8Array): string {
  return Array.from(b)
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('')
}

export function hexToBytes(h: string): Uint8Array {
  if (h.length % 2 !== 0) {
    throw new Error('hex string must have even length')
  }
  const bytes = new Uint8Array(h.length / 2)
  for (let i = 0; i < bytes.length; i++) {
    bytes[i] = parseInt(h.slice(i * 2, i * 2 + 2), 16)
  }
  return bytes
}
