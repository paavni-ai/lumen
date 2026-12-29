import { loadSmartPlan, smartPlan } from './planner-smart.js';
import { startReview } from './study-coach.js';
import { h, icon, api, S, live, pageHead, section, tile, badge, niceDay, formModal, toast, act, emptyState, seg, subjectOptions, field, dayDiff, todayStr, addDays, fmtMin, confirmDialog, modal, query, setQuery, tabsBar, subjectName, provenance } from '../kit.js';
import { tickFx } from '../fx.js';
import { colorOf } from '../state.js';

const DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const TASK_KINDS = [['task', 'Task'], ['assignment', 'Assignment'], ['exam', 'Exam'], ['deadline', 'Deadline'], ['revision', 'Revision']];
const EVENT_KINDS = [['class', 'Class'], ['study', 'Study block'], ['exam', 'Exam sitting'], ['event', 'Other event']];
const PRI = { 1: 'Low', 2: 'Medium', 3: 'High' };
const dow = (s) => new Date(s + 'T12:00:00').getDay();
const monthStart = (s) => s.slice(0, 7) + '-01';
const monthEnd = (s) => { const d = new Date(s.slice(0, 4), Number(s.slice(5, 7)), 0); return s.slice(0, 7) + '-' + String(d.getDate()).padStart(2, '0'); };
const weekStart = (s) => addDays(s, -((dow(s) + 6) % 7));   // Monday

export function plannerView(parts) {
  const tab = ['today', 'smart', 'week', 'month', 'tasks', 'forecast'].includes(parts[0]) ? parts[0] : 'today';
  const q = query(); const subject = q.subject ? Number(q.subject) : null;
  const requestedDay = /^\d{4}-\d{2}-\d{2}$/.test(q.day) && Number.isFinite(Date.parse(q.day)) &&
    new Date(q.day).toISOString().slice(0,10) === q.day ? q.day : null;
  if (tab === 'month' && requestedDay) window.__mo = monthStart(requestedDay);
  const root = h('div', { class: 'view stack', style: { gap: '18px' } });
  const sub = subject ? S.subjects.find((x) => x.id === subject) : null;
  const addMenu = h('div', { class: 'row wrap' }, h('button', { class: 'btn', onclick: () => taskForm(null, subject, () => root.reload()) }, icon('plus', 16), 'Task'), h('button', { class: 'btn soft', onclick: () => eventForm(null, subject, todayStr(), () => root.reload()) }, icon('cal', 16), 'Event / study block'));
  const filter = h('select', { 'aria-label': 'Filter by subject', style: { width: 'auto' }, onchange: (e) => setQuery('#/planner/' + tab, { subject: e.target.value }) }, h('option', { value: '' }, 'All subjects'), ...subjectOptions(S.subjects).map(([v, l]) => h('option', { value: v, selected: Number(v) === subject }, l)));
  if (tab === 'smart') root.classList.add('smart-planner');
  const smartOptions = {};
  const body = live(() => load(tab, subject), (d, reload) => { root.reload = reload; return tab === 'smart' ? smartPlan(d, reload, smartOptions, t=>taskRow(t,reload,{noDates:true})) : render(tab, d, subject, reload); });
  root.reload = body.reload;
  root.append(pageHead({ dept: 'planner', title: 'Academic Planner', sub: sub ? 'Showing ' + sub.name : 'Tasks, deadlines, classes and study blocks - all in one place.', actions: [h('a',{class:'btn soft',href:'#/schedule'+(subject?'?subject='+subject:'')},'Study scheduler'), filter, addMenu] }),
    tabsBar([['today', 'Agenda'], ['smart', 'Smart plan'], ['week', 'Week'], ['month', 'Month'], ['tasks', 'All tasks'], ['forecast', 'Review forecast']], tab, '#/planner'), body);
  if (subject) {
    for (const link of root.querySelectorAll('.tabs a')) link.href += '?subject=' + subject;
  }
  return root;
}
async function load(tab, subject) {
  const today = todayStr(), qs = subject ? '&subject=' + subject : '';
  if (tab === 'smart') return loadSmartPlan(subject);
  if (tab === 'week') { const start = weekStart(window.__wk || today); const [wk, coach] = await Promise.all([api.get('/api/planner/week?start=' + start), api.get('/api/session/coach')]);
    return { start, cal:wk, wk, reviews:coach.schedule }; }
  if (tab === 'month') { const m = window.__mo || monthStart(today); const gs = weekStart(m), ge = addDays(weekStart(monthEnd(m)), 6); return { m, gs, ge, cal: await api.get('/api/calendar?from=' + gs + '&to=' + ge) }; }
  if (tab === 'tasks') return { tasks: (await api.get('/api/tasks?x=1' + qs)).tasks };
  if (tab === 'forecast') return { fc: await api.get('/api/forecast/reviews' + (subject ? '?subject_id=' + subject : '')) };
  const [ag, tasks] = await Promise.all([api.get('/api/agenda'), api.get('/api/tasks?open=1' + qs)]);
  return { ag, tasks: tasks.tasks };
}
const keep = (items, subject) => (subject ? items.filter((i) => i.subject_id === subject) : items);

