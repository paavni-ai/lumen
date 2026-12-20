// Learning Vault (W8): grouping rules (id first, then name), unmatched labels kept, search, isolation, no answer keys.
const { boot, client } = require('./helpers');          // first: points the database at a temp folder
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { buildVault } = require('../server/vault');

const TOPICS = [{ id: 1, name: 'Cells', done: 1, archived: 0 }, { id: 2, name: 'Genetics', done: 0, archived: 0 }];
const I = (type, id, title, o = {}) => ({ type, id, title, ...o });

test('grouping: by topic id, then by topic name (case/space-insensitive); unmatched labels and unfiled items kept apart', () => {
  const v = buildVault(TOPICS, [
    I('notes', 1, 'Cell note', { topic_id: 1 }), I('cards', 2, 'What is a ribosome?', { label: '  cells ' }), I('questions', 3, 'Define allele', { label: 'GENETICS' }),
    I('mistakes', 4, 'Mixed up mitosis', { topic_id: 2, label: 'Cells' }),     // id wins over the typed label
    I('tasks', 5, 'Revise ecology', { label: 'Ecology' }), I('cards', 6, 'Loose card'), I('resources', 7, 'syllabus.pdf', { topic_id: 999 })]);
  const t = Object.fromEntries(v.topics.map((g) => [g.name, g]));
  assert.deepEqual(t.Cells.counts, { notes: 1, cards: 1, resources: 0, questions: 0, mistakes: 0, tasks: 0 });
  assert.deepEqual(t.Genetics.counts, { notes: 0, cards: 0, resources: 0, questions: 1, mistakes: 1, tasks: 0 }, 'the mistake goes to its linked topic id, not its stale label');
  assert.deepEqual(v.labels.map((g) => [g.name, g.count]), [['Ecology', 1]], 'a label with no matching topic is listed, not dropped');
  assert.deepEqual([v.unfiled.count, v.unfiled.counts.cards, v.unfiled.counts.resources], [2, 1, 1], 'no topic, or a topic id that no longer exists, is unfiled');
  assert.equal(v.total, 7); assert.equal(t.Cells.done, true);
});

test('search narrows every type by title or label and hides topics with no hits', () => {
  const v = buildVault(TOPICS, [I('notes', 1, 'Cell membrane', { topic_id: 1 }), I('cards', 2, 'Allele?', { label: 'Genetics' }), I('tasks', 3, 'Membrane lab report', { label: 'Lab' })], 'membrane');
  assert.equal(v.total, 2); assert.deepEqual(v.topics.map((g) => g.name), ['Cells']); assert.deepEqual(v.labels.map((g) => g.name), ['Lab']);
  assert.equal(buildVault(TOPICS, [I('cards', 2, 'x', { label: 'Genetics' })], 'genet').total, 1, 'matching the topic label counts too');
});

test('empty subject: empty groups, zero totals', () => {
  const v = buildVault([], []); assert.equal(v.total, 0); assert.equal(v.unfiled.count, 0); assert.deepEqual(v.topics, []);
});

let env, a, b;
before(async () => { env = await boot({ ai: false }); a = client(env.base); b = client(env.base); await a.post('/api/auth/register', { name: 'Va', email: 'va@example.com', password: 'password123' }); await b.post('/api/auth/register', { name: 'Vb', email: 'vb@example.com', password: 'password123' }); });
after(() => env.close());

test('vault API: real items of every type, answer keys never sent, isolation', async () => {
  const s = (await a.post('/api/subjects', { name: 'Biology' })).body.subject;
  const cells = (await a.post('/api/subjects/' + s.id + '/topics', { name: 'Cells' })).body.topic;
  await a.post('/api/notes', { title: 'Cell structure', body: '<p>x</p>', subject_id: s.id, topic_id: cells.id });
  await a.post('/api/subjects/' + s.id + '/flashcards', { front: 'Powerhouse of the cell?', back: 'Mitochondria', topic: 'cells' });
  const bank = (await a.post('/api/subjects/' + s.id + '/banks', { name: 'Unit 1' })).body.bank;
  await a.post('/api/banks/' + bank.id + '/questions', { type: 'mcq', stem: 'Which organelle makes ATP?', options: ['Nucleus', 'Mitochondrion'], answer: 1, marks: 1, topic: 'Cells', explanation: 'SECRET-EXPLANATION' });
  await a.post('/api/subjects/' + s.id + '/mistakes', { question: 'Confused osmosis and diffusion', correct_answer: 'SECRET-ANSWER', topic: 'Transport' });
  await a.post('/api/tasks', { title: 'Read chapter 2', subject_id: s.id, topic: 'Cells', due_date: new Date().toISOString().slice(0, 10) });
  await a.upload('/api/subjects/' + s.id + '/documents', [['syllabus.txt', 'Topics for the year.', 'text/plain']]);
  const v = (await a.get('/api/subjects/' + s.id + '/vault')).body;
  const c = v.topics.find((g) => g.name === 'Cells');
  assert.deepEqual(c.counts, { notes: 1, cards: 1, resources: 0, questions: 1, mistakes: 0, tasks: 1 });
  assert.deepEqual(v.labels.map((g) => [g.name, g.counts.mistakes]), [['Transport', 1]]);
  assert.equal(v.unfiled.counts.resources, 1); assert.equal(v.total, 6);
  const raw = JSON.stringify(v);
  assert.ok(!raw.includes('SECRET-ANSWER') && !raw.includes('SECRET-EXPLANATION') && !raw.includes('Mitochondria'), 'no answers, explanations or card backs');
  assert.equal((await a.get('/api/subjects/' + s.id + '/vault?q=atp')).body.total, 1);
  assert.equal((await b.get('/api/subjects/' + s.id + '/vault')).status, 404, 'another account cannot open it');
  assert.equal((await client(env.base).get('/api/subjects/' + s.id + '/vault')).status, 401);
});
