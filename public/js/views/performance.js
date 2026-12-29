import { activityView } from './activity.js';
import { h, icon, api, S, live, pageHead, section, tile, badge, niceDay, formModal, toast, act, emptyState, subjectOptions, field, todayStr, confirmDialog, query, setQuery, tabsBar, subjectName, fmtMin, provenance, ago } from '../kit.js';
import { colorOf } from '../state.js';
import { ring, bar, lineChart, statusPill, skillStrip, colorFor, pct, STATUS } from '../charts.js';

const TABS = [['overview', 'Overview'], ['activity', 'Activity & milestones'], ['grades', 'Grades and what-if'], ['mastery', 'Mastery and readiness'], ['progress', 'Progress over time'], ['dna', 'Study DNA']];
const num = (v, d = 1) => (v === null || v === undefined ? '-' : String(Math.round(v * 10 ** d) / 10 ** d));
const subj = () => { const q = query(); return q.subject ? Number(q.subject) : (S.subjects.find((s) => !s.archived) || {}).id || null; };

export function performanceView(parts) {
  const tab = TABS.some((t) => t[0] === parts[0]) ? parts[0] : 'overview';
  const subject = subj();
  const needs = tab !== 'activity' && tab !== 'overview' && tab !== 'dna';
  const filter = needs ? h('select', { 'aria-label': 'Subject', style: { width: 'auto' }, onchange: (e) => setQuery('#/performance/' + tab, { subject: e.target.value }) }, ...subjectOptions(S.subjects).map(([v, l]) => h('option', { value: v, selected: Number(v) === subject }, l))) : null;
  const root = h('div', { class: 'view stack', style: { gap: '18px' } }, pageHead({ dept: 'performance', title: 'Performance Lab', sub: 'Everything here is calculated from marks and answers you recorded. Where there is not enough data, it says so.', actions: [h('a',{class:'btn soft',href:'#/trends'+(subject?'?subject='+subject:'')},'Study trends'), filter] }), tabsBar(TABS, tab, '#/performance'));
  if (!S.subjects.some((s) => !s.archived)) { root.append(emptyState('chart', 'Nothing to measure yet', 'Add a subject, record a mark or finish some practice, and your results appear here.', h('a', { class: 'btn', href: '#/academics' }, 'Add a subject'))); return root; }
  root.append(tab === 'activity' ? activityView() : tab === 'overview' ? overview() : tab === 'grades' ? grades(subject) : tab === 'mastery' ? mastery(subject) : tab === 'dna' ? dnaView() : progress(subject));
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
  const assessed = list.filter(x => x.score != null && x.max > 0 && x.weight > 0);
  const weight = assessed.reduce((n, x) => n + Number(x.weight), 0);
  const points = assessed.reduce((n, x) => n + x.score / x.max * x.weight, 0);
  const slider = h('input', { type: 'range', min: 0, max: 100, value: 75, 'aria-label': 'Average on remaining assessments' });
  const preview = h('output', { 'aria-live': 'polite' });
  const update = () => {
    preview.textContent = 'With ' + slider.value + '% on the remaining ' + Number((100 - weight).toFixed(2)) +
      '%, your overall result would be ' + (points + Number(slider.value) * (100 - weight) / 100).toFixed(1) + '%.';
  };
  slider.oninput = update;
  update();
  const scenarios = weight > 0 && weight < 100 ? h('details', null, h('summary', null, 'Explore your remaining marks'),
    h('div', { class: 'stack' }, h('p', null, 'Assumes all assessment weights add to 100%.'),
      slider, preview, h('p', { class: 'muted small' }, 'Possible range with the marks already recorded — ' + points.toFixed(1) + '% to ' + (points + 100 - weight).toFixed(1) + '%.'))) : null;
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
  return section('What-if simulator', h('div', { class: 'stack' }, h('p', { class: 'muted small' }, 'Pure arithmetic over the marks above. It shows what a scenario would mean, never what will happen.'), seg2, forms, h('div', null, run), out, scenarios));
}
function priorityCard(pri) {
  if (!pri.subjects.length) return null;
  return section('Which subject needs the next hour?', h('div', { class: 'stack' }, h('div', { class: 'list' }, pri.subjects.map((s, i) => h('div', { class: 'li' }, h('b', { style: { width: '22px' } }, String(i + 1)), h('div', { class: 'grow' }, h('b', null, s.name), h('span', { class: 'muted small' }, 'Average so far ' + (s.current_avg === null ? '-' : num(s.current_avg) + '%') + ', target ' + (s.target ?? '-') + '%' + (s.required_on_rest !== null ? ', need ' + num(s.required_on_rest) + '% on the rest' : ''))), s.exam_date ? badge(niceDay(s.exam_date)) : null))), h('p', { class: 'muted small' }, pri.method)));
}