function taskRow(t, reload, opts = {}) {
  const overdue = t.status !== 'done' && t.due_date && t.due_date < todayStr();
  const prog = t.checklist && t.checklist.length ? t.checklist.filter((c) => c.done).length + '/' + t.checklist.length : null;
  return h('div', { class: 'taskrow' },
    h('button', { class: 'cb' + (t.status === 'done' ? ' on' : ''), role: 'checkbox', 'aria-checked': String(t.status === 'done'), 'aria-label': (t.status === 'done' ? 'Mark not done: ' : 'Mark done: ') + t.title, onclick: async (e) => { const el = e.currentTarget; if (t.status !== 'done') tickFx(el); await act(null, async () => { await api.post('/api/tasks/' + t.id + '/status', { status: t.status === 'done' ? 'todo' : 'done' }); reload(); }); } }, t.status === 'done' ? icon('check', 14) : null),
    h('span', { class: 'pri p' + t.priority, title: PRI[t.priority] + ' priority' }),
    h('div', { class: 'grow', role: 'button', tabindex: '0', 'data-task': t.title, style: { cursor: 'pointer' }, onclick: () => taskForm(t, null, reload), onkeydown: (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); taskForm(t, null, reload); } } }, h('span', { class: 'sr-only' }, 'Edit task: '), h('b', { style: t.status === 'done' ? { textDecoration: 'line-through', color: 'var(--muted)' } : null }, t.title),
      h('div', { class: 'minirow' }, t.kind !== 'task' ? badge(t.kind, t.kind === 'exam' ? 'bad' : '') : null, t.subject_id ? h('span', { class: 'schip' }, h('i', { style: { background: (S.subjects.find((x) => x.id === t.subject_id) || {}).color || 'var(--accent)' } }), subjectName(t.subject_id)) : null, t.due_date ? h('span', { class: overdue ? 'hl-bad' : '', style: overdue ? { color: 'var(--bad)', fontWeight: 700 } : null }, (overdue ? 'Overdue - ' : '') + niceDay(t.due_date) + (t.due_time ? ' ' + t.due_time : '')) : h('span', null, 'No date'), t.planned_min ? h('span', null, fmtMin(t.planned_min) + ' planned') : null, prog ? h('span', null, 'Checklist ' + prog) : null)),
    opts.noDates ? null : h('button', { class: 'btn sm ghost', title: 'Move to tomorrow', onclick: async (e) => { await act(e.target, async () => { await api.put('/api/tasks/' + t.id, { due_date: addDays(t.due_date && t.due_date >= todayStr() ? t.due_date : todayStr(), 1) }); reload(); }, 'Moved to the next day.'); } }, 'Reschedule'));
}
function evItem(it, reload) {
  if (it.type === 'exam') return h('a',{class:'evcard',style:{'--c':it.color || 'var(--accent)'},href:'#/academics/'+it.subject_id+'/countdown'},
    h('b',null,it.title),h('small',null,'Exam countdown →'));
  return h('button', { class: 'evcard', style: { '--c': it.color || 'var(--accent)', textAlign: 'left', border: 0, font: 'inherit', width: '100%' }, onclick: () => (it.type === 'event' ? eventDetail(it, reload) : openTask(it.id, reload)) },
    h('b', null, it.title), h('small', null, [it.start ? it.start + (it.end ? '-' + it.end : '') : null, it.subject, it.kind !== 'task' && it.kind !== 'event' ? it.kind : null].filter(Boolean).join(' - ')));
}
async function openTask(id, reload) { try { const t = (await api.get('/api/tasks')).tasks.find((x) => x.id === id); if (t) taskForm(t, null, reload); } catch (e) { toast(e.message, true); } }

