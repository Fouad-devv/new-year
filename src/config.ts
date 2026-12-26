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

// ---------------------------------------------------------------------------
// New 97-second timeline (V3) — update SCENES above once all scenes are ported
// ---------------------------------------------------------------------------
export const SCENES_V3 = {
  FLIGHT:    { start: 0,  end: 7  },  // planet dive to Earth
  YOUR_DAYS: { start: 7,  end: 18 },
  YOUR_NAME: { start: 18, end: 27 },
  BOUQUET:   { start: 27, end: 47 },
  TREE:      { start: 47, end: 62 },
  MIDNIGHT:  { start: 62, end: 74 },
  MESSAGE:   { start: 74, end: 88 },
  RETURN:    { start: 88, end: 97 },
} as const

// ---------------------------------------------------------------------------
// Real song config
// startSec: best part of the song to start from (seek offset when loading)
// volume: 0–1 master volume for this track
// fadeIn/fadeOut: crossfade duration in seconds
// ---------------------------------------------------------------------------
export interface SongConfig {
  file: string        // path relative to public/, e.g. 'audio/All-animation-audio.mp3'
  loop?: boolean      // if true, replay from the start when the track ends
  title: string
  artist: string
  startSec: number
  volume: number
  fadeIn: number
  fadeOut: number
}

// Single track for the whole 97-second animation
export const ANIMATION_SONG: SongConfig = {
  file:     'audio/All-animation-audio.mp3',
  loop:     true,
  title:    '',       // fill in title + artist if you want on-screen display
  artist:   '',
  startSec: 0,
  volume:   0.8,
  fadeIn:   2,
  fadeOut:  3,
}

// Ambient track looping on the login/solar-system page
export const LOGIN_SONG: SongConfig = {
  file:     'audio/login-page-audio.mp3',
  title:    '',
  artist:   '',
  startSec: 0,
  volume:   0.4,
  fadeIn:   2,
  fadeOut:  1.5,
}
