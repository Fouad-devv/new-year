export function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0
}

export function isValidDate(d: number, m: number, y: number): boolean {
  const currentYear = new Date().getFullYear()
  if (y > currentYear) return false
  if (y < 1900) return false
  const date = new Date(y, m - 1, d)
  return date.getDate() === d && date.getMonth() === m - 1
}

export function daysAlive(birthday: string, today: Date): number {
  const birthdayUTC = new Date(birthday + 'T00:00:00Z')
  const todayUTC = new Date(Date.UTC(today.getFullYear(), today.getMonth(), today.getDate()))
  return Math.floor((todayUTC.getTime() - birthdayUTC.getTime()) / 86400000)
}

export function isTodayBirthday(birthday: string, today: Date): boolean {
  const parts = birthday.split('-')
  const month = parseInt(parts[1]!, 10)
  const day = parseInt(parts[2]!, 10)
  return today.getUTCMonth() + 1 === month && today.getUTCDate() === day
}

export function isDecember24To26(today: Date): boolean {
  const month = today.getUTCMonth() + 1
  const day = today.getUTCDate()
  return month === 12 && day >= 24 && day <= 26
}

export function daysUntilBirthday(birthday: string, today: Date): number {
  const parts = birthday.split('-')
  const month = parseInt(parts[1]!, 10)
  const day = parseInt(parts[2]!, 10)

  const todayUTC = new Date(Date.UTC(today.getFullYear(), today.getMonth(), today.getDate()))
  const todayYear = todayUTC.getUTCFullYear()
  const todayMonth = todayUTC.getUTCMonth() + 1
  const todayDay = todayUTC.getUTCDate()

  // Check if today IS the birthday
  const isTodayBirthday = todayMonth === month && todayDay === day
  if (isTodayBirthday) return 0

  // Find the next occurrence on or after tomorrow
  // Try current year first, then next year
  for (let yearOffset = 0; yearOffset <= 1; yearOffset++) {
    const targetYear = todayYear + yearOffset
    // If birthday is Feb 29 and target year is not a leap year, use Feb 28
    const targetDay = month === 2 && day === 29 && !isLeapYear(targetYear) ? 28 : day
    const candidate = new Date(Date.UTC(targetYear, month - 1, targetDay))
    if (candidate.getTime() > todayUTC.getTime()) {
      return Math.floor((candidate.getTime() - todayUTC.getTime()) / 86400000)
    }
  }

  // Fallback: shouldn't happen, but handle gracefully
  const targetYear = todayYear + 1
  const targetDay = month === 2 && day === 29 && !isLeapYear(targetYear) ? 28 : day
  const candidate = new Date(Date.UTC(targetYear, month - 1, targetDay))
  return Math.floor((candidate.getTime() - todayUTC.getTime()) / 86400000)
}
