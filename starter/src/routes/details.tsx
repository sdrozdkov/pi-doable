import { createFileRoute, Link } from '@tanstack/react-router'
import details from '../details.en.json'
import hero from '../hero.en.json'

export const Route = createFileRoute('/details')({
  head: () => ({
    meta: [
      { title: `${details.heading} · ${hero.heading}` },
      { name: 'description', content: hero.audience },
    ],
  }),
  component: () => (
    <main className="brand-surface grid min-h-dvh place-content-center bg-[#f7e6bf] p-8 text-[#102e28] [overflow-wrap:anywhere]">
      <h1 className="text-5xl tracking-tight">{details.heading}</h1>
      <p className="my-8 max-w-xl text-2xl">{hero.audience}</p>
      <Link to="/" className="py-4 underline">
        {details.back}
      </Link>
    </main>
  ),
})
