import assert from 'node:assert/strict'
import { it } from 'node:test'
import { afterSave } from '../worker.ts'
import { Catalog } from '../contract.ts'
import { checkedReport, checkModels } from '../visual-check.ts'
import { sceneFixture } from './edit-scene-fixture.ts'

const paths = ['/', '/about']
const captures = paths.flatMap(route => [1440,390].map(width => ({route, width, images:['/9j/AA=='], checks:['Scroll']})))
const report = {passed:true, issues:[], captures}

it('requires evidence and checks for every route at both widths', () => {
  assert.equal(checkedReport(paths, report).passed, true)
  for (const data of [
    {...report, captures:captures.slice(1)},
    {...report, issues:['Console error']},
    {...report, captures:captures.map(c=>({...c, images:[]}))},
    {...report, captures:captures.map(c=>({...c, checks:[]}))},
  ]) assert.equal(checkedReport(paths, structuredClone(data)).passed, false)
  assert.throws(()=>checkedReport(paths, {...report, captures:[...captures,captures[0]]}))
  assert.throws(()=>checkedReport(paths, {...report, captures:[{...captures[0],images:['not a screenshot']}]}))
})

it('verifies only the current session checkpoint, using server-derived routes and no Preview link', async t => {
  let attempts = 0
  const { worker, workspace, catalog, call, info } = await sceneFixture(t, {io:{
    verify:async (tree, routes) => {
      attempts++
      assert.match(tree,/^[a-f0-9]{40}$/)
      assert.deepEqual(routes, paths)
      if (attempts === 1) throw Error('protected internal diagnostic')
      return report
    },
  }})
  const checkpoint = (await info()).checkpoint!
  const verify = (checkpoint:string) => call(worker, async ctx => (await ctx.get(Catalog.contract, {workspace,thing:catalog})).verifySession!({checkpoint},ctx))
  await assert.rejects(verify('0'.repeat(40)), {code:'forbidden'})
  assert.equal(attempts,0)
  const blocked = await verify(checkpoint)
  assert.equal(blocked.passed,false)
  assert.doesNotMatch(JSON.stringify(blocked),/protected internal diagnostic/)
  const verified = await verify(checkpoint)
  assert.deepEqual(verified,{checkpoint,...report})
  assert.equal((await info()).checkpoint, checkpoint)
  assert.equal(attempts,2)
})

// Opt in with VERIFY_PORT=<unused loopback port> and optionally CHROME_BIN.
it('checks an actual TanStack checkpoint through the installed plugin and authenticated relay',
  { skip: !process.env.VERIFY_PORT, timeout: 180000 }, async t => {
    const input = {
      heading:'Ridge', description:'Climbing studio', cta:'Visit', assumptions:'Test', pages:[],
      source:{
        app:`import hero from './hero.en.json'
          import { useState } from 'react'
          export default function App() {const [open,setOpen] = useState(false);return <main><h1>{hero.heading}</h1>
            <button onClick={()=>setOpen(!open)}>{open ? "Open daily" : "Schedule"}</button><footer>Visit</footer></main>}`,
        css:'main{font:18px system-ui;padding:5vw}footer{margin-top:105vh}',copy:'{}',design:'Synthetic browser test',
      },
    }
    const { worker, workspace, catalog, call, info } = await sceneFixture(t, {
      browserPort:Number(process.env.VERIFY_PORT),
      input:{...input,source:{...input.source,css:input.source.css+' @media(max-width:500px){main{width:900px}}'}},
    })
    const {checkpoint:base,id} = await info()
    assert.ok(base && id)
    const verify = (checkpoint:string) => call(worker, async ctx => (await ctx.get(Catalog.contract, {workspace,thing:catalog})).verifySession!({checkpoint},ctx))
    const broken = await verify(base)
    assert.equal(broken.passed,false)
    assert.match(broken.issues.join('; '),/390px.*overflow/)
    const receipt = await call(worker, async ctx => {
      const ref = await ctx.get(Catalog.contract, {workspace,thing:catalog})
      const saved = await ref.reviseSession!({id,base,input,request:'fit-mobile',summary:'Remove mobile overflow'},ctx)
      return afterSave({editSession:ref.editSession!,verifySession:ref.verifySession!},saved,ctx)
    })
    assert.ok("verification" in receipt.structuredOutput)
    const result = receipt.structuredOutput.verification
    assert.ok(result?.passed,result?.issues.join('; '))
    assert.notEqual(result.checkpoint,base)
    assert.deepEqual(result.captures.map(c=>c.width),[1440,390])
    for (const capture of result.captures) {
      assert.ok(capture.images.length >= 2)
      assert.ok(capture.checks.includes(capture.width === 390 ? 'Tap changed page state' : 'Click changed page state'))
    }
    await assert.rejects(verify(base),{code:'forbidden'})
  })


it('requires a rendered model on both screen sizes, not just a successful page load', () => {
  const app = `import {ModelViewer} from './model-viewer'`
  const withViews = (count:number) => ({...report, captures:captures.map((c,i)=>
    i<count ? {...c,checks:['WebGL model rendered']} : c)})
  assert.equal(checkModels(app, report).passed,false)
  assert.equal(checkModels('', withViews(1)).passed,false)
  assert.equal(checkModels(app, withViews(2)).passed,true)
  assert.equal(checkModels(app, withViews(3)).passed,false)
})
