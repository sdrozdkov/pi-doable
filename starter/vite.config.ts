import tailwindcss from '@tailwindcss/vite'
import { tanstackStart } from '@tanstack/react-start/plugin/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

export default defineConfig({
  plugins: [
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
