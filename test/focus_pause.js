// Two tabs on one synthetic account, plus a single-tab control.
process.env.NODE_TEST_CONTEXT = 'focus-return'
process.env.LUMEN_LOG = 'off'
const {boot} = require('./helpers')
const {chromium} = require('playwright-core')
const pause = require('node:timers/promises').setTimeout
const assert = require('node:assert/strict')

async function run() {
  const env = await boot({ai:false})
  let browser
  try {
    browser = await chromium.launch({channel:'chrome',headless:true})
    async function scenario(minutes,tabs) {
      const ctx = await browser.newContext()
      const api = env.base+'/api/'
      const post = (path,data={})=>ctx.request.post(api+path,{headers:{'x-requested-with':'lumen'},data})
      assert.equal((await post('auth/register',{name:'Example',email:'focus'+tabs+'@example.com',password:'test-password',consent:true})).status(),201)
      await ctx.request.put(api+'profile',{headers:{'x-requested-with':'lumen'},data:{country:'Australia',curriculum:'HSC',level:'Year 12',grading_system:'Band 1-6',onboarded:true}})
      const session = (await (await post('focus/start',{minutes})).json()).session
      let deferred = false
      const state = async label => {
        const {session:s,today} = await (await ctx.request.get(api+'focus/state')).json()
        console.log(tabs,label,new Date().toISOString(),s?.status,s?.remaining_sec,today)
        return {s,today}
      }
      const pages = []
      for(let i=0;i<tabs;i++){
        const p = await ctx.newPage()
        pages.push(p)
        p.on('response',async r=>{
          if (i===1 && r.url().endsWith('/finish') && r.ok()) deferred = (await r.json()).deferred
        })
        p.on('response',r=>{if(/\/(finish|pause)$/.test(r.url())) console.log(tabs,i,r.url().split('/').pop(),r.status(),new Date().toISOString())})
        await p.goto(env.base+'/#/focus')
        await p.waitForSelector('.bigtime',{timeout:10000})
      }
      await state('start')
      await pause(65000)
      await pages[0].getByRole('button',{name:'Pause',exact:true}).click({timeout:5000})
      await pages[0].getByRole('button',{name:'Resume',exact:true}).waitFor({timeout:5000})
      const paused = await state('paused')
      assert.equal(paused.s.status,'paused')
      await pause(Math.max(0,session.started_ms+minutes*60000+12000-Date.now()))
      const after = await state('after original deadline')
      assert.equal(after.s.status,'paused')
      assert.equal(after.s.remaining_sec,paused.s.remaining_sec)
      assert.equal(after.today.sessions,0)
      if (tabs===2) {
        assert.equal(deferred,true)
        await pages[1].getByRole('button',{name:'Resume',exact:true}).waitFor({timeout:5000})
      }
      await ctx.close()
    }
    const minutes = process.argv.includes('--short') ? 5 : 25
    await Promise.all([scenario(minutes,1),scenario(minutes,2)])
  } finally {await browser?.close();env.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1})
