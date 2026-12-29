const { test, before } = require('node:test');
const assert = require('node:assert/strict');
let pathways;
before(async () => { pathways = await import('../public/js/pathways.mjs'); });

function node(id, requires = [], priority = 1, done = false) {
  return { id, requires, priority, done, name:'Topic ' + id, needed_by:[], sort:id, level:'easy' };
}

test('forecast uses local calendar days, misses and separate intervals', () => {
  const today = '2026-03-05';
  const cards = [
    { last_reviewed:'2026-03-04 23:30:00', reps:1, interval_days:1 },
    { last_reviewed:'2026-03-02 14:00:00', reps:3, interval_days:2 },
    { last_reviewed:'2026-03-04 23:30:00', reps:0, interval_days:1 },
    { last_reviewed:null }
  ];
  const series = pathways.forecast(cards, today, -630);
  assert.deepEqual(series.map(x => x.days), [0,3,7,14]);
  for (const { days, recall } of series) {
    assert.equal(recall, (Math.pow(.9,days) + Math.pow(.9,(2+days)/2))/3);
  }
  assert.deepEqual(pathways.forecast([{last_reviewed:null}], today), []);
});

test('difficulty changes with mastery, risk, declining scores, corrections and gaps', () => {
  const level = (evidence, recall) => pathways.difficulty(evidence, recall)[0];
  assert.equal(level({mastery:null}), 'easy');
  assert.equal(level({mastery:.49}), 'easy');
  assert.equal(level({mastery:.5}), 'medium');
  assert.equal(level({mastery:.75}), 'hard');
  assert.equal(level({mastery:.8}, .45), 'easy');
  for (const extra of [{trend:'declining'}, {gap:true}, {due:2}]) {
    assert.equal(level({mastery:.95, ...extra}), 'medium');
  }
  assert.equal(level({mastery:.94, lapses:1}), 'easy');
});

test('goal path keeps shared prerequisites once, honours risk within ready tiers and excludes unrelated topics', () => {
  const goal = node(4, [2,3], 10);
  const all = [node(1), node(2, [1]), node(3, [1], 5), goal, node(5, [], 15)];
  const { steps, tree, blocked } = pathways.pathway(all, goal);
  assert.deepEqual(steps.map(n => n.id), [1,3,2,4]);
  assert.deepEqual(tree.filter(x => x.shared).map(x => x.node.id), [1]);
  assert.deepEqual(blocked, []);
  assert.equal(pathways.pathway(all).steps[0].id, 5);
});

test('cycles and missing references cannot be scheduled', () => {
  const all = [node(1,[2]), node(2,[1]), node(3,[99]), node(4)];
  const { steps, blocked } = pathways.pathway(all);
  assert.deepEqual(steps.map(n => n.id), [4]);
  assert.deepEqual(blocked.map(n => n.id), [1,2,3]);
  assert.equal(pathways.pathway(all, all[0]).tree.length, 3);
});

test('done foundations unblock the goal while measured gaps can still trigger review', () => {
  const done = node(1, [], 0, true), goal = node(2,[1]);
  assert.deepEqual(pathways.pathway([done, goal],goal).steps, [goal]);
  done.priority = 7;
  assert.deepEqual(pathways.pathway([done, goal],goal).steps, [done,goal]);
});

test('schedule retains existing work, skips rest and stops at exams across year boundary', () => {
  const tasks = [{ kind:'revision', topic:'TOPIC 1', due_date:'2026-12-31', status:'todo' },
    { kind:'revision', topic:'Topic 2', due_date:'2026-12-30', status:'done' }];
  const rows = pathways.schedule([node(1),node(2,[1]),node(3,[2])], '2026-12-30', [{day:'2027-01-01'}], '2027-01-03', tasks);
  assert.deepEqual(rows.map(x => x.due), ['2026-12-31','2027-01-02',null]);
  assert.equal(rows[0].task, tasks[0]);
  assert.equal(rows[1].task, undefined);
});

test('far-off tasks delay only dependent topics and flag conflicting prior plans', () => {
  const tasks = [{kind:'revision',topic:'Topic 1',due_date:'2027-01-20'},
    {kind:'revision',topic:'Topic 4',due_date:'2027-01-19'}];
  const rows = pathways.schedule([node(1),node(2,[1]),node(3),node(4,[1])], '2027-01-15', [], null, tasks);
  assert.deepEqual(rows.map(x => x.due), ['2027-01-20','2027-01-21','2027-01-15','2027-01-19']);
  assert.equal(rows[3].conflict, true);
});

