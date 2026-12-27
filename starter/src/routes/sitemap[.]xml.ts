import { createFileRoute } from '@tanstack/react-router'
// No public URLs until the deployment operator sets the canonical origin.
export const Route = createFileRoute('/sitemap.xml')({
  server: {
    handlers: {
      GET: () => {
        const base = import.meta.env.VITE_CANONICAL_ORIGIN
        const urls =
          base && /^https:\/\/[a-z0-9.-]+$/.test(base)
            ? ['/', '/details'].map((path) => `<url><loc>${base}${path}</loc></url>`).join('')
            : ''
        return new Response(
          `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls}</urlset>`,
          { headers: { 'Content-Type': 'application/xml' } },
        )
      },
    },
  },
})
