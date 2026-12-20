import { h, icon, api, S, live, pageHead, section, tile, badge, niceDay, formModal, toast, act, emptyState, subjectOptions, field, todayStr, confirmDialog, query, setQuery, tabsBar, subjectName, fmtMin, provenance, ago } from '../kit.js';
import { colorOf } from '../state.js';
import { ring, bar, lineChart, statusPill, skillStrip, colorFor, pct, STATUS } from '../charts.js';

const TABS = [['overview', 'Overview'], ['grades', 'Grades and what-if'], ['mastery', 'Mastery and readiness'], ['progress', 'Progress over time']];
const num = (v, d = 1) => (v === null || v === undefined ? '-' : String(Math.round(v * 10 ** d) / 10 ** d));
const subj = () => { const q = query(); return q.subject ? Number(q.subject) : (S.subjects.find((s) => !s.archived) || {}).id || null; };

export function performanceView(parts) {
  const tab = TABS.some((t) => t[0] === parts[0]) ? parts[0] : 'overview';
  const subject = subj();
  const needs = tab !== 'overview';
  const filter = needs ? h('select', { 'aria-label': 'Subject', style: { width: 'auto' }, onchange: (e) => setQuery('#/performance/' + tab, { subject: e.target.value }) }, ...subjectOptions(S.subjects).map(([v, l]) => h('option', { value: v, selected: Number(v) === subject }, l))) : null;
  const root = h('div', { class: 'view stack', style: { gap: '18px' } }, pageHead({ dept: 'performance', title: 'Performance Lab', sub: 'Everything here is calculated from marks and answers you recorded. Where there is not enough data, it says so.', actions: [filter] }), tabsBar(TABS, tab, '#/performance'));
  if (!S.subjects.some((s) => !s.archived)) { root.append(emptyState('chart', 'Nothing to measure yet', 'Add a subject, record a mark or finish some practice, and your results appear here.', h('a', { class: 'btn', href: '#/academics' }, 'Add a subject'))); return root; }
  root.append(tab === 'overview' ? overview() : tab === 'grades' ? grades(subject) : tab === 'mastery' ? mastery(subject) : progress(subject));
  return root;
}

