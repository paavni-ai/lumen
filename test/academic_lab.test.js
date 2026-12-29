const test = require('node:test');
const assert = require('node:assert/strict');
let gradeModel, forecast, monthlyReports, compareMonths, monthlySummary, activityKinds, upcomingExams;
test.before(async () => {
  ({ gradeModel, forecast, monthlyReports, compareMonths, monthlySummary, activityKinds, upcomingExams } = await import('../public/js/academic-lab.mjs'));
});

const marks = [
  { id: 1, score: 40, max: 50, weight: 50, kind: 'Exam' },
  { id: 2, score: null, max: 90, weight: 30, kind: 'Exam' },
  { id: 3, score: 100, max: 100, weight: 0 }
];
test('weighted grades separate marked, upcoming and unallocated work', () => {
  const model = gradeModel(marks);
  assert.equal(model.average, 80);
  assert.equal(model.earned, 40);
  assert.deepEqual(model.rows.map(r => [r.id, r.weight]), [['2', 30], ['other', 20]]);
  assert.deepEqual(model.groups, [{ kind: 'Exam', weight: 50, count: 1, points: 40 }]);
  const scores = { 2: 50, other: 80 };
  assert.deepEqual(forecast(model, scores, 80), { projected: 71, required: 80, weight: 50, reaches: false });
  assert.equal(forecast(model, scores, 85, '2').required, 96.67);
  assert.equal(forecast(model, scores, 86, '2').required, 100);
  assert.equal(forecast(model, scores, 87, '2').required, null);
  assert.equal(forecast(model, scores, 56, '2').required, 0);
});

test('zero marks, extra credit, completed grades and missing marks remain distinct', () => {
  const empty = gradeModel([]);
  assert.equal(empty.average, null);
  assert.equal(forecast(empty, { other: 0 }, 0).required, 0);
  const zero = gradeModel([{ ...marks[0], score: 0 }]);
  assert.equal(zero.average, 0);
  assert.equal(forecast(zero, { other: 100 }, 51).required, null);
  const complete = gradeModel([{ ...marks[0], score: 60, weight: 100 }]);
  assert.equal(complete.earned, 120);
  assert.equal(complete.rows.length, 0);
  assert.equal(forecast(complete, {}, 100).required, 0);
});

test('excess weights, missing values and invalid percentages suspend predictions', () => {
  assert.equal(forecast(gradeModel([...marks, { ...marks[0], weight: 21 }]), { 2: 80 }, 80), null);
  for (const value of [NaN, -1, 101, '', null, undefined]) {
    assert.equal(forecast(gradeModel(marks), { 2: value, other: 20 }, 70), null);
    assert.equal(forecast(gradeModel(marks), { 2: 20, other: 20 }, value), null);
  }
});

test('target solver rounds up to the lowest sufficient hundredth', () => {
  for (const weight of [0.25, 1, 33.33, 50, 99.9]) {
    const model = gradeModel([{ ...marks[0], weight }]);
    for (let target = 1; target <= 100; target++) {
      const { required } = forecast(model, { other: 70 }, target);
      if (required === null) assert.equal(forecast(model, { other: 100 }, target).reaches, false);
      else {
        assert.equal(forecast(model, { other: required }, target).reaches, true);
        if (required > 0) assert.equal(forecast(model, { other: required - 0.01 }, target).reaches, false);
      }
    }
  }
});

const days = (month, count) => Array.from({ length: count }, (_, i) => ({ date: month + '-' + String(i + 1).padStart(2, '0') }));
test('partial month, leap day, score weighting and equal period comparisons', () => {
  const feb = days('2024-02', 29), march = days('2024-03', 4);
  feb[28].active = true;
  march[0] = { ...march[0], active: true, answers: 1, earned: 1, possible: 1 };
  march[1] = { ...march[1], active: true, answers: 1, earned: 0, possible: 9 };
  march[3] = { ...march[3], active: true, tasks: 1 };
  const [current, previous] = monthlyReports([...feb, ...march]);
  assert.equal(current.complete, false);
  assert.equal(current.longest, 2);
  assert.equal(current.score, 10);
  assert.equal(previous.complete, true);
  assert.equal(previous.score, null);
  assert.deepEqual(compareMonths(current, previous), { length: 4, previous: '2024-02', active: 3, tasks: 1, answers: 2, seconds: 0 });
  assert.equal(compareMonths(current, monthlyReports(feb.slice(1))[0]), null);
  assert.equal(compareMonths(current), null);
  assert.equal(activityKinds({ answers: 7, tasks: 3, seconds: 1 }), 3);
  assert.equal(activityKinds({}), 0);
});

