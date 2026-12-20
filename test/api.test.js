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
test('upload: txt/docx/pptx/pdf extracted with pages and searchable; no AI is ever called', async () => {
  const callsBefore = env.mock ? env.mock.calls.length : 0;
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
  assert.ok(docs.every((d) => /searchable/.test(d.status_detail)), 'every document says its text is searchable');
  doc = byName['paper.pdf'];
  const full = await a.get('/api/documents/' + doc.id);
  assert.match(full.body.text[1].text, /DNA replication/); assert.equal(full.body.text[1].unit, 2);
  assert.equal((await a.get('/api/subjects/' + subj.id + '/topics')).body.topics.length, 0, 'no topics are invented from uploads');
  assert.equal(env.mock ? env.mock.calls.length : 0, callsBefore, 'no AI provider was contacted, even with a key and a provider available');
  assert.equal(ids.length, 4);
});

test('upload: invalid files are rejected with clear errors', async () => {
  const r = await a.upload('/api/subjects/' + subj.id + '/documents', [['evil.exe', 'MZ', 'application/octet-stream'], ['fake.pdf', 'not a pdf', 'application/pdf'], ['empty.txt', '', 'text/plain']]);
  assert.equal(r.status, 400);
  assert.ok(r.body.results.every((x) => x.error)); assert.match(r.body.results[0].error, /Unsupported/); assert.match(r.body.results[1].error, /valid PDF/);
});

test('upload: images and scans are stored and viewable, and honestly not searchable', async () => {
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGNgYGD4DwABBAEAHzFmEQAAAABJRU5ErkJggg==', 'base64');
  const r = await a.upload('/api/subjects/' + subj.id + '/documents', [['scan.png', png, 'image/png']]);
  const id = r.body.results[0].document.id;
  const d = await waitFor(async () => { const x = (await a.get('/api/documents/' + id)).body; return x.document.status === 'ready' ? x : null; });
  assert.deepEqual(d.text, []); assert.match(d.document.status_detail, /not searchable/);
  assert.equal((await a.get('/api/documents/' + id + '/file')).status, 200, 'the image can still be opened');
});

test('isolation: another student cannot see or touch private data', async () => {
  assert.equal((await b.post('/api/auth/register', { name: 'Ben', email: 'ben@example.com', password: 'another pass' })).status, 201);
  const s = '/api/subjects/' + subj.id;
  for (const url of [s, s + '/documents', s + '/topics', '/api/documents/' + doc.id, '/api/documents/' + doc.id + '/file']) assert.equal((await b.get(url)).status, 404, url);
  assert.equal((await b.del('/api/documents/' + doc.id)).status, 404);
  assert.equal((await b.del(s)).status, 404);
  assert.equal((await b.post('/api/goals', { title: 'x', target_value: 5, subject_id: subj.id })).status, 400);
  assert.equal((await b.post(s + '/documents', {})).status, 404);
  const bs = (await b.post('/api/subjects', { name: 'Chemistry' })).body.subject;
  assert.equal((await b.get('/api/subjects/' + bs.id + '/documents')).body.documents.length, 0);
  assert.equal((await b.get('/api/library?q=photosynthesis')).body.documents.length, 0, 'library search never returns another student\'s files');
});

test('check-in: validates, saves privately, reports support need', async () => {
  const g = await a.get('/api/checkin'); assert.equal(g.body.defs.likert.length, 11); assert.equal(g.body.answers, null);
  assert.equal((await a.put('/api/checkin', {})).status, 400);
  assert.equal((await a.put('/api/checkin', { likert: { anxiety: 9 } })).status, 400);
  assert.equal((await a.put('/api/checkin', { choices: { when_stuck: 'nonsense' } })).status, 400);
  const p = await a.put('/api/checkin', { likert: { anxiety: 5, blank: 5, growth: 2 }, choices: { support_style: 'Gentle encouragement' }, methods: ['Flashcards', 'Bogus'], text: { tell_us: 'I freeze in maths exams' } });
  assert.equal(p.status, 200); assert.equal(p.body.summary.needs_support, true); assert.equal(p.body.summary.scores.exam, 5);
  assert.deepEqual((await a.get('/api/checkin')).body.answers.methods, ['Flashcards']);
  assert.equal((await b.get('/api/checkin')).body.answers, null);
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
