import { webcrypto } from 'node:crypto'
if (!(globalThis as any).crypto) (globalThis as any).crypto = webcrypto

import { deriveKeys } from '../src/crypto/derive'
import { bytesToHex } from '../src/crypto/hex'

const salt = new Uint8Array(32).fill(1)

it('same input → same id', async () => {
  const r1 = await deriveKeys('sara|2003-04-18', salt)
  const r2 = await deriveKeys('sara|2003-04-18', salt)
  expect(bytesToHex(r1.id)).toBe(bytesToHex(r2.id))
}, 30000)

it('different alias → different id', async () => {
  const r1 = await deriveKeys('sara|2003-04-18', salt)
  const r2 = await deriveKeys('lena|2003-04-18', salt)
  expect(bytesToHex(r1.id)).not.toBe(bytesToHex(r2.id))
}, 30000)

it('different birthday → different id', async () => {
  const r1 = await deriveKeys('sara|2003-04-18', salt)
  const r2 = await deriveKeys('sara|2003-04-19', salt)
  expect(bytesToHex(r1.id)).not.toBe(bytesToHex(r2.id))
}, 30000)
