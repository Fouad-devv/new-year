import { lookupGuest } from './lookup'

it('finds sara by exact name', async () => {
  const g = await lookupGuest('Sara', '2003-04-18')
  expect(g?.displayName).toBe('Sara')
  expect(g?.message).toBeTruthy()
}, 30000)

it('finds sara by alias "sara example"', async () => {
  const g = await lookupGuest('Sara Example', '2003-04-18')
  expect(g?.displayName).toBe('Sara')
}, 30000)

it('returns null for wrong birthday', async () => {
  expect(await lookupGuest('Sara', '2003-04-19')).toBeNull()
}, 30000)

it('returns null for unknown name', async () => {
  expect(await lookupGuest('Unknown Person', '1990-01-01')).toBeNull()
}, 30000)

it('finds Omar by Arabic alias', async () => {
  const g = await lookupGuest('عمر', '2001-07-15')
  expect(g?.displayName).toBe('Omar')
}, 30000)
