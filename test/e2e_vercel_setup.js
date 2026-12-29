// A new project without Blob credentials can serve the tour but must never
// issue a login cookie for an ephemeral account.
const {run}=require('./e2e_lib');
process.env.NODE_ENV='production';
process.env.VERCEL='1';
process.env.LUMEN_STORAGE='vercel-blob';
process.env.BLOB_READ_WRITE_TOKEN='';
run('vercel-setup',async t=>{
  const p=await t.page({width:360,height:840},{reducedMotion:'reduce'});
  p.setDefaultTimeout(8000);
  await p.goto(t.env.base);
  await p.locator('.landing .stale-bar').waitFor();
  t.eq((await t.api(p,'GET','/healthz')).status,503,'Missing storage fails the health check');
  await p.goto(t.env.base+'/signup');
  await p.locator('.auth .stale-bar').waitFor();
  t.check(await p.locator('.auth button[type=submit]').isDisabled(),'Sign-up clearly disabled');
  const result=await t.api(p,'POST','/api/auth/register',{email:'nobody@example.com',name:'Test',password:'test-password',consent:true});
  t.eq(result.status,503,'No registration on a temporary disk');
  t.eq((await p.context().cookies()).filter(x=>x.name==='sid').length,0,'No session issued');
  t.check(!require('node:fs').existsSync(t.env.dir+'/lumen.db'),'No temporary user database');
  await p.locator('.auth .stale-bar a').click();
  await p.locator('.rl-guest').waitFor();
  t.check(true,'Guest practice remains available');
  t.eq(t.errors(p),[],'No unexpected browser errors');
});