function evidencePanel(inputs, subject) {
  if (!inputs?.mock) return null;
  const m = inputs.mock;
  const count = (n, word) => n + ' ' + word + (n === 1 ? '' : 's');
  const filtered = inputs.scored_answers - inputs.counted_answers - inputs.unverified_exam_items;
  const summary = h('div', { class: 'stack', style: { gap: '6px' } },
    h('b', null, count(inputs.effective_samples, 'practice sample') + ' for readiness'),
    h('p', { class: 'small muted', style: { margin: 0 } },
      'The latest answer to each card or mock question counts once per local day. ',
      filtered ? count(filtered, 'earlier answer') + ' excluded from readiness. ' : '',
      'Questions based on the same passage, case or problem family contribute one sample per day to the minimum and the range. Topic history keeps all answers.'),
    inputs.unverified_exam_items ? h('p', { class: 'small' }, count(inputs.unverified_exam_items, 'exam item') +
      ' excluded because the completed attempt is unavailable. These records remain in your history.') : null,
    filtered || inputs.unverified_exam_items ? h('p', { class: 'small' }, count(inputs.counted_topics, 'topic') + ' assessed for readiness.') : null);
  if (!m.count) return summary;
  const target = m.retry;
  const href = '#/exams/mock?subject=' + subject + '&pack=' + encodeURIComponent(target?.pack || m.pack) +
    (target ? '&topic=' + encodeURIComponent(target.topic) + '&count=1' : '&style=mixed');
  return h('div', { class: 'stack', 'data-readiness': 'evidence' }, summary,
    h('div', { class: 'callout stack' },
      h('b', null, 'Mock practice across ' + count(m.days, 'day')),
      h('span', null, count(m.count, 'scored item') + ' · ' + count(m.unique_prompts, 'unique question') +
        ' · ' + count(m.unique_sources, 'distinct source')),
      h('span', { class: 'small' }, m.self_marked + ' self-marked · ' + m.unanswered + ' unanswered · ' +
        count(m.repeats, 'repeat') + ' (' + m.same_day_repeats + ' on the same day)'),
      m.days === 1 ? h('span', null, 'All mock work was on one day. Try a different source another day to check what you remember.') : null,
      m.self_marked ? h('span', { class: 'small' }, 'You marked some answers yourself. Compare your reasoning with each marking point before relying on the result.') : null,
      target ? h('span', null, count(m.setbacks, 'question') + ' dropped below 60% after reaching it. Revisit ' + target.topic + ' without notes.') : null,
      h('div', null, h('a', { class: 'btn sm soft', href }, target ? 'Practise ' + target.topic : 'Build a mixed mock'))));
}