function overview() {
  return live(async () => ({ p: await api.get('/api/performance'), recap: await api.get('/api/performance/recap'), ach: await api.get('/api/performance/achievements') }), ({ p, recap, ach }) => {
    const gpa = p.gpa;
    const gpaCard = section('GPA', h('div', { class: 'stack', style: { gap: '8px' } }, gpa.gpa === null ? h('p', { class: 'muted' }, 'GPA is not available yet.') : h('div', { class: 'row' }, h('span', { class: 'stat' }, num(gpa.gpa, 2)), h('span', { class: 'muted' }, 'across ' + gpa.credits + ' credits')),
      gpa.excluded.length ? h('div', { class: 'small' }, h('b', null, 'Left out: '), gpa.excluded.map((e) => e.subject + ' (' + e.reason + ')').join('; ')) : null, h('p', { class: 'muted small' }, gpa.method), provenance(gpa.provenance || 'calculated')));
    const cards = h('div', { class: 'grid', style: { gridTemplateColumns: 'repeat(auto-fill,minmax(300px,1fr))' } }, p.subjects.map((s) => {
      const g = s.grade, m = s.mastery, pr = s.practice;
      return h('div', { class: 'card stack', style: { gap: '10px', borderTop: '5px solid ' + (s.color || 'var(--accent)') } }, h('div', { class: 'row between' }, h('h3', { style: { margin: 0 } }, s.name), s.target ? badge('Target ' + s.target, 'info') : null),
        h('div', { class: 'row', style: { gap: '18px' } }, ring(g.pct === null ? null : g.pct / 100, { size: 96, sub: g.letter || 'marked' }), h('div', { class: 'small' }, g.pct === null ? h('span', { class: 'muted' }, 'No marks yet.') : h('span', null, 'Marked so far: ', h('b', null, num(g.pct) + '%'), g.letter ? ' (' + g.letter + ')' : '', h('br'), g.markedWeight + '% of the result marked, ' + g.remainingWeight + '% to come.'))),
        h('div', { class: 'row between small' }, h('span', null, 'Mastery (answers)'), h('b', null, m.overall === null ? 'not assessed' : num(m.overall) + '%')), m.overall !== null ? bar(m.overall / 100) : null,
        h('div', { class: 'row between small' }, h('span', null, 'Practice average'), h('b', null, pr.attempts ? num(pr.avgPct) + '% over ' + pr.attempts : '-')),
        h('div', { class: 'row between small' }, h('span', null, 'Focus, last 30 days'), h('b', null, fmtMin(s.focusMinutes30) === '-' ? '0m' : fmtMin(s.focusMinutes30))),
        h('div', { class: 'row between small' }, h('span', null, 'Topics done'), h('b', null, s.topics.total ? s.topics.completed + '/' + s.topics.total : '-')),
        h('div', { class: 'row' }, h('a', { class: 'btn sm soft', href: '#/performance/grades?subject=' + s.id }, 'Grades'), h('a', { class: 'btn sm ghost', href: '#/performance/mastery?subject=' + s.id }, 'Mastery')));
    }));
    const wk = p.studyWeek; const mx = Math.max(60, ...wk.days.map((d) => d.minutes));
    const week = section('Study time, last 7 days', h('div', null, h('div', { class: 'weekbars' }, wk.days.map((d) => h('div', { class: d.day === todayStr() ? 'today' : '', title: d.day + ': ' + d.minutes + ' min' }, h('i', { class: d.minutes ? 'on' : '', style: { height: Math.max(5, d.minutes / mx * 100) + '%' } }), h('span', null, d.day.slice(8))))), h('p', { class: 'muted small', style: { marginTop: '8px' } }, fmtMin(wk.minutes) === '-' ? 'No time recorded.' : fmtMin(wk.minutes) + ' recorded in total.')));
    const t = recap.thisWeek, l = recap.lastWeek;
    const delta = (a, b) => (a === b ? '' : a > b ? ' (+' + (a - b) + ')' : ' (' + (a - b) + ')');
    const recapCard = section('This week so far', recap.hasData ? h('div', { class: 'stack', style: { gap: '6px' } }, h('div', { class: 'grid g2 small' }, [['Cards reviewed', 'cards'], ['Tasks done', 'tasks'], ['Practice attempts', 'practice'], ['Mistakes revisited', 'mistakes'], ['Notes written', 'notes'], ['Topics completed', 'topics']].map(([lab, k]) => h('div', { class: 'row between' }, h('span', null, lab), h('b', null, t[k] + delta(t[k], l[k]))))), h('div', { class: 'row between small' }, h('span', null, 'Focus time'), h('b', null, fmtMin(t.focusMinutes) === '-' ? '0m' : fmtMin(t.focusMinutes))), h('p', { class: 'muted small' }, recap.note + ' Brackets compare with last week.'), recap.bests.xpInADay.n ? h('p', { class: 'small' }, 'Personal bests: ' + recap.bests.xpInADay.n + ' XP in a day, longest streak ' + recap.bests.longestStreak + ' days.') : null) : h('p', { class: 'muted' }, 'No activity recorded this week yet. ' + recap.note));
    const weak = p.weak.length ? section('Weakest topics', h('div', { class: 'list' }, p.weak.map((w) => h('div', { class: 'li' }, h('div', { class: 'grow' }, h('b', null, w.topic), h('span', { class: 'muted small' }, (w.subject || '') + ' - ' + (w.basis || ''))), badge(num(w.mastery) + '%', 'bad')))), provenance('calculated')) : null;
    const timeline = ach.earned.length ? section('Badges earned', h('div', { class: 'list' }, ach.earned.map((a) => h('div', { class: 'li' }, h('div', { class: 'grow' }, h('b', null, a.name + ' - ' + a.tierName), h('span', { class: 'muted small' }, a.desc)), badge(niceDay(a.earned_at.slice(0, 10)))))), null) : null;
    return h('div', { class: 'stack', style: { gap: '18px' } }, p.empty ? h('div', { class: 'callout' }, 'Nothing is measured yet. Record a mark in Grades, finish a practice attempt, or review flashcards - each one adds real data here.') : null, cards, h('div', { class: 'split' }, h('div', { class: 'stack', style: { gap: '18px' } }, weak, week, timeline), h('div', { class: 'stack', style: { gap: '18px' } }, gpaCard, recapCard)));
  });
}

