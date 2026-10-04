import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'

export default defineConfig(({ mode }) => ({
  publicDir: false,
  build: {
    outDir: mode === 'production' ? 'dist-production' : 'dist',
    sourcemap: false,
    emptyOutDir: false,
    rollupOptions: {
      input: fileURLToPath(new URL('src/content/contentScript.ts', import.meta.url)),
      output: { format: 'iife', entryFileNames: 'contentScript.js', inlineDynamicImports: true },
    },
  },
}))
