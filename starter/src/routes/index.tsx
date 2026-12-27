import { PreviewTests } from '../integrations'
import { createFileRoute, Link } from '@tanstack/react-router'
import hero from '../hero.en.json'

export const Route = createFileRoute('/')({ component: LandingPage })

function LandingPage() {
  return (
    <>
      <Hero />
      {import.meta.env.DEV && <PreviewTests />}
    </>
  )
}

function Hero() {
  return (
    <main className="brand-surface grid min-h-dvh items-center gap-10 bg-[#102e28] px-[8vw] py-12 text-[#fffbea] lg:grid-cols-[1.1fr_1fr]">
      <div className="min-w-0 [overflow-wrap:anywhere]">
        <div className="mb-10 flex items-center gap-3 font-medium">
          <span aria-hidden="true" className="brand-mark inline-block size-5 rounded-t-full bg-[#ffaf66]" />
          {hero.brand}
        </div>
        <h1 className="text-[clamp(3.25rem,7.5vw,7.5rem)] leading-none font-medium tracking-[-0.065em]">
          {hero.heading}
        </h1>
        <p className="brand-copy mt-6 max-w-lg text-xl leading-relaxed text-[#d2e4db]">{hero.description}</p>
        <Link
          to="/details"
          className="brand-action mt-9 inline-flex items-center gap-6 rounded-full bg-[#ffbf7c] px-6 py-4 font-semibold text-[#102e28] hover:bg-white"
        >
          {hero.cta}
          <span aria-hidden="true">→</span>
        </Link>
      </div>
      <svg className="mx-auto w-full max-w-md" viewBox="0 0 400 425" aria-hidden="true">
        <defs>
          <clipPath id="arch">
            <path d="M0 425V200a200 200 0 0 1 400 0v225Z" />
          </clipPath>
        </defs>
        <g clipPath="url(#arch)">
          <path fill="#f7e6bf" d="M0 0h400v425H0z" />
          <circle fill="#fc8c4b" cx="242" cy="155" r="78" />
          <path fill="#dd9b62" d="M0 244 105 141 213 256 342 156 400 242V425H0Z" />
          <path fill="#57877b" d="M0 202Q96 204 208 277T400 258V425H0Z" />
          <path fill="#214c43" d="M0 408Q165 240 400 231V425H0Z" />
          <path fill="#a9c4a5" d="M65 425Q74 352 210 309T266 254Q392 273 253 326T206 425Z" />
        </g>
      </svg>
    </main>
  )
}
