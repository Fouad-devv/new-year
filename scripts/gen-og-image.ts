import { Jimp, HorizontalAlign, VerticalAlign, loadFont } from 'jimp'
import path from 'path'
import { fileURLToPath } from 'url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const OUTPUT = path.join(__dirname, '..', 'public', 'og-image.jpg')
const FONT_PATH = path.join(
  __dirname,
  '..',
  'node_modules',
  '@jimp',
  'plugin-print',
  'dist',
  'fonts',
  'open-sans',
  'open-sans-64-white',
  'open-sans-64-white.fnt',
)

const WIDTH = 1200
const HEIGHT = 630
const BG_COLOR = 0x0a1628ff

const img = new Jimp({ width: WIDTH, height: HEIGHT, color: BG_COLOR })

// Scatter ~200 white star dots at varying opacity/size
const rng = (() => {
  let seed = 42
  return () => {
    seed = (seed * 1664525 + 1013904223) & 0xffffffff
    return (seed >>> 0) / 0xffffffff
  }
})()

for (let i = 0; i < 200; i++) {
  const x = Math.floor(rng() * WIDTH)
  const y = Math.floor(rng() * HEIGHT)
  const alpha = Math.floor(rng() * 180 + 75) // 75..254
  const size = rng() < 0.15 ? 2 : 1

  // Build RGBA uint32 without signed-overflow: use multiplication for the high byte
  const color = (255 * 0x1000000 + 255 * 0x10000 + 255 * 0x100 + alpha) >>> 0

  for (let dx = 0; dx < size; dx++) {
    for (let dy = 0; dy < size; dy++) {
      const px = x + dx
      const py = y + dy
      if (px < WIDTH && py < HEIGHT) {
        img.setPixelColor(color, px, py)
      }
    }
  }
}

// Print tagline centered on the image
const font = await loadFont(FONT_PATH)
img.print({
  font,
  x: 0,
  y: 0,
  text: {
    text: 'Someone left you a sky.',
    alignmentX: HorizontalAlign.CENTER,
    alignmentY: VerticalAlign.MIDDLE,
  },
  maxWidth: WIDTH,
  maxHeight: HEIGHT,
})

await img.write(OUTPUT as `${string}.jpg`)
console.log('OG image written to', OUTPUT)