test('calendar exams override matching subject dates and preserve separate sittings', () => {
  const today = '2026-05-01';
  const subjects = [{ id: 1, exam_date: today }, { id: 2, name: 'History', exam_date: '2026-12-31' }, { id: 3, archived: 1, exam_date: today }];
  const exam = { subject_id: 1, title: 'Physics', day: today, kind: 'exam' };
  const items = [exam, { ...exam, title: 'Practical' }, { ...exam, kind: 'study' }, { ...exam, day: '2026-04-30' },
    { ...exam, subject_id: 3 }, { ...exam, status: 'done' }];
  assert.deepEqual(upcomingExams(subjects, items, today).map(e => e.title), ['Physics', 'Practical', 'History exam']);
});

test('minimum whole marks use the exact threshold, not a rounded percentage', () => {
  const model = gradeModel([{ id: 1, score: null, max: 90, weight: 30 }]);
  const result = forecast(model, { 1: 10, other: 0 }, 10, '1');
  assert.equal(result.required, 33.34);
  assert.equal(result.wholeMarks, 30);
});

test('a scheduled event replaces a synthetic calendar exam and a done task stays complete', () => {
  const day = '2026-05-01';
  const subjects = [{ id: 1, exam_date: day }];
  const exam = { type: 'exam', subject_id: 1, day, kind: 'exam' };
  const event = { ...exam, type: 'event' };
  assert.deepEqual(upcomingExams(subjects, [exam, event], day), [event]);
  assert.deepEqual(upcomingExams(subjects, [{ ...exam, type: 'task', status: 'done' }], day), []);
});

test('summary distinguishes missing records from task-only activity', () => {
  const entries = days('2026-05', 3);
  const empty = monthlySummary(monthlyReports(entries)[0], null);
  assert.match(empty.summary, /No practice, completed tasks or focus time were recorded/);
  assert.match(empty.summary, /too few matching dates/);
  assert.equal(empty.action, 'plan');
  entries[1] = { ...entries[1], active: true, tasks: 1 };
  const tasks = monthlySummary(monthlyReports(entries)[0], null);
  assert.match(tasks.summary, /1 of 3 days/);
  assert.match(tasks.summary, /No practice answers/);
  assert.equal(tasks.action, 'practice');
});

test('summary compares equal windows and offers a review for missed points', () => {
  const first = days('2026-05', 31), next = days('2026-06', 2);
  first[2].active = true;
  next[0] = { ...next[0], active: true, answers: 1, possible: 1, earned: 0 };
  next[1] = { ...next[1], active: true, seconds: 15 };
  const [current, prior] = monthlyReports([...first, ...next]);
  const recap = monthlySummary(current, compareMonths(current, prior));
  assert.match(recap.summary, /1 answer across 1 practice day/);
  assert.match(recap.summary, /2 days in a row/);
  assert.match(recap.summary, /first 2 days of each month, you logged 2 more active days/);
  assert.match(recap.suggestion, /Revisit one question/);
});

test('a decrease is reported only for comparable days, never extrapolated', () => {
  const first = days('2026-05', 31), next = days('2026-06', 2);
  first[0].active = first[1].active = true;
  next[0] = { ...next[0], active: true, answers: 1, possible: 2, earned: 2 };
  const [current, prior] = monthlyReports([...first, ...next]);
  const recap = monthlySummary(current, compareMonths(current, prior));
  assert.match(recap.summary, /1 fewer active day/);
  assert.equal(recap.action, 'plan');
});
