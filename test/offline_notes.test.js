const { test } = require('node:test');
const assert = require('node:assert/strict');
const { boot, client } = require('./helpers');

test('offline batches preserve selection order and reject unavailable notes as a group', async t => {
  const env = await boot({ai:false});
  t.after(() => env.close());
  const a = client(env.base), b = client(env.base);
  for (const [i,c] of [a,b].entries()) await c.post('/api/auth/register',{name:'Test',email:'export'+i+'@example.com',password:'testing-local'});
  const subject = async (c,name='Maths') => (await c.post('/api/subjects',{name})).body.subject.id;
  const sid = await subject(a);
  const add = async (c,id,title) => (await c.post('/api/notes',{subject_id:id,title,body:'Private '+title})).body.note.id;
  const ids = [];
  for(let i=0;i<11;i++)ids.push(await add(a,sid,'Note '+i));
  const other = await add(a,await subject(a,'Other'),'Other'), foreign = await add(b,await subject(b),'Foreign');
  const path = '/api/subjects/'+sid+'/offline-notes?ids=';
  const batch = ids.slice(0,10).reverse();
  const result = await a.get(path+batch);
  assert.deepEqual(result.body.notes.map(n=>n.id),batch);
  for(const id of [other,foreign,99999]){
    const missing = await a.get(path+ids[0]+','+id);
    assert.equal(missing.status,404);
    assert.equal(missing.body.notes,undefined);
  }
  assert.equal((await b.get(path+batch)).status,404);
  for(const bad of ['',ids,'0','1,1','1.5','abc'])assert.equal((await a.get(path+bad)).status,400);
});
