const { test, before } = require('node:test');
const assert = require('node:assert/strict');

let hub;
before(async () => { hub = await import('../public/js/exam-hub.mjs'); });
const today = '2028-02-26';
const day = offset => new Date(Date.parse(today) + offset * 86400000).toISOString().slice(0, 10);
const sitting = { type: 'event', kind: 'exam', day: day(3), id: 1, subject_id: 7, start: '09:00', end: '10:00' };

test('preserve separate occurrences, task and event identities, and unassigned exams', () => {
  const subjects = [{ id: 7, exam_date: day(3) }, { id: 8, archived: 1, exam_date: today },
    { id: 9, exam_date: day(200) }, { id: 10, exam_date: day(2) }];
  const items = [sitting, { ...sitting, day: day(4) }, { ...sitting, type: 'task' },
    { ...sitting, subject_id: 10, day: day(2), type: 'task', status: 'done' },
    { ...sitting, subject_id: 8 }, { ...sitting, day: day(-1) }, { ...sitting, kind: 'study' },
    { ...sitting, subject_id: null, day: today }, { ...sitting, type: 'exam' }];
  const list = hub.examRoster(subjects, items, today);
  assert.deepEqual(list.map(e => e.subject_id), [null, 7, 7, 7, 9]);
  assert.equal(new Set(list.map(e => e.key)).size, list.length);
  assert.equal(hub.chooseSitting(subjects, list, {}).exam, list[1]);
  assert.equal(hub.chooseSitting(subjects, list, { subject: '7', sitting: list[3].key }).exam, list[3]);
  assert.equal(hub.chooseSitting(subjects, list, { subject: '9', sitting: list[3].key }).exam, list[4]);
  assert.equal(hub.chooseSitting(subjects, list, { subject: '10' }).exam, undefined);
});

test('distinguish timed clashes, shared days, adjacent exams and deadlines', () => {
  const exam = { ...sitting, key: 'main' };
  const others = [['08:00', '09:00'], ['08:45', '09:01'], ['09:20', null], [null, null],
    ['09:00', '10:00'], ['09:55', '11:00'], ['10:00', '11:00']].map(([start, end], key) =>
    ({ ...sitting, key, start, end }));
  assert.deepEqual(hub.neighbours([exam, ...others, { ...sitting, day: today }], exam).map(e => e.clash),
    [false, true, false, false, true, true, false]);
});

test('marked results use percentages of raw marks, exclude unfinished and preserve zero', () => {
  const rows = [{ state: 'final', id: 1, final_at: today, total: 1, max: 3 },
    { state: 'final', id: 2, final_at: day(1), total: 0, max: 5 },
    { state: 'pending_marking', id: 3, total: 7, max: 10 },
    { state: 'in_progress', id: 4, total: 8, max: 10 }, { state: 'final', total: null, max: 10 }];
  const data = hub.paperEvidence(rows);
  assert.deepEqual(data.papers.map(r => r.id), [2, 1]);
  assert.equal(data.change, -33.3);
  assert.equal(data.pending[0].id, 3);
  assert.equal(data.unfinished[0].id, 4);
  assert.equal(hub.paperEvidence(rows.slice(1)).change, null);
});

const plan = (distance, options = {}) => hub.milestones({ today, exam: { ...sitting, day: day(distance) },
  exams: [], rest: [], evidence: hub.paperEvidence([]), revision: [], totals: { due: 0, fresh: 0 }, ...options });

test('close exams compress the plan without backdating or assigning work on exam day', () => {
  assert.deepEqual(plan(0).map(m => m.id), ['exam']);
  assert.deepEqual(plan(1).map(m => m.id), ['recap', 'exam']);
  assert.deepEqual(plan(2, { revision: [{ topic: 'Force & motion' }] }).map(m => m.id), ['topic', 'recap', 'exam']);
  assert.deepEqual(plan(2, { evidence: hub.paperEvidence([{ state: 'pending_marking', id: 7 }]) }).map(m => m.id),
    ['mark-7', 'recap', 'exam']);
  assert.deepEqual(plan(1, { rest: [{ day: today }] }).map(m => m.id), ['exam']);
  assert.deepEqual(plan(4).map(m => m.day), [today, day(1), day(2), '2028-02-29', day(4)]);
});

test('skip exams and rest days and keep prep inside the calendar window', () => {
  for (let i = 1; i <= 110; i++) {
    const list = plan(i, { rest: [{ day: day(0) }, { day: day(4) }], exams: [sitting] });
    assert.equal(list.at(-1).day, day(i));
    assert.ok(list.length <= 6);
    assert.ok(list.slice(0, -1).every((step, j) => step.day >= today &&
      step.day < list[j + 1].day && step.day < day(90) && ![today, day(3), day(4)].includes(step.day)));
    if (i > 90) assert.ok(!list.some(m => m.id === 'recap'));
  }
});

test('topic links keep special characters inside the topic parameter and honour due corrections', () => {
  assert.equal(hub.topicAction(3, { topic: 'Heat & mass? #1' }).href,
    '#/pathways?subject=3&session=1&topic=Heat%20%26%20mass%3F%20%231');
  const item = { due: 1, link: '#/studio/mistakes?subject=3&q=Heat', cta: 'Revisit mistake' };
  assert.deepEqual(hub.topicAction(3, item), { href: item.link, label: item.cta });
});
