import { describe, it, expect, vi, afterEach } from 'vitest'
import { SCENES } from '../../config'
import type { SceneName } from '../../types'
import { detectQuality } from './index'

// ---------------------------------------------------------------------------
// Quality detection logic — pure logic tests via local mirror
// (keep these fast and DOM-free; navigator tests use the real import below)
// ---------------------------------------------------------------------------

function detectQualityPure(dpr: number, cores: number, mem: number): 'high' | 'mid' | 'low' {
  if (dpr >= 2 && cores >= 4) return 'high'
  if (cores <= 2 || mem <= 2) return 'low'
  return 'mid'
}

describe('detectQuality (pure logic)', () => {
  it('returns high when dpr >= 2 and cores >= 4', () => {
    expect(detectQualityPure(2, 4, 8)).toBe('high')
    expect(detectQualityPure(3, 8, 8)).toBe('high')
    expect(detectQualityPure(2, 4, 2)).toBe('high')   // dpr+cores win over low mem
  })

  it('returns low when cores <= 2 (even with high dpr)', () => {
    expect(detectQualityPure(1, 2, 8)).toBe('low')
    expect(detectQualityPure(3, 1, 8)).toBe('low')
  })

  it('returns low when deviceMemory <= 2', () => {
    expect(detectQualityPure(1, 4, 2)).toBe('low')
    expect(detectQualityPure(1, 4, 1)).toBe('low')
  })

  it('returns mid for typical mobile: dpr=1, cores=4, mem=4', () => {
    expect(detectQualityPure(1, 4, 4)).toBe('mid')
  })

  it('returns mid for dpr=1.5, cores=4, mem=8', () => {
    expect(detectQualityPure(1.5, 4, 8)).toBe('mid')
  })
})

// ---------------------------------------------------------------------------
// navigator property mocking for the real detectQuality export
// ---------------------------------------------------------------------------

afterEach(() => {
  vi.restoreAllMocks()
})

describe('detectQuality (real export, navigator mocks)', () => {
  it('returns high when devicePixelRatio >= 2 and hardwareConcurrency >= 4', () => {
    Object.defineProperty(window, 'devicePixelRatio', { value: 2, configurable: true })
    Object.defineProperty(navigator, 'hardwareConcurrency', { value: 4, configurable: true })
    Object.defineProperty(navigator, 'deviceMemory', { value: 8, configurable: true, writable: true })
    expect(detectQuality()).toBe('high')
  })

  it('returns low when hardwareConcurrency <= 2', () => {
    Object.defineProperty(window, 'devicePixelRatio', { value: 1, configurable: true })
    Object.defineProperty(navigator, 'hardwareConcurrency', { value: 2, configurable: true })
    Object.defineProperty(navigator, 'deviceMemory', { value: 8, configurable: true, writable: true })
    expect(detectQuality()).toBe('low')
  })

  it('returns low when deviceMemory <= 2', () => {
    Object.defineProperty(window, 'devicePixelRatio', { value: 1, configurable: true })
    Object.defineProperty(navigator, 'hardwareConcurrency', { value: 4, configurable: true })
    Object.defineProperty(navigator, 'deviceMemory', { value: 2, configurable: true, writable: true })
    expect(detectQuality()).toBe('low')
  })

  it('returns mid for typical desktop: dpr=1, cores=4, mem=4', () => {
    Object.defineProperty(window, 'devicePixelRatio', { value: 1, configurable: true })
    Object.defineProperty(navigator, 'hardwareConcurrency', { value: 4, configurable: true })
    Object.defineProperty(navigator, 'deviceMemory', { value: 4, configurable: true, writable: true })
    expect(detectQuality()).toBe('mid')
  })
})

// ---------------------------------------------------------------------------
// SCENES: 8 scenes, no overlap, total coverage 0–88s
// ---------------------------------------------------------------------------

