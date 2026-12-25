import styles from './LoginPage.module.css'

const FLAKE_COUNT = 25

// Pre-compute random values so they're stable across renders
const flakes = Array.from({ length: FLAKE_COUNT }, (_, i) => ({
  id: i,
  left: `${Math.random() * 100}%`,
  animationDuration: `${8 + Math.random() * 6}s`,
  animationDelay: `${-(Math.random() * 14)}s`,
}))

export function Snow() {
  return (
    <>
      {flakes.map((flake) => (
        <span
          key={flake.id}
          className={styles.snowflake}
          style={{
            left: flake.left,
            animationDuration: flake.animationDuration,
            animationDelay: flake.animationDelay,
          }}
          aria-hidden="true"
        >
          •
        </span>
      ))}
    </>
  )
}
