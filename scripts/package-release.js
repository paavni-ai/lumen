// Build a local candidate from runtime files only. No Git, account DB or environment files.
const fs = require('node:fs');
const path = require('node:path');
const Zip = require('jszip');
const root = path.resolve(__dirname, '..');

function inputs() {
  const files = ['package.json','package-lock.json','Dockerfile','.dockerignore','render.yaml',
    'docs/lumen-7.md','docs/lumen-6.2.md','docs/lumen-6.1.md','docs/lumen-6.md','docs/lumen-5.md','docs/lumen-4.md','docs/DEPLOY.md','docs/launch-policy.md','docs/cloud-recovery.md',
    ...['preflight.js','create-admin.js','backup.js','restore.js','backup-schedule.sh','cloud-archive.js','postgres-plan.js'].map(f=>'scripts/'+f)];
  for (const pack of ['biology','methods','english']) {
    for (const form of ['A','B']) files.push('docs/exam-practice/'+pack+'-'+form+'.csv');
  }
  function walk(dir) {
    for (const e of fs.readdirSync(path.join(root,dir),{withFileTypes:true})) {
      if (e.name.startsWith('.')) continue;
      const file = dir+'/'+e.name;
      if (e.isDirectory()) walk(file);
      else if (e.isFile() && (e.name==='LICENSE' || /\.(?:js|mjs|html|css|webmanifest|svg|jpg|woff2)$/.test(e.name))) files.push(file);
    }
  }
  walk('public');
  walk('server');
  return files.sort();
}

async function build(dest) {
  const zip = new Zip();
  for (const name of inputs()) {
    const from = path.join(root,name);
    if (!fs.lstatSync(from).isFile() || fs.realpathSync(from) !== from) throw new Error('Unexpected file type '+name);
    zip.file(name,fs.readFileSync(from),{createFolders:false, date:new Date('2000-01-01T00:00:00Z')});
  }
  const bytes = await zip.generateAsync({type:'nodebuffer',compression:'DEFLATE'});
  const check = await Zip.loadAsync(bytes,{checkCRC32:true});
  const files = Object.keys(check.files);
  for (const required of ['server/hub.js','server/assignments.js','server/submission.js','server/research.js','server/write.js',
      'server/trends.js','server/challenges.js','public/js/challenge-art.js','public/js/arcade.mjs','public/js/exam-hub.mjs',
      'public/js/views/trends.js','public/js/views/arcade.js','public/js/views/challenges.js','public/js/views/exam-hub.js',
      'public/js/views/schedule.js','public/js/views/connections.js','public/js/views/offline.js','public/js/views/hub.js',
      'server/writing-docx.js','server/connections.js','server/schedule.js','public/lumen7.css','public/js/offline-pack.mjs',
      'public/js/views/assignments.js','public/js/views/submission.js','public/js/views/write.js','public/js/views/research.js',
      'server/study-routines.js','public/js/queue-plan.mjs','public/js/pairs.mjs','public/js/views/pairs.js','public/js/views/queue-extras.js','server/study-queue.js','public/js/views/study-queue.js','public/js/views/notebook.js','public/js/views/academic-revision.js','public/js/views/pathway-session.js','public/js/workbench-templates.mjs','server/desk.js','server/workbench.js','public/lumen6.css','public/js/workspace.js','docs/lumen-7.md','docs/lumen-6.2.md','docs/lumen-6.1.md','docs/lumen-6.md','docs/lumen-5.md','server/smart-planner.js','server/card-review.js',
      'public/js/smart-plan.mjs','public/js/views/whats-new.js','public/js/views/home-report.js',
      'public/js/views/exam-intelligence.js','public/js/views/card-review.js','public/js/views/planner-smart.js',
      'server/index.js','server/insights.js','public/index.html','public/lumen4.css','public/insights.css',
      'public/js/views/activity.js','server/mock/statistics.js','docs/exam-practice/english-B.csv']) {
    if (!files.includes(required)) throw new Error('Missing '+required);
  }
  fs.mkdirSync(path.dirname(dest), {recursive:true});
  fs.writeFileSync(dest,bytes,{flag:'wx'});
  console.log(files.length+' runtime files verified, '+bytes.length+' bytes written to '+dest);
}
if (require.main===module) build(path.resolve(process.argv[2] || 'releases/lumen-7-candidate.zip')).catch(e=>{
  console.error(e.code==='EEXIST'?'Destination already exists. Choose a new output path.':e.message);
  process.exitCode=1;
});
module.exports={inputs,build};
