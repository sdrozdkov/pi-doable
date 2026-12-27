import { useEffect, useState } from 'react'
import { defineFacet, type Static, Translations } from '@earendil-works/pi-roam/v1'
import {
  AddIcon,
  ErrorLine,
  thingPage,
  type ThingViewProps,
  useAction,
  useMessages,
} from '@earendil-works/pi-roam/v1/web'
import { messages, Preview, PreviewView, type Ticket } from './contract.ts'

export default defineFacet((_, self) => {
  thingPage(self, Preview, {
    title: messages.message('title'),
    icon: AddIcon,
    views: [
      {
        id: PreviewView,
        title: messages.message('preview'),
        area: 'main',
        component: Screen,
        read: [],
      },
    ],
  })
  self.contribute(Translations, messages.translations)
})

function Screen({ held }: ThingViewProps<typeof Preview, []>) {
  const permission = held.can.preview
  const action = useAction(held)
  const { t } = useMessages(messages)
  const [ticket, setTicket] = useState<Static<typeof Ticket>>()
  useEffect(() => {
    if (!ticket) return
    const timeout = setTimeout(() => setTicket(undefined), 25_000)
    return () => clearTimeout(timeout)
  }, [ticket])
  if (!permission) return null
  // Keep the new tab a direct user gesture, including on mobile Safari.
  if (ticket)
    return (
      <form
        method="post"
        action={`${ticket.origin}/_preview/open`}
        target="_blank"
        rel="noopener"
        onSubmit={() => setTimeout(() => setTicket(undefined), 0)}
      >
        <input type="hidden" name="code" value={ticket.code} />
        <button type="submit">{t('open')}</button>
      </form>
    )
  return (
    <>
      <button
        type="button"
        disabled={action.pending}
        onClick={async () => {
          const result = await action.run((ctx) => permission.launch(ctx))
          if (result.kind === 'done') setTicket(result.value)
        }}
      >
        {t('prepare')}
      </button>
      <ErrorLine text={action.error} />
    </>
  )
}
