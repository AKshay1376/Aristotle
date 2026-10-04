import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'

export default defineConfig({
  publicDir: false,
  ssr: { noExternal: true },
  build: {
    target: 'node22',
    sourcemap: false,
    outDir: 'server-dist',
    emptyOutDir: true,
    ssr: fileURLToPath(new URL('server/index.ts', import.meta.url)),
    rollupOptions: {
      output: { entryFileNames: 'index.js' },
    },
  },
})
