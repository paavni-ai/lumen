const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { boot, client, waitFor, makePdf } = require('./helpers');

let env, a, b, sid, sid2, db, T, PF;
before(async () => {
  env = await boot({ ai: false });
  db = require('../server/db'); T = require('../server/twin'); PF = require('../server/performance');
  a = client(env.base); b = client(env.base);
  await a.post('/api/auth/register', { name: 'Ana', email: 'ana@example.com', password: 'correct horse' });
  await b.post('/api/auth/register', { name: 'Ben', email: 'ben@example.com', password: 'correct horse' });
  sid = (await a.post('/api/subjects', { name: 'Maths' })).body.subject.id;
  sid2 = (await a.post('/api/subjects', { name: 'Chemistry' })).body.subject.id;
});
after(() => env.close());

test('BRD fixtures: weighted grade, target, GPA, invalid inputs', async () => {
  const w = PF.weighted([{ score: 80, max: 100, weight: 40 }, { score: null, max: 100, weight: 60 }]);
  assert.equal(w.current, 80); assert.equal(w.markedWeight, 40); assert.equal(w.remainingWeight, 60); assert.equal(w.securedPoints, 32);
  assert.equal(Math.round(((85 - w.securedPoints) / w.remainingWeight) * 1000000) / 10000, 88.3333, 'T-05: 80/100 at 40% and a target of 85% needs 88.33% on the remaining 60%');
  assert.equal(PF.weighted([]).current, null, 'no marks means no grade, not 0');
  assert.equal(PF.weighted([{ score: 5, max: 0, weight: 10 }]).invalid, true);
  assert.equal(PF.weighted([{ score: 5, max: 10, weight: 70 }, { score: 5, max: 10, weight: 40 }]).weightsExceed100, true);
  const bands = [{ min: 90, label: 'A', points: 4 }, { min: 80, label: 'B', points: 3 }, { min: 0, label: 'F', points: 0 }];
  const g = PF.gpa([{ name: 'X', pct: 95, credits: 3, bands }, { name: 'Y', pct: 85, credits: 2, bands }]);
  assert.equal(g.gpa, 3.6, 'T-06: 4 x 3 + 3 x 2 over 5 credits');
  const g2 = PF.gpa([{ name: 'X', pct: 95, credits: 3, bands }, { name: 'NoCredits', pct: 90, credits: null, bands }, { name: 'NoScale', pct: 90, credits: 3, bands: null }, { name: 'NoMarks', pct: null, credits: 3, bands }]);
  assert.equal(g2.gpa, 4); assert.equal(g2.excluded.length, 3); assert.deepEqual(g2.excluded.map((x) => x.reason), ['No credits set', 'No grade scale chosen', 'No marked assessments yet']);
  assert.equal(PF.gpa([]).gpa, null, 'zero credits means no GPA');
});

test('Performance Lab reflects recorded marks, scale, credits and exam evidence; empty accounts show honest no-data', async () => {
  const empty = (await b.get('/api/performance')).body; assert.equal(empty.empty, true); assert.equal(empty.gpa.gpa, null);
  const p0 = (await a.get('/api/performance')).body; assert.equal(p0.subjects.find((s) => s.name === 'Maths').grade.pct, null, 'a subject with no marks has no grade');
  const sc = (await a.post('/api/scales', { name: 'AU', bands: [{ min: 85, label: 'HD', points: 7 }, { min: 50, label: 'P', points: 4 }, { min: 0, label: 'F', points: 0 }] })).body.scale;
  await a.put('/api/subjects/' + sid + '/academics', { scale_id: sc.id, credits: 6 });
  await a.post('/api/subjects/' + sid + '/marks', { name: 'Test 1', score: 80, max: 100, weight: 40, date: '2026-03-01' });
  await a.post('/api/subjects/' + sid + '/marks', { name: 'Final', max: 100, weight: 60 });
  const p = (await a.get('/api/performance')).body, m = p.subjects.find((s) => s.name === 'Maths');
  assert.equal(m.grade.pct, 80); assert.equal(m.grade.remainingWeight, 60); assert.equal(m.grade.letter, 'P'); assert.equal(m.grade.provenance, 'calculated');
  assert.equal(p.gpa.gpa, 4); assert.equal(p.gpa.excluded.length, 1, 'Chemistry has no marks');
  assert.equal(m.trend.length, 1); assert.equal(m.practice.attempts, 0);
  assert.equal((await b.get('/api/subjects/' + sid + '/performance')).status, 404);
  // practice evidence feeds mastery only after enough scored answers
  const bank = (await a.post('/api/subjects/' + sid + '/banks', { name: 'B' })).body.bank, ids = [];
  for (let i = 0; i < 4; i++) ids.push((await a.post('/api/banks/' + bank.id + '/questions', { type: 'truefalse', stem: 'Statement number ' + i + ' is true', answer: 'true', marks: 1, topic: 'Algebra' })).body.question.id);
  const at = (await a.post('/api/subjects/' + sid + '/attempts', { question_ids: ids })).body.attempt;
  await a.post('/api/attempts/' + at.id + '/submit', { answers: { [ids[0]]: 'true', [ids[1]]: 'false', [ids[2]]: 'false', [ids[3]]: 'false' } });
  const p2 = (await a.get('/api/performance')).body, m2 = p2.subjects.find((s) => s.name === 'Maths');
  assert.equal(m2.practice.attempts, 1); assert.equal(m2.practice.avgPct, 25);
  assert.equal(m2.mastery.weak[0].topic, 'Algebra'); assert.equal(m2.mastery.weak[0].n, 4); assert.ok(p2.weak.some((w) => w.topic === 'Algebra' && w.subject === 'Maths'));
});

