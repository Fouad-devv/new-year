export function getPixelRatio(): number {
  return Math.min(window.devicePixelRatio || 1, 2)
}

export interface FPSMonitor {
  frame(now: number): void
  stop(): void
}

export function createFPSMonitor(onDrop: () => void): FPSMonitor {
  const deltas: number[] = []
  let lastTime = 0
  let stopped = false
  let dropped = false

  return {
    frame(now: number) {
      if (stopped) return
      if (lastTime !== 0) {
        const delta = now - lastTime
        deltas.push(delta)
        if (deltas.length > 30) deltas.shift()

        if (deltas.length === 30 && !dropped) {
          const avg = deltas.reduce((a, b) => a + b, 0) / deltas.length
          const fps = 1000 / avg
          if (fps < 50) {
            dropped = true
            stopped = true
            onDrop()
          }
        }
      }
      lastTime = now
    },
    stop() {
      stopped = true
    },
  }
}
