/// <reference types="vitest/config" />
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

export default defineConfig({
  plugins: [react()],
  assetsInclude: ['**/*.glsl'],
  base: './',
  build: {
    target: ['chrome90', 'safari15', 'firefox90'],
  },
  test: {
    environment: 'jsdom',
    globals: true,
  },
})