test('weekly recap and personal bests come only from real saved events', async () => {
  const r0 = (await b.get('/api/performance/recap')).body; assert.equal(r0.hasData, false); assert.equal(r0.bests, null);
  const r = (await a.get('/api/performance/recap')).body; assert.equal(r.hasData, true); assert.equal(r.thisWeek.practice, 1); assert.equal(r.bests.longestStreak, 1);
  const ach = (await a.get('/api/performance/achievements')).body; assert.ok(ach.earned.some((e) => e.key === 'practice_pathfinder')); assert.match(ach.note, /do not change grades/);
  assert.equal((await b.get('/api/performance/achievements')).body.earned.length, 0);
});

test('library: upload, organise, search names/tags/text, preview, move subject, isolation, one-off milestone', async () => {
  const pdf = makePdf ? await makePdf(['Photosynthesis converts light into chemical energy.', 'Chlorophyll absorbs red and blue light.']) : null;
  const up = await a.upload('/api/subjects/' + sid2 + '/documents', [['plants.txt', 'Photosynthesis converts light into chemical energy.\nChlorophyll absorbs red and blue light.', 'text/plain'], ['notes.txt', 'Unrelated algebra revision sheet', 'text/plain']]);
  const [d1, d2] = up.body.results.map((r) => r.document.id);
  await waitFor(async () => (await a.get('/api/documents/' + d1)).body.document.status === 'ready' && (await a.get('/api/documents/' + d2)).body.document.status === 'ready');
  const topic = (await a.post('/api/subjects/' + sid2 + '/topics', { name: 'Photosynthesis' })).body.topic;
  const fold = (await a.post('/api/folders', { name: 'Biology reading' })).body.folder;
  assert.equal((await a.post('/api/folders', { name: 'biology reading' })).status, 409);
  const x0 = (await a.get('/api/game/summary')).body.xp;
  const m = (await a.put('/api/documents/' + d1 + '/meta', { title: 'Plant energy', tags: ['Biology', 'biology', 'energy'], folder_id: fold.id, topic_id: topic.id })).body;
  assert.deepEqual(m.document.tags, ['biology', 'energy']); assert.equal(m.game.xp, 5); assert.equal((await a.get('/api/game/summary')).body.xp, x0 + 5);
  const m2 = (await a.put('/api/documents/' + d2 + '/meta', { tags: ['algebra'], folder_id: fold.id })).body; assert.equal(m2.game, null, 'the first-resource milestone is one-off');
  assert.equal((await a.put('/api/documents/' + d1 + '/meta', { tags: new Array(13).fill('x').map((x, i) => x + i) })).status, 400);
  assert.equal((await a.put('/api/documents/' + d1 + '/meta', { topic_id: 99999 })).status, 404);
  assert.equal((await b.put('/api/documents/' + d1 + '/meta', { title: 'hijack' })).status, 404);
  const find = async (qs) => (await a.get('/api/library?' + qs)).body.documents.map((d) => d.id);
  assert.deepEqual(await find('q=chlorophyll'), [d1], 'finds text inside the file'); assert.deepEqual(await find('q=plant'), [d1], 'finds by title'); assert.deepEqual(await find('tag=algebra'), [d2]);
  assert.equal((await find('folder_id=' + fold.id)).length, 2); assert.deepEqual(await find('subject_id=' + sid), []); assert.deepEqual(await find('topic_id=' + topic.id), [d1]);
  assert.deepEqual(await find('q=' + encodeURIComponent('100%_')), [], 'wildcards are escaped');
  assert.deepEqual((await b.get('/api/library?q=chlorophyll')).body.documents, [], 'search never crosses accounts');
  const pv = (await a.get('/api/documents/' + d1 + '/preview')).body; assert.match(pv.pages[0].text, /Photosynthesis/); assert.equal(pv.inline, false);
  assert.equal((await a.get('/api/documents/' + d1 + '/view')).status, 415, 'text files are not served inline');
  assert.equal((await b.get('/api/documents/' + d1 + '/preview')).status, 404);
  // moving subjects keeps text searchable under the new subject and drops the stale topic link
  const mv = (await a.put('/api/documents/' + d1 + '/meta', { subject_id: sid })).body.document; assert.equal(mv.subject_id, sid); assert.equal(mv.topic_id, null);
  assert.equal(db.get('SELECT COUNT(*) AS n FROM chunks WHERE document_id=? AND subject_id=?', d1, sid).n > 0, true);
  // folder deletion keeps files
  await a.del('/api/folders/' + fold.id); assert.equal((await a.get('/api/library')).body.documents.length, 2);
  assert.equal((await b.del('/api/folders/' + fold.id)).status, 404);
  assert.equal((await a.get('/api/documents/' + d2 + '/file')).status, 200);
});

