// Evaluated only by edit-render.mjs inside the disposable starter container.
import { readFileSync, writeFileSync } from 'node:fs'
import { setTimeout as wait } from 'node:timers/promises'
const get = async (path) => {
  const r = await fetch('http://127.0.0.1:5173' + path)
  if (!r.ok) throw Error('HTTP ' + r.status)
  return r.text()
}
const result = []
for (const path of ['/', '/details']) {
  const start = performance.now()
  // Polling can observe JSON and JSX invalidations on different ticks.
  const heading = process.argv[1]
  const layout = heading === 'asset-heavy' ? 'gap-8' : heading === 'branded' ? 'gap-12' : 'gap-10'
  const matches = (html) => html?.includes(heading) && (path !== '/' || html.includes(layout))
  let html
  do {
    try {
      html = await get(path)
    } catch (e) {
      if (performance.now() - start > 15000) throw e
      await wait(100)
    }
    if (performance.now() - start > 15000) throw Error('stale')
    if (html && !matches(html)) await wait(50)
  } while (!matches(html))
  const firstMatchingResponseMs = performance.now() - start
  const warm = []
  for (let i = 0; i < 3; i++) {
    const t = performance.now()
    html = await get(path)
    warm.push(performance.now() - t)
  }
  const file = '/tmp/' + (path === '/' ? 'index' : 'details') + '.html'
  const t = performance.now()
  writeFileSync(file, html)
  const write = performance.now() - t
  const reads = []
  for (let i = 0; i < 3; i++) {
    const t = performance.now()
    const cached = readFileSync(file, 'utf8')
    reads.push(performance.now() - t)
    if (cached !== html) throw Error('snapshot mismatch')
  }
  result.push({ path, firstMatchingResponseMs, warm, write, reads, html })
}
const css = await get('/src/styles.css?direct')
const metric = (f) => readFileSync('/sys/fs/cgroup/' + f, 'utf8').split('\n')[0]
console.log(
  JSON.stringify({ result, css, current: metric('memory.current'), cpu: metric('cpu.stat') }),
)
