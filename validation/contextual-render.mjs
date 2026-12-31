// From plugins/pi-doable, with validation dependencies and Chromium installed:
// node --import @earendil-works/pi-roam/v1/testing/register ../../validation/contextual-render.mjs
// A fixed synthetic TanStack response. No development server, site code,
// live chat, Preview credentials, or write operations in this test.
import assert from 'node:assert/strict'
import { realpathSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import { snapshot } from '../plugins/pi-doable/edit.ts'
import { checkSelection, checkTouch } from './contextual-interactions.mjs'

const dir = fileURLToPath(new URL('../plugins/pi-doable/', import.meta.url))
const host = createRequire(realpathSync(dir+'node_modules/@earendil-works/pi-roam/package.json'))
const { build } = host('esbuild')
const html = `<body><!--$--><header><a href="/">Home</a></header><main><h1>Ridge</h1><p>Climbing studio</p>
<svg width="180" height="55" viewBox="0 0 180 55"><defs><linearGradient id="lav"><stop stop-color="#a887fa"></stop>
<stop offset="1" stop-color="#ece3ff"></stop></linearGradient></defs><rect width="178" height="53" fill="url(#lav)"></rect></svg>
</main><section>Open daily</section></body>`
const css = `*{box-sizing:border-box}body{margin:0;background:#080809;color:white;font:18px system-ui}
a{color:inherit;text-decoration:none}header,section{padding:28px;height:225px;border-bottom:1px solid #444}
main{text-align:center;padding:20px}h1{font-size:clamp(40px,7vw,90px);background:linear-gradient(90deg,#fff,#a887fa);background-clip:text;color:transparent}
section{height:400px}@media(max-width:600px){header{height:120px}}`
const input = { heading:'Ridge', description:'Climbing studio', cta:'Visit', pages:[], source:{css,copy:'{}'} }
const result = snapshot(input,'a'.repeat(40),[html],css,'',false)
// Bundle the actual native projection with the host's React. Stub only
// the action bridge, not the renderer, event handlers or scene schema.
const bundle = await build({
  stdin: { resolveDir:dir, loader:'tsx', contents:`
    import {createRoot} from 'react-dom/client'
    import {ContextualEdit} from './contextual-edit.tsx'
    const api = {commitEditText:async()=>({verification:window.evidence}), editScene:async()=>window.scene, openEditTarget:async({key})=>({label:key,original:'Ridge',receipt:'test'}) }
    createRoot(document.body).render(<ContextualEdit held={{can:{editDraft:api}}}
      identity={{pane:'p',widget:'w',version:1,checkpoint:'${'a'.repeat(40)}'}}
      location={{route:'/',width:'Fit',top:0}} lookup="ready" projected checking={false} refreshed={()=>{}}/>)` },
  bundle:true, jsx:'automatic', write:false, outfile:'edit.js',
  nodePaths:[dirname(dirname(host.resolve('react')))],
  plugins:[{name:'test-host',setup(b){
    b.onResolve({filter:/^@earendil-works\/pi-roam\/v1\/web$/},()=>({path:'web',namespace:'test'}))
    b.onResolve({filter:/^\.\/contract\.ts$/},()=>({path:dir+'edit-scene-contract.ts'}))
    b.onLoad({filter:/.*/,namespace:'test'},()=>({resolveDir:dir,contents:`
      export {createPortal} from 'react-dom'
      export const ErrorLine=({text})=>text||null
      const overlap=async fn=>({kind:'done',value:await fn({})})
      export const useAction=()=>({overlap,run:overlap})`}))
  }}],
})
const browser = await chromium.launch({executablePath:process.env.CHROME_BIN})
try {
  for (const width of [1100,390]) {
    const mobile = width === 390
    const page = await browser.newPage({viewport:{width,height:960},hasTouch:mobile,isMobile:mobile,offline:true})
    page.setDefaultTimeout(4000)
    const errors = []
    page.on('pageerror',error=>errors.push(error.message))
    page.on('request',request=>errors.push(request.url()))
    const meta = '<!doctype html><meta name="viewport" content="width=device-width">'
    const measure = async () => Promise.all(['header','a','h1','svg','section'].map(tag=>page.locator(tag).last().evaluate(el=>{
      const s = getComputedStyle(el)
      return [s.width,s.height,s.fontSize,s.textDecorationLine,s.backgroundClip,s.backgroundImage]
    })))
    await page.setContent(`${meta}<style>${css}</style>${html}`)
    const expected = await measure()
    await page.evaluate(()=>{window.pi={state:{get:async()=>({}),change:async()=>{}}}})
    await page.setContent(result.html.replace('<!doctype html>',meta))
    await page.locator('#site h1').waitFor()
    assert.deepEqual(await measure(),expected)
    // Start a fresh document without the Widget shell or its state bridge.
    await page.goto('about:blank')
    await page.setContent(`${meta}<style>body{margin:0;display:flex;flex-direction:column;height:100dvh;--semantic-color-focus-ring:blue}</style><body>`)
    await page.evaluate(scene=>{window.scene=scene},result.scene)
    for (const file of bundle.outputFiles) {
      if (file.path.endsWith('.css')) await page.addStyleTag({content:file.text})
      else await page.addScriptTag({content:file.text})
    }
    const text = page.locator('h1 [data-edit-field]'), first = page.locator('header')
    await text.waitFor()
    assert.deepEqual(await measure(),expected)
    if (mobile) await checkTouch(page,text,first)
    else await checkSelection(page,text,first,page.locator('section'))
    const image = await page.screenshot({type:'jpeg'})
    await page.evaluate(({width, data})=>{window.evidence={checkpoint:'a'.repeat(40),passed:true,issues:[],
      captures:[{route:'/',width,checks:['Scrolled'],images:[data]}]}}, {width,data:image.toString('base64')})
    await text.click()
    const editor = page.locator('textarea[data-inline-copy]')
    await editor.fill('Ridge test')
    await editor.press('Enter')
    await page.getByText('Browser checks passed · View screenshots').click()
    await page.locator('figure img').evaluate(el=>el.decode())
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth <= innerWidth),true)
    assert.deepEqual(errors,[])
    await page.close()
    console.log(`PASS SSR, Widget and native Edit at ${width}px`)
  }
} finally { await browser.close() }