test('archived retention and unused bank topics do not silently create steps', () => {
  const nodes = pathways.enrich({
    graph:{nodes:[{...node(1),name:'Topic One'}]},
    signals:{revision:[{topic:'topic   one', mastery:.8}, {topic:'Topic Two', mastery:.2}], retention:[{topic:'Archived', retention:.1}]},
    banks:{topics:[{topic:'Archived'}, {topic:'Topic One',n:3}]},
    cards:{cards:[],today:'2026-01-15'}
  });
  assert.deepEqual(nodes.map(n => n.name), ['Topic One','Topic Two']);
  assert.equal(nodes[0].bank.n, 3);
  assert.equal(nodes[1].extra, true);
  assert.equal(nodes[0].level, 'hard');
});

test('booklet key preserves numeric tolerance, zero answers and option labels', async () => {
  const { bankPrompt } = await import('../public/js/pathway-booklet.mjs');
  assert.equal(bankPrompt({type:'numeric', answer:'0', options:{tol:.05}}).answer, '0 ± 0.05');
  assert.equal(bankPrompt({type:'mcq', answer:'0', options:['True','False']}).answer, 'A. True');
  assert.equal(bankPrompt({type:'long', answer:null}).answer, null);
});

test('booklet selects due items, removes repeated prompts and prefers matching difficulty', async () => {
  const { bookletRows } = await import('../public/js/pathway-booklet.mjs');
  const plan = [{node:node(1)}, {node:node(2)}];
  const cards = [{topic:'Topic 1', prompt:'New card'}, {topic:'Topic 1', prompt:'Due card', overdue:true}];
  const mistakes = [{topic:'Topic 1', question:'Due card', due:true}];
  const bank = [{topic:'Topic 1', stem:'Stretch', difficulty:'hard'}, {topic:'TOPIC 1', stem:'Diagnostic', difficulty:'easy'}];
  const rows = bookletRows(plan, cards, mistakes, bank);
  assert.deepEqual(rows[0].prompts.map(p => p.prompt), ['Due card','Diagnostic']);
  assert.equal(rows[1].prompts[0].number, 3);
  assert.equal(rows[1].prompts[0].answer, undefined);
});

test('guided practice validates numeric responses and checks exact choices without guessing prose', async () => {
  const { checkPrompt } = await import('../public/js/pathway-session.mjs');
  const decimal = {numeric:{expected:-12.5, tolerance:.1}};
  for (const bad of ['', '2,3', '0xA', '1e999', '12 days']) assert.throws(() => checkPrompt(decimal, bad));
  assert.equal(checkPrompt(decimal, '−12.6'), true);
  assert.equal(checkPrompt(decimal, '-12.61'), false);
  assert.equal(checkPrompt({numeric:{expected:1000,tolerance:0}},'1,000'), true);
  assert.equal(checkPrompt({choices:['True','False'], answer:'false'},'False'), true);
  assert.equal(checkPrompt({choices:['A. Sun','B. Moon'], answer:'A. Sun'},'B. Moon'), false);
  assert.equal(checkPrompt({answer:'Explain'},'Explain'), null);
});

test('session allows one judgement per reveal, retries misses and preserves first-pass scores', async () => {
  const { createSession } = await import('../public/js/pathway-session.mjs');
  const session = createSession([{answer:'A'}, {numeric:{expected:0,tolerance:0}}]);
  session.advance(true);
  assert.equal(session.state.position, 1);
  session.reveal('B', true);
  assert.throws(() => session.advance());
  session.advance(false);
  session.reveal('0');
  session.advance(false);
  assert.equal(session.report().first.length, 1);
  assert.equal(session.report().confidentMisses.length, 1);
  session.retry();
  assert.equal(session.state.total, 1);
  assert.equal(session.state.feedback, null);
  session.reveal('A');
  session.advance(true);
  session.retry();
  assert.equal(session.state.current, undefined);
  assert.equal(session.report().first.length, 1);
  assert.equal(session.report().recovered.length, 1);
  assert.equal(session.report().missed.length, 0);
});