function render(tab, d, subject, reload) {
  const today = todayStr();
  if (tab === 'forecast') return forecastView(d.fc, subject);
  if (tab === 'tasks') {
    const tasks = d.tasks; const open = tasks.filter((t) => t.status !== 'done'), done = tasks.filter((t) => t.status === 'done');
    return h('div', { class: 'stack', style: { gap: '16px' } }, section('Open (' + open.length + ')', open.length ? h('div', null, open.map((t) => taskRow(t, reload))) : emptyState('check', 'Nothing open', 'Add a task and give it a date to see it in the agenda.', h('button', { class: 'btn', onclick: () => taskForm(null, subject, reload) }, 'Add a task'))), done.length ? section('Completed (' + done.length + ')', h('div', null, done.map((t) => taskRow(t, reload, { noDates: true })))) : null);
  }
  if (tab === 'week') {
    const days = Array.from({ length: 7 }, (_, i) => addDays(d.start, i));
    const items = keep(d.cal.items, subject);
    const pm = d.wk.planned_min, am = d.wk.actual_focus_min, tm = d.wk.target_min;
    return h('div', { class: 'stack', style: { gap: '16px' } },
      h('div', { class: 'row between wrap' }, h('div', { class: 'row' }, h('button', { class: 'btn sm ghost', onclick: () => { window.__wk = addDays(d.start, -7); reload(); } }, '‹ Prev'), h('b', null, niceDay(d.start) + ' - ' + niceDay(addDays(d.start, 6))), h('button', { class: 'btn sm ghost', onclick: () => { window.__wk = addDays(d.start, 7); reload(); } }, 'Next ›'), h('button', { class: 'btn sm soft', onclick: () => { window.__wk = today; reload(); } }, 'This week'))),
      h('div', { class: 'tiles' }, tile('Planned study', fmtMin(pm) === '-' ? '0m' : fmtMin(pm), 'from your study blocks'), tile('Actual focus', fmtMin(am) === '-' ? '0m' : fmtMin(am), 'from the Focus Room'), tile('Your weekly goal', tm ? fmtMin(tm) : '-', tm ? 'from your hours or goal' : 'Not set')),
      reviewWeek(days, d.reviews, subject),
      findStudyTime(days,d.wk,subject,reload),
      h('div', { class: 'weekcols' }, days.map((day) => { const its = items.filter((i) => i.day === day); return h('div', { class: 'weekcol' + (day === today ? ' today' : '') }, h('h4', null, DOW[dow(day)] + ' ' + day.slice(8)), its.length ? its.map((i) => evItem(i, reload)) : h('span', { class: 'muted small' }, 'Free'), h('button', { class: 'btn sm ghost', style: { marginTop: 'auto' }, onclick: () => taskForm(null, subject, reload, day) }, icon('plus', 13), 'Add')); })),
      h('p', { class: 'muted small' }, 'Planned time comes from study blocks you scheduled. Actual time comes only from completed focus sessions. They are never mixed.'));
  }
  if (tab === 'month') {
    const items = keep(d.cal.items, subject); const cells = []; for (let day = d.gs; day <= d.ge; day = addDays(day, 1)) cells.push(day);
    const label = new Date(d.m + 'T12:00:00').toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
    const requested = query().day;
    const selected = cells.includes(requested) ? requested : null;
    const panel = selected ? section('Selected day · ' + niceDay(selected), h('div', {class:'stack ins-panel'},
      items.filter(i=>i.day===selected).map(i=>evItem(i,reload)),
      h('div',{class:'row wrap'},
        h('button',{class:'btn soft sm',onclick:()=>eventForm(null,subject,selected,reload)},'Add study block'),
        h('button',{class:'btn ghost sm',onclick:()=>taskForm(null,subject,reload,selected)},'Add task')))) : null;
    return h('div', { class: 'stack', style: { gap: '14px' } }, panel,
      h('div', { class: 'calhead' }, h('button', { class: 'btn sm ghost', onclick: () => { const x = new Date(d.m + 'T12:00:00'); x.setMonth(x.getMonth() - 1); window.__mo = monthStart(x.getFullYear() + '-' + String(x.getMonth() + 1).padStart(2, '0') + '-01'); reload(); } }, '‹'), h('h2', { style: { minWidth: '190px', textAlign: 'center' } }, label), h('button', { class: 'btn sm ghost', onclick: () => { const x = new Date(d.m + 'T12:00:00'); x.setMonth(x.getMonth() + 1); window.__mo = monthStart(x.getFullYear() + '-' + String(x.getMonth() + 1).padStart(2, '0') + '-01'); reload(); } }, '›'), h('button', { class: 'btn sm soft', onclick: () => { window.__mo = monthStart(today); reload(); } }, 'Today')),
      h('div', { class: 'calgrid', role: 'grid' }, ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((x) => h('div', { class: 'dow' }, x)), cells.map((day) => { const its = items.filter((i) => i.day === day); return h('button', { class: 'calcell' + (day === selected ? ' ins-selected' : '') + (day === today ? ' today' : '') + (day.slice(0, 7) !== d.m.slice(0, 7) ? ' out' : ''), onclick: () => dayModal(day, its, subject, reload), 'aria-label': day + ', ' + its.length + ' items' },
        h('span', { class: 'dn' }, Number(day.slice(8))), its.slice(0, 3).map((i) => h('span', { class: 'calev ' + (i.type === 'task' ? 'task ' : '') + (i.kind === 'exam' ? 'exam ' : '') + (i.status === 'done' ? 'doneit' : ''), style: { '--c': i.color || 'var(--accent)' } }, i.title)), its.length > 3 ? h('span', { class: 'calmore' }, '+' + (its.length - 3) + ' more') : null, its.length ? h('span', { class: 'dots' }, its.slice(0, 6).map(() => h('i'))) : null); })));
  }
  // agenda
  const ag = d.ag, tasks = d.tasks;
  const over = tasks.filter((t) => t.due_date && t.due_date < today), tod = tasks.filter((t) => t.due_date === today), soon = tasks.filter((t) => t.due_date && t.due_date > today), nodate = tasks.filter((t) => !t.due_date);
  const events = keep(ag.upcoming, subject).filter((i) => i.type === 'event');
  const todayEv = keep(ag.todayItems, subject).filter((i) => i.type === 'event');
  const none = !tasks.length && !events.length && !todayEv.length;
  return h('div', { class: 'stack', style: { gap: '16px' } },
    none ? emptyState('cal', 'Your agenda is clear', 'Add a task with a due date, an exam, or a recurring class or study block. Reminders are created from these dates.', h('div', { class: 'row' }, h('button', { class: 'btn', onclick: () => taskForm(null, subject, reload) }, 'Add a task'), h('button', { class: 'btn soft', onclick: () => eventForm(null, subject, today, reload) }, 'Add an event'))) : null,
    over.length ? section('Overdue (' + over.length + ')', h('div', null, over.map((t) => taskRow(t, reload))), [h('a',{class:'btn sm soft',href:'#/planner/smart'+(subject?'?subject='+subject:'')},'Plan catch-up')], 'overdue') : null,
    tod.length || todayEv.length ? section('Today', h('div', null, todayEv.map((i) => h('div', { class: 'taskrow' }, h('i', { class: 'dotc', style: { background: i.color || 'var(--accent)' } }), h('div', { class: 'grow' }, evItem(i, reload)))), tod.map((t) => taskRow(t, reload)))) : null,
    soon.length || events.length ? section('Coming up', h('div', null, soon.slice(0, 20).map((t) => taskRow(t, reload)), events.slice(0, 8).map((i) => h('div', { class: 'taskrow' }, h('div', { class: 'grow' }, evItem(i, reload)), badge(niceDay(i.day)))))) : null,
    nodate.length ? section('No date', h('div', null, nodate.map((t) => taskRow(t, reload)))) : null);
}
function dayModal(day, items, subject, reload) {
  const body = h('div', { class: 'stack' }, items.length ? items.map((i) => evItem(i, () => { close(); reload(); })) : h('p', { class: 'muted' }, 'Nothing on this day.'), h('div', { class: 'row' }, h('button', { class: 'btn soft', onclick: () => { close(); taskForm(null, subject, reload, day); } }, 'Add task'), h('button', { class: 'btn ghost', onclick: () => { close(); eventForm(null, subject, day, reload); } }, 'Add event')));
  const close = modal(niceDay(day) + ' - ' + day, body);
}
export function taskForm(t, subject, reload, day, reviewTopic = '') {
  const sub = [['', 'No subject'], ...subjectOptions(S.subjects)];
  const checklistText = t && t.checklist ? t.checklist.map((c) => c.t).join('\n') : '';
  const close = formModal(t ? 'Edit task' : 'New task', [
    { key: 'title', label: 'Title', type: 'text', value: t ? t.title : reviewTopic ? ('Review ' + reviewTopic).slice(0,160) : '', required: true, max: 160 },
    { key: 'kind', label: 'Type', type: 'select', value: t ? t.kind : reviewTopic ? 'revision' : 'task', options: TASK_KINDS },
    { key: 'subject_id', label: 'Subject', type: 'select', value: t ? t.subject_id || '' : subject || '', options: sub },
    { key: 'due_date', label: 'Due date', type: 'date', value: t ? t.due_date || '' : day || '', hint: 'Required for exams.' },
    { key: 'due_time', label: 'Time (optional)', type: 'time', value: t ? t.due_time || '' : '' },
    { key: 'priority', label: 'Priority', type: 'select', value: t ? String(t.priority) : '2', options: [['1', 'Low'], ['2', 'Medium'], ['3', 'High']] },
    { key: 'planned_min', label: 'Minutes you expect it to take', type: 'number', min: 5, max: 1440, value: t ? t.planned_min : reviewTopic ? 15 : null },
    { key: 'topic', label: 'Topic (optional)', type: 'text', value: t ? t.topic || '' : reviewTopic.slice(0,120), max: 120 },
    { key: 'checklist', label: 'Checklist (one item per line)', type: 'textarea', rows: 3, value: checklistText },
    { key: 'notes', label: 'Notes', type: 'textarea', rows: 2, value: t ? t.notes || '' : '' },
  ], async (v) => {
    const old = t && t.checklist ? Object.fromEntries(t.checklist.map((c) => [c.t, c.done])) : {};
    const body = { title: v.title, kind: v.kind, subject_id: v.subject_id ? Number(v.subject_id) : null, due_date: v.due_date || null, due_time: v.due_time || null, priority: Number(v.priority), planned_min: v.planned_min, topic: v.topic, notes: v.notes, checklist: v.checklist.split('\n').map((x) => x.trim()).filter(Boolean).map((x) => ({ t: x, done: !!old[x] })) };
    if (t) await api.put('/api/tasks/' + t.id, body); else await api.post('/api/tasks', body);
    toast(t ? 'Task updated.' : 'Task added.'); reload();
  }, { submit: t ? 'Save task' : 'Add task' });
  if (t) { const f = document.querySelector('.modal form .row:last-child'); if (f) f.prepend(h('button', { type: 'button', class: 'btn danger', style: { marginRight: 'auto' }, onclick: async () => { if (await confirmDialog('Delete task?', '"' + t.title + '" moves to the trash, where it stays for 30 days.')) { await act(null, async () => { await api.del('/api/tasks/' + t.id); close(); reload(); }, 'Task deleted.'); } } }, 'Delete')); }
}
async function eventDetail(it, reload) {
  const body = h('div', { class: 'stack' }, h('p', null, h('b', null, it.title)), h('p', { class: 'muted' }, niceDay(it.day) + (it.start ? ', ' + it.start + (it.end ? '-' + it.end : '') : '') + (it.subject ? ' - ' + it.subject : '')),
    h('div', { class: 'row wrap' }, h('button', { class: 'btn', onclick: async () => { close(); try { const r = await api.get('/api/events/' + it.id); eventForm(r.event, null, it.day, reload); } catch (e) { toast(e.message, true); } } }, icon('edit', 16), it.recurring ? 'Edit whole series' : 'Edit'),
      it.recurring ? h('button', { class: 'btn soft', onclick: async () => { await act(null, async () => { await api.post('/api/events/' + it.id + '/skip', { day: it.day }); close(); reload(); }, 'Skipped that day only.'); } }, 'Skip this day') : null,
      h('button', { class: 'btn danger', onclick: async () => { if (await confirmDialog(it.recurring ? 'Delete the whole series?' : 'Delete event?', it.recurring ? 'Every occurrence of "' + it.title + '" is removed. To remove one day, use "Skip this day".' : '"' + it.title + '" will be removed.')) await act(null, async () => { await api.del('/api/events/' + it.id); close(); reload(); }, 'Deleted.'); } }, icon('trash', 16), it.recurring ? 'Delete series' : 'Delete')));
  const close = modal('Event', body);
}
export function eventForm(ev, subject, day, reload, slot = {}) {
  const rule = ev && ev.rule ? ev.rule : null;
  const f = [
    { key: 'title', label: 'Title', type: 'text', value: ev ? ev.title : slot.title || '', required: true, max: 160 },
    { key: 'kind', label: 'Type', type: 'select', value: ev ? ev.kind : 'study', options: EVENT_KINDS },
    { key: 'subject_id', label: 'Subject', type: 'select', value: ev ? ev.subject_id || '' : subject || '', options: [['', 'No subject'], ...subjectOptions(S.subjects)] },
    { key: 'start_date', label: 'Date', type: 'date', value: ev ? ev.start_date : day, required: true },
    { key: 'start_time', label: 'Starts', type: 'time', value: ev ? ev.start_time || '' : slot.start || '' }, { key: 'end_time', label: 'Ends', type: 'time', value: ev ? ev.end_time || '' : slot.end || '', hint: 'Study blocks need both times.' },
    { key: 'freq', label: 'Repeats', type: 'select', value: rule ? rule.freq : 'none', options: [['none', 'Does not repeat'], ['daily', 'Daily'], ['weekly', 'Weekly'], ['monthly', 'Monthly']] },
    { key: 'days', label: 'On days (weekly only)', type: 'text', value: rule && rule.byday ? rule.byday.map((i) => DOW[i]).join(', ') : '', placeholder: 'e.g. Mon, Wed', hint: 'Leave blank to use the start date\'s weekday.' },
    { key: 'repeat_n', label: 'Number of repeats', type: 'number', min: 1, max: 500, value: rule && rule.count ? rule.count : null, hint: 'Or set an end date below. With neither, it runs for 2 years.' },
    { key: 'until', label: 'Repeat until', type: 'date', value: rule && rule.until && !rule.count ? rule.until : '' },
    { key: 'notes', label: 'Notes', type: 'textarea', rows: 2, value: ev ? ev.notes || '' : '' },
  ];
  const close = formModal(ev ? 'Edit event' : 'New event or study block', f, async (v) => {
    let r = null;
    if (v.freq !== 'none') { r = { freq: v.freq, interval: 1 }; if (v.freq === 'weekly' && v.days.trim()) { const by = v.days.split(/[ ,]+/).filter(Boolean).map((s) => DOW.findIndex((d) => d.toLowerCase() === s.slice(0, 3).toLowerCase())); if (by.some((x) => x < 0)) throw new Error('Days must look like "Mon, Wed".'); r.byday = by; } if (v.repeat_n) r.count = v.repeat_n; else if (v.until) r.until = v.until; }
    const body = { title: v.title, kind: v.kind, subject_id: v.subject_id ? Number(v.subject_id) : null, start_date: v.start_date, start_time: v.start_time || null, end_time: v.end_time || null, notes: v.notes, rule: r };
    if (ev) await api.put('/api/events/' + ev.id, body); else await api.post('/api/events', body);
    toast(ev ? 'Event updated.' : 'Event added.'); reload();
  }, { submit: ev ? 'Save' : 'Add' });
}

