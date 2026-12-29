// Dates and minutes are local wall-clock values, matching /api/calendar.
// Use UTC only to count calendar days without daylight-saving offsets.
const oneDay = 86400000;
const dayNumber = day => Date.parse(day + 'T00:00:00Z') / oneDay;
const dateAt = (day, offset) => new Date((dayNumber(day) + offset) * oneDay).toISOString().slice(0, 10);
const minutesOf = time => /^([01]\d|2[0-3]):[0-5]\d$/.test(time) ? Number(time.slice(0, 2)) * 60 + Number(time.slice(3)) : NaN;
const pad = n => String(n).padStart(2, '0');
export const clockTime = minutes => pad(Math.floor(minutes / 60)) + ':' + pad(minutes % 60);

// A subject appears once, even with several exam sittings. No exam-day
// revision is proposed because the exam time may be missing.
export function revisionSubjects(subjects, exams, labs, start) {
  const performance = new Map(labs.map(lab => [lab.id, lab]));
  const next = new Map();
  for (const exam of exams) {
    if (exam.day > start && (!next.has(exam.subject_id) || next.get(exam.subject_id) > exam.day)) {
      next.set(exam.subject_id, exam.day);
    }
  }
  return subjects.filter(s => !s.archived && next.has(s.id)).map(s => {
    const lab = performance.get(s.id);
    const grade = lab?.grade;
    const mastery = lab?.mastery;
    const validGrade = !grade?.invalid && !grade?.weightsExceed100 && Number.isFinite(grade?.pct);
    const source = Number.isFinite(mastery?.overall) ? 'mastery' : validGrade ? 'weighted average' : null;
    const score = source === 'mastery' ? mastery.overall : validGrade ? grade.pct : null;
    const topic = mastery?.weak?.slice().sort((a, b) => a.mastery - b.mastery)[0]?.topic;
    const due = next.get(s.id);
    const days = dayNumber(due) - dayNumber(start);
    const gap = score == null ? 0 : Math.max(0, Math.min(1, 1 - score / 100));
    return { id: s.id, name: s.course ? s.name + ' · ' + s.course : s.name, due, days,
      score, source, topic, priority: (1 + gap) / Math.sqrt(days) };
  }).sort((a, b) => a.days - b.days || b.priority - a.priority || a.id - b.id);
}

// Split each window around the union of timed events, including events for
// other subjects. An undated duration cannot safely be inferred from a task.
function freeWindows(day, start, end, calendar) {
  const busy = calendar.filter(e => e.type === 'event' && e.day === day)
    .map(e => ({ start: minutesOf(e.start), end: minutesOf(e.end) }))
    .filter(e => e.start < e.end && e.start < end && e.end > start)
    .sort((a, b) => a.start - b.start);
  const windows = [];
  let cursor = start;
  for (const event of busy) {
    if (event.start > cursor) windows.push({ day, start: cursor, end: event.start });
    cursor = Math.max(cursor, event.end);
  }
  if (cursor < end) windows.push({ day, start: cursor, end });
  return windows;
}

// Spread each subject across its eligible days. Earliest deadlines come
// first, so using a later free slot before that deadline still leaves the
// same total capacity for each subject that follows.
function scheduleBlocks(subjects, windows) {
  const days = windows.map(slots => ({
    slots, free: slots.reduce((sum, slot) => sum + slot.end - slot.start, 0), blocks: []
  }));
  for (const subject of subjects) {
    let remaining = subject.minutes;
    const eligible = days.slice(0, subject.deadline + 1).filter(day => day.free);
    let after = eligible.reduce((sum, day) => sum + day.free, 0);
    for (const [index, day] of eligible.entries()) {
      if (!remaining) break;
      after -= day.free;
      // Aim for at least ten minutes per sitting when availability permits.
      const sessions = Math.min(eligible.length - index, Math.max(1, Math.floor(remaining / 10)));
      const share = Math.ceil(remaining / sessions);
      if (day.free < Math.min(10, remaining) && after >= remaining) continue;
      let amount = Math.min(day.free, Math.max(share, remaining - after));
      day.free -= amount;
      remaining -= amount;
      while (amount > 0) {
        const slot = day.slots[0];
        const duration = Math.min(amount, slot.end - slot.start);
        day.blocks.push({ id: subject.id, name: subject.name, due: subject.due, topic: subject.topic,
          day: slot.day, start: slot.start, end: slot.start + duration });
        slot.start += duration;
        amount -= duration;
        if (slot.start === slot.end) day.slots.shift();
      }
    }
  }
  return days.flatMap(day => day.blocks);
}

