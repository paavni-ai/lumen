const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { boot, client, makeDocx, makePptx, makePdf, waitFor } = require('./helpers');

let env, a, b;
before(async () => {
  env = await boot({ ai: true });
  a = client(env.base); b = client(env.base);
});
after(() => env.close());

test('auth: validation, register, login, logout, session', async () => {
  assert.equal((await a.post('/api/auth/register', { name: '', email: 'x', password: 'short' })).status, 400);
  assert.equal((await a.post('/api/auth/register', { name: 'Amy', email: 'amy@example.com', password: 'short' })).status, 400);
  assert.equal((await a.get('/api/me')).status, 401);
  assert.equal((await a.post('/api/auth/register', { name: 'Amy', email: 'amy@example.com', password: 'correct horse' })).status, 201);
  assert.equal((await a.post('/api/auth/register', { name: 'Amy', email: 'AMY@example.com', password: 'correct horse' })).status, 409);
  const me = await a.get('/api/me');
  assert.equal(me.status, 200); assert.equal(me.body.user.name, 'Amy'); assert.equal(me.body.profile.onboarded, false);
  assert.equal(JSON.stringify(me.body).includes('password'), false);
  await a.post('/api/auth/logout');
  assert.equal((await a.get('/api/me')).status, 401);
  assert.equal((await a.post('/api/auth/login', { email: 'amy@example.com', password: 'wrong password' })).status, 401);
  assert.equal((await a.post('/api/auth/login', { email: 'amy@example.com', password: 'correct horse' })).status, 200);
  assert.equal((await a.get('/api/me')).status, 200);
});

test('csrf: state-changing request without header is blocked', async () => {
  const r = await fetch(env.base + '/api/auth/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' });
  assert.equal(r.status, 403);
});

test('profile: onboarding save and persistence, validation', async () => {
  const r = await a.put('/api/profile', { country: 'Australia', region: 'NSW', curriculum: 'HSC', level: 'Year 12', grading_system: 'Band 1-6 / ATAR', weekly_hours: 12, theme: 'mint', onboarded: true, tutor: { persona: 'socratic' } });
  assert.equal(r.status, 200); assert.equal(r.body.profile.theme, 'mint');
  const me = await a.get('/api/me');
  assert.equal(me.body.profile.curriculum, 'HSC'); assert.equal(me.body.profile.tutor.persona, 'socratic'); assert.equal(me.body.profile.onboarded, true);
  assert.equal((await a.put('/api/profile', { theme: 'neon' })).status, 400);
  assert.equal((await a.put('/api/profile', { weekly_hours: 500 })).status, 400);
});

let subj;
test('subjects: create, duplicate, update, baseline, validation', async () => {
  assert.equal((await a.post('/api/subjects', { name: '' })).status, 400);
  assert.equal((await a.post('/api/subjects', { name: 'Biology', exam_date: 'nope' })).status, 400);
  const r = await a.post('/api/subjects', { name: 'Biology', course: 'HSC Biology', exam_date: '2099-10-15' });
  assert.equal(r.status, 201); subj = r.body.subject;
  assert.equal((await a.post('/api/subjects', { name: 'biology', course: 'HSC Biology' })).status, 409);
  assert.equal((await a.put('/api/subjects/' + subj.id + '/baseline', { confidence: 9 })).status, 400);
  const bl = await a.put('/api/subjects/' + subj.id + '/baseline', { struggles: 'Genetics', confidence: 4, prior_mark_value: 68, prior_mark_max: 100 });
  assert.equal(bl.body.subject.baseline.struggles, 'Genetics'); assert.equal(bl.body.subject.baseline.confidence, 4);
});

test('goals: stats are computed from real values; validation', async () => {
  assert.equal((await a.post('/api/goals', { title: 'x', target_value: 150 })).status, 400);
  const r = await a.post('/api/goals', { title: '90% in Biology', subject_id: subj.id, current_value: 68, target_value: 90, target_date: '2099-01-01' });
  assert.equal(r.status, 201);
  assert.equal(r.body.goal.stats.gap, 22);
  assert.ok(r.body.goal.stats.requiredPerWeek > 0 && r.body.goal.stats.milestones.length === 3);
  const g2 = await a.post('/api/goals', { title: 'No current', target_value: 80 });
  assert.equal(g2.body.goal.stats.status, 'needs_current');
  const up = await a.put('/api/goals/' + r.body.goal.id, { current_value: 95 });
  assert.equal(up.body.goal.stats.status, 'achieved');
  const gs = await a.get('/api/goals'); assert.equal(gs.body.goals.length, 2);
  assert.equal((await a.del('/api/goals/' + g2.body.goal.id)).status, 200);
});

