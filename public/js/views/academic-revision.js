import { h, field, todayStr, addDays, fmtMin, meter } from '../kit.js';
import { revisionSubjects, revisionPlan, revisionCalendar, revisionText, clockTime } from '../academic-revision.mjs';

const note = text => h('p', { class: 'small muted' }, text);
const dateLabel = day => new Date(day + 'T12:00:00').toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' });
const action = (label, onclick) => h('button', { type: 'button', class: 'btn soft sm', onclick }, label);
const minuteNow = () => {
  const d = new Date();
  return d.getHours() * 60 + d.getMinutes();
};

export function downloadText(download, text, type = 'text/plain') {
  const href = URL.createObjectURL(new Blob([text], { type: type + ';charset=utf-8' }));
  h('a', { href, download }).click();
  setTimeout(() => URL.revokeObjectURL(href), 10000);
}

function schedule(blocks) {
  const nodes = [];
  let day;
  for (const block of blocks) {
    if (day !== block.day) {
      day = block.day;
      nodes.push(h('h4', null, dateLabel(day)));
    }
    nodes.push(h('div', { class: 'al-block' },
      h('span', null, clockTime(block.start) + '–' + clockTime(block.end)),
      h('div', null, h('b', null, block.name), block.topic && note('Review ' + block.topic)),
      h('span', { class: 'small muted' }, fmtMin(block.end - block.start))));
  }
  return nodes;
}

