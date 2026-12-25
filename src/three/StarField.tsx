import { forwardRef, useEffect, useRef, useImperativeHandle } from 'react'
import type * as THREE from 'three'
import type { StarFieldHandle as StarFieldHandleBase } from './stars'

// Extended handle type: adds renderer to getScene return
export interface StarFieldHandle extends Omit<StarFieldHandleBase, 'getScene'> {
  getScene(): { scene: THREE.Scene; camera: THREE.PerspectiveCamera; renderer: THREE.WebGLRenderer } | null
}

type Quality = 'high' | 'mid' | 'low'
const QUALITY_MAX_STARS: Record<Quality, number> = { high: 12000, mid: 6000, low: 3000 }

const StarField = forwardRef<StarFieldHandle, { className?: string; onNoWebGL?: () => void; quality?: Quality }>(
  function StarField({ onNoWebGL, quality }, ref) {
    const canvasRef = useRef<HTMLCanvasElement>(null)
    const handleRef = useRef<StarFieldHandleBase | null>(null)
    const rendererRef = useRef<THREE.WebGLRenderer | null>(null)

    // React to quality prop changes (e.g., FPS auto-drop to 'low')
    useEffect(() => {
      if (quality && handleRef.current) {
        handleRef.current.setStarCount(QUALITY_MAX_STARS[quality])
      }
    }, [quality])

    useEffect(() => {
      let disposed = false
      let animFrameId: number
      let cleanupFn: (() => void) | undefined

      async function init() {
        if (!canvasRef.current) return undefined

        // WebGL support check
        const test = document.createElement('canvas')
        const hasWebGL = !!(test.getContext('webgl2') || test.getContext('webgl'))
        if (!hasWebGL) {
          onNoWebGL?.()
          return undefined
        }

        const { createScene } = await import('./scene')
        const { createStars } = await import('./stars')
        if (disposed || !canvasRef.current) return undefined

        const { renderer, scene, camera, dispose: disposeScene } = createScene(canvasRef.current)
        const starHandle = createStars(scene, camera)
        handleRef.current = starHandle
        rendererRef.current = renderer

        // Apply quality-based star count cap
        if (quality) {
          starHandle.setStarCount(QUALITY_MAX_STARS[quality])
        }

        let lastTime = 0
        function loop(time: number) {
          animFrameId = requestAnimationFrame(loop)
          const delta = time - lastTime
          lastTime = time
          starHandle.tick(time * 0.001, delta * 0.001)
          renderer.render(scene, camera)
        }
        animFrameId = requestAnimationFrame(loop)

        return () => {
          cancelAnimationFrame(animFrameId)
          disposeScene()
        }
      }

      init().then((c) => {
        if (c) cleanupFn = c
      }).catch(() => {
        onNoWebGL?.()
      })

      return () => {
        disposed = true
        cleanupFn?.()
      }
    }, [])

    useImperativeHandle(
      ref,
      () => ({
        igniteStars(count: number, durationSeconds: number) {
          handleRef.current?.igniteStars(count, durationSeconds)
        },
        swirl(progress: number) {
          handleRef.current?.swirl(progress)
        },
        formText(positions: Array<{ x: number; y: number }>) {
          handleRef.current?.formText(positions)
        },
        formNumber(text: string): Promise<void> {
          return handleRef.current?.formNumber(text) ?? Promise.resolve()
        },
        fallAsSnow() {
          handleRef.current?.fallAsSnow()
        },
        reset() {
          handleRef.current?.reset()
        },
        setStarCount(n: number) {
          handleRef.current?.setStarCount(n)
        },
        setCameraZ(z: number) {
          handleRef.current?.setCameraZ(z)
        },
        getCameraZ(): number {
          return handleRef.current?.getCameraZ() ?? 5
        },
        tick(t: number, d: number) {
          handleRef.current?.tick(t, d)
        },
        spawnFirework(x: number, y: number, z: number, color: string, particleCount?: number) {
          handleRef.current?.spawnFirework(x, y, z, color, particleCount)
        },
        spawnReturnStar(fromNDC: { x: number; y: number }, toNDC: { x: number; y: number }) {
          handleRef.current?.spawnReturnStar(fromNDC, toNDC)
        },
        setTimeSource(fn: () => number) {
          handleRef.current?.setTimeSource(fn)
        },
        getScene() {
          if (!handleRef.current || !rendererRef.current) return null
          const sc = handleRef.current.getScene()
          if (!sc) return null
          return { scene: sc.scene, camera: sc.camera, renderer: rendererRef.current }
        },
        dispose() {
          handleRef.current?.dispose()
        },
        setNameGradient(active: boolean) {
          handleRef.current?.setNameGradient(active)
        },
        tickGradient(time: number) {
          handleRef.current?.tickGradient(time)
        },
        getNameStarPositions(): { x: number; y: number; z: number }[] {
          return handleRef.current?.getNameStarPositions() ?? []
        },
        get onStarIgnited(): (() => void) | null {
          return handleRef.current?.onStarIgnited ?? null
        },
        set onStarIgnited(v: (() => void) | null) {
          if (handleRef.current) handleRef.current.onStarIgnited = v
        },
      }),
      [],
    )

    return (
      <canvas
        ref={canvasRef}
        style={{
          position: 'fixed',
          inset: 0,
          width: '100%',
          height: '100%',
          pointerEvents: 'none',
        }}
      />
    )
  },
)

export default StarField
