// Public webhook names and v1 connection identifiers, shared with the catalog UI.
export const eventName = /^[a-z][a-z0-9-]{0,31}$/
const prefix = 'hook-'
export const hookConnection = (event: string) => prefix + event
export function hookEvent(connection: string) {
  if (!connection.startsWith(prefix)) return
  const event = connection.slice(prefix.length)
  return eventName.test(event) ? event : undefined
}
