import { useEffect, useRef, useState } from 'react'
import type { Static } from '@earendil-works/pi-roam/v1'
import { type ThingViewProps, useAction } from '@earendil-works/pi-roam/v1/web'
import type { Catalog, Card, DiscoveryRoute } from './contract.ts'
import styles from './catalog.module.css'

type Props = Pick<ThingViewProps<typeof Catalog>, 'held'> & { site: Static<typeof Card>; list: boolean; prefix: string }
type Details = { changed?: string; routes: readonly Static<typeof DiscoveryRoute>[]; image?: string; icon?: string }

function describeRoute({ target, state, configuration }: Static<typeof DiscoveryRoute>) {
  const label = target === 'staging' ? 'Staging' : 'Production'
  const status = {
    observed: 'routed',
    absent: 'no route',
    unknown: 'route unknown',
    unsupported: 'status unavailable',
  }[state]
  return `${label}: ${status}${configuration === 'enabled' ? '' : ` (${configuration})`}`
}

// Keep slow captures off the catalog's action and loading/error path. A refresh
// replaces the card, so never paint a late answer over a newer Shared revision.
export function WebsiteSummary({ held, site, list, prefix }: Props) {
  const target = useRef<HTMLSpanElement>(null)
  const [visible, setVisible] = useState(false)
  useEffect(() => {
    const observer = new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting)) {
        setVisible(true)
        observer.disconnect()
      }
    })
    observer.observe(target.current!)
    return () => observer.disconnect()
  }, [])
  const read = held.can.launchSite
  const action = useAction(held)
  const [result, setResult] = useState<Details & { site: Props['site'] }>()
  useEffect(() => {
    if (!read || !visible) return
    let active = true
    const id = site.id
    void action.overlap(ctx => read.discovery({ id }, ctx)).then(async details => {
      if (!active || details.kind !== 'done') return
      setResult({ site, ...details.value })
      const revision = details.value.revision
      const shot = await action.overlap(ctx => read.thumbnail({ id, revision }, ctx))
      if (active && shot.kind === 'done') setResult({ site, ...details.value, ...shot.value })
    })
    return () => { active = false }
  }, [site, !!read, visible])
  const details = read && result?.site === site ? result : undefined
  const image = list ? details?.icon : details?.image
  return <>
    <span ref={target} className={list ? styles.icon : styles.shot}>
      {image ? <img alt="" src={`data:image/png;base64,${image}`} /> : list ? site.name.slice(0, 1) : 'No screenshot'}
    </span>
    <strong>{site.name}</strong>
    <span id={`${prefix}-brand`}>{site.brand} · {site.id}</span>
    {details && <span id={`${prefix}-status`}>
      {details.changed && <time dateTime={details.changed}>Shared {new Date(details.changed).toLocaleDateString()} · </time>}
      {details.routes.map(describeRoute).join(' · ')}
    </span>}
  </>
}
