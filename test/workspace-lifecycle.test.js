const {test}=require('node:test');
const assert=require('node:assert/strict');
const {boot,client}=require('./helpers');

test('a learner can export and delete the full assignment workflow without affecting a second account',async t=>{
  const env=await boot({ai:false});
  t.after(()=>env.close());
  const {defaults,buildSchedule,signature}=await import('../public/js/schedule.mjs');
  const {get,all}=require('../server/db');
  const password='temporary-only';
  const tables=['assignments','research_sources','writing_drafts','writing_versions','scheduled_blocks','saved_searches','user_rewards'];
  const accounts=[];
  for(const i of [1,2]){
    const account=client(env.base);
    const email='workspace'+i+'@example.com';
    const post=async(url,body={})=>{
      const r=await account.post('/api/'+url,body);
      assert.ok([200,201].includes(r.status),url+' returned '+r.status);
      return r.body;
    };
    await post('auth/register',{name:'Student',email,password});
    const uid=get('SELECT id FROM users WHERE email=?',email).id;
    const sid=(await post('subjects',{name:'Physics'})).subject.id;
    const path='subjects/'+sid+'/';
    const title='Private assignment '+i;
    const {days}=(await account.get('/api/schedule')).body;
    const {assignment}=await post(path+'assignments',{title,due_date:days[4].day});
    const {draft}=await post(path+'writing',{title,goal:30,content:[['p',['Example']]],assignment_id:assignment.id});
    await post('writing/'+draft.id+'/versions',{revision:draft.revision,label:'Version one'});
    await post(path+'research',{title:'Example source',details:{kind:'book',quotes:[]}});
    await post('saved-searches',{term:title,category:'assignment',subject_id:sid});
    await post('challenges/peaks/claim');
    const data=(await account.get('/api/schedule')).body;
    const options=defaults(data);
    options.windows.forEach((w,k)=>{w.enabled=k===1;});
    const picks=buildSchedule(data,options).blocks.map(signature);
    assert.ok(picks.length);
    await post('schedule/apply',{options,picks});
    const backup=(await account.get('/api/account/export')).body;
    for(const table of tables){
      assert.ok(backup[table].length,table);
      assert.ok(backup[table].every(r=>r.user_id===uid),table);
    }
    assert.equal(backup.assignments[0].title,title);
    assert.equal(backup.writing_drafts[0].assignment_id,assignment.id);
    accounts.push({account,uid,backup});
  }
  const [first,second]=accounts;
  const response=await first.account.request('DELETE','/api/account',{password,confirm:'DELETE'});
  assert.equal(response.status,200);
  assert.equal((await first.account.get('/api/workspace')).status,401);
  const remaining=(await second.account.get('/api/account/export')).body;
  for(const table of tables){
    assert.deepEqual(all('SELECT user_id FROM '+table+' WHERE user_id=?',first.uid),[]);
    assert.deepEqual(remaining[table],second.backup[table],table);
  }
  assert.deepEqual(all('PRAGMA foreign_key_check'),[]);
});
