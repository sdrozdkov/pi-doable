import {
  BACKGROUND_CONTEXT,
  callerKeyOf,
  defineFacet,
  forbidden,
  method,
  obj,
  PersonId,
  PI_WORKSPACE,
  ThingId,
  WorkspaceId,
} from '@earendil-works/pi-roam/v1'
import { Things, thingServer } from '@earendil-works/pi-roam/v1/server'
import { messages, Preview, Ticket } from './contract.ts'
import { startPreview } from './gateway.ts'
import { sites } from './plugin.ts'

// Server-only singleton: the listener and its permission reader must outlive a page hold.
const Gateway = sites.local('gateway', {
  version: 1,
  params: {},
  members: {
    issue: method(obj({ person: PersonId, workspace: WorkspaceId, thing: ThingId }), Ticket),
  },
})

function denied() {
  return forbidden('Preview unavailable', { message: messages.message('denied') })
}

export default defineFacet((host) => {
  host.serve(Gateway, (_, self) => {
    const things = self.get(Things, {})
    const listener = self.open(
      async () => {
        const {
          PI_DOABLE_ORIGIN: origin,
          PI_DOABLE_PI_ORIGIN: piOrigin,
          PI_DOABLE_PROJECT: project,
          PI_DOABLE_UPSTREAM: upstream,
          PI_DOABLE_RELAY_KEY: relayKey,
          PI_DOABLE_PORT,
        } = process.env
        const port = Number(PI_DOABLE_PORT)
        if (
          !relayKey ||
          !origin ||
          !piOrigin ||
          !project ||
          project === PI_WORKSPACE ||
          !upstream ||
          !Number.isInteger(port) ||
          port < 1 ||
          port > 65535
        )
          return
        try {
          const config = { origin, piOrigin, upstream, port, relayKey }
          const service = startPreview(config)
          await service.ready
          return { service, project, origin }
        } catch {
          return
        }
      },
      (runtime) => runtime?.service.close(),
    )
    return {
      issue: async ({ person, workspace, thing }) => {
        const runtime = listener.value
        if (!runtime) throw denied()
        const { project, origin, service } = runtime
        const callerKey = callerKeyOf({ kind: 'person', person })
        const canRead = async () => {
          const held = await things.answerOf({ workspace, thing, callerKey }, BACKGROUND_CONTEXT)
          if (!held?.ticks.includes('preview') || held.kind !== Preview.name) return false
          // A grant on a child session or the thing alone isn't project membership.
          const place = await things.answerOf(
            { workspace, thing: workspace, callerKey },
            BACKGROUND_CONTEXT,
          )
          const projectWorkspace =
            workspace === project ? workspace : place?.above?.find((id) => id === project)
          if (!projectWorkspace) return false
          const member = await things.answerOf(
            { workspace: projectWorkspace, thing: projectWorkspace, callerKey },
            BACKGROUND_CONTEXT,
          )
          const local = await things.answerOf(
            { workspace: projectWorkspace, thing, callerKey },
            BACKGROUND_CONTEXT,
          )
          return (
            member?.ticks.includes('present') === true &&
            local?.depth === 0 &&
            local.ticks.includes('preview')
          )
        }
        if (!(await canRead())) throw denied()
        return { origin, code: service.issue(canRead) }
      },
    }
  })
  thingServer(host, Preview, {
    implement: ({ self, caller, workspace, thing }) => {
      const gateway = self.get(Gateway, {})
      return {
        launch: async (ctx) => {
          if (caller.kind !== 'person') throw denied()
          return gateway.issue({ person: caller.person, workspace, thing }, ctx)
        },
      }
    },
  })
})
