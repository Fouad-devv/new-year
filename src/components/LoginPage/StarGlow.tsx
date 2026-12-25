import { forwardRef } from 'react'
import styles from './LoginPage.module.css'

interface StarGlowProps {
  flicker: boolean
  onFlickerDone?: () => void
}

// 8-point star polygon points (outer radius 25, inner radius 10)
// Alternating outer/inner vertices at 22.5° steps, starting from top (-90°)
const STAR_POINTS =
  '0,-25 3.83,-9.24 17.68,-17.68 9.24,-3.83 25,0 9.24,3.83 17.68,17.68 3.83,9.24 ' +
  '0,25 -3.83,9.24 -17.68,17.68 -9.24,3.83 -25,0 -9.24,-3.83 -17.68,-17.68 -3.83,-9.24'

export const StarGlow = forwardRef<HTMLDivElement, StarGlowProps>(
  function StarGlow({ flicker, onFlickerDone }, ref) {
    return (
      <div
        ref={ref}
        className={`${styles.starGlow} ${flicker ? styles.starFlicker : ''}`}
        onAnimationEnd={flicker ? onFlickerDone : undefined}
      >
        <svg
          viewBox="-40 -40 80 80"
          xmlns="http://www.w3.org/2000/svg"
          className={styles.starSvg}
          aria-hidden="true"
        >
          <defs>
            <radialGradient id="starHalo" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="#FFD36E" stopOpacity="0.55" />
              <stop offset="55%" stopColor="#FFD36E" stopOpacity="0.18" />
              <stop offset="100%" stopColor="#FFD36E" stopOpacity="0" />
            </radialGradient>
          </defs>
          {/* Soft glow halo */}
          <circle r="38" fill="url(#starHalo)" />
          {/* 8-point star */}
          <polygon
            points={STAR_POINTS}
            fill="#FFD36E"
            filter="drop-shadow(0 0 6px rgba(255,211,110,0.9))"
          />
        </svg>
      </div>
    )
  },
)