let doc;
test('upload: txt/docx/pptx/pdf extracted with pages, AI analysis fills topics', async () => {
  const docx = await makeDocx(['Photosynthesis is how plants make food.', 'It happens in chloroplasts.']);
  const pptx = await makePptx(['Cell respiration overview', 'Mitochondria produce ATP']);
  const pdf = require('fs').readFileSync(require('path').join(__dirname, 'fixtures/two-page.pdf'));
  const r = await a.upload('/api/subjects/' + subj.id + '/documents', [
    ['notes.txt', 'Photosynthesis converts light energy into chemical energy in chloroplasts.\n\nChlorophyll absorbs red and blue light.', 'text/plain'],
    ['essay.docx', docx, 'application/octet-stream'], ['slides.pptx', pptx, 'application/octet-stream'], ['paper.pdf', pdf, 'application/pdf']]);
  assert.equal(r.status, 201); assert.equal(r.body.results.length, 4);
  assert.ok(r.body.results.every((x) => x.document));
  const ids = r.body.results.map((x) => x.document.id);
  const docs = await waitFor(async () => { const l = (await a.get('/api/subjects/' + subj.id + '/documents')).body.documents; return l.every((d) => d.status === 'ready') ? l : null; });
  assert.equal(docs.length, 4);
  const byName = Object.fromEntries(docs.map((d) => [d.filename, d]));
  assert.equal(byName['slides.pptx'].unit_label, 'slide'); assert.equal(byName['slides.pptx'].unit_count, 2);
  assert.equal(byName['paper.pdf'].unit_label, 'page'); assert.equal(byName['paper.pdf'].unit_count, 2);
  assert.ok(docs.every((d) => d.ai_analysed));
  doc = byName['paper.pdf'];
  const full = await a.get('/api/documents/' + doc.id);
  assert.match(full.body.text[1].text, /DNA replication/); assert.equal(full.body.text[1].unit, 2);
  const topics = await a.get('/api/subjects/' + subj.id + '/topics');
  assert.equal(topics.body.topics.length, 1); assert.equal(topics.body.topics[0].name, 'Photosynthesis'); assert.ok(topics.body.topics[0].concept_count >= 2);
  const t = await a.get('/api/topics/' + topics.body.topics[0].id); assert.ok(t.body.concepts.some((c) => c.kind === 'formula'));
  assert.equal(ids.length, 4);
});

test('upload: invalid files are rejected with clear errors', async () => {
  const r = await a.upload('/api/subjects/' + subj.id + '/documents', [['evil.exe', 'MZ', 'application/octet-stream'], ['fake.pdf', 'not a pdf', 'application/pdf'], ['empty.txt', '', 'text/plain']]);
  assert.equal(r.status, 400);
  assert.ok(r.body.results.every((x) => x.error)); assert.match(r.body.results[0].error, /Unsupported/); assert.match(r.body.results[1].error, /valid PDF/);
});

test('upload: image and scanned input is transcribed via AI vision', async () => {
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGNgYGD4DwABBAEAHzFmEQAAAABJRU5ErkJggg==', 'base64');
  const r = await a.upload('/api/subjects/' + subj.id + '/documents', [['scan.png', png, 'image/png']]);
  const id = r.body.results[0].document.id;
  const d = await waitFor(async () => { const x = (await a.get('/api/documents/' + id)).body; return x.document.status === 'ready' ? x : null; });
  assert.match(d.text[0].text, /mitosis/); assert.match(d.document.status_detail, /vision/i);
});

test('tutor: grounded reply with sources, thread persistence', async () => {
  const r = await a.post('/api/subjects/' + subj.id + '/chat', { message: 'Explain photosynthesis and chlorophyll', settings: { persona: 'socratic' } });
  assert.equal(r.status, 200); assert.ok(r.body.reply.length > 0);
  assert.ok(r.body.sources.length > 0); assert.match(r.body.sources[0].excerpt, /hotosynthesis|hlorophyll/);
  const last = env.mock.calls.at(-1).body;
  assert.match(last.system, /Socratic/); assert.match(last.system, /\[S1\]/); assert.match(last.system, /HSC/);
  const hd = env.mock.calls.at(-1).headers; assert.equal(process.env.AI_PROVIDER === 'groq' ? hd.authorization : hd['x-api-key'], process.env.AI_PROVIDER === 'groq' ? 'Bearer test-groq-key' : 'test-key');   // key is sent only server-side, in the provider's own header
  const r2 = await a.post('/api/subjects/' + subj.id + '/chat', { thread_id: r.body.thread_id, message: 'Why red and blue?' });
  const th = await a.get('/api/threads/' + r.body.thread_id);
  assert.equal(th.body.messages.length, 4);
  assert.equal(env.mock.calls.at(-1).body.messages.length, 3);
  assert.equal((await a.post('/api/subjects/' + subj.id + '/chat', { message: '   ' })).status, 400);
});