/* ---------- Review forecast (W8): rules-based estimate of upcoming flashcard reviews ---------- */
function forecastView(f, subject) {
  const sm = f.summary;
  if (!sm.cards_in_rotation && !sm.new_waiting) return emptyState('cards', 'Nothing to forecast yet', 'Once you write flashcards and review them, this shows how many reviews are coming each day.', h('a', { class: 'btn', href: '#/studio/cards' + (subject ? '?subject=' + subject : '') }, 'Go to flashcards'));
  const tiles = h('div', { class: 'tiles' },
    tile('Overdue now', String(sm.overdue), sm.overdue ? 'counted in today' : 'nothing overdue', sm.overdue ? 'warn' : 'good'),
    tile('Next 7 days', String(sm.next7_total), sm.next7_scheduled + ' already scheduled'),
    tile('Busiest day', sm.peak_day ? niceDay(sm.peak_day) : '-', sm.peak_day ? sm.peak_total + ' reviews' : 'no reviews due'),
    tile('New cards waiting', String(sm.new_waiting), 'not counted until you start them'));
  // stacked bars: scheduled (calculated) / projected + relapse (estimated); numbers printed above each bar
  const W = 700, Hh = 200, pad = { l: 8, r: 8, t: 22, b: 34 }, iw = W - pad.l - pad.r, ih = Hh - pad.t - pad.b;
  const mx = Math.max(4, ...f.days.map((x) => x.total)), bw = iw / f.days.length;
  const ns = 'http://www.w3.org/2000/svg', el = (tag, a, txt) => { const e = document.createElementNS(ns, tag); for (const [k, v] of Object.entries(a)) e.setAttribute(k, v); if (txt !== undefined) e.textContent = txt; return e; };
  const svg = el('svg', { viewBox: '0 0 ' + W + ' ' + Hh, class: 'linechart', role: 'img', 'aria-label': 'Reviews per day for the next ' + f.days.length + ' days. Today: ' + f.days[0].total + '. Busiest: ' + (sm.peak_day || 'none') + '. The same numbers are in the table below.' });
  svg.append(el('line', { x1: pad.l, x2: W - pad.r, y1: pad.t + ih, y2: pad.t + ih, stroke: 'var(--line)' }));
  f.days.forEach((x, i) => {
    let y = pad.t + ih; const cx = pad.l + i * bw + bw * 0.18, w = bw * 0.64, hh = (v) => (v / mx) * ih;
    for (const [v, fill, op] of [[x.scheduled, 'var(--accent)', 1], [x.projected, 'var(--accent)', 0.45], [x.relapse, 'var(--warn)', 0.8]]) { if (!v) continue; y -= hh(v); svg.append(el('rect', { x: cx, y, width: w, height: hh(v), fill, 'fill-opacity': op })); }
    if (x.total) svg.append(el('text', { x: cx + w / 2, y: y - 5, 'text-anchor': 'middle', 'font-size': 11, fill: 'var(--ink)' }, String(x.total)));
    svg.append(el('text', { x: cx + w / 2, y: Hh - 16, 'text-anchor': 'middle', 'font-size': 10, fill: 'var(--muted)' }, i === 0 ? 'Today' : ['S', 'M', 'T', 'W', 'T', 'F', 'S'][new Date(x.day + 'T00:00:00Z').getUTCDay()]));
    svg.append(el('text', { x: cx + w / 2, y: Hh - 4, 'text-anchor': 'middle', 'font-size': 9, fill: 'var(--muted)' }, x.day.slice(8)));
  });
  const key = (c, op, label, prov) => h('span', { class: 'row', style: { gap: '6px', alignItems: 'center' } }, h('i', { style: { display: 'inline-block', width: '12px', height: '12px', borderRadius: '3px', background: c, opacity: op } }), label, provenance(prov));
  const legend = h('div', { class: 'row wrap small', style: { gap: '16px' } }, key('var(--accent)', 1, 'Scheduled', 'calculated'), key('var(--accent)', 0.45, 'Projected (if you answer Good)', 'estimated'), f.history.enough ? key('var(--warn)', 0.8, 'Expected relapses (' + f.history.again_rate + '% Again)', 'estimated') : null);
  const table = h('details', null, h('summary', { class: 'small' }, 'Show the daily numbers'), h('div', { class: 'tbl-wrap' }, h('table', { class: 'tbl' },
    h('thead', null, h('tr', null, ['Day', 'Scheduled', 'Projected', 'Relapses', 'Total'].map((x) => h('th', null, x)))),
    h('tbody', null, f.days.map((x) => h('tr', null, h('td', null, niceDay(x.day)), h('td', null, String(x.scheduled)), h('td', null, String(x.projected)), h('td', null, f.history.enough ? String(x.relapse) : '-'), h('td', null, h('b', null, String(x.total)))))))));
  return h('div', { class: 'stack', style: { gap: '18px' } }, tiles,
    section('Reviews per day', h('div', { class: 'stack', style: { gap: '12px' } }, legend, svg, table, h('p', { class: 'muted small', style: { margin: 0 } }, f.basis),
      h('p', { class: 'muted small', style: { margin: 0 } }, 'This is a plan of the workload, not a measure of how well you know anything. It changes as soon as you review.'))),
    h('div', null, h('a', { class: 'btn soft', href: '#/studio/cards' + (subject ? '?subject=' + subject : '') }, 'Review cards now')));
}

