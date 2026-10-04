import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv } from 'vite'
import { resolveBackendConfig } from './src/config/backendConfig'

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), 'VITE_')
  const production = mode === 'production'
  const environment = production ? 'production' : 'development'
  resolveBackendConfig({ ...env, VITE_ATREUS_ENVIRONMENT: environment })
  if (production) {
    if (!env.VITE_SUPABASE_URL || !env.VITE_SUPABASE_ANON_KEY) throw new Error('Production requires public Supabase build configuration.')
    const url = new URL(env.VITE_SUPABASE_URL)
    if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash ||
      /(?:^|\.)(?:localhost|local|internal|lan)$/.test(url.hostname) || !url.hostname.includes('.') ||
      /^[\d.]+$/.test(url.hostname) || url.hostname.includes(':')) throw new Error('Invalid public Supabase URL.')
  }
  // Reject accidentally supplied private variables, including a service-role JWT under the public name.
  for (const name of Object.keys(env)) {
    if (/(?:SECRET|PASSWORD|SERVICE_ROLE|API_KEY|ACCESS_TOKEN|REFRESH_TOKEN)/.test(name)) throw new Error('Private variables must not use the VITE_ prefix.')
  }
  const publicKey = env.VITE_SUPABASE_ANON_KEY ?? ''
  if (publicKey.startsWith('sb_secret_')) throw new Error('A private Supabase key cannot be used in an extension build.')
  if (publicKey.split('.').length === 3) {
    let role: unknown
    try { role = JSON.parse(Buffer.from(publicKey.split('.')[1], 'base64url').toString()).role } catch { throw new Error('Invalid public Supabase key.') }
    if (role !== 'anon') throw new Error('The extension requires a public Supabase key.')
  }
  return {
  envPrefix: ['VITE_ATREUS_BACKEND_URL', 'VITE_ATREUS_ENVIRONMENT', 'VITE_SUPABASE_URL', 'VITE_SUPABASE_ANON_KEY'],
  define: { 'import.meta.env.VITE_ATREUS_ENVIRONMENT': JSON.stringify(environment) },
  plugins: [
    react(),
    tailwindcss(),
    {
      name: 'aristotle-manifest',
      generateBundle(_options, bundle) {
        // Expose only the floating document and its static dependency graph.
        // Background/content-script entries and configuration files stay private.
        const resources = new Set<string>(['floating.html'])
        const collect = (name: string) => {
          if (resources.has(name)) return
          resources.add(name)
          const chunk = bundle[name]
          if (chunk?.type === 'chunk') {
            for (const next of [...chunk.imports, ...chunk.dynamicImports, ...chunk.referencedFiles]) collect(next)
            const css = (chunk as typeof chunk & { viteMetadata?: { importedCss?: Set<string> } }).viteMetadata?.importedCss
            for (const name of css ?? []) resources.add(name)
          }
        }
        for (const chunk of Object.values(bundle))
          if (chunk.type === 'chunk' && chunk.facadeModuleId?.endsWith('/floating.html')) collect(chunk.fileName)
        this.emitFile({
          type: 'asset',
          fileName: 'manifest.json',
          source: JSON.stringify({ ...JSON.parse(readFileSync(fileURLToPath(new URL('extension/manifest.json', import.meta.url)), 'utf8')),
            version: JSON.parse(readFileSync('package.json', 'utf8')).version,
            web_accessible_resources: [{ resources: [...resources], matches: ['http://*/*', 'https://*/*'] }] }),
        })
        this.emitFile({
          type: 'asset',
          fileName: 'icon128.png',
          source: readFileSync(fileURLToPath(new URL('extension/icon128.png', import.meta.url))),
        })
      },
    },
  ],
  publicDir: false,
  base: './',
  build: {
    outDir: production ? 'dist-production' : 'dist',
    sourcemap: false,
    rollupOptions: {
      input: {
        panel: fileURLToPath(new URL('index.html', import.meta.url)),
        floating: fileURLToPath(new URL('floating.html', import.meta.url)),
        background: fileURLToPath(new URL('extension/background.ts', import.meta.url)),
      },
      output: {
        entryFileNames: (chunk) =>
          chunk.name === 'background'
            ? `${chunk.name}.js`
            : 'assets/[name]-[hash].js',
      },
    },
  },
  }
})