function grades(subject) {
  if (!subject) return emptyState('chart', 'Choose a subject', '');
  return live(async () => ({ m: await api.get('/api/subjects/' + subject + '/marks'), pri: await api.get('/api/whatif/priority') }), ({ m, pri }, reload) => {
    const form = (x) => formModal(x ? 'Edit assessment' : 'Add an assessment', [
      { key: 'name', label: 'Name', type: 'text', value: x ? x.name : '', required: true, max: 120, placeholder: 'e.g. Unit test 1' }, { key: 'kind', label: 'Type', type: 'text', value: x ? x.kind || '' : '', max: 40, placeholder: 'test, assignment, exam...' },
      { key: 'score', label: 'Your mark', type: 'number', step: 'any', min: 0, value: x ? x.score : null, hint: 'Leave blank for an upcoming assessment.' }, { key: 'max', label: 'Out of', type: 'number', step: 'any', min: 0, value: x ? x.max : 100, required: true },
      { key: 'weight', label: 'Weight (% of the final result)', type: 'number', min: 0, max: 100, step: 'any', value: x ? x.weight : null, hint: 'Check your course outline for how it is weighted.' }, { key: 'date', label: 'Date', type: 'date', value: x ? x.date || '' : '' }],
      async (v) => { const body = { ...v, date: v.date || null }; if (x) await api.put('/api/marks/' + x.id, body); else await api.post('/api/subjects/' + subject + '/marks', body); toast('Saved.'); reload(); });
    const list = m.list;
    const summary = h('div', { class: 'tiles' }, tile('Marked average', m.current_avg === null ? '-' : num(m.current_avg) + '%', m.weight_done + '% of the result marked'), tile('Points secured', num(m.achieved_points), 'of 100 possible'), tile('Still to come', m.remaining_weight + '%', 'unmarked weight', ''), tile('Goal', m.target === null ? '-' : m.target + '%', m.target === null ? 'Set one in Goals' : 'from your goal'));
    const table = list.length ? h('div', { class: 'tbl-wrap' }, h('table', { class: 'tbl' }, h('thead', null, h('tr', null, ['Assessment', 'Date', 'Mark', 'Weight', ''].map((x) => h('th', null, x)))), h('tbody', null, list.map((x) => h('tr', null, h('td', null, h('b', null, x.name), x.kind ? h('div', { class: 'muted small' }, x.kind) : null), h('td', null, x.date ? niceDay(x.date) : '-'), h('td', null, x.score === null ? badge('Upcoming') : x.score + ' / ' + x.max + ' (' + num(x.score / x.max * 100) + '%)'), h('td', null, x.weight ? x.weight + '%' : '-'), h('td', null, h('button', { class: 'iconbtn', 'aria-label': 'Edit', onclick: () => form(x) }, icon('edit', 16)), h('button', { class: 'iconbtn', 'aria-label': 'Delete', onclick: async () => { if (await confirmDialog('Delete this assessment?', '"' + x.name + '"')) await act(null, async () => { await api.del('/api/marks/' + x.id); reload(); }, 'Deleted.'); } }, icon('trash', 16)))))))) : emptyState('chart', 'No assessments yet', 'Add the tests and assignments in this subject with their weights. Lumen only does the arithmetic - it never invents a mark.', h('button', { class: 'btn', onclick: () => form(null) }, 'Add an assessment'));
    return h('div', { class: 'stack', style: { gap: '18px' } }, summary, section('Assessments', h('div', { class: 'stack' }, table, list.length ? h('div', null, h('button', { class: 'btn', onclick: () => form(null) }, icon('plus', 16), 'Add assessment')) : null, h('p', { class: 'muted small' }, 'Marked average uses only marked items. Your school may round, scale or drop marks differently.'), provenance('calculated'))), whatIf(subject, m, list), priorityCard(pri));
  });
}
function whatIf(subject, m, list) {
  const out = h('div'); let mode = 'needed';
  const target = h('input', { type: 'number', min: 0, max: 100, step: 'any', value: m.target ?? '', placeholder: 'e.g. 85', 'aria-label': 'Target percent' });
  const score = h('input', { type: 'number', min: 0, max: 100, step: 'any', placeholder: 'e.g. 80', 'aria-label': 'Score percent' });
  const upcoming = list.filter((x) => x.score === null);
  const pick = h('select', { 'aria-label': 'Which assessment' }, h('option', { value: '' }, 'A hypothetical test'), ...upcoming.map((x) => h('option', { value: x.id }, x.name + ' (' + x.weight + '%)')));
  const w = h('input', { type: 'number', min: 1, max: 100, placeholder: 'Weight %', 'aria-label': 'Weight percent' });
  const hrs = h('input', { type: 'number', min: 0, max: 40, step: 0.5, value: 2, 'aria-label': 'Extra hours per week' }), weeks = h('input', { type: 'number', min: 1, max: 26, value: 4, 'aria-label': 'Weeks' });
  const forms = h('div', { class: 'stack' });
  const drawForm = () => forms.replaceChildren(
    mode === 'needed' ? h('div', { class: 'row wrap' }, field('Target result (%)', target)) : null,
    mode === 'next_score' ? h('div', { class: 'row wrap' }, field('Assessment', pick), field('If I score (%)', score), field('Weight (if hypothetical)', w), field('Target (optional)', target)) : null,
    mode === 'hours' ? h('div', { class: 'row wrap' }, field('Extra hours per week', hrs), field('For (weeks)', weeks)) : null);
  const seg2 = h('div', { class: 'seg' }, [['needed', 'What do I need?'], ['next_score', 'If I score...'], ['hours', 'More study time']].map(([k, l]) => h('button', { type: 'button', class: 'segb' + (mode === k ? ' on' : ''), onclick: (e) => { mode = k; seg2.querySelectorAll('.segb').forEach((x) => x.classList.remove('on')); e.target.classList.add('on'); out.replaceChildren(); drawForm(); } }, l)));
  const run = h('button', { class: 'btn', onclick: async () => {
    const body = { scenario: mode }; if (target.value !== '') body.target = Number(target.value);
    if (mode === 'next_score') { body.score = Number(score.value); if (pick.value) body.mark_id = Number(pick.value); else body.weight = Number(w.value); }
    if (mode === 'hours') { body.extra_hours = Number(hrs.value); body.weeks = Number(weeks.value); }
    try { const r = await api.post('/api/subjects/' + subject + '/whatif', body);
      out.replaceChildren(h('div', { class: 'callout info stack', style: { gap: '8px' } }, h('b', null, 'Hypothetical result - not a prediction'), h('p', null, r.answer), r.projection ? h('p', { class: 'small' }, 'Rough range: ' + r.projection.low + '% to ' + r.projection.high + '% mastery.') : null, h('details', null, h('summary', { class: 'small', style: { cursor: 'pointer' } }, 'Assumptions'), h('ul', { class: 'small' }, (r.assumptions || []).map((a) => h('li', null, a))))));
    } catch (e) { out.replaceChildren(h('p', { class: 'err' }, e.message)); }
  } }, 'Calculate');
  drawForm();
  return section('What-if simulator', h('div', { class: 'stack' }, h('p', { class: 'muted small' }, 'Pure arithmetic over the marks above. It shows what a scenario would mean, never what will happen.'), seg2, forms, h('div', null, run), out));
}
function priorityCard(pri) {
  if (!pri.subjects.length) return null;
  return section('Which subject needs the next hour?', h('div', { class: 'stack' }, h('div', { class: 'list' }, pri.subjects.map((s, i) => h('div', { class: 'li' }, h('b', { style: { width: '22px' } }, String(i + 1)), h('div', { class: 'grow' }, h('b', null, s.name), h('span', { class: 'muted small' }, 'Average so far ' + (s.current_avg === null ? '-' : num(s.current_avg) + '%') + ', target ' + (s.target ?? '-') + '%' + (s.required_on_rest !== null ? ', need ' + num(s.required_on_rest) + '% on the rest' : ''))), s.exam_date ? badge(niceDay(s.exam_date)) : null))), h('p', { class: 'muted small' }, pri.method)));
}

