import './preview-recovery'
import { createRouter } from '@tanstack/react-router'
import { routeTree } from '../.tanstack/routeTree.gen'

export function getRouter() {
  return createRouter({ routeTree, scrollRestoration: import.meta.env.DEV })
}

declare module '@tanstack/react-router' {
  interface Register {
    router: ReturnType<typeof getRouter>
  }
}
