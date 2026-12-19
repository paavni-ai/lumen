import { h, icon, emptyState, fmtDate, append, clear } from '../ui.js';
import { api } from '../api.js';
import { S, dotFor } from '../state.js';
import { ring, bar, lineChart, pct, statusPill, skillStrip, colorFor, STATUS } from '../charts.js';

const TREND = { improving: ['good', 'Improving'], declining: ['bad', 'Slipping'], steady: ['', 'Steady'] };

export async function insightsView(subjectId) {
  const root = h('div', { class: 'view stack', style: { gap: '20px' } });
  if (!S.subjects.length) return append(root, h('h1', null, 'Insights'), h('div', { class: 'card' }, emptyState('chart', 'No subjects yet', 'Add a subject and practise a little - insights are computed from your real answers.', h('a', { class: 'btn', href: '#/subjects' }, 'Add a subject'))));
  const id = subjectId || S.subjects[0].id;
  const body = h('div', { class: 'stack', style: { gap: '22px' } });
  append(root, h('div', null, h('h1', null, 'Your learning insights'), h('p', { class: 'muted' }, 'Every number below is calculated from answers you have actually given. Hover or tap the skill bars for details.')),
    h('div', { class: 'chips' }, S.subjects.map((s) => h('a', { class: 'chip' + (s.id === id ? ' on' : ''), href: '#/insights/' + s.id }, s.name))), body);
  const r = await api.get('/api/subjects/' + id + '/twin');
  const { twin, retention, readiness } = r;
  // --- readiness ---
  append(body, h('div', { class: 'card readiness' },
    h('div', { class: 'row', style: { gap: '22px', alignItems: 'flex-start' } },
      ring(readiness.score, { size: 132, label: 'Exam readiness', sub: readiness.enough ? 'readiness' : 'not enough data' }),
      h('div', { class: 'grow stack', style: { gap: '10px' } }, h('h2', null, 'Exam readiness'), h('p', { class: 'muted' }, readiness.note),
        readiness.enough && readiness.weakest ? h('p', null, h('b', null, 'Biggest lever: '), readiness.components.find((c) => c.key === readiness.weakest).improve) : null)),
    h('div', { class: 'comp-grid' }, readiness.components.map((c) => h('div', { class: 'comp' }, h('div', { class: 'row between' }, h('b', null, c.label), h('span', { class: 'small muted' }, c.value === null ? 'not measured' : pct(c.value) + ' x ' + Math.round(c.weight * 100) + '% weight')), bar(c.value, colorFor(c.value)), h('p', { class: 'small muted' }, c.detail))))));
  // --- topic twin ---
  const withData = twin.topics.filter((t) => t.n);
  const illusions = twin.topics.filter((t) => t.illusion), foundation = twin.topics.filter((t) => t.foundation_gap && t.foundation_gap.length);
  append(body, h('div', { class: 'stack' }, h('div', { class: 'row between wrap' }, h('h2', null, 'Topic mastery'), h('span', { class: 'small muted' }, twin.assessed + ' of ' + twin.total_topics + ' topics assessed - ' + twin.evidence_count + ' scored answers')),
    twin.topics.length ? h('div', { class: 'card tbl-wrap' }, h('table', { class: 'tbl' }, h('thead', null, h('tr', null, ['Topic', 'Understanding', 'Mastery', 'Skills R / Rc / A / E', 'Evidence', 'Trend'].map((x) => h('th', null, x)))),
        h('tbody', null, twin.topics.slice().sort((a, b) => (a.mastery ?? 2) - (b.mastery ?? 2)).map((t) => h('tr', null, h('td', null, h('b', null, t.topic)), h('td', null, statusPill(t.status)),
          h('td', null, t.mastery === null ? h('span', { class: 'muted' }, '-') : h('div', { class: 'row', style: { gap: '8px' } }, h('div', { style: { width: '64px' } }, bar(t.mastery)), pct(t.mastery))),
          h('td', null, skillStrip(t.skills)), h('td', { class: 'muted' }, t.n + (t.n === 1 ? ' item' : ' items')), h('td', null, t.trend ? h('span', { class: 'pill ' + TREND[t.trend][0] }, TREND[t.trend][1]) : h('span', { class: 'muted small' }, '-'))))))
      , h('p', { class: 'small muted', style: { marginTop: '10px' } }, twin.method))
      : h('div', { class: 'card' }, emptyState('chart', 'Nothing to measure yet', 'Review flashcards, take a quiz or the diagnostic and your topics will appear here with real scores.', h('a', { class: 'btn', href: '#/subject/' + id + '/diagnostic' }, 'Take the diagnostic')))));
  if (illusions.length) append(body, h('div', { class: 'stack' }, h('h2', null, 'Where recognition may be hiding gaps'), h('p', { class: 'muted' }, 'You do well when you can see the answer, but less well when you must produce or apply it. That pattern often means material feels familiar without being understood.'),
    h('div', { class: 'grid g2' }, illusions.map((t) => h('div', { class: 'card stack', style: { gap: '8px' } }, h('b', null, t.topic), h('div', { class: 'row', style: { gap: '14px' } }, h('div', { style: { flex: 1 } }, h('p', { class: 'small muted' }, 'Recognising: ' + pct(t.illusion.recognition)), bar(t.illusion.recognition)), h('div', { style: { flex: 1 } }, h('p', { class: 'small muted' }, 'Applying/recalling: ' + pct(t.illusion.applied)), bar(t.illusion.applied))),
      h('a', { class: 'btn soft sm', href: '#/subject/' + id + '/practice' }, 'Practise applying it'))))));
  if (foundation.length) append(body, h('div', { class: 'stack' }, h('h2', null, 'Possible foundation gaps'), h('p', { class: 'muted' }, 'These topics are weak, and so are topics they depend on (from your concept map). Fixing the foundation first usually works better.'),
    foundation.map((t) => h('div', { class: 'card' }, h('b', null, t.topic), h('span', { class: 'muted' }, ' depends on weak: '), t.foundation_gap.join(', ')))));
  // --- retention ---
  append(body, h('div', { class: 'stack' }, h('div', { class: 'row between wrap' }, h('h2', null, 'Forgetting forecast'), h('span', { class: 'pill info' }, 'An estimate, not a measurement')),
    retention.length ? h('div', { class: 'card' }, retention.map((x) => h('div', { class: 'retrow' }, h('div', { class: 'grow' }, h('b', null, x.topic), h('p', { class: 'small muted' }, 'Based on ' + (x.basis === 'practice' ? 'your quiz history' : x.basis.includes('flashcards') ? x.items + ' reviewed card' + (x.items === 1 ? '' : 's') : x.basis) + (x.cards_due ? ' - ' + x.cards_due + ' due now' : ''))),
      h('div', { style: { width: '140px' } }, bar(x.retention)), h('b', { style: { width: '44px', textAlign: 'right' } }, pct(x.retention))), ), h('p', { class: 'small muted', style: { marginTop: '8px' } }, 'Estimated chance you could still recall it, from the time since you last got it right and how well-spaced your reviews were. Reviewing due cards raises it.'))
      : h('div', { class: 'card' }, h('p', { class: 'muted' }, 'No retention history yet. It builds as you review flashcards or answer questions on different days.'))));
  // --- time machine ---
  const tm = h('div', { class: 'stack', style: { gap: '14px' } });
  append(body, h('div', { class: 'stack' }, h('div', { class: 'row between wrap' }, h('h2', null, 'Academic time machine'), h('span', { class: 'small muted' }, 'Rebuilt from your recorded answers - nothing is estimated back in time')), tm));
  async function paintTM(from, to) {
    clear(tm);
    const q = from && to ? '?from=' + from + '&to=' + to : '';
    const d = await api.get('/api/subjects/' + id + '/history' + q);
    const from_ = h('input', { type: 'date', value: d.from, 'aria-label': 'From date' }), to_ = h('input', { type: 'date', value: d.to, 'aria-label': 'To date' });
    append(tm, h('div', { class: 'row wrap' }, h('span', { class: 'muted' }, 'Compare'), from_, h('span', { class: 'muted' }, 'with'), to_, h('button', { class: 'btn soft sm', onclick: () => paintTM(from_.value, to_.value) }, 'Compare')),
      d.earliest ? null : h('div', { class: 'card' }, h('p', { class: 'muted' }, 'No answers recorded yet, so there is no history to compare. Practise for a few days and come back.')),
      d.earliest ? h('div', { class: 'grid g3' }, h('div', { class: 'card' }, h('p', { class: 'small muted' }, 'Overall mastery'), h('div', { class: 'stat' }, pct(d.overall_before) + ' to ' + pct(d.overall_after))),
        h('div', { class: 'card' }, h('p', { class: 'small muted' }, 'Mistakes'), h('div', { class: 'stat' }, d.mistakes.resolved_in_period + ' resolved'), h('p', { class: 'small muted' }, d.mistakes.new_in_period + ' new, ' + d.mistakes.open_now + ' still open')),
        h('div', { class: 'card' }, h('p', { class: 'small muted' }, 'Study time in this period'), h('div', { class: 'stat' }, d.minutes + ' min'), h('p', { class: 'small muted' }, 'from logged sessions'))) : null,
      d.weeks.length ? h('div', { class: 'card' }, h('h3', null, 'Overall mastery by week'), lineChart(d.weeks.map((w) => ({ label: w.day.slice(5), y: w.overall })))) : null,
      d.rows.some((x) => x.before !== null || x.after !== null) ? h('div', { class: 'card tbl-wrap' }, h('table', { class: 'tbl' }, h('thead', null, h('tr', null, ['Topic', 'Then', 'Now', 'Change'].map((x) => h('th', null, x)))), h('tbody', null, d.rows.filter((x) => x.before !== null || x.after !== null).sort((a, b) => (a.delta ?? 0) - (b.delta ?? 0)).map((x) => h('tr', null, h('td', null, x.topic), h('td', null, pct(x.before)), h('td', null, pct(x.after)),
        h('td', null, x.delta === null ? h('span', { class: 'muted small' }, x.before === null ? 'newly measured' : 'no longer measurable') : h('span', { class: 'pill ' + (x.delta > 0.05 ? 'good' : x.delta < -0.05 ? 'bad' : '') }, (x.delta > 0 ? '+' : '') + Math.round(x.delta * 100) + ' pts'))))))) : null);
  }
  await paintTM();
  return root;
}