function mastery(subject) {
  if (!subject) return emptyState('chart', 'Choose a subject', '');
  return live(() => api.get('/api/subjects/' + subject + '/twin'), ({ twin, retention, readiness }) => {
    const rd = readiness;
    const scoreText = rd.score === null ? [h('b', null, 'No score yet. '), rd.note] : [h('b', null, 'About ' + Math.round(rd.score) + '%. '), rd.note];
    const readyTop = h('div', { class: 'readiness' }, ring(rd.score === null ? null : rd.score / 100, { size: 132, sub: rd.enough ? 'estimate' : 'not enough data' }), h('div', null, h('p', null, scoreText), rd.weakest ? h('p', { class: 'small' }, 'Held back most by: ', h('b', null, rd.weakest)) : null));
    const comps = h('div', { class: 'comp-grid' }, rd.components.map((c) => h('div', { class: 'comp' }, h('div', { class: 'row between' }, h('b', { class: 'small' }, c.label), h('span', { class: 'muted small' }, Math.round(c.weight * 100) + '% weight')), bar(c.value), h('p', { class: 'small muted' }, c.detail), h('p', { class: 'small' }, h('b', null, 'To improve: '), c.improve))));
    const readyCard = section('Exam readiness', h('div', { class: 'stack' }, readyTop, comps, provenance('estimated')));
    const skills = twin.skills; const sk = h('div', { class: 'row wrap' }, ['recognition', 'recall', 'application', 'explanation'].map((k) => { const s = skills[k]; return h('div', { class: 'comp', style: { minWidth: '150px' } }, h('b', { class: 'small', style: { textTransform: 'capitalize' } }, k), s ? h('div', null, bar(s.acc), h('span', { class: 'small muted' }, num(s.acc * 100) + '% from ' + s.n + ' item' + (s.n === 1 ? '' : 's'))) : h('p', { class: 'small muted' }, 'Not assessed yet')); }));
    const topics = twin.topics.length ? h('div', { class: 'tbl-wrap' }, h('table', { class: 'tbl' }, h('thead', null, h('tr', null, ['Topic', 'Status', 'Mastery', 'Skills', 'Evidence', ''].map((x) => h('th', null, x)))), h('tbody', null, twin.topics.map((t) => h('tr', null, h('td', null, h('b', null, t.topic), t.foundation_gap && t.foundation_gap.length ? h('div', { class: 'small', style: { color: 'var(--bad)' } }, 'Check first: ' + t.foundation_gap.map((g) => g.topic || g).join(', ')) : null), h('td', null, statusPill(t.status)), h('td', { style: { minWidth: '110px' } }, t.mastery === null ? h('span', { class: 'muted' }, '-') : [bar(t.mastery), h('span', { class: 'small' }, pct(t.mastery))]), h('td', null, skillStrip(t.skills)), h('td', { class: 'small muted' }, t.n + ' scored'), h('td', null, t.illusion ? badge('Looks known, not yet applied', 'warn') : null)))))) : emptyState('chart', 'No topic evidence yet', 'Mastery comes from scored answers: flashcard reviews, practice attempts and marked questions. Opening a lesson never counts.');
    const ret = retention.length ? section('Retention estimate', h('div', { class: 'stack' }, h('p', { class: 'muted small' }, 'An estimate from how long ago you last practised and how well it went. It is not a measurement of memory.'), h('div', null, retention.map((r) => h('div', { class: 'retrow' }, h('b', { style: { minWidth: '140px' } }, r.topic), h('div', { class: 'grow' }, bar(r.retention)), h('span', { class: 'small', style: { minWidth: '48px', textAlign: 'right' } }, pct(r.retention)), r.cards_due ? badge(r.cards_due + ' due', 'warn') : null))), provenance('estimated'))) : null;
    return h('div', { class: 'stack', style: { gap: '18px' } }, readyCard, section('Skills across this subject', h('div', { class: 'stack' }, sk, h('p', { class: 'muted small' }, twin.method))), section('Topic mastery', h('div', { class: 'stack' }, topics, h('p', { class: 'muted small' }, 'Status needs at least 3 scored answers on a topic. "Not assessed" means no evidence yet - not weakness.'))), ret);
  });
}

