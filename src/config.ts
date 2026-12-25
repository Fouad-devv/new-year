export const SCENES = {
  LIGHTS_OUT: { start: 0,  end: 4  },
  YOUR_DAYS:  { start: 4,  end: 13 },
  YOUR_NAME:  { start: 13, end: 20 },
  MIDNIGHT:   { start: 20, end: 27 },
  MESSAGE:    { start: 27, end: 38 },
  SNOW:       { start: 38, end: 45 },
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
