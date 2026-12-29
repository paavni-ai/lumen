const test = require('node:test');
const assert = require('node:assert/strict');
let revisionSubjects, revisionPlan, revisionText, revisionCalendar;
test.before(async () => {
  ({ revisionSubjects, revisionPlan, revisionText, revisionCalendar } = await import('../public/js/academic-revision.mjs'));
});

const start = '2028-02-28';
const subjects = [{ id: 1, name: 'Physics' }, { id: 2, name: 'History' }, { id: 3, name: 'French' }];
const exams = [
  { subject_id: 1, day: '2028-02-29' },
  { subject_id: 2, day: '2028-03-02' },
  { subject_id: 3, day: '2028-03-02' }
];
const labs = [{ id: 2, grade: { pct: 50 }, mastery: { overall: 0, weak: [{ topic: 'Maps', mastery: 32 }, { topic: 'Dates', mastery: 15 }] } },
  { id: 3, grade: { pct: 100 }, mastery: { overall: null } }];
const options = extra => ({ start, time: '17:00', days: 1, minutes: 60, calendar: [],
  rows: revisionSubjects(subjects, exams, labs, start), ...extra });
const event = (startTime, end, day = start) => ({ type: 'event', day, start: startTime, end });

test('use next exam after start once per active subject and separate unknown from zero', () => {
  const rows = revisionSubjects([...subjects, { id: 4, name: 'Past', archived: true }],
    [...exams, { subject_id: 1, day: start }, { subject_id: 1, day: '2029-01-02' }, { subject_id: 4, day: '2028-03-03' }], labs, start);
  assert.deepEqual(rows.map(r => [r.id, r.days, r.score, r.source]), [[1, 1, null, null], [2, 3, 0, 'mastery'], [3, 3, 100, 'weighted average']]);
  assert.equal(rows[1].topic, 'Dates');
  const bad = revisionSubjects(subjects, exams, [{ id: 3, grade: { pct: 90, weightsExceed100: true } }], start);
  assert.equal(bad.find(r => r.id === 3).source, null);
});

test('earlier exams and lower mastery receive more minutes when other factors are equal', () => {
  const result = revisionPlan(options({ minutes: 120 }));
  const [near, weak, strong] = result.subjects;
  assert.ok(near.minutes > strong.minutes);
  assert.ok(weak.minutes > strong.minutes);
  assert.equal(result.allocated, 120);
  assert.equal(result.unused, 0);
});

test('fixed minutes take precedence, including zero and deliberate spare capacity', () => {
  const result = revisionPlan(options({ overrides: { 1: 45, 2: 0 } }));
  assert.deepEqual(result.subjects.map(r => r.minutes), [45, 0, 15]);
  assert.equal(revisionPlan(options({ overrides: { 1: 10, 2: 10, 3: 10 } })).unused, 30);
  assert.match(revisionPlan(options({ overrides: { 1: 50, 2: 11 } })).error, /Only 10/);
  for (const value of [2.5, -1, NaN]) assert.match(revisionPlan(options({ overrides: { 1: value } })).error, /whole minutes/);
});

test('respect cumulative deadlines and stop before each exam, even with unused later windows', () => {
  const result = revisionPlan(options({ days: 5, overrides: { 1: 58, 2: 122 } }));
  assert.equal(result.unused, 120);
  assert.ok(result.blocks.every(block => block.day < block.due));
  assert.match(revisionPlan(options({ days: 5, overrides: { 1: 61 } })).error, /Only 60/);
  assert.match(revisionPlan(options({ days: 5, overrides: { 1: 58, 2: 123 } })).error, /Only 122/);
});

test('combine overlapping timed events without double counting and split around occupied slots', () => {
  const calendar = [event('17:10', '17:30'), event('17:15', '17:35'), event('16:20', '17:05'), event('17:55', '18:15'),
    event('17:05', null), { ...event('17:00', '18:00'), type: 'task' }];
  const result = revisionPlan(options({ calendar, overrides: { 1: 25 } }));
  assert.equal(result.busy, 35);
  assert.equal(result.available, 25);
  assert.deepEqual(result.blocks.map(b => [b.id, b.start, b.end]), [[1, 1025, 1030], [1, 1055, 1075]]);
  const blocked = revisionPlan(options({ calendar: [event('16:00', '18:30')] }));
  assert.equal(blocked.allocated, 0);
  assert.deepEqual(blocked.blocks, []);
});

test('reject malformed budgets and overnight windows', () => {
  for (const invalid of [{ days: 0 }, { days: 8 }, { minutes: 0 }, { minutes: 1.1 }, { minutes: 361 },
    { start: '2028-02-30' }, { time: '24:00' }, { time: '23:01' }]) {
    assert.ok(revisionPlan(options(invalid)).error);
  }
});