test('dashboard: only real data', async () => {
  const d = (await a.get('/api/dashboard')).body;
  assert.equal(d.subjects.length, 1); assert.equal(d.subjects[0].documents, 5);
  assert.equal(d.goals.length, 1); assert.equal(d.exams[0].name, 'Biology');
  assert.equal(d.tutor_activity.reduce((n, x) => n + x.tutor_messages, 0), 2);
});

test('isolation: another student cannot see or touch private data', async () => {
  assert.equal((await b.post('/api/auth/register', { name: 'Ben', email: 'ben@example.com', password: 'another pass' })).status, 201);
  const s = '/api/subjects/' + subj.id;
  for (const url of [s, s + '/documents', s + '/topics', s + '/threads', '/api/documents/' + doc.id, '/api/documents/' + doc.id + '/file']) assert.equal((await b.get(url)).status, 404, url);
  assert.equal((await b.del('/api/documents/' + doc.id)).status, 404);
  assert.equal((await b.del(s)).status, 404);
  assert.equal((await b.post(s + '/chat', { message: 'photosynthesis' })).status, 404);
  assert.equal((await b.post('/api/goals', { title: 'x', target_value: 5, subject_id: subj.id })).status, 400);
  assert.equal((await b.post(s + '/documents', {})).status, 404);
  const bs = (await b.post('/api/subjects', { name: 'Chemistry' })).body.subject;
  const bc = await b.post('/api/subjects/' + bs.id + '/chat', { message: 'photosynthesis chlorophyll', all_subjects: true });
  assert.equal(bc.status, 200); assert.equal(bc.body.sources.length, 0);
  assert.equal((await b.get('/api/dashboard')).body.recent_documents.length, 0);
});

test('check-in: validates, saves privately, informs tutor, reports support need', async () => {
  const g = await a.get('/api/checkin'); assert.equal(g.body.defs.likert.length, 11); assert.equal(g.body.answers, null);
  assert.equal((await a.put('/api/checkin', {})).status, 400);
  assert.equal((await a.put('/api/checkin', { likert: { anxiety: 9 } })).status, 400);
  assert.equal((await a.put('/api/checkin', { choices: { when_stuck: 'nonsense' } })).status, 400);
  const p = await a.put('/api/checkin', { likert: { anxiety: 5, blank: 5, growth: 2 }, choices: { support_style: 'Gentle encouragement' }, methods: ['Flashcards', 'Bogus'], text: { tell_us: 'I freeze in maths exams' } });
  assert.equal(p.status, 200); assert.equal(p.body.summary.needs_support, true); assert.equal(p.body.summary.scores.exam, 5);
  assert.deepEqual((await a.get('/api/checkin')).body.answers.methods, ['Flashcards']);
  await a.post('/api/subjects/' + subj.id + '/chat', { message: 'photosynthesis' });
  const sys = env.mock.calls.at(-1).body.system;
  assert.match(sys, /Gets anxious around tests/); assert.match(sys, /freeze in maths exams/); assert.doesNotMatch(sys, /needs_support|"anxiety"/);
  assert.equal((await b.get('/api/checkin')).body.answers, null);
});

