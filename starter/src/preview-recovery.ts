import copy from './preview.en.json'

// A route may be deleted while the development server is streaming it.
// Preview forbids SharedWorkers, so Vite's normal restart poll may never run.
// Never resubmit a form or retry an application or integration request.
if (import.meta.env.DEV && !import.meta.env.SSR && import.meta.env.VITE_SESSION_PREVIEW === '1' && import.meta.hot) {
  const key = 'session-preview-reload'
  let reconnecting = false
  import.meta.hot.on('vite:ws:disconnect', async () => {
    if (reconnecting) return
    reconnecting = true
    const notice = document.createElement('p')
    notice.setAttribute('role', 'status')
    notice.textContent = copy.reconnecting
    document.body.prepend(notice)
    for (let attempt = 0; attempt < 8; attempt++) {
      await new Promise(resolve => setTimeout(resolve, 750))
      try {
        const ready = await fetch('/@vite/client', {
          method: 'HEAD', mode: 'same-origin', cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(1000),
        })
        if (ready.status === 401 || ready.status === 403) break
        if (!ready.ok) continue
        if (document.querySelector('details[open], input, textarea, select, [contenteditable]') ||
            Date.now() - Number(sessionStorage.getItem(key)) < 30000) {
          notice.textContent = copy.reload
          return
        }
        sessionStorage.setItem(key, String(Date.now()))
        location.reload()
        return
      } catch {
        // The renderer can be briefly unavailable. Never loosen the time limit.
      }
    }
    notice.textContent = copy.disconnected
  })
}