test('export only local revision blocks, with safe folded calendar content and midnight rollover', () => {
  const name = 'Comma, slash\\ multi;\r\nEND:VEVENT\nBEGIN:VEVENT' + '②📚'.repeat(40);
  const rows = revisionSubjects([{ id: 1, name }], exams, labs, start);
  const result = revisionPlan(options({ time: '23:00', rows }));
  const file = revisionCalendar(result, new Date('2028-02-28T10:00:00Z'));
  const unfolded = file.replaceAll('\r\n ', '');
  assert.match(file, /DTSTAMP:20280228T100000Z/);
  assert.match(file, /DTSTART:20280228T230000/);
  assert.match(file, /DTEND:20280229T000000/);
  assert.equal(file.split('\r\n').filter(line => line === 'BEGIN:VEVENT').length, 1);
  assert.ok(unfolded.includes('Comma\\, slash\\\\ multi\\;\\nEND:VEVENT\\nBEGIN:VEVENT'));
  assert.ok(unfolded.includes('②📚'.repeat(40)));
  assert.ok(file.split('\r\n').every(line => Buffer.byteLength(line) <= 75));
  assert.ok(file.endsWith('END:VCALENDAR\r\n'));
  assert.match(revisionText(result), /23:00–24:00/);
});

test('conserve exact allocated minutes with integer budgets across dates and deadlines', () => {
  for (let days = 1; days <= 7; days++) {
    for (let minutes = 1; minutes <= 360; minutes += 13) {
      const calendar = [event('17:00', '17:17'), event('18:00', '18:15', '2028-02-29')];
      const result = revisionPlan(options({ days, minutes, calendar }));
      assert.equal(result.available + result.busy, days * minutes);
      assert.equal(result.allocated + result.unused, result.available);
      assert.equal(result.blocks.reduce((sum, b) => sum + b.end - b.start, 0), result.allocated);
      for (const row of result.subjects) {
        assert.equal(result.blocks.filter(b => b.id === row.id).reduce((n, b) => n + b.end - b.start, 0), row.minutes);
      }
      for (const [i, b] of result.blocks.entries()) {
        assert.ok(b.day < b.due && b.start < b.end && b.end <= 1020 + minutes);
        const last = result.blocks[i - 1];
        if (last) assert.ok(last.day < b.day || (last.day === b.day && last.end <= b.start));
      }
    }
  }
});

test('space a subject over available dates and respect custom hours and days off', () => {
  const rows = revisionSubjects([subjects[1]], exams, labs, start);
  const availability = { [start]: { time: '15:15', minutes: 20 }, '2028-02-29': { minutes: 0 }, '2028-03-01': { time: '18:00' } };
  const result = revisionPlan(options({ days: 3, rows, availability, overrides: { 2: 40 } }));
  assert.equal(result.available, 80);
  assert.equal(result.unused, 40);
  assert.deepEqual(result.blocks.map(b => [b.day, b.start, b.end]), [[start, 915, 935], ['2028-03-01', 1080, 1100]]);
  assert.ok(revisionPlan(options({ days: 3, rows, availability: { [start]: { time: '23:59' } } })).error);
});

test('if every eligible day is off, fixed minutes are impossible and automatic plans stay empty', () => {
  const rows = revisionSubjects([subjects[0]], exams, labs, start);
  const availability = { [start]: { minutes: 0 } };
  const result = revisionPlan(options({ days: 3, rows, availability }));
  assert.equal(result.unused, 120);
  assert.equal(result.busy, 0);
  assert.equal(result.allocated, 0);
  assert.deepEqual(result.blocks, []);
  assert.match(revisionPlan(options({ days: 3, rows, availability, overrides: { 1: 10 } })).error, /Only 0/);
});

test('varying daily limits preserve fixed minutes and do not move revision onto an exam day', () => {
  for (let first = 0; first <= 60; first += 3) {
    for (let second = 0; second <= 60; second += 7) {
      const availability = { [start]: { minutes: first }, '2028-02-29': { minutes: second } };
      const locked = Math.floor(first / 2);
      const plan = revisionPlan(options({ days: 5, availability, overrides: { 1: locked } }));
      assert.equal(plan.allocated, first + second + 60);
      assert.equal(plan.subjects[0].minutes, locked);
      assert.ok(plan.blocks.every(b => b.day < b.due));
      assert.equal(plan.blocks.reduce((sum, b) => sum + b.end - b.start, 0), plan.allocated);
    }
  }
});