describe('SCENES v2 timeline', () => {
  it('has exactly 8 scenes', () => {
    expect(Object.keys(SCENES)).toHaveLength(8)
  })

  it('contains all 8 required scene keys', () => {
    const required: SceneName[] = [
      'SHOOTING_STAR',
      'YOUR_DAYS',
      'YOUR_NAME',
      'FLOWER',
      'TREE',
      'MIDNIGHT',
      'MESSAGE',
      'RETURN',
    ]
    for (const name of required) {
      expect(SCENES).toHaveProperty(name)
    }
  })

  it('starts at 0 and ends at 88', () => {
    const sorted = Object.values(SCENES).sort((a, b) => a.start - b.start)
    expect(sorted[0]!.start).toBe(0)
    expect(sorted[sorted.length - 1]!.end).toBe(88)
  })

  it('has no gaps between scenes', () => {
    const sorted = Object.values(SCENES).sort((a, b) => a.start - b.start)
    for (let i = 1; i < sorted.length; i++) {
      expect(sorted[i]!.start).toBe(sorted[i - 1]!.end)
    }
  })

  it('has no overlapping scenes', () => {
    const sorted = Object.values(SCENES).sort((a, b) => a.start - b.start)
    for (let i = 1; i < sorted.length; i++) {
      expect(sorted[i]!.start).toBeGreaterThanOrEqual(sorted[i - 1]!.end)
    }
  })

  it('each scene has start < end', () => {
    for (const scene of Object.values(SCENES)) {
      expect(scene.start).toBeLessThan(scene.end)
    }
  })

  it('SHOOTING_STAR is 0–5', () => {
    expect(SCENES.SHOOTING_STAR).toEqual({ start: 0, end: 5 })
  })

  it('YOUR_DAYS is 5–16', () => {
    expect(SCENES.YOUR_DAYS).toEqual({ start: 5, end: 16 })
  })

  it('FLOWER is 25–40', () => {
    expect(SCENES.FLOWER).toEqual({ start: 25, end: 40 })
  })

  it('TREE is 40–55', () => {
    expect(SCENES.TREE).toEqual({ start: 40, end: 55 })
  })

  it('MIDNIGHT is 55–67', () => {
    expect(SCENES.MIDNIGHT).toEqual({ start: 55, end: 67 })
  })

  it('RETURN is 80–88', () => {
    expect(SCENES.RETURN).toEqual({ start: 80, end: 88 })
  })
})

// ---------------------------------------------------------------------------
// SceneName type coverage (compile-time + runtime check)
// ---------------------------------------------------------------------------

describe('SceneName type coverage', () => {
  it('SCENES keys exactly match SceneName union', () => {
    const sceneNames: SceneName[] = [
      'SHOOTING_STAR',
      'YOUR_DAYS',
      'YOUR_NAME',
      'FLOWER',
      'TREE',
      'MIDNIGHT',
      'MESSAGE',
      'RETURN',
    ]
    expect(Object.keys(SCENES).sort()).toEqual(sceneNames.sort())
  })

  it('every SCENES key is a valid SceneName', () => {
    const valid = new Set<SceneName>([
      'SHOOTING_STAR',
      'YOUR_DAYS',
      'YOUR_NAME',
      'FLOWER',
      'TREE',
      'MIDNIGHT',
      'MESSAGE',
      'RETURN',
    ])
    for (const key of Object.keys(SCENES)) {
      expect(valid.has(key as SceneName)).toBe(true)
    }
  })
})

// ---------------------------------------------------------------------------
// Dev shortcut parsing logic
// ---------------------------------------------------------------------------

describe('dev shortcut ?t= parsing', () => {
  it('parses numeric t correctly', () => {
    expect(parseFloat('32')).toBe(32)
    expect(parseFloat('5.5')).toBe(5.5)
    expect(isNaN(parseFloat('abc'))).toBe(true)
  })

  it('?scene= param maps to a valid SCENES key', () => {
    const param = 'flower'
    const upper = param.toUpperCase()
    expect(Object.prototype.hasOwnProperty.call(SCENES, upper)).toBe(true)
  })

  it('unknown scene param does not match SCENES', () => {
    const param = 'LIGHTS_OUT'
    expect(Object.prototype.hasOwnProperty.call(SCENES, param)).toBe(false)
  })
})