// Offer one available block per day. Include other subjects when checking conflicts.
function findStudyTime(days, week, subject, reload) {
  const duration = h('select',{'aria-label':'Block length'},[15,25,45,60,90].map(n=>
    h('option',{value:n,selected:n===25},n+' min')));
  const when = h('select',{'aria-label':'Study window'},[['8-12','Morning'],['12-17','Afternoon'],['17-21','Evening']]
    .map(([v,text])=>h('option',{value:v,selected:v==='17-21'},text)));
  const slots = h('div',{class:'row wrap',role:'status'});
  const mins = t => Number(t.slice(0,2))*60+Number(t.slice(3,5));
  const stamp = t => String(Math.floor(t/60)).padStart(2,'0')+':'+String(t%60).padStart(2,'0');
  function draw() {
    const now = new Date(), today = todayStr(), size = +duration.value;
    const [start,end] = when.value.split('-').map(v=>60*Number(v));
    slots.replaceChildren();
    for (const day of days) {
      if (day<today || week.rest.includes(day)) continue;
      const busy = week.items.filter(i=>i.day===day && i.type==='event');
      const earliest = day===today ? Math.max(start,15*Math.ceil((now.getHours()*60+now.getMinutes()+1)/15)) : start;
      for (let t=earliest;t+size<=end;t+=15) {
        if (busy.some(e=>t<(e.end?mins(e.end):1440) && t+size>(e.start?mins(e.start):0))) continue;
        const slot = {start:stamp(t),end:stamp(t+size),title:subject ? ('Study '+subjectName(subject)).slice(0,160) : 'Study block'};
        slots.append(h('button',{class:'btn sm soft',type:'button',onclick:()=>eventForm(null,subject,day,reload,slot)},
          DOW[dow(day)]+' '+day.slice(8)+' · '+slot.start+'–'+slot.end));
        break;
      }
    }
    if (!slots.children.length) slots.append(h('p',{class:'small muted'},'No open times here. Try another window or a later week.'));
  }
  duration.onchange=when.onchange=draw;
  draw();
  return h('details',{class:'card ins-finder'},h('summary',null,'Find a study time'),
    h('div',{class:'stack ins-panel'},h('p',{class:'small muted'},'First opening each day, excluding rest days and calendar events across all subjects. Task deadlines aren’t blocked. Choose a time to review it before saving.'),
      h('div',{class:'row wrap'},field('Block length',duration),field('Study window',when)),slots));
}

function reviewWeek(days, schedule, subject) {
  const rows = keep(schedule,subject).filter(r=>days.includes(r.scheduled));
  if (!rows.length) return null;
  return h('details',{class:'card ins-finder week-reviews'},
    h('summary',null,'Suggested reviews this week · '+rows.length),
    h('p',{class:'small muted'},'Based on marked work. These dates adjust when you practise. They don’t reserve time or add tasks.'),
    rows.map(r=>h('div',{class:'ins-topic'},
      h('div',null,h('b',null,r.topic),h('p',{class:'small'},r.subject+' · '+niceDay(r.scheduled)+' · '+r.earned+'/'+r.total+' last time')),
      r.ready?startReview(r):h('a',{class:'btn sm soft',href:'#/exams/attempt/'+r.result},'Review last answer'))));
}
