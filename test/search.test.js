// Search everything: every content type, literal matching, snippets, links, privacy.
const { boot, client } = require('./helpers');          // first: points the database at a temp folder
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
let env, a, b, sid;
before(async () => {
  env = await boot({ ai: false }); a = client(env.base); b = client(env.base);
  await a.post('/api/auth/register', { name: 'A', email: 'sa@example.com', password: 'password123' });
  await b.post('/api/auth/register', { name: 'B', email: 'sb@example.com', password: 'password123' });
  sid = (await a.post('/api/subjects', { name: 'Biology' })).body.subject.id;
  await a.post('/api/notes', { title: 'Cell membranes', body: '<p>The phospholipid bilayer controls what enters the cell.</p>', subject_id: sid });
  await a.post('/api/subjects/' + sid + '/flashcards', { front: 'What is osmosis?', back: 'Water moving through a PHOSPHOLIPID membrane', topic: 'Transport' });
  await a.upload('/api/subjects/' + sid + '/documents', [['lecture3.txt', 'Today we discuss the phospholipid bilayer and membrane proteins.', 'text/plain']]);
  const bank = (await a.post('/api/subjects/' + sid + '/banks', { name: 'U1' })).body.bank;
  await a.post('/api/banks/' + bank.id + '/questions', { type: 'mcq', stem: 'Which molecule forms the phospholipid bilayer?', options: ['Lipids', 'SECRETKEY'], answer: 1, marks: 1 });
  await a.post('/api/tasks', { title: 'Revise phospholipids', due_date: '2026-12-30', subject_id: sid });
  await a.post('/api/journal', { body: 'Phospholipid diagrams finally made sense today.' });
  await a.post('/api/subjects/' + sid + '/mistakes', { question: 'Said phospholipids are proteins', correct_answer: 'They are lipids', topic: 'Membranes' });
  await a.post('/api/notes', { title: '100% sure_notes', body: '<p>percent and underscore</p>', subject_id: sid });
  await new Promise((r) => setTimeout(r, 400));   // let the uploaded file finish extracting
});
after(() => env.close());

test('finds every type, case-insensitively, with snippets and working links', async () => {
  const r = (await a.get('/api/search?q=phospholipid')).body;
  assert.deepEqual(Object.keys(r.counts).sort(), ['card', 'file', 'journal', 'mistake', 'note', 'question', 'task']);
  const by = Object.fromEntries(r.results.map((x) => [x.type, x]));
  assert.match(by.note.snippet, /phospholipid bilayer/i); assert.equal(by.note.link.startsWith('#/studio/notes/'), true);
  assert.match(by.card.snippet, /PHOSPHOLIPID/); assert.equal(by.file.title, 'lecture3.txt'); assert.match(by.file.snippet, /phospholipid bilayer/);
  assert.equal(by.file.link, '#/library?q=phospholipid'); assert.equal(by.task.title, 'Revise phospholipids');
  assert.ok(!JSON.stringify(r).includes('SECRETKEY'), 'question answer keys are never returned');
  assert.ok(r.results.every((x) => x.subject === 'Biology' || x.type === 'journal'));
});

test('literal matching: % and _ are not wildcards; short queries are refused politely', async () => {
  assert.deepEqual((await a.get('/api/search?q=' + encodeURIComponent('100%'))).body.results.map((x) => x.title), ['100% sure_notes']);
  assert.equal((await a.get('/api/search?q=' + encodeURIComponent('%%'))).body.results.length, 0, '%% matches only a literal %%');
  assert.equal((await a.get('/api/search?q=' + encodeURIComponent('e_t'))).body.results.length, 0, '_ is literal (as a wildcard it would match "percent")');
  const short = (await a.get('/api/search?q=p')).body; assert.deepEqual([short.results.length, /at least 2/.test(short.note)], [0, true]);
});

test('private: another learner finds nothing of yours; signed-out is refused', async () => {
  assert.equal((await b.get('/api/search?q=phospholipid')).body.results.length, 0);
  assert.equal((await client(env.base).get('/api/search?q=phospholipid')).status, 401);
});
