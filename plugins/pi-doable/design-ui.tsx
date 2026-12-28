import { useState } from 'react'
import { type Static } from '@earendil-works/pi-roam/v1'
import { ErrorLine, type ThingViewProps, useAction } from '@earendil-works/pi-roam/v1/web'
import type { Catalog, Design, Brief, Card } from './contract.ts'
import styles from './catalog.module.css'

type Library = {
  held: ThingViewProps<typeof Catalog, []>['held']
  designs: Static<typeof Design>[]
}
// Opaque archive only. Do not parse, render or execute an export in Pi.
async function adaptation(files: File[]) {
  if (
    files.length > 32 ||
    new Set(files.map((file) => file.name)).size !== files.length ||
    files.reduce((size, file) => size + file.size, 0) > 120000
  )
    throw Error('Check file selection')
  const originals = Object.fromEntries(
    await Promise.all(
      files.map(
        (file) =>
          new Promise<[string, string]>((resolve, reject) => {
            const reader = new FileReader()
            reader.onerror = () => reject(reader.error)
            reader.onload = () => resolve([file.name, String(reader.result)])
            reader.readAsDataURL(file)
          }),
      ),
    ),
  )
  return JSON.stringify(
    {
      pin: '',
      brand: '',
      tokens: { paper: '#ffffff', ink: '#222222', accent: '#2650c0', font: 'system-ui' },
      components: { button: 'soft' },
      assets: { mark: 'M0 0H24V24H0Z' },
      guidance: '',
      originals,
    },
    null,
    2,
  )
}

export function DesignManager({
  held,
  designs,
  added,
}: Library & { added: (design: Static<typeof Design>) => void }) {
  const action = useAction(held)
  const manage = held.can.manageDesigns
  const [source, setSource] = useState('')
  const [note, setNote] = useState('')
  const [reading, setReading] = useState(false)
  if (!manage) return null
  return (
    <details className={styles.design}>
      <summary>Design systems</summary>
      <p>
        Publish a reviewed adaptation. Existing websites stay pinned until someone changes their
        version.
      </p>
      {designs.map((d) => (
        <div key={d.pin} className={styles.row}>
          <div>
            <strong>{d.brand}</strong>
            <br />
            {d.pin}
          </div>
          <div>
            {[d.paper, d.ink, d.accent].map((color, i) => (
              <span
                className={styles.swatch}
                key={i}
                title={color}
                style={{ backgroundColor: color }}
              />
            ))}
          </div>
          <button
            disabled={action.pending || reading || !!source}
            onClick={async () => {
              const result = await action.run((ctx) => manage.designSource({ pin: d.pin }, ctx))
              if (result.kind === 'done') {
                setSource(result.value)
                setNote(`Loaded ${d.pin}. Change the version to publish again.`)
              }
            }}
          >
            View source
          </button>
        </div>
      ))}
      <details>
        <summary>How to adapt an export</summary>
        <p>
          Choose original files for a blank mapping, or paste your own JSON. Set pin (slug@1.0.0),
          brand and visual guidance (480 characters max). Map six-digit hex colors, font (serif,
          system-ui or monospace), button (square, soft or pill) and a closed SVG mark path in a 24
          × 24 box. Review all defaults. This is a manual mapping, not a vendor parser.
        </p>
      </details>
      <label>
        Original files · up to 32 unique names, 120 KB total
        <input
          type="file"
          multiple
          disabled={action.pending || reading || !!source}
          onChange={async (e) => {
            const files = Array.from(e.currentTarget.files ?? [])
            e.currentTarget.value = ''
            if (!files.length) return
            setReading(true)
            try {
              setSource(await adaptation(files))
              setNote(`${files.length} files attached. Review the adaptation before publishing.`)
            } catch {
              setNote('Cannot attach files. Check size, count and duplicate names.')
            } finally {
              setReading(false)
            }
          }}
        />
      </label>
      <label>
        Adaptation JSON
        <textarea
          disabled={reading || action.pending}
          value={source}
          onChange={(e) => {
            setSource(e.target.value)
            setNote('')
          }}
          maxLength={180000}
          placeholder="Paste reviewed JSON with original artifacts here"
        />
      </label>
      <p>
        Never include secrets. Source is archived permanently. Only validated styles and the mark
        are applied, never imported code.
      </p>
      <div className={styles.row}>
        <button
          className={styles.primary}
          disabled={action.pending || !source.trim()}
          onClick={async () => {
            const result = await action.run((ctx) => manage.publishDesign({ source }, ctx))
            if (result.kind === 'done') {
              added(result.value)
              setSource('')
              setNote(`Published ${result.value.pin}`)
            }
          }}
        >
          Publish version
        </button>
        {source && (
          <button
            disabled={action.pending}
            onClick={() => {
              setSource('')
              setNote('')
            }}
          >
            Clear
          </button>
        )}
      </div>
      <p role="status">{note}</p>
      <ErrorLine text={action.error} />
    </details>
  )
}

export function DesignPicker({
  designs,
  proposal,
  initialPin,
}: Pick<Library, 'designs'> & { proposal?: Static<typeof Brief>; initialPin: string }) {
  const [pin, change] = useState(initialPin)
  const chosen = designs.find((d) => d.pin === pin)
  return (
    <>
      <label>
        Design system version
        <select name="designSystem" value={pin} onChange={(e) => change(e.target.value)}>
          <option value="starter@1.0.0">Starter · 1.0.0</option>
          {designs.map((d) => (
            <option key={d.pin} value={d.pin}>
              {d.brand} · {d.pin}
            </option>
          ))}
          {!chosen && pin !== 'starter@1.0.0' && <option value={pin}>Unavailable · {pin}</option>}
        </select>
      </label>
      {chosen && <p>Brand: {chosen.brand}</p>}
      <div hidden={!!chosen}>
        <label>
          Brand
          <input name="brand" disabled={!!chosen} defaultValue={proposal?.brand} placeholder="Website name" />
        </label>
      </div>
    </>
  )
}

export function Adoption({
  held,
  website,
  designs,
  updated,
}: Library & { website: Static<typeof Card>; updated: (card: Static<typeof Card>) => void }) {
  const action = useAction(held)
  const create = held.can.createSite
  const options = designs.filter(
    (d) =>
      d.brand === website.brand &&
      d.pin !== website.designSystem &&
      d.pin.split('@')[0] === website.designSystem.split('@')[0],
  )
  if (!create || !options.length) return null
  return (
    <details className={styles.design}>
      <summary>Change version</summary>
      <form
        onSubmit={async (e) => {
          e.preventDefault()
          const to = String(new FormData(e.currentTarget).get('pin'))
          const result = await action.run((ctx) =>
            create.adoptDesign({ id: website.id, from: website.designSystem, to }, ctx),
          )
          if (result.kind === 'done') updated(result.value)
        }}
      >
        <label>
          Replace styles on {website.name}
          <select name="pin">
            {options.map((d) => (
              <option key={d.pin}>{d.pin}</option>
            ))}
          </select>
        </label>
        <p>Updates the shared revision immediately, not existing drafts or deployments.</p>
        <button disabled={action.pending}>Apply to shared website</button>
      </form>
      <ErrorLine text={action.error} />
    </details>
  )
}
