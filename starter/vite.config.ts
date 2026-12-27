import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import tailwindcss from '@tailwindcss/vite'
import { tanstackStart } from '@tanstack/react-start/plugin/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

export default defineConfig({
  plugins: [
    {
      name: 'preview-copy',
      apply: 'serve',
      enforce: 'pre',
      async load(id) {
        if (id !== resolve('src/hero.en.json')) return
        // Docker can briefly lose the bind-mounted file during an
        // atomic draft save. Keep Vite's JSON transform, but retry that read.
        for (let attempt = 0; ; attempt++) {
          try {
            return await readFile(id, 'utf8')
          } catch (error) {
            if ((error as NodeJS.ErrnoException).code !== 'ENOENT' || attempt >= 30) throw error
            await delay(100)
          }
        }
      },
    },
    tailwindcss(),
    tanstackStart({ router: { generatedRouteTree: '../.tanstack/routeTree.gen.ts' } }),
    react(),
  ],
  server: {
    port: 5173,
    strictPort: true,
    allowedHosts: ['site'],
    watch: { usePolling: true, interval: 250 },
    headers: { 'X-Robots-Tag': 'noindex, nofollow' },
  },
})
