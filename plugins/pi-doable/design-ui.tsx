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
async function archive(files: File[]) {
  if (
    files.length > 32 || files.some(file => !file.size) ||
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
  return originals
}

const defaults = {
  pin: '', brand: '',
  tokens: { paper: '#ffffff', ink: '#222222', accent: '#2650c0', font: 'system-ui' },
  components: { button: 'soft' }, assets: { mark: 'M0 0H24V24H0Z' }, guidance: '',
}

function Mapping({ value, change }: { value: typeof defaults; change: (next: typeof defaults) => void }) {
  return <>
    <div className={styles.workbench}>
      <label>Version pin<input placeholder="studio@1.0.0" value={value.pin}
        onChange={e => change({ ...value, pin: e.target.value })} /></label>
      <label>Brand<input value={value.brand} onChange={e => change({ ...value, brand: e.target.value })} /></label>
    </div>
    <div className={styles.row}>
      {(['paper', 'ink', 'accent'] as const).map(key => <label key={key}>{key}
        <input type="color" value={value.tokens[key]} onChange={e => change({ ...value,
          tokens: { ...value.tokens, [key]: e.target.value } })} />{value.tokens[key]}</label>)}
      <label>Font<select value={value.tokens.font} onChange={e => change({ ...value,
        tokens: { ...value.tokens, font: e.target.value } })}>
        {['system-ui', 'serif', 'monospace'].map(name => <option key={name}>{name}</option>)}
      </select></label>
      <label>Button<select value={value.components.button}
        onChange={e => change({ ...value, components: { button: e.target.value } })}>
        {['soft', 'pill', 'square'].map(name => <option key={name}>{name}</option>)}
      </select></label>
    </div>
    <label>Mark · closed path in a 24 × 24 box (M L H V C Q Z)
      <input value={value.assets.mark} onChange={e => change({ ...value, assets: { mark: e.target.value } })} />
    </label>
    <label>Visual guidance · up to 480 characters
      <textarea value={value.guidance} maxLength={480} onChange={e => change({ ...value, guidance: e.target.value })} />
    </label>
  </>
}

export function DesignManager({ held, designs, added, returnToSession }: Library & {
  added: (design: Static<typeof Design>) => void
  returnToSession?: (pin: string) => void
}) {
  const action = useAction(held)
  const manage = held.can.manageDesigns
  const [originals, attach] = useState<Record<string, string>>()
  const [mapping, map] = useState(defaults)
  const [advanced, edit] = useState<string>()
  const [source, view] = useState('')
  const [note, setNote] = useState('')
  const [reading, setReading] = useState(false)
  const [reviewedRights, review] = useState(false)
  const busy = reading || action.pending
  function clear() {
    attach(undefined); map(defaults); edit(undefined); review(false); view(''); setNote('')
  }
  return <section className={styles.design}>
    <p>Copy the exact pin and ask for it in your creation session. Publishing a version changes no website, draft or release.</p>
    {!designs.length && <p>No published versions yet.</p>}
    {designs.map(d => <div key={d.pin} className={styles.row}>
      <div><strong>{d.brand}</strong><br />{d.pin}</div>
      <div>{[d.paper, d.ink, d.accent].map((color, i) =>
        <span className={styles.swatch} key={i} title={color} style={{ backgroundColor: color }} />)}</div>
      <button onClick={async () => {
        try {
          await navigator.clipboard.writeText(d.pin)
          setNote(`Copied ${d.pin}. Ask for this pin in your session.`)
        } catch { setNote(`Select and copy this pin: ${d.pin}`) }
      }}>Copy pin</button>
      {returnToSession && <button onClick={() => returnToSession(d.pin)}>Return to session</button>}
      {manage && <button disabled={busy || !!originals} onClick={async () => {
        const result = await action.run(ctx => manage.designSource({ pin: d.pin }, ctx))
        if (result.kind === 'done') view(result.value)
      }}>View source</button>}
    </div>)}
    <p role="status">{note}</p>
    {manage && source && <><label>Archived source<textarea readOnly value={source} /></label>
      <button onClick={clear}>Clear</button></>}
    {manage && !source && <>
      <h2>Review a new version</h2>
      <p>Choose local originals again here. Chat attachments aren’t transferred. Review files locally before permanent archiving. Keep secrets and private material out. Only mapped styles, font and mark are used; no automatic extraction.</p>
      <label>Original files · up to 32 unique names, 120 KB total
        <input type="file" multiple disabled={busy || !!originals} onChange={async e => {
          const files = Array.from(e.currentTarget.files ?? [])
          e.currentTarget.value = ''
          if (!files.length) return
          setReading(true)
          try {
            attach(await archive(files))
            setNote(`${files.length} files attached. Review the adaptation before publishing.`)
          } catch { setNote('Cannot attach files. Check size, count, empty files and duplicate names.') }
          finally { setReading(false) }
        }} />
      </label>
      {originals && <fieldset disabled={busy} style={{ border: 0, minWidth: 0, padding: 0 }}>
        <legend>{Object.keys(originals).join(' · ')}</legend>
        <p>Map the files manually. Replace sample values, check contrast and use a new pin for each version.</p>
        {advanced === undefined ? <>
          <Mapping value={mapping} change={value => { map(value); review(false) }} />
          <button onClick={() => { edit(JSON.stringify(mapping, null, 2)); review(false) }}>Edit JSON</button>
        </> : <label>Adaptation JSON · exclude originals; selected files are added automatically
          <textarea value={advanced} maxLength={180000} onChange={e => { edit(e.target.value); review(false) }} />
        </label>}
        <label><input type="checkbox" style={{ display: 'inline', width: 'auto', minHeight: 0 }}
          checked={reviewedRights} onChange={e => review(e.target.checked)} />{' '}
          I reviewed the mapping and have rights to archive and distribute these files</label>
        <div className={styles.row}>
          <button className={styles.primary} disabled={!reviewedRights} onClick={async () => {
            let source: string
            try {
              const fields = advanced === undefined ? mapping : JSON.parse(advanced)
              if ('originals' in fields) throw Error('Reserved field')
              source = JSON.stringify({ ...fields, originals })
            } catch { return setNote('Check the JSON mapping. Leave originals out.') }
            if (source.length > 180000) return setNote('Reduce the mapping and files to 180,000 characters combined.')
            const result = await action.run(ctx => manage.publishDesign({ source, reviewedRights }, ctx))
            if (result.kind === 'done') {
              added(result.value); clear(); setNote(`Published ${result.value.pin}`)
            }
          }}>Publish version</button>
          <button onClick={clear}>Clear</button>
        </div>
      </fieldset>}
    </>}
    {!manage && <p>Ask a project Editor, Admin or Owner to review and publish new versions.</p>}
    <ErrorLine text={action.error} />
  </section>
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
