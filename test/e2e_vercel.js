// No hosted data or credentials. Exercise the actual production HTTP handlers
// and snapshot lifecycle. Only the network calls to the Blob SDK are replaced.
const {run}=require('./e2e_lib');
const assert=require('node:assert/strict');
process.env.NODE_ENV='production';
process.env.VERCEL='1';
process.env.LUMEN_STORAGE='vercel-blob';
process.env.BLOB_READ_WRITE_TOKEN='isolated-test-only';
const sdk=require('@vercel/blob');
const objects=new Map();
let sequence=0;
require.cache[require.resolve('@vercel/blob')].exports={
  BlobPreconditionFailedError:sdk.BlobPreconditionFailedError,
  async get(key,options){
    assert.equal(options.access,'private');
    assert.equal(options.useCache,false);
    const x=objects.get(key);
    return x?{blob:{etag:x.etag},stream:new Blob([x.bytes]).stream()}:null;
  },
  async put(key,bytes,options){
    assert.equal(options.access,'private');
    const stored=objects.get(key);
    if(stored?stored.etag!==options.ifMatch:options.ifMatch!==undefined)throw new sdk.BlobPreconditionFailedError();
    objects.set(key,{bytes:Buffer.from(bytes),etag:String(++sequence)});
  },
  async del(keys){for(const key of keys)objects.delete(key);}
};

run('vercel-accounts',async t=>{
  const p=await t.page({width:390,height:860},{reducedMotion:'reduce',hasTouch:true});
  p.setDefaultTimeout(10000);
  const base=t.env.base;
  const email='friend@example.com',password='temporary-for-test';
  await p.goto(base);
  await p.locator('.landing').waitFor();
  t.eq((await t.api(p,'GET','/healthz')).body.storage,'persistent','Storage health check');
  t.eq(sequence,0,'A guest visit does not write a database');
  await p.locator('.landing-hero a[href="#/register"]').tap();
  await p.locator('[autocomplete=name]').fill('Taylor');
  await p.locator('[name=email]').fill(email);
  await p.locator('[name=password]').fill(password);
  await p.getByRole('button',{name:'Show password'}).tap();
  t.eq(await p.locator('[name=password]').getAttribute('type'),'text','Show password');
  await p.getByRole('button',{name:'Hide password'}).tap();
  await p.locator('#consent').check();
  await p.getByRole('button',{name:'Create my account'}).tap();
  await p.locator('.wizard').waitFor();
  const cookie=(await p.context().cookies()).find(c=>c.name==='sid');
  t.check(cookie?.secure&&cookie.httpOnly&&cookie.sameSite==='Lax','Production session cookie');
  await p.getByText('Short on time?',{exact:false}).first().click();
  await p.getByLabel('First subject').fill('Geography');
  await p.getByLabel('First activity').selectOption('hub');
  await p.getByRole('button',{name:'Start studying'}).click();
  await p.locator('.v7-hub').waitFor();
  await p.reload();
  await p.locator('.v7-hub').waitFor();
  t.eq(await p.locator('.v7-hub option:checked').innerText(),'Geography','First subject survives refresh');
  await p.getByRole('button',{name:'More departments'}).click();
  await p.locator('.modal').getByRole('button',{name:'Sign out'}).click();
  await p.locator('.auth input[name=email]').waitFor();
  t.eq((await t.api(p,'GET','/api/me')).status,401,'Sign-out removes access');
  const desktop=await t.page({width:1360,height:920},{reducedMotion:'reduce'});
  desktop.setDefaultTimeout(10000);
  await desktop.goto(base);
  await desktop.locator('.landing-hero a[href="#/login"]').click();
  await desktop.locator('[name=email]').fill(email);
  const login=desktop.getByRole('button',{name:'Sign in',exact:true});
  await desktop.locator('[name=password]').fill('incorrect-in-test');
  await login.click();
  await desktop.locator('.auth .err').getByText('Incorrect email or password.').waitFor();
  await desktop.locator('[name=password]').fill(password);
  await login.click();
  await desktop.locator('.v7-launch').waitFor();
  await desktop.locator('.v7-launch a[href="#/hub"]').click();
  await desktop.locator('.v7-hub').waitFor();
  t.eq((await t.api(desktop,'GET','/api/subjects')).body.subjects[0].name,'Geography','Returning login opens saved work from a fresh browser');
  t.eq((await t.api(p,'GET','/api/subjects')).status,401,'Signed-out device stays signed out');
  t.eq(t.errors(p).concat(t.errors(desktop)),[],'No unexpected browser errors');
});