export function revisionPanel(subjects, exams, labs, calendar, today, sid) {
  const title = h('h2', { id: 'al-revision-title' }, 'Revision planner');
  const card = h('section', { class: 'card stack al-revision', tabindex: '-1', 'aria-labelledby': title.id }, title);
  if (!exams.some(e => e.day > today)) {
    card.append(note('Add an exam after today to split your revision time across subjects. Each plan stops before exam day.'),
      h('a', { class: 'btn soft sm', href: '#/academics/' + sid }, 'Set an exam date'));
    return card;
  }
  const soon = Math.max(17 * 60, 15 * Math.ceil((minuteNow() + 10) / 15));
  const tomorrow = soon > 23 * 60;
  const start = h('input', { type: 'date', min: today, max: addDays(today, 83), value: tomorrow ? addDays(today, 1) : today, required: true });
  const time = h('input', { type: 'time', value: clockTime(tomorrow ? 17 * 60 : soon), required: true });
  const days = h('input', { type: 'number', min: 1, max: 7, value: 1, required: true });
  const minutes = h('input', { type: 'number', min: 1, max: 360, value: 60, required: true });
  const rows = h('div', { class: 'al-distribution' });
  const agenda = h('div', { class: 'al-agenda' });
  const status = h('div', { class: 'al-answer', role: 'status' });
  const saveText = action('Download schedule', () => save(false));
  const saveCalendar = action('Export calendar (.ics)', () => save(true));
  const reset = action('Use automatic split', () => {
    for (const row of controls) row.input.value = '';
    render();
  });
  const dailyRows = h('div', { class: 'al-daily-rows' });
  const daily = h('details', { class: 'al-daily' }, h('summary', null, 'Adjust individual days'),
    note('Change a start time or set minutes to 0 for a day off. Blank fields follow the daily defaults.'),
    dailyRows, action('Restore daily defaults', () => {
      saved.clear();
      updateDays();
      render();
    }));
  const saved = new Map();
  let controls = [], dayInputs = [], plan;

  function updateDays() {
    dayInputs = [];
    dailyRows.replaceChildren();
    daily.hidden = !days.validity.valid || !start.validity.valid || days.valueAsNumber < 2;
    if (daily.hidden) return;
    for (let i = 0; i < days.valueAsNumber; i++) {
      const date = addDays(start.value, i);
      const values = saved.get(date);
      const label = dateLabel(date);
      const clock = h('input', { type: 'time', value: values?.time || '', 'aria-label': label + ' start time' });
      const budget = h('input', { type: 'number', min: 0, max: 360, value: values?.minutes ?? '',
        placeholder: minutes.value, 'aria-label': label + ' minutes' });
      clock.oninput = budget.oninput = () => {
        saved.set(date, { time: clock.value, minutes: budget.value });
        render();
      };
      dayInputs.push({ date, clock, budget });
      dailyRows.append(h('div', { class: 'al-daily-row' }, h('b', null, label), field('Start time', clock), field('Minutes', budget)));
    }
  }
  function save(calendarFile) {
    render();
    if (!plan?.allocated) return;
    const name = 'lumen-revision-' + plan.start;
    if (calendarFile) downloadText(name + '.ics', revisionCalendar(plan), 'text/calendar');
    else downloadText(name + '.txt', revisionText(plan));
  }

  function updateRows() {
    updateDays();
    const old = new Map(controls.map(row => [row.subject.id, row.input.value]));
    controls = revisionSubjects(subjects, exams, labs, start.value).map(subject => {
      const input = h('input', { type: 'number', min: 0, step: 1, placeholder: 'Auto',
        'aria-label': subject.name + ' fixed minutes', value: old.get(subject.id) ?? '', oninput: render });
      const allocated = h('strong');
      const share = h('div');
      const evidence = subject.source ? subject.score + '% ' + subject.source : 'Date only';
      const node = h('div', { class: 'al-split' },
        h('div', null, h('div', { class: 'al-head' }, h('b', null, subject.name), allocated),
          note(dateLabel(subject.due) + ' · ' + subject.days + (subject.days === 1 ? ' day' : ' days') + ' from start · ' + evidence), share),
        field('Fixed minutes', input));
      return { subject, input, allocated, share, node };
    });
    rows.replaceChildren(...controls.map(row => row.node));
    render();
  }

  function render() {
    plan = null;
    saveCalendar.disabled = saveText.disabled = true;
    agenda.replaceChildren();
    for (const row of controls) {
      row.allocated.textContent = '';
      row.share.replaceChildren();
    }
    const error = message => status.replaceChildren(message);
    if (!start.validity.valid || !time.validity.valid || start.value < todayStr()) {
      return error('Choose a start date from today through ' + dateLabel(start.max) + ' and enter a time.');
    }
    const availability = {};
    for (const { date, clock, budget } of dayInputs) {
      budget.placeholder = minutes.value;
      if (!clock.validity.valid || !budget.validity.valid) return error('Check the start time and minutes on ' + dateLabel(date) + '.');
      availability[date] = { time: clock.value || time.value, minutes: budget.value === '' ? minutes.valueAsNumber : budget.valueAsNumber };
    }
    const first = availability[start.value];
    if (start.value === todayStr() && first?.minutes !== 0 && (first?.time || time.value) < clockTime(minuteNow())) {
      return error('Choose a start time later today or plan for another day.');
    }
    if (!controls.length) return error('There are no exams after this start date. Choose an earlier date or add a later exam.');
    if (controls.some(row => !row.input.validity.valid)) return error('Enter zero or more whole minutes, or clear the field for an automatic split.');
    const overrides = Object.fromEntries(controls.filter(row => row.input.value !== '').map(row => [row.subject.id, row.input.valueAsNumber]));
    plan = revisionPlan({ start: start.value, time: time.value, days: days.valueAsNumber,
      minutes: minutes.valueAsNumber, rows: controls.map(row => row.subject), calendar, overrides, availability });
    if (plan.error) return error(plan.error);
    for (const row of controls) {
      const allocation = plan.subjects.find(s => s.id === row.subject.id);
      row.allocated.textContent = allocation.minutes + ' min';
      row.share.replaceChildren(meter(allocation.minutes, plan.available, 'var(--accent)'));
    }
    const extras = [];
    if (plan.busy) extras.push(plan.busy + ' min reserved for calendar events.');
    if (!plan.available) extras.push(plan.busy ? 'Try another start time.' : 'Add minutes to at least one day.');
    if (plan.unused) extras.push(plan.unused + ' min free after fixed amounts and exam cutoffs.');
    status.replaceChildren(h('b', null, plan.allocated + ' of ' + plan.available + ' available minutes planned'),
      ...(extras.length ? [note(extras.join(' '))] : []));
    agenda.replaceChildren(...schedule(plan.blocks));
    saveCalendar.disabled = saveText.disabled = !plan.allocated;
  }

  start.oninput = updateRows;
  days.oninput = () => { updateDays(); render(); };
  time.oninput = minutes.oninput = render;
  card.append(note('Plan one daily window for up to seven days. Lumen skips timed events and stops before each subject’s next exam day.'),
    h('div', { class: 'al-availability' },
      field('First study day', start), field('Daily start time', time), field('Days to plan', days), field('Minutes per day', minutes)),
    daily,
    h('div', { class: 'al-revision-columns' },
      h('div', { class: 'stack' }, h('div', { class: 'al-head' }, h('h3', null, 'Subject split'), reset),
        note('Set total minutes for the whole plan. Enter 0 to skip a subject or leave it blank for an automatic share.'),
        rows,
        h('details', null, h('summary', null, 'How time is divided'),
          note('Fixed minutes come first. Earlier exams get more time. Lower mastery can increase a subject’s share by up to double. If mastery is missing, Lumen uses the weighted average or the exam date alone.'),
          note('Lumen spreads revision across available days before each exam and aims for sessions of at least ten minutes when possible.'),
          note('Calendar exams cover the next 90 days. Subject dates can extend further. Only events with both start and end times block the schedule. Check tasks, travel and breaks before exporting.'))),
      h('div', { class: 'stack' }, h('h3', null, 'Your schedule'), status, agenda,
        h('div', { class: 'row wrap' }, saveText, saveCalendar),
        note('This draft lasts until you leave the page. Exports use local time and include subjects, review topics and exam dates. Import the calendar file yourself to add events.'))));
  updateRows();
  return card;
}