function mastery(subject) {
  if (!subject) return emptyState('chart', 'Choose a subject', '');
  return live(() => api.get('/api/subjects/' + subject + '/twin'), ({ twin, retention, readiness, revision = [], exam }) => {
    const rd = readiness;
    // rd.score is a 0..1 fraction from the server (it was previously shown as "About 1%")
    const scoreText = rd.score === null ? [h('b', null, 'No estimate yet. '), rd.note] : [h('b', null, 'Estimate: about ' + Math.round(rd.score * 100) + '%. '), rd.note];
    const inp = rd.inputs ? h('p', { class: 'small muted', style: { margin: 0 } }, (rd.inputs.counted_answers < rd.inputs.scored_answers ? 'Full history includes ' : 'Based on ') + rd.inputs.scored_answers + ' scored answer' + (rd.inputs.scored_answers === 1 ? '' : 's') + ', ' + rd.inputs.topics_assessed + ' of ' + rd.inputs.topics_total + ' topics assessed, ' + rd.inputs.exam_items + ' exam-practice item' + (rd.inputs.exam_items === 1 ? '' : 's') + ' and ' + rd.inputs.study_days_14 + ' study day' + (rd.inputs.study_days_14 === 1 ? '' : 's') + ' in the last 14.') : null;
    const weakLabel = rd.weakest ? (rd.components.find((c) => c.key === rd.weakest) || {}).label : null;
    const readyTop = h('div', { class: 'readiness' }, ring(rd.score === null ? null : rd.score, { size: 132, sub: rd.enough ? 'estimate' : 'not enough data' }),
      h('div', { class: 'stack', style: { gap: '6px' } }, h('p', { style: { margin: 0 } }, scoreText), rd.uncertainty ? h('p', { style: { margin: 0 } }, h('b', null, 'Uncertainty: '), rd.uncertainty) : null, inp,
        weakLabel ? h('p', { class: 'small', style: { margin: 0 } }, 'Held back most by: ', h('b', null, weakLabel)) : null,
        h('p', { class: 'small muted', style: { margin: 0 } }, 'This is not a prediction of your exam mark and nothing here is guaranteed. Your measured results are in Grades and what-if.')));
    const comps = h('div', { class: 'comp-grid' }, rd.components.map((c) => h('div', { class: 'comp' }, h('div', { class: 'row between' }, h('b', { class: 'small' }, c.label), h('span', { class: 'muted small' }, Math.round(c.weight * 100) + '% weight')), bar(c.value), h('p', { class: 'small muted' }, c.detail), h('p', { class: 'small' }, h('b', null, 'To improve: '), c.improve))));
    const readyCard = section('Exam readiness', h('div', { class: 'stack' }, readyTop, evidencePanel(rd.inputs, subject), comps, provenance('estimated')));
    const skills = twin.skills; const sk = h('div', { class: 'row wrap' }, ['recognition', 'recall', 'application', 'explanation'].map((k) => { const s = skills[k]; return h('div', { class: 'comp', style: { minWidth: '150px' } }, h('b', { class: 'small', style: { textTransform: 'capitalize' } }, k), s ? h('div', null, bar(s.acc), h('span', { class: 'small muted' }, num(s.acc * 100) + '% from ' + s.n + ' item' + (s.n === 1 ? '' : 's'))) : h('p', { class: 'small muted' }, 'Not assessed yet')); }));
    const topics = twin.topics.length ? h('div', { class: 'tbl-wrap' }, h('table', { class: 'tbl' }, h('thead', null, h('tr', null, ['Topic', 'Status', 'Mastery', 'Skills', 'Evidence', ''].map((x) => h('th', null, x)))), h('tbody', null, twin.topics.map((t) => h('tr', null, h('td', null, h('b', null, t.topic), t.foundation_gap && t.foundation_gap.length ? h('div', { class: 'small', style: { color: 'var(--bad)' } }, 'Check first: ' + t.foundation_gap.map((g) => g.topic || g).join(', ')) : null), h('td', null, statusPill(t.status)), h('td', { style: { minWidth: '110px' } }, t.mastery === null ? h('span', { class: 'muted' }, '-') : [bar(t.mastery), h('span', { class: 'small' }, pct(t.mastery))]), h('td', null, skillStrip(t.skills)), h('td', { class: 'small muted' }, t.n + ' scored'), h('td', null, t.illusion ? badge('Looks known, not yet applied', 'warn') : null)))))) : emptyState('chart', 'No topic evidence yet', 'Mastery comes from scored answers: flashcard reviews, practice attempts and marked questions. Opening a lesson never counts.');
    const ret = retention.length ? section('Retention estimate', h('div', { class: 'stack' }, h('p', { class: 'muted small' }, 'Flashcard estimates use your review schedule. For other topics, an attempt below 60% limits estimated recall until you practise successfully again.'), h('div', null, retention.map((r) => h('div', { class: 'retrow' }, h('b', { style: { minWidth: '140px' } }, r.topic), h('div', { class: 'grow' }, bar(r.retention)), h('span', { class: 'small', style: { minWidth: '48px', textAlign: 'right' } }, pct(r.retention)), r.latest_below_threshold ? badge('Latest below 60%', 'warn') : r.cards_due ? badge(r.cards_due + ' due', 'warn') : null))), provenance('estimated'))) : null;
    return h('div', { class: 'stack', style: { gap: '18px' } }, readyCard, revisionPanel(revision, exam, subject), section('Skills across this subject', h('div', { class: 'stack' }, sk, h('p', { class: 'muted small' }, twin.method))), section('Topic mastery', h('div', { class: 'stack' }, topics, h('p', { class: 'muted small' }, 'Status needs at least 3 scored answers on a topic. "Not assessed" means no evidence yet - not weakness.'))), ret);
  });
}