function progress(subject) {
  if (!subject) return emptyState('chart', 'Choose a subject', '');
  let weeksBack = 4;
  return live(() => api.get('/api/subjects/' + subject + '/history'), (d, reload) => {
    const pts = d.weeks.map((w) => ({ label: w.day.slice(5), y: w.overall }));
    const changed = d.rows.filter((r) => r.delta !== null);
    return h('div', { class: 'stack', style: { gap: '18px' } },
      h('div', { class: 'tiles' }, tile('Mastery then', d.overall_before === null ? '-' : pct(d.overall_before), 'on ' + d.from), tile('Mastery now', d.overall_after === null ? '-' : pct(d.overall_after), 'on ' + d.to), tile('Mistakes fixed', String(d.mistakes.resolved_in_period), d.mistakes.new_in_period + ' new, ' + d.mistakes.open_now + ' open'), tile('Study logged', fmtMin(d.minutes) === '-' ? '0m' : fmtMin(d.minutes), 'in this window')),
      section('Mastery over time', h('div', { class: 'stack' }, lineChart(pts), h('p', { class: 'muted small' }, 'Each point is recalculated from the answers you had recorded by that date. Records start on ' + d.earliest + '.'), provenance('calculated'))),
      section('What changed', changed.length ? h('div', { class: 'list' }, changed.map((r) => h('div', { class: 'li' }, h('div', { class: 'grow' }, h('b', null, r.topic), h('span', { class: 'muted small' }, pct(r.before) + ' to ' + pct(r.after))), badge((r.delta >= 0 ? '+' : '') + Math.round(r.delta * 100) + ' pts', r.delta >= 0.05 ? 'good' : r.delta <= -0.05 ? 'bad' : '')))) : h('p', { class: 'muted' }, d.rows.length ? 'No topic has two measured points in this window yet. Keep practising and compare again in a week or two.' : 'No topic evidence in this window.')));
  });
}
