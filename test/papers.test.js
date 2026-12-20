const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { boot, client, waitFor } = require('./helpers');

let env, a, b, sid, papers = [], PP;
const paper = (n) => [
  'Biology Paper ' + n, '', 'Question 1 Define osmosis. [2]', '2 Explain how enzymes speed up reactions. [4]', '(a) State the role of the active site. [2]',
  '3 Calculate the magnification of a cell drawn 5 cm long, actual length 50 micrometres. (3 marks)', n === 3 ? '4 Describe the structure of DNA. [5]' : '4 Discuss the ethical issues of genetic engineering. [6]', ''].join('\n');
before(async () => {
  env = await boot({ ai: false });
  PP = require('../server/papers');
  a = client(env.base); b = client(env.base);
  await a.post('/api/auth/register', { name: 'Ana', email: 'ana@example.com', password: 'correct horse' });
  await b.post('/api/auth/register', { name: 'Ben', email: 'ben@example.com', password: 'correct horse' });
  sid = (await a.post('/api/subjects', { name: 'Biology' })).body.subject.id;
  for (const n of ['Osmosis', 'Enzymes', 'Genetic engineering', 'DNA structure', 'Photosynthesis']) await a.post('/api/subjects/' + sid + '/topics', { name: n });
});
after(() => env.close());

test('heuristic splitter: numbering, sub-parts, marks, command words, formats', () => {
  const qs = PP.splitQuestions([{ unit: 1, text: paper(1) }]);
  assert.equal(qs.length, 4); assert.ok(qs[1].text.includes('active site'), 'sub-part stays with its parent');
  assert.equal(PP.marksOf(qs[1].text), 6, 'sub-part marks are summed'); assert.equal(PP.marksOf(qs[2].text), 3); assert.equal(PP.marksOf('no marks here'), null);
  assert.equal(PP.commandOf(qs[0].text), 'define'); assert.equal(PP.commandOf(qs[3].text), 'discuss');
  assert.equal(PP.formatOf(qs[2].text, 3, 'calculate'), 'calculation'); assert.equal(PP.formatOf(qs[3].text, 6, 'discuss'), 'extended response');
  assert.equal(PP.formatOf('Which is correct?\nA. one\nB. two\nC. three\nD. four', 1, null), 'multiple choice');
  assert.equal(PP.splitQuestions([{ unit: 1, text: 'Some random text 42 about nothing\nand more' }]).length, 0);
});

test('link, parse, correct topics, and analyse with honest confidence and limits', async () => {
  for (let i = 1; i <= 3; i++) {
    const up = await a.upload('/api/subjects/' + sid + '/documents', [['paper' + i + '.txt', paper(i), 'text/plain']]);
    const id = up.body.results[0].document.id;
    await waitFor(async () => (await a.get('/api/documents/' + id)).body.document.status === 'ready');
    const pp = (await a.post('/api/subjects/' + sid + '/papers', { document_id: id, label: 'Paper ' + (2020 + i), year: 2020 + i })).body.paper; papers.push(pp);
    const parsed = (await a.post('/api/papers/' + pp.id + '/parse', {})).body; assert.equal(parsed.found, 4);
  }
  assert.equal((await a.post('/api/subjects/' + sid + '/papers', { document_id: 99999 })).status, 404);
  assert.equal((await b.post('/api/papers/' + papers[0].id + '/parse', {})).status, 404);
  assert.equal((await b.get('/api/papers/' + papers[0].id)).status, 404);
  const d = (await a.get('/api/papers/' + papers[0].id)).body.questions; assert.equal(d.length, 4);
  assert.equal(d.find((q) => q.number === '1').topic, 'Osmosis'); assert.equal(d.find((q) => q.number === '1').topic_by, 'auto'); assert.equal(d.find((q) => q.number === '3').topic, null);
  // learner fixes the unmapped question; user edits are protected from a blind re-parse
  const q3 = d.find((x) => x.number === '3');
  const fixed = (await a.put('/api/paper-questions/' + q3.id, { topic: 'Cell size' })).body.question; assert.equal(fixed.topic_by, 'user');
  assert.equal((await a.post('/api/papers/' + papers[0].id + '/parse', {})).status, 409);
  assert.equal((await b.put('/api/paper-questions/' + q3.id, { topic: 'x' })).status, 404);
  const an = (await a.get('/api/subjects/' + sid + '/paper-analysis')).body;
  assert.equal(an.analysed, 3, 'only papers with mapped questions count'); assert.equal(an.confidence, 'low'); assert.notEqual(an.confidence, 'high');
  const osm = an.topics.find((t) => t.topic === 'Osmosis'); assert.equal(osm.papers, 3); assert.equal(osm.marks, 6); assert.equal(osm.ofPapers, 3);
  const ge = an.topics.find((t) => t.topic === 'Genetic engineering'); assert.equal(ge.papers, 2); assert.equal(ge.marks, 12);
  assert.ok(an.topics.find((t) => t.topic === 'DNA structure').papers === 1);
  assert.ok(an.notSeen.includes('Photosynthesis'), 'curriculum topic never seen is reported separately');
  assert.equal(an.topics.find((t) => t.topic === 'Cell size').marks, 3);
  assert.ok(an.limitations.some((l) => /not a forecast/.test(l))); assert.ok(an.limitations.some((l) => /fewer than 4/.test(l)));
  assert.ok(an.commandWords.find((c) => c.name === 'define').count === 3); assert.ok(an.formats.length >= 3);
  assert.ok(!/"(probab|chance|likelihood)/i.test(JSON.stringify(an)), 'no probability fields exist');
  const cmp = (await a.get('/api/subjects/' + sid + '/paper-compare?a=' + papers[1].id + '&b=' + papers[2].id)).body;
  assert.equal(cmp.topics.find((t) => t.topic === 'DNA structure').change, 5); assert.equal(cmp.topics.find((t) => t.topic === 'Genetic engineering').change, -6);
  assert.equal((await b.get('/api/subjects/' + sid + '/paper-analysis')).status, 404);
});

test('a single paper is flagged as insufficient evidence; deleting a paper keeps the file', async () => {
  const s2 = (await a.post('/api/subjects/' + sid + '/papers', { document_id: 1 })).status; // already linked
  assert.equal(s2, 409);
  await a.del('/api/papers/' + papers[1].id); await a.del('/api/papers/' + papers[2].id);
  const an = (await a.get('/api/subjects/' + sid + '/paper-analysis')).body;
  assert.equal(an.analysed, 1); assert.equal(an.confidence, 'insufficient'); assert.equal(an.notSeen.length, 0, 'no "neglected" claims from one paper');
  assert.equal((await a.get('/api/subjects/' + sid + '/documents')).body.documents.length, 3);
});
