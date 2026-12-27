import { createFileRoute } from '@tanstack/react-router'
import hero from '../hero.en.json'

export const Route = createFileRoute('/')({ component: LandingPage })

function LandingPage() {
  return (
    <main className="grid min-h-dvh place-content-center bg-teal-950 px-6 py-16 text-amber-50">
      <div className="max-w-3xl">
        <div aria-hidden="true" className="mb-8 h-12 w-24 rounded-t-full bg-orange-300" />
        <h1 className="text-6xl font-medium tracking-tight sm:text-8xl">{hero.heading}</h1>
        <p className="mt-6 max-w-lg text-xl leading-relaxed text-teal-100">{hero.description}</p>
      </div>
    </main>
  )
}
