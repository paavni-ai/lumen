// NFR-08 baseline: build one heavy but realistic learner account on a throwaway server (AI off) and time the
// endpoints behind each main screen. Prints p50 / p95 / max in ms. Run: node scripts/perf-baseline.js [runs]
// This measures; it does not set targets. Agreed targets belong in the BRD (OD-11).
const path = require('path');
process.chdir(path.resolve(__dirname, '..'));
const { boot, client } = require('../test/helpers');   // first: throwaway data dir
const RUNS = Number(process.argv[2]) || 25;
const SIZE = { subjects: 8, topics_per_subject: 12, cards_per_subject: 300, reviews: 1500, notes: 400, tasks: 600, mistakes: 300, journal: 300, focus: 400, questions: 200, docs: 40, queue_steps: 50, annotations_per_document: 20, assignments: 80, drafts: 120, sources: 300 };

(async () => {
  const env = await boot({ ai: false });
  const a = client(env.base);
  await a.post('/api/auth/register', { name: 'Perf', email: 'perf@example.com', password: 'password123' });
  await a.put('/api/profile', { country: 'AU', curriculum: 'HSC', onboarded: true });
  const db = require('../server/db');
  const uid = db.get("SELECT id FROM users WHERE email='perf@example.com'").id;
  const t0 = Date.now(), day = (n) => new Date(Date.now() - n * 864e5).toISOString().slice(0, 10), ts = (n) => new Date(Date.now() - n * 864e5).toISOString().slice(0, 19).replace('T', ' ');
  const subs = [];
  db.tx(() => {
    for (let s = 0; s < SIZE.subjects; s++) {
      const sid = db.run('INSERT INTO subjects (user_id, name, color) VALUES (?,?,?)', uid, 'Subject ' + s, '#7c5cff').lastInsertRowid; subs.push(sid);
      for (let k = 0; k < SIZE.topics_per_subject; k++) db.run('INSERT INTO topics (user_id, subject_id, name, sort, done) VALUES (?,?,?,?,?)', uid, sid, 'Topic ' + s + '-' + k, k, k % 3 === 0 ? 1 : 0);
      for (let k = 1; k < 6; k++) db.run("INSERT INTO topic_links (user_id, subject_id, topic, requires, source) VALUES (?,?,?,?,'manual')", uid, sid, 'Topic ' + s + '-' + k, 'Topic ' + s + '-' + (k - 1));
      for (let c = 0; c < SIZE.cards_per_subject; c++) db.run('INSERT INTO flashcards (user_id, subject_id, topic, front, back, reps, interval_days, due_at, last_reviewed) VALUES (?,?,?,?,?,?,?,?,?)', uid, sid, 'Topic ' + s + '-' + (c % 12), 'Front ' + c, 'Back ' + c, c % 4, c % 20, day(-(c % 30)), c % 4 ? ts(c % 60) : null);
    }
    const subjectAt=i=>subs[i%subs.length];
    for(let i=0;i<SIZE.assignments;i++)
      db.run('INSERT INTO assignments(user_id,subject_id,title,due_date,brief,rubric,milestones,checklist) VALUES(?,?,?,?,?,?,?,?)',
        uid,subjectAt(i),'Practical '+i,day(-i%30),'Explain your findings.','[]','[]','[]');
    for(let i=0;i<SIZE.drafts;i++)
      db.run('INSERT INTO writing_drafts(user_id,subject_id,title,content,revision) VALUES(?,?,?,?,?)',
        uid,subjectAt(i),'Draft '+i,JSON.stringify([['p',['Here is an example. '.repeat(300)]]]),'d'+i);
    for(let i=0;i<SIZE.sources;i++)
      db.run('INSERT INTO research_sources(user_id,subject_id,title,collection,details,revision) VALUES(?,?,?,?,?,?)',
        uid,subjectAt(i),'Source '+i,'My sources',JSON.stringify({kind:'book',notes:'Consider this evidence. '.repeat(30),quotes:[]}), 's'+i);
    for (let i = 0; i < SIZE.reviews; i++) db.run("INSERT INTO evidence (user_id, subject_id, topic, topic_key, skill, awarded, max, source, at) VALUES (?,?,?,?,'recall',?,1,'flashcard',?)", uid, subs[i % subs.length], 'Topic', 'topic', i % 5 ? 1 : 0, ts(i % 80));
    for (let i = 0; i < SIZE.notes; i++) db.run('INSERT INTO notes (user_id, subject_id, title, body, words) VALUES (?,?,?,?,?)', uid, subs[i % subs.length], 'Note ' + i, '<p>' + 'word '.repeat(80) + '</p>', 80);
    for (let i = 0; i < SIZE.tasks; i++) db.run('INSERT INTO tasks (user_id, subject_id, title, due_date, status, priority) VALUES (?,?,?,?,?,2)', uid, subs[i % subs.length], 'Task ' + i, day(30 - (i % 60)), i % 3 ? 'todo' : 'done');
    for (let i = 0; i < SIZE.mistakes; i++) db.run('INSERT INTO mistakes (user_id, subject_id, topic, qkey, question, correct_answer, first_seen, times_wrong, resolved) VALUES (?,?,?,?,?,?,?,?,?)', uid, subs[i % subs.length], 'Topic ' + (i % 7), 'k' + i, 'Question ' + i, 'ans', ts(i % 85), 1 + (i % 3), i % 4 === 0 ? 1 : 0);
    for (let i = 0; i < SIZE.journal; i++) db.run("INSERT INTO journal_entries (user_id, subject_id, day, kind, body) VALUES (?,?,?,'reflection',?)", uid, subs[i % subs.length], day(i % 90), 'Entry ' + i + ' ' + 'text '.repeat(30));
    for (let i = 0; i < SIZE.focus; i++) { const st = Date.now() - (i % 88) * 864e5 - (i % 10) * 36e5; db.run("INSERT INTO focus_sessions (user_id, subject_id, planned_sec, credited_sec, status, started_ms, ended_ms, day) VALUES (?,?,1500,1500,'done',?,?,?)", uid, subs[i % subs.length], st, st + 1500e3, new Date(st).toISOString().slice(0, 10)); }
    for (let i = 0; i < 2000; i++) db.run("INSERT INTO xp_ledger (user_id, event_key, kind, source_type, source_id, subject_id, xp, rule_version, day, at) VALUES (?,?,?,?,?,?,?,1,?,?)", uid, 'perf:' + i, ['card_review', 'task', 'note', 'focus', 'mistake_review'][i % 5], 'perf', i, subs[i % subs.length], 5, day(i % 85), ts(i % 85));
  });
  const bank = (await a.post('/api/subjects/' + subs[0] + '/banks', { name: 'Bank' })).body.bank;
  for (let i = 0; i < SIZE.questions; i++) await a.post('/api/banks/' + bank.id + '/questions', { type: 'short', stem: 'Question stem number ' + i, marks: 2, topic: 'Topic 0-' + (i % 12) });
  for (let i = 0; i < SIZE.docs; i += 10) await a.upload('/api/subjects/' + subs[i % subs.length] + '/documents', [...Array(10)].map((_, j) => ['doc' + (i + j) + '.txt', 'Searchable photosynthesis text ' + (i + j) + ' '.repeat(200), 'text/plain']));
  db.tx(()=>{
    for(let i=0;i<SIZE.queue_steps;i++)db.run("INSERT INTO study_queue(user_id,subject_id,tool,label,minutes,position) VALUES(?,?,'session',?,15,?)",uid,subs[i%subs.length],'Review '+i,i);
    for(const doc of db.all('SELECT id FROM documents WHERE user_id=?',uid)){
      for(let i=1;i<=SIZE.annotations_per_document;i++)db.run("INSERT INTO reading_annotations(user_id,document_id,unit,position,quote,comment,color) VALUES (?,?,1,0,?,?,'gold')",uid,doc.id,'Searchable photosynthesis text'.slice(0,i),'Revision note '+i);
    }
  });
  console.log('Seeded in ' + ((Date.now() - t0) / 1000).toFixed(1) + 's: ' + JSON.stringify(SIZE));

  const S = subs[0], endpoints = [
    ['Study hub','/api/workspace'],['Assignments','/api/subjects/'+S+'/assignments'],
    ['Writing desk','/api/subjects/'+S+'/writing'],['Research Centre','/api/subjects/'+S+'/research'],
    ['Knowledge graph','/api/connections'],['Study scheduler','/api/schedule'],
    ['Study trends','/api/trends?weeks=12'],['Challenges','/api/challenges'],
    ['All tools search, no match','/api/search?q=unmatched'],['Saved searches','/api/saved-searches'],
    ['Study queue','/api/study-queue'],['Reading notebook','/api/reading-notebook'],['Filtered notebook','/api/reading-notebook?q=revision&color=gold&offset=40'],
    ['Activity and milestones', '/api/insights?days=84'], ['Home activity', '/api/insights?days=7'],
    ['Mock builder', '/api/subjects/'+S+'/mock-exams'], ['Study coach','/api/session/coach'],
    ['Weekly planner','/api/planner/week'],
    ['Smart plan','/api/planner/smart'], ['Card review','/api/card-review'],
    ['Tricky cards','/api/card-review?mode=tricky'], ['Subject report','/api/insights?days=7&subject='+S],
    ['Home', '/api/home'], ['Game summary (nav chip)', '/api/game/summary'], ['Performance Lab', '/api/performance'], ['Mastery + readiness', '/api/subjects/' + S + '/twin'],
    ['Study DNA', '/api/performance/dna'], ['Revision forecast', '/api/forecast/reviews'], ['Mistake Museum', '/api/mistakes/museum'], ['Mistake log', '/api/mistakes?status=open'],
    ['Knowledge Map', '/api/subjects/' + S + '/map'], ['Learning Vault', '/api/subjects/' + S + '/vault'], ['Vault search', '/api/subjects/' + S + '/vault?q=front 1'],
    ['Library search', '/api/library?q=photosynthesis'], ['Planner calendar (4 weeks)', '/api/calendar?from=' + day(14) + '&to=' + day(-14)], ['Notes list', '/api/notes'], ['Journal', '/api/journal'], ['Account export', '/api/account/export'],
  ];
  const rows = [];
  for (const [name, url] of endpoints) {
    const r0 = await a.get(url); if (r0.status !== 200) { rows.push([name, 'HTTP ' + r0.status]); continue; }
    const ms = []; for (let i = 0; i < RUNS; i++) { const t = process.hrtime.bigint(); await a.get(url); ms.push(Number(process.hrtime.bigint() - t) / 1e6); }
    ms.sort((x, y) => x - y); const q = (p) => ms[Math.min(ms.length - 1, Math.floor(p * ms.length))];
    rows.push([name, q(0.5).toFixed(1), q(0.95).toFixed(1), ms.at(-1).toFixed(1), (JSON.stringify(r0.body).length / 1024).toFixed(0) + ' KB']);
  }
  console.log('\n' + RUNS + ' runs each, in-process, local machine, ms:\n');
  console.log(['Screen / endpoint', 'p50', 'p95', 'max', 'payload'].join(' | '));
  for (const r of rows) console.log(r.join(' | '));
  const fs = require('fs'), dbFile = path.join(require('../server/config').dataDir, 'lumen.db');
  console.log('\nDatabase size for this account: ' + (fs.statSync(dbFile).size / 1048576).toFixed(1) + ' MB');
  env.close(); process.exit(0);
})().catch((e) => { console.error('PERF FAILED:', e); process.exit(1); });
