export async function textToStarPositions(
  text: string,
  fontFamily: string,
  viewportWidth: number,
  viewportHeight: number,
  maxStars?: number,
  cameraZ: number = 5,
): Promise<Array<{ x: number; y: number }>> {
  // 1. Wait for the font to be ready
  await document.fonts.load('bold 1em ' + fontFamily)

  // 2. Create canvas (OffscreenCanvas with fallback)
  let canvas: HTMLCanvasElement | OffscreenCanvas
  let ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D

  const width = viewportWidth
  const height = viewportHeight

  if (typeof OffscreenCanvas !== 'undefined') {
    canvas = new OffscreenCanvas(width, height)
    ctx = canvas.getContext('2d') as OffscreenCanvasRenderingContext2D
  } else {
    canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    ctx = canvas.getContext('2d') as CanvasRenderingContext2D
  }

  if (!ctx) return []

  // 3. Determine font size
  const isArabic = /[؀-ۿ]/.test(text)
  let fontSize = Math.min((viewportWidth / text.length) * 1.5, 140)
  fontSize = Math.max(fontSize, 40)

  // Reduce font size until text fits
  ctx.font = `bold ${fontSize}px ${fontFamily}`
  while (ctx.measureText(text).width > viewportWidth * 0.85 && fontSize > 40) {
    fontSize -= 2
    ctx.font = `bold ${fontSize}px ${fontFamily}`
  }

  // 4. Set RTL for Arabic
  if (isArabic) {
    ctx.direction = 'rtl'
  }

  // 5. Draw white text centered
  ctx.clearRect(0, 0, width, height)
  ctx.fillStyle = '#ffffff'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.font = `bold ${fontSize}px ${fontFamily}`
  ctx.fillText(text, width / 2, height / 2)

  // 6. Get pixel data
  let imageData: ImageData
  if (canvas instanceof OffscreenCanvas) {
    imageData = ctx.getImageData(0, 0, width, height)
  } else {
    imageData = (ctx as CanvasRenderingContext2D).getImageData(0, 0, width, height)
  }

  const data = imageData.data
  const aspectRatio = width / height

  // 7. Collect lit pixels (sample every 3rd pixel for performance)
  const positions: Array<{ x: number; y: number }> = []
  for (let py = 0; py < height; py += 3) {
    for (let px = 0; px < width; px += 3) {
      const idx = (py * width + px) * 4
      const alpha = data[idx + 3]
      if (alpha !== undefined && alpha > 128) {
        // Convert to Three.js world coords matching the camera FOV at cameraZ
        const halfH = cameraZ * Math.tan(Math.PI / 6)
        const halfW = halfH * aspectRatio
        const x = (px / width - 0.5) * 2 * halfW
        const y = -(py / height - 0.5) * 2 * halfH
        positions.push({ x, y })
      }
    }
  }

  // 8. Shuffle (Fisher-Yates)
  for (let i = positions.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    const tmp = positions[i]!
    positions[i] = positions[j]!
    positions[j] = tmp
  }

  return positions.slice(0, maxStars ?? 2000)
}
