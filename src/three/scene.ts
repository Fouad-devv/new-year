import * as THREE from 'three'
import { getPixelRatio } from '../utils/performance'

export interface SceneObjects {
  renderer: THREE.WebGLRenderer
  scene: THREE.Scene
  camera: THREE.PerspectiveCamera
  dispose(): void
}

export function createScene(canvas: HTMLCanvasElement): SceneObjects {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: true })
  renderer.setPixelRatio(getPixelRatio())
  renderer.setClearColor(0x000000, 0)
  renderer.toneMapping = THREE.ACESFilmicToneMapping

  const aspect = canvas.width / canvas.height
  const camera = new THREE.PerspectiveCamera(60, aspect, 0.1, 1000)
  camera.position.z = 5

  const scene = new THREE.Scene()
  scene.background = new THREE.Color('#0B1033')

  // ResizeObserver to handle container resize
  let resizeObserver: ResizeObserver | null = null
  const parent = canvas.parentElement
  if (parent) {
    resizeObserver = new ResizeObserver((entries) => {
      const entry = entries[0]
      if (!entry) return
      const { width, height } = entry.contentRect
      renderer.setSize(width, height, false)
      camera.aspect = width / height
      camera.updateProjectionMatrix()
    })
    resizeObserver.observe(parent)

    // Set initial size from parent
    const { width, height } = parent.getBoundingClientRect()
    if (width > 0 && height > 0) {
      renderer.setSize(width, height, false)
      camera.aspect = width / height
      camera.updateProjectionMatrix()
    }
  }

  function dispose() {
    resizeObserver?.disconnect()
    renderer.dispose()
  }

  return { renderer, scene, camera, dispose }
}
