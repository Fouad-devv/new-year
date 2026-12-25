import styles from './LoginPage.module.css'

const FLAKE_COUNT = 25

// Simple deterministic pseudo-random generator seeded by index
function seededRandom(seed: number): () => number {
  let s = (seed * 9301 + 49297) % 233280
  return () => {
    s = (s * 9301 + 49297) % 233280
    return s / 233280
  }
}

// Layer definitions
//   layer 1: closest  — large, fast, sharp
//   layer 2: mid      — medium
//   layer 3: far      — small, slow, blurry
interface LayerDef {
  fontSizeMin: number
  fontSizeMax: number
  durMin: number
  durMax: number
  blur: string
  opacity: number
}

const LAYERS: LayerDef[] = [
  { fontSizeMin: 14, fontSizeMax: 16, durMin: 6,  durMax: 8,  blur: '0px',  opacity: 1.0 },
  { fontSizeMin: 8,  fontSizeMax: 11, durMin: 10, durMax: 14, blur: '1px',  opacity: 1.0 },
  { fontSizeMin: 4,  fontSizeMax: 6,  durMin: 16, durMax: 22, blur: '2px',  opacity: 0.5 },
]

// Pre-compute stable flake data using seeded randomness
const flakes = Array.from({ length: FLAKE_COUNT }, (_, i) => {
  const rng = seededRandom(i * 7 + 13)
  const layerRoll = rng()
  const layerIndex = layerRoll < 0.33 ? 0 : layerRoll < 0.66 ? 1 : 2
  const layer = LAYERS[layerIndex]!

  const fontSize = layer.fontSizeMin + rng() * (layer.fontSizeMax - layer.fontSizeMin)
  const dur = layer.durMin + rng() * (layer.durMax - layer.durMin)
  const delay = -(rng() * (layer.durMax + 4))

  return {
    id: i,
    left: `${rng() * 100}%`,
    fontSize: `${fontSize.toFixed(1)}px`,
    animationDuration: `${dur.toFixed(1)}s`,
    animationDelay: `${delay.toFixed(1)}s`,
    filter: layer.blur !== '0px' ? `blur(${layer.blur})` : undefined,
    opacity: layer.opacity < 1 ? layer.opacity : undefined,
  }
})

export function Snow() {
  return (
    <>
      {flakes.map((flake) => (
        <span
          key={flake.id}
          className={styles.snowflake}
          style={{
            left: flake.left,
            fontSize: flake.fontSize,
            animationDuration: flake.animationDuration,
            animationDelay: flake.animationDelay,
            ...(flake.filter !== undefined ? { filter: flake.filter } : {}),
            ...(flake.opacity !== undefined ? { opacity: flake.opacity } : {}),
          }}
          aria-hidden="true"
        >
          •
        </span>
      ))}
    </>
  )
}