function progress(subject) {
  if (!subject) return emptyState('chart', 'Choose a subject', '');
  let weeksBack = 4;
  return live(() => api.get('/api/subjects/' + subject + '/history?weeks=' + weeksBack), (d, reload) => {
    const pts = d.weeks.map((w) => ({ label: w.day.slice(5), y: w.overall }));
    const changed = d.rows.filter((r) => r.delta !== null);
    const picker = h('select', { 'aria-label': 'Comparison period', onchange: e => {
      e.target.disabled = true;
      weeksBack = Number(e.target.value);
      reload();
    } }, [4, 12, 26, 52].map(n => h('option', { value: n, selected: weeksBack === n }, n + ' weeks')));
    const period = (title, p) => h('div', { class: 'learning-period' },
      h('b', null, title), h('span', { class: 'small muted' }, p.start + ' – ' + p.end),
      h('span', null, p.answers + ' scored answers · ' + p.practiceDays + ' days with answers · ' + fmtMin(p.minutes) + ' logged'));
    return h('div', { class: 'stack', style: { gap: '18px' } },
      section('Compare periods', h('div', { class: 'stack' },
        h('label', { class: 'learning-selector' }, 'Period length', picker),
        h('div', { class: 'learning-periods' }, period('Latest', d.current), period('Previous', d.previous)))),
      h('div', { class: 'tiles' }, tile('Mastery then', d.overall_before === null ? '-' : pct(d.overall_before), 'on ' + d.from), tile('Mastery now', d.overall_after === null ? '-' : pct(d.overall_after), 'on ' + d.to), tile('Mistakes fixed', String(d.mistakes.resolved_in_period), d.mistakes.new_in_period + ' new, ' + d.mistakes.open_now + ' open'), tile('Study logged', fmtMin(d.minutes) === '-' ? '0m' : fmtMin(d.minutes), 'in this window')),
      section('Mastery over time', h('div', { class: 'stack' }, lineChart(pts), h('p', { class: 'muted small' }, d.earliest ? 'Each point uses the answers recorded by that date. Records start on ' + d.earliest + '.' : 'Record scored answers to begin tracking mastery.'), provenance('calculated'))),
      section('What changed', changed.length ? h('div', { class: 'list' }, changed.map((r) => h('div', { class: 'li' }, h('div', { class: 'grow' }, h('b', null, r.topic), h('span', { class: 'muted small' }, pct(r.before) + ' to ' + pct(r.after))), badge((r.delta >= 0 ? '+' : '') + Math.round(r.delta * 100) + ' pts', r.delta >= 0.05 ? 'good' : r.delta <= -0.05 ? 'bad' : '')))) : h('p', { class: 'muted' }, d.rows.length ? 'No topic has two measured points in this window yet. Keep practising and compare again in a week or two.' : 'No topic evidence in this window.')));
  });
}

