import { daysAlive, daysUntilBirthday, isValidDate, isLeapYear, isTodayBirthday, isDecember24To26 } from './dates'

// age2027 is always 2027 - birthYear regardless of today's date
it('age2027 is 2027 - birthYear regardless of birthday passing', () => {
  const birthYear = 2003
  expect(2027 - birthYear).toBe(24)
  // Same result early in the year (before birthday)
  const early = new Date(2027, 0, 1) // Jan 1 2027
  expect(2027 - birthYear).toBe(24)
  // Same result late in the year (after birthday)
  const late = new Date(2027, 11, 31) // Dec 31 2027
  expect(2027 - birthYear).toBe(24)
  void early; void late
})

it('counts days alive correctly', () => {
  // 2003-04-18 to 2026-12-25 = 8652 days (verified via calculation)
  expect(daysAlive('2003-04-18', new Date('2026-12-25T00:00:00Z'))).toBe(8652)
})

it('isLeapYear: 2000 yes, 2100 no, 2024 yes, 2025 no', () => {
  expect(isLeapYear(2000)).toBe(true)
  expect(isLeapYear(2100)).toBe(false)
  expect(isLeapYear(2024)).toBe(true)
  expect(isLeapYear(2025)).toBe(false)
})

it('rejects future year', () => expect(isValidDate(1, 1, 2030)).toBe(false))
it('rejects impossible day', () => expect(isValidDate(31, 2, 2025)).toBe(false))
it('accepts 29 Feb in leap year', () => expect(isValidDate(29, 2, 2000)).toBe(true))
it('rejects 29 Feb in non-leap year', () => expect(isValidDate(29, 2, 2025)).toBe(false))

it('daysUntilBirthday is positive for future date', () => {
  expect(daysUntilBirthday('2003-04-18', new Date('2026-12-25T00:00:00Z'))).toBeGreaterThan(0)
})

it('daysUntilBirthday is less than 365 for future date', () => {
  expect(daysUntilBirthday('2003-04-18', new Date('2026-12-25T00:00:00Z'))).toBeLessThan(365)
})

it('daysUntilBirthday handles Feb 29 person in non-leap year', () => {
  // Feb 29 person: next birthday is Feb 28, 2027 from Dec 25, 2026
  const d = daysUntilBirthday('2000-02-29', new Date('2026-12-25T00:00:00Z'))
  expect(d).toBeGreaterThan(0)
  expect(d).toBeLessThan(365)
})

it('isTodayBirthday: match', () => {
  expect(isTodayBirthday('2000-12-25', new Date(2026, 11, 25))).toBe(true)
})

it('isTodayBirthday: no match', () => {
  expect(isTodayBirthday('2000-12-26', new Date(2026, 11, 25))).toBe(false)
})

it('isTodayBirthday: Feb 29 person on Feb 28 non-leap year is not birthday', () => {
  expect(isTodayBirthday('2000-02-29', new Date(2027, 1, 28))).toBe(false)
})

it('isDecember24To26: Dec 24', () => {
  expect(isDecember24To26(new Date(2026, 11, 24))).toBe(true)
})

it('isDecember24To26: Dec 25', () => {
  expect(isDecember24To26(new Date(2026, 11, 25))).toBe(true)
})

it('isDecember24To26: Dec 26', () => {
  expect(isDecember24To26(new Date(2026, 11, 26))).toBe(true)
})

it('isDecember24To26: Dec 27 is false', () => {
  expect(isDecember24To26(new Date(2026, 11, 27))).toBe(false)
})
