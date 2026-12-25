export const SCENES = {
  SHOOTING_STAR: { start: 0,  end: 5  },
  YOUR_DAYS:     { start: 5,  end: 16 },
  YOUR_NAME:     { start: 16, end: 25 },
  FLOWER:        { start: 25, end: 40 },
  TREE:          { start: 40, end: 55 },
  MIDNIGHT:      { start: 55, end: 67 },
  MESSAGE:       { start: 67, end: 80 },
  RETURN:        { start: 80, end: 88 },
} as const

export const COLORS = {
  skyDeep:       '#0a1628',
  skyMid:        '#0d2137',
  starGold:      '#ffd700',
  starWhite:     '#e8f4ff',
  fireworks:     ['#ffd700', '#ff6b6b', '#a8e6cf', '#ffd3a0', '#c3a6ff', '#80d9ff'],
}

export const COPY = {
  loginTitle:    'Someone left you a sky.',
  loginSubtitle: 'Tell me who you are.',
  loginButton:   'Light it up',
  loginLooking:  'Looking for your star…',
  loginError:    "The stars don't recognize you yet. Check the spelling, or ask Fouad.",
  yourDaysText:  'Every star here is a day you\'ve lived.',
  sign:          'Fouad',
}

export const FONT_PRIMARY = 'Fraunces'
export const FONT_FALLBACK = 'Amiri'