/* ---------- Study DNA (W8): descriptive patterns from your own records. Not causal, not a score. ---------- */
function dnaView() {
  return live(() => api.get('/api/performance/dna'), (d) => {
    if (d.empty) return emptyState('chart', 'No patterns yet', 'Study DNA describes when and how you study, from focus sessions, reviews and tasks over the last ' + d.window_days + ' days. Once you have some, they appear here.', h('a', { class: 'btn', href: '#/focus' }, 'Start a focus session'));
    const f = d.focus, a = d.activity, R = d.rules;
    const hr = (n) => (n === 0 ? '12am' : n < 12 ? n + 'am' : n === 12 ? '12pm' : n - 12 + 'pm');
    const rowBar = (label, value, max, text) => h('div', { class: 'dnarow' }, h('span', null, label),
      h('div', { class: 'bar', 'aria-hidden': 'true' }, h('i', { style: { width: (max ? (value / max) * 100 : 0) + '%' } })), h('span', { class: 'small' }, text));
    const listOf = (xs) => (xs.length <= 1 ? xs.join('') : xs.slice(0, -1).join(', ') + ' and ' + xs[xs.length - 1]);
    const notEnough = (what, have, need) => h('p', { class: 'muted small', style: { margin: 0 } }, 'Not enough ' + what + ' to describe a pattern yet (' + have + ' of ' + need + '). The raw numbers are still shown.');

    const tiles = h('div', { class: 'tiles' },
      tile('Focus time', fmtMin(f.total_minutes) === '-' ? '0m' : fmtMin(f.total_minutes), 'last ' + d.window_days + ' days'),
      tile('Sessions finished', String(f.sessions_completed), f.completion_rate === null ? '' : f.completion_rate + '% of those you closed'),
      tile('Typical session', f.median_minutes === null ? '-' : f.median_minutes + ' min', 'median length'),
      tile('Active days', String(a.active_days), 'days with any study activity'));

    // when: 24-hour bars (SVG, labelled) + weekday rows
    const W = 720, Hh = 150, pad = { l: 6, r: 6, t: 16, b: 26 }, iw = W - pad.l - pad.r, ih = Hh - pad.t - pad.b, mx = Math.max(1, ...f.by_hour), bw = iw / 24;
    const ns = 'http://www.w3.org/2000/svg', el = (tag, at, txt) => { const e = document.createElementNS(ns, tag); for (const [k, v] of Object.entries(at)) e.setAttribute(k, v); if (txt !== undefined) e.textContent = txt; return e; };
    const busiest = f.by_hour.map((m, i) => [m, i]).filter(([m]) => m > 0).sort((x, y) => y[0] - x[0]).slice(0, 3).map(([m, i]) => hr(i) + ' (' + m + ' min)');
    const svg = el('svg', { viewBox: '0 0 ' + W + ' ' + Hh, class: 'linechart', role: 'img', 'aria-label': 'Focus minutes by hour of day. ' + (busiest.length ? 'Most minutes: ' + busiest.join(', ') + '.' : 'No completed sessions.') });
    svg.append(el('line', { x1: pad.l, x2: W - pad.r, y1: pad.t + ih, y2: pad.t + ih, stroke: 'var(--line)' }));
    f.by_hour.forEach((m, i) => { const hh = (m / mx) * ih; if (m) svg.append(el('rect', { x: pad.l + i * bw + bw * 0.15, y: pad.t + ih - hh, width: bw * 0.7, height: hh, rx: 2, fill: 'var(--accent)' })); if (i % 3 === 0) svg.append(el('text', { x: pad.l + i * bw + bw / 2, y: Hh - 8, 'text-anchor': 'middle', 'font-size': 10, fill: 'var(--muted)' }, hr(i))); });
    const dowMax = Math.max(1, ...f.by_weekday.map((x) => x.minutes));
    const when = section('When you focus', h('div', { class: 'stack', style: { gap: '12px' } },
      f.enough && f.most_focused_days && f.most_focused_hours ? h('p', { style: { margin: 0 } }, 'Most of your focus time has been on ', h('b', null, listOf(f.most_focused_days.map((x) => x + 's'))), f.most_focused_days.length > 1 ? ' (tied)' : '', ', and the ' + (f.most_focused_hours.length > 1 ? 'hours' : 'hour') + ' with the most minutes ' + (f.most_focused_hours.length > 1 ? 'are ' : 'is '), h('b', null, listOf(f.most_focused_hours.map((x) => hr(x) + ' to ' + hr((x + 1) % 24)))), f.most_focused_hours.length > 1 ? ' (tied)' : '', '.') : notEnough('finished focus sessions', f.sessions_completed, R.min_sessions),
      svg, h('div', { class: 'stack', style: { gap: '6px' } }, f.by_weekday.map((x) => rowBar(x.day, x.minutes, dowMax, x.minutes + ' min')))));

    const mixMax = Math.max(1, ...a.mix.map((x) => x.count));
    const what = section('What you do', h('div', { class: 'stack', style: { gap: '8px' } },
      a.enough ? null : notEnough('study activity', a.events, R.min_events),
      a.mix.length ? a.mix.map((x) => rowBar(x.label, x.count, mixMax, x.count + ' (' + x.share + '%)')) : h('p', { class: 'muted' }, 'No recorded study actions in this window.'),
      h('p', { class: 'muted small', style: { margin: 0 } }, 'Counted once per real action, the same way progression counts them (a card reviewed twice in a day counts once).')));

    const subMax = Math.max(1, ...d.subjects.map((x) => x.minutes));
    const where = section('Where your focus time goes', d.subjects.length ? h('div', { class: 'stack', style: { gap: '8px' } }, d.subjects.map((x) => rowBar(x.subject, x.minutes, subMax, x.minutes + ' min, ' + x.sessions + ' session' + (x.sessions === 1 ? '' : 's'))))
      : h('p', { class: 'muted' }, 'No finished focus sessions yet.'));

    const recall = section('Flashcard recall by time of day', h('div', { class: 'stack', style: { gap: '8px' } },
      h('p', { class: 'muted small', style: { margin: 0 } }, 'How often you recalled a card (Good or Easy count fully, Hard counts half), grouped by when you reviewed it. A time of day needs ' + R.min_recalls_per_part + '+ reviews before a percentage is shown.'),
      d.recall.map((x) => rowBar(x.label, x.accuracy || 0, 100, x.accuracy === null ? (x.reviews ? x.reviews + ' reviews, too few' : 'no reviews') : x.accuracy + '% of ' + x.reviews)),
      h('div', null, provenance('calculated'))));

    return h('div', { class: 'stack', style: { gap: '18px' } },
      h('div', { class: 'banner' }, icon('alert', 20), h('div', null, h('b', null, 'Descriptive only. '), d.caveat)),
      tiles, h('div', { class: 'split' }, h('div', { class: 'stack', style: { gap: '18px' } }, when, where), h('div', { class: 'stack', style: { gap: '18px' } }, what, recall)));
  });
}

