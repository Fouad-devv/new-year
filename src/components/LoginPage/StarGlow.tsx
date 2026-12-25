import styles from './LoginPage.module.css'

interface StarGlowProps {
  flicker: boolean
  onFlickerDone?: () => void
}

export function StarGlow({ flicker, onFlickerDone }: StarGlowProps) {
  return (
    <div
      className={`${styles.starGlow} ${flicker ? styles.starFlicker : ''}`}
      onAnimationEnd={flicker ? onFlickerDone : undefined}
    />
  )
}