test('Home: empty accounts see an honest starter path; active accounts see real agenda, due cards, next action', async () => {
  const h0 = (await b.get('/api/home')).body;
  assert.equal(h0.counts.subjects, 0); assert.equal(h0.onboarding.complete, false); assert.ok(h0.onboarding.steps.every((s) => s.done === false));
  assert.equal(h0.game.xp, 0); assert.equal(h0.game.streak.current, 0); assert.equal(h0.agenda.tasks.length, 0); assert.equal(h0.study.weeklyGoalMin, null);
  assert.match(h0.next ? h0.next.text : '', /subject/i);
  const t = T.today(0);
  await a.post('/api/tasks', { title: 'Finish worksheet', due_date: t, subject_id: sid });
  await a.post('/api/tasks', { title: 'Overdue lab', due_date: T.addDays(t, -3) });
  await a.post('/api/subjects/' + sid + '/flashcards', { front: 'Derivative of x^2', back: '2x' });
  await a.put('/api/subjects/' + sid, { name: 'Maths', exam_date: T.addDays(t, 10) });
  const h = (await a.get('/api/home')).body;
  assert.equal(h.agenda.tasks.length, 1); assert.equal(h.agenda.overdue[0].title, 'Overdue lab'); assert.equal(h.study.dueCards, 0); assert.equal(h.study.newCards, 1);
  assert.equal(h.agenda.exams[0].days, 10); assert.equal(h.subjects.find((s) => s.name === 'Maths').current, 80);
  assert.match(h.next.text, /past due/, 'overdue work is the next action');
  assert.ok(h.recent.length > 0);
  assert.equal(JSON.stringify(h0).includes('Finish worksheet'), false, 'no data leaks between accounts');
});

test('account export contains only your records; deletion needs password + confirmation and removes files and data', async () => {
  const ex = (await a.get('/api/account/export')); assert.equal(ex.status, 200);
  const data = typeof ex.body === 'string' ? JSON.parse(ex.body) : ex.body;
  assert.equal(data.account.email, 'ana@example.com'); assert.ok(data.tasks.length >= 2 && data.xp_ledger.length > 0 && data.documents.length === 2);
  assert.ok(!JSON.stringify(data).includes('password_hash') && !JSON.stringify(data).includes('storage_path') && !JSON.stringify(data).includes('ben@example.com'));
  assert.equal((await b.del('/api/account')).status, 403);
  assert.equal((await b.post('/api/auth/login', { email: 'ben@example.com', password: 'correct horse' })).status, 200);
  const id = db.get("SELECT id FROM users WHERE email='ana@example.com'").id;
  const files = db.all('SELECT storage_path FROM documents WHERE user_id=?', id).map((d) => require('../server/util').storedPath(d.storage_path));
  assert.ok(files.length === 2 && files.every((f) => require('fs').existsSync(f)));
  const call = (body) => fetch(env.base + '/api/account', { method: 'DELETE', headers: { 'x-requested-with': 'lumen', 'content-type': 'application/json', cookie: a.cookie ? a.cookie() : '' }, body: JSON.stringify(body) });
  assert.equal((await a.request('DELETE', '/api/account', { password: 'wrong password', confirm: 'DELETE' })).status, 403);
  assert.equal((await a.request('DELETE', '/api/account', { password: 'correct horse' })).status, 400);
  assert.equal((await a.request('DELETE', '/api/account', { password: 'correct horse', confirm: 'DELETE' })).status, 200);
  assert.equal(db.get('SELECT COUNT(*) AS n FROM users WHERE id=?', id).n, 0);
  for (const t of ['xp_ledger', 'tasks', 'notes', 'flashcards', 'attempts', 'documents', 'quest_instances', 'achievements_earned', 'focus_sessions', 'marks']) assert.equal(db.get('SELECT COUNT(*) AS n FROM ' + t + ' WHERE user_id=?', id).n, 0, t + ' emptied');
  assert.ok(files.every((f) => !require('fs').existsSync(f)), 'uploaded files removed');
  assert.equal((await a.get('/api/home')).status, 401);
});