function revisionPanel(topics, exam, subject) {
  const coaching = {
    recall: 'Retrieve the fact from a clue', concept: 'Explain the idea in your own words',
    calculation: 'Estimate, then check the units', application: 'Compare two possible methods',
    misread: 'Restate the question and its constraints', terminology: 'Contrast the two terms',
    formula: 'Rebuild the formula from memory', structure: 'Link each claim to evidence',
    careless: 'Choose a check for the step you missed'
  };
  const actionable = topics.filter(r => r.link).length;
  const measured = topics.filter(r => r.mastery !== null).length;
  const rows = h('div', { class: 'revision-list' });
  const filter = h('select', { 'aria-label': 'Show revision topics', onchange: draw },
    h('option', { value: 'all' }, 'All topics'),
    h('option', { value: 'action' }, 'Suggested practice'),
    h('option', { value: 'recall' }, 'Recall checks'),
    h('option', { value: 'unknown' }, 'Needs evidence'));
  function draw() {
    const shown = topics.filter(r => filter.value === 'all' || (filter.value === 'action' ? r.link : filter.value === 'recall' ? r.lapses || r.inactiveDays : r.mastery === null));
    rows.replaceChildren(...shown.map(r => {
      const facts = [r.n + (r.n === 1 ? ' scored answer' : ' scored answers')];
      if (r.open) facts.push(r.open + (r.open === 1 ? ' open mistake' : ' open mistakes'));
      if (r.revisit && !r.due) facts.push('Revisit ' + niceDay(r.revisit));
      if (r.lastMiss) facts.push('Last miss on ' + niceDay(r.lastMiss));
      else if (r.inactiveDays) facts.push('Check whether you can still recall this strong topic');
      if (r.paired) facts.push('Self-rated independent follow-ups ' + r.independent + '/' + r.paired);
      return h('div', { class: 'revision-row' },
        h('div', { class: 'stack' }, h('b', null, r.topic),
          h('p', { class: 'small muted' }, facts.join(' · ')),
          r.reasons.length ? h('p', { class: 'small' }, r.reasons.join(' · ')) : null,
          coaching[r.cause] ? h('p', { class: 'small muted' },
            r.causeCount ? r.causeCount + ' open questions share the same mistake type. ' : '', coaching[r.cause]) : null),
        h('div', { class: 'row wrap' }, badge(r.mastery === null ? 'Needs evidence' : Math.round(r.mastery * 100) + '% mastery',
          r.mastery === null ? '' : r.mastery < 0.5 ? 'warn' : 'info'),
        r.link ? h('a', { class: 'btn sm soft', href: r.link, 'aria-label': r.cta + ' · ' + r.topic }, r.cta) : null));
    }));
    if (!shown.length) rows.append(h('p', { class: 'small muted' }, 'No topics in this group yet.'));
  }
  draw();
  return section('Revision priorities', h('div', { class: 'stack revision-panel' },
    h('div', { class: 'row wrap between' },
      h('b', null, exam ? exam.title + ' · ' + niceDay(exam.date) : 'No upcoming exam'),
      h('a', { class: 'btn sm ghost', href: '#/academics/' + subject + '/countdown' }, 'Exam planner')),
    h('p', null, measured + ' of ' + topics.length + ' topics measured · ' + actionable + ' suggested for practice'),
    h('p', { class: 'muted small' }, 'Due reviews, repeated errors and weaker scores move topics up. Self-ratings stay separate from mastery.'),
    filter, rows));
}