export function revisionPlan({ start, time, days, minutes, rows, calendar, overrides = {}, availability = {} }) {
  const first = minutesOf(time);
  if (!Number.isFinite(dayNumber(start)) || dateAt(start, 0) !== start || !Number.isFinite(first)) {
    return { error: 'Choose a valid date and start time.' };
  }
  if (!Number.isInteger(days) || days < 1 || days > 7 || !Number.isInteger(minutes) || minutes < 1 || minutes > 360) {
    return { error: 'Choose 1 to 7 days and 1 to 360 whole minutes per day.' };
  }
  const windows = [];
  const capacity = [];
  let available = 0, requested = 0;
  for (let i = 0; i < days; i++) {
    const day = dateAt(start, i);
    const budget = availability[day]?.minutes ?? minutes;
    const begin = minutesOf(availability[day]?.time ?? time);
    if (!Number.isInteger(budget) || budget < 0 || budget > 360 || !Number.isFinite(begin)) {
      return { error: 'Choose a valid start and 0 to 360 whole minutes for ' + day + '.' };
    }
    if (begin + budget > 1440) return { error: 'Start earlier or reduce the minutes on ' + day + ' to finish by midnight.' };
    requested += budget;
    const slots = freeWindows(day, begin, begin + budget, calendar);
    windows.push(slots);
    for (const slot of slots) available += slot.end - slot.start;
    capacity.push(available);
  }
  const subjects = rows.map(row => ({ ...row, minutes: 0, locked: overrides[row.id] != null,
    deadline: Math.min(days, dayNumber(row.due) - dayNumber(start)) - 1 }))
    .sort((a, b) => a.deadline - b.deadline || a.days - b.days || b.priority - a.priority);
  // Capacity is cumulative. Every assigned minute must fit before its own
  // exam and leave enough room for all later deadlines.
  function reserve(row, amount) {
    row.minutes += amount;
    for (let i = row.deadline; i < days; i++) capacity[i] -= amount;
  }
  for (const row of subjects) {
    if (!Number.isInteger(row.deadline) || row.deadline < 0) return { error: 'Choose a start date before the exams.' };
    if (!row.locked) continue;
    const amount = overrides[row.id];
    if (!Number.isInteger(amount) || amount < 0) return { error: 'Use whole minutes of zero or more for ' + row.name + '.' };
    if (amount > capacity[row.deadline]) {
      return { error: 'Only ' + capacity[row.deadline] + ' minutes remain for ' + row.name + ' before its exam. Reduce the fixed minutes or increase availability.' };
    }
    reserve(row, amount);
  }
  // Weighted fair allocation, one minute at a time. There are at most
  // 7 × 360 iterations, even with a large number of subjects.
  while (capacity.at(-1) > 0) {
    const blocked = capacity.lastIndexOf(0);
    let best;
    for (const row of subjects) {
      if (row.locked || row.deadline <= blocked) continue;
      if (!best || (row.minutes + 0.5) / row.priority < (best.minutes + 0.5) / best.priority) best = row;
    }
    if (!best) break;
    reserve(best, 1);
  }
  const blocks = scheduleBlocks(subjects, windows);
  return { start, subjects, blocks, available, busy: requested - available,
    allocated: available - capacity.at(-1), unused: capacity.at(-1) };
}

export function revisionText(plan) {
  const lines = ['Lumen · Revision schedule', plan.allocated + ' minutes of revision · Local time', ''];
  let day;
  for (const block of plan.blocks) {
    if (block.day !== day) {
      day = block.day;
      lines.push(day);
    }
    lines.push('[ ] ' + clockTime(block.start) + '–' + clockTime(block.end) + '  ' + block.name + ' · ' +
      (block.end - block.start) + ' min · Exam ' + block.due + (block.topic ? ' · Review ' + block.topic : ''));
  }
  return lines.join('\n');
}

const escapeText = value => value.replace(/\\/g, '\\\\').replace(/\r\n?|\n/g, '\\n').replace(/[,;]/g, '\\$&');
const encoder = new TextEncoder();
// RFC 5545 folds content lines at 75 octets, keeping UTF-8 characters whole.
function foldLine(value) {
  let result = '', size = 0;
  for (const character of value) {
    const length = encoder.encode(character).length;
    if (size + length > 75) {
      result += '\r\n ';
      size = 1;
    }
    result += character;
    size += length;
  }
  return result;
}

const floating = (date, minutes) => (minutes === 1440 ? dateAt(date, 1) : date).replaceAll('-', '') +
  'T' + clockTime(minutes % 1440).replace(':', '') + '00';

export function revisionCalendar(plan, now = new Date()) {
  const stamp = now.toISOString().replace(/[-:]/g, '').slice(0, 15) + 'Z';
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Lumen//Revision schedule//EN', 'CALSCALE:GREGORIAN'];
  for (const block of plan.blocks) {
    const begin = floating(block.day, block.start);
    lines.push('BEGIN:VEVENT', 'UID:revision-' + begin + '-' + block.id + '@lumen.local',
      'DTSTAMP:' + stamp, 'DTSTART:' + begin, 'DTEND:' + floating(block.day, block.end),
      'SUMMARY:' + escapeText('Revise ' + block.name), 'DESCRIPTION:' + escapeText('Exam ' + block.due +
        (block.topic ? '\nReview ' + block.topic : '')), 'END:VEVENT');
  }
  lines.push('END:VCALENDAR', '');
  return lines.map(foldLine).join('\r\n');
}