test('diagnostic: generated, keys hidden, marked with real arithmetic, confidence vs ability, private', async () => {
  const g = await a.post('/api/subjects/' + subj.id + '/diagnostics');
  assert.equal(g.status, 201); const d = g.body.diagnostic;
  assert.equal(d.questions.length, 7);
  assert.equal(JSON.stringify(d).includes('answer_index'), false); assert.equal(JSON.stringify(d).includes('model_answer'), false);
  assert.equal((await a.post('/api/subjects/' + subj.id + '/diagnostics')).body.diagnostic.id, d.id);
  assert.equal((await b.post('/api/diagnostics/' + d.id + '/submit', { answers: {} })).status, 404);
  assert.equal((await b.get('/api/subjects/' + subj.id + '/diagnostics')).status, 404);
  const ans = { 1: { answer: 1, confidence: 5 }, 2: { answer: 'a long enough answer here', confidence: 3 }, 3: { answer: 0, confidence: 5 }, 4: { answer: 'another long answer text' }, 5: { answer: 1 }, 6: { answer: '' }, 7: { answer: 2 } };
  const s = await a.post('/api/diagnostics/' + d.id + '/submit', { answers: ans });
  assert.equal(s.status, 200); const r = s.body.diagnostic.result;
  assert.equal(r.total, 10); assert.equal(r.awarded, 6); assert.equal(r.percent, 60);
  assert.deepEqual(r.overconfident, [3]);
  assert.equal(r.per_question.find((q) => q.id === 4).uncertain, true);
  assert.equal(r.per_question.find((q) => q.id === 6).awarded, 0);
  assert.equal(r.levels.application.awarded, 0); assert.ok(r.gaps.length);
  assert.equal((await a.post('/api/diagnostics/' + d.id + '/submit', { answers: ans })).status, 409);
  await a.post('/api/subjects/' + subj.id + '/chat', { message: 'photosynthesis' });
  assert.match(env.mock.calls.at(-1).body.system, /Diagnostic score: 6\/10/);
});

test('admin: role-gated, manages accounts, cannot read student content', async () => {
  const { db } = require('../server/db');
  const adm = client(env.base);
  await adm.post('/api/auth/register', { name: 'Admin', email: 'admin@example.com', password: 'admin-password' });
  assert.equal((await adm.get('/api/admin/users')).status, 403);
  db.prepare("UPDATE users SET role='admin' WHERE email='admin@example.com'").run();
  const list = await adm.get('/api/admin/users');
  assert.equal(list.status, 200); assert.ok(list.body.users.length >= 3);
  assert.equal(JSON.stringify(list.body).includes('password'), false);
  assert.equal((await b.get('/api/admin/users')).status, 403);
  assert.equal((await adm.get('/api/documents/' + doc.id)).status, 404);
  const ben = list.body.users.find((u) => u.email === 'ben@example.com');
  assert.equal((await adm.post('/api/admin/users/' + ben.id + '/disable')).status, 200);
  assert.equal((await b.get('/api/me')).status, 401);
  assert.equal((await client(env.base).post('/api/auth/login', { email: 'ben@example.com', password: 'another pass' })).status, 403);
  assert.equal((await adm.post('/api/admin/users/' + ben.id + '/enable')).status, 200);
  assert.equal((await adm.post('/api/admin/users/' + ben.id + '/reset-password', { password: 'short' })).status, 400);
  assert.equal((await adm.post('/api/admin/users/' + ben.id + '/reset-password', { password: 'brand-new-pass' })).status, 200);
  assert.equal((await client(env.base).post('/api/auth/login', { email: 'ben@example.com', password: 'brand-new-pass' })).status, 200);
  const me = list.body.users.find((u) => u.email === 'admin@example.com');
  assert.equal((await adm.del('/api/admin/users/' + me.id)).status, 400);
  assert.equal((await adm.del('/api/admin/users/' + ben.id)).status, 200);
  assert.equal((await adm.put('/api/account/password', { current: 'wrong', next: 'whatever-123' })).status, 403);
  assert.equal((await adm.put('/api/account/password', { current: 'admin-password', next: 'whatever-123' })).status, 200);
});

test('delete: file removed from disk, knowledge base cleaned', async () => {
  const fs = require('fs');
  const before = (await a.get('/api/subjects/' + subj.id + '/documents')).body.documents.length;
  const dl = await a.get('/api/documents/' + doc.id + '/file'); assert.equal(dl.status, 200);
  assert.equal((await a.del('/api/documents/' + doc.id)).status, 200);
  assert.equal((await a.get('/api/documents/' + doc.id)).status, 404);
  assert.equal((await a.get('/api/subjects/' + subj.id + '/documents')).body.documents.length, before - 1);
  const up = require('path').join(env.dir, 'uploads');
  const filesLeft = () => fs.readdirSync(up).flatMap((u) => fs.readdirSync(require('path').join(up, u))).length;
  assert.equal(filesLeft(), before - 1);
  assert.equal((await a.del('/api/subjects/' + subj.id)).status, 200);
  assert.equal(filesLeft(), 0);
  assert.equal((await a.get('/api/subjects')).body.subjects.length, 0);
  assert.equal((await a.get('/api/goals')).body.goals.length, 1 - 1 + 0 || 0);
});
