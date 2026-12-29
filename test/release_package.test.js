const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');
const { once } = require('node:events');
const { fork } = require('node:child_process');
const Zip = require('jszip');
const { build } = require('../scripts/package-release');
const { client } = require('./helpers');

test('release candidate boots outside the checkout with local storage, styles and practice packs', {timeout:30000}, async t=>{
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(),'lumen-release-'));
  const output = path.join(tmp,'candidate.zip');
  const dir = path.join(tmp,'stage');
  await build(output);
  const archive = await Zip.loadAsync(fs.readFileSync(output));
  for(const [name,file] of Object.entries(archive.files)) {
    assert.ok(!/(^|\/)(?:test|data|backups|node_modules|\.git|\.env|releases)(\/|$)|\.db$|\.log$/.test(name),name);
    const target = path.resolve(dir,name);
    assert.ok(target.startsWith(dir+path.sep));
    fs.mkdirSync(path.dirname(target),{recursive:true});
    fs.writeFileSync(target,await file.async('nodebuffer'));
  }
  // This bootstrap lives outside the archive. Use the same installed dependency
  // versions as the checkout, while all application files come from the zip.
  const runner=path.join(dir,'boot.cjs');
  fs.writeFileSync(runner,"const app=require('./server/app');const s=app.listen(0,'127.0.0.1',()=>process.send(s.address().port));process.on('disconnect',()=>s.close(()=>process.exit(0)));");
  const child = fork(runner,[],{cwd:dir,env:{...process.env,NODE_PATH:path.resolve(__dirname,'../node_modules'),
    LUMEN_DATA_DIR:path.join(tmp,'db'),LUMEN_STORAGE:'local',VERCEL:'',BLOB_READ_WRITE_TOKEN:'',AI_ENABLED:'',NODE_ENV:'test'}});
  t.after(()=>{if(child.connected) child.disconnect();});
  const [port]=await once(child,'message');
  const url='http://127.0.0.1:'+port;
  const c=client(url);
  assert.equal((await c.get('/healthz')).status,200);
  for (const asset of ['/lumen7.css','/assignments.css','/research.css','/write.css','/js/views/hub.js','/js/views/assignments.js',
    '/exam-hub.css','/arcade.css','/trends.css','/challenges.css','/schedule.css','/connections.css',
    '/js/views/exam-hub.js','/js/views/arcade.js','/js/views/trends.js','/js/views/challenges.js',
    '/js/views/submission.js','/js/views/write.js','/js/views/writing-editor.js','/js/views/research.js','/js/offline-pack.mjs',
    '/js/views/schedule.js','/js/views/connections.js','/js/views/offline.js','/js/views/pairs.js','/js/views/queue-extras.js','/js/queue-plan.mjs','/js/pairs.mjs','/js/views/study-queue.js','/js/views/notebook.js','/js/views/academic-revision.js','/js/views/pathway-session.js','/js/workbench-templates.mjs','/pdfjs/pdf.mjs','/pdfjs/pdf.worker.mjs','/js/views/pdf-desk.js','/lumen6.css','/workbench.css','/pathways.css','/academic-lab.css','/js/workspace.js','/js/views/reader.js','/js/views/decks.js','/js/views/workbench.js','/js/views/pathways.js','/js/views/academic-lab.js','/lumen5.css','/planner-smart.css','/home5.css','/exam-intelligence.css',
    '/js/tools.js','/js/views/whats-new.js','/js/views/card-review.js','/js/views/planner-smart.js','/js/smart-plan.mjs',
    '/js/views/exam-intelligence.js','/js/exam-intelligence.mjs','/js/views/home-report.js','/js/home-report.mjs',
    '/lumen4.css','/insights.css','/recall.css','/js/recall.mjs','/js/views/recall.js','/js/views/recall-sheet.js','/js/views/mistake-form.js','/js/views/activity.js','/js/views/study-coach.js']) {
    const r=await fetch(url+asset);
    assert.equal(r.status,200);
    assert.match(r.headers.get('content-type'),/javascript|css/);
    assert.ok((await r.text()).length>100);
  }
  assert.equal((await c.post('/api/auth/register',{name:'Test',email:'test@example.com',password:'only-for-local-tests'})).status,201);
  const sid=(await c.post('/api/subjects',{name:'Physics'})).body.subject.id;
  const packs=(await c.get('/api/subjects/'+sid+'/mock-exams')).body.packs;
  assert.equal(packs.length,7);
  assert.equal(packs.reduce((n,p)=>n+p.count,0),1013);
  assert.equal((await c.get('/api/insights')).body.days.length,28);
  assert.equal((await c.get('/api/planner/smart')).body.dates.length,7);
  assert.equal((await c.get('/api/card-review')).body.days.length,7);
  const finished=once(child,'exit');
  child.disconnect();
  await finished;
  fs.rmSync(tmp,{recursive:true,force:true});
});
