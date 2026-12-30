import {homeLaunch} from './hub.js';
import { workspace } from '../workspace.js';
import { homeReport, weeklyLoader } from './home-report.js';
import { practiceLauncher } from './practice-launcher.js';
import { examSprint } from './sprint.js';
import { demo } from './demo.js';
import { h, icon, api, S, live, pageHead, section, tile, badge, niceDay, fmtMin, todayStr, emptyState, toast } from '../kit.js';
import { ring, bar } from '../charts.js';
import { G } from '../game.js';
import { studyScene } from '../scene.js';
import { companionEnabled } from '../companion.js';
import { studyWidgets, WIDGETS, orderOf, hiddenOf, layoutModal } from '../widgets.js';

const greet = () => { const x = new Date().getHours(); return x < 5 ? 'Still up' : x < 12 ? 'Good morning' : x < 18 ? 'Good afternoon' : 'Good evening'; };
const DOW = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];

function weekChart(study) {
  const { week, weekMinutes, weeklyGoalMin } = study;
  const detail = h('p', { class: 'small week-detail', role: 'status' }, 'Select a day to see its study time.');
  const max = Math.max(60, ...week.map((day) => day.minutes));
  const today = todayStr();
  const days = week.map(({ day, minutes, future }) => {
    const date = new Date(day + 'T12:00:00');
    const label = date.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'short' });
    const text = label + ' · ' + (future ? 'Upcoming' : minutes + (minutes === 1 ? ' minute' : ' minutes'));
    const button = h('button', {
      type: 'button', title: text, 'aria-label': text, 'aria-pressed': 'false',
      'aria-current': day === today ? 'date' : 'false',
      onclick: () => {
        days.forEach((el) => el.setAttribute('aria-pressed', String(el === button)));
        detail.textContent = text;
      }
    }, h('i', { class: minutes ? 'on' : '', style: { height: Math.max(5, (minutes / max) * 100) + '%' } }),
    h('span', null, DOW[date.getDay()]));
    return button;
  });
  return section('Study time this week', h('div', null,
    h('div', { class: 'weekbars home-week', role: 'group', 'aria-label': 'Study time by day' }, days), detail,
    h('p', { class: 'muted small' }, weeklyGoalMin
      ? weekMinutes >= weeklyGoalMin ? 'Weekly goal reached!' : fmtMin(weeklyGoalMin - weekMinutes) + ' to reach your weekly goal.'
      : weekMinutes ? fmtMin(weekMinutes) + ' of recorded focus and study time.' : 'No study time recorded yet. A focus session or timed block will show here.')));
}

function questRow(q) {
  const pct = Math.min(100, Math.round((q.progress / q.goal) * 100));
  return h('div', { class: 'quest' + (q.state === 'done' ? ' done' : '') },
    h('div', { class: 'row between' }, h('span', { class: 'qt' }, q.title), badge('+' + q.xp + ' XP', q.state === 'done' ? 'good' : 'info')),
    h('div', { class: 'bar' }, h('i', { style: { width: pct + '%' } })),
    h('span', { class: 'muted small' }, q.state === 'done' ? 'Completed' : q.progress + ' of ' + q.goal + (q.period === 'custom' ? ' - by ' + niceDay(q.end_day) : q.period === 'week' ? ' this week' : ' today')));
}
function agendaItem(it) {
  const link = it.type === 'event' ? '#/planner' : '#/planner';
  return h('a', { class: 'li', href: link, style: { textDecoration: 'none', color: 'inherit' } },
    h('i', { class: 'dotc', style: { background: it.color || 'var(--accent)' } }),
    h('div', { class: 'grow' }, h('b', null, it.title), h('span', { class: 'muted small' }, [it.subject, it.start, it.kind !== 'task' && it.kind !== 'event' ? it.kind : null].filter(Boolean).join(' - '))),
    it.day && it.day !== todayStr() ? badge(niceDay(it.day), it.status === 'overdue' ? 'bad' : '') : null);
}

export function homeView() {
  return live(() => api.get('/api/home'), (d) => {
    const g = d.game, s = d.study, ob = d.onboarding;
    const first = d.counts.subjects === 0;
    const now = new Date();
    const day = now.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' });
    const shortDay = now.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' });
    const hero = h('div', { class: companionEnabled() ? 'hero2 has-scene' : 'hero2' }, h('div', { class: 'hero-text' },
      h('div', { class: 'h5-release' },
        h('time', { class: 'home-date', datetime: todayStr() }, icon('cal', 16),
          h('span', { class:'h5-long-date' }, day), h('span', { class:'h5-short-date' }, shortDay)),
        h('a', { href: '#/whats-new' }, 'Lumen 7.0.1 · What’s new ', icon('spark', 14))),
      h('h1', null, greet() + ', ', h('em', null, (d.user.name || '').split(' ')[0] + '.')),
      h('p', { class: 'muted' }, first ? 'Try a sample lesson below or add your first subject to start your own plan.' : s.dueCards
        ? s.dueCards + (s.dueCards === 1 ? ' card is' : ' cards are') + ' ready to review' + (s.openMistakes ? ' and ' + s.openMistakes + ' mistake' + (s.openMistakes === 1 ? '' : 's') + ' to revisit.' : '.')
        : s.weekMinutes ? 'You’ve logged ' + fmtMin(s.weekMinutes) + ' of study this week.' : 'Start with a short session or choose a subject to practise.'),
      d.next ? h('div', { class: 'nextact' }, h('div', { class: 'ico' }, icon('spark', 22)), h('div', { class: 'grow' }, h('b', null, 'Suggested next step'), h('p', { class: 'muted' }, d.next.text)), h('a', { class: 'btn', href: d.next.link }, d.next.cta || 'Go')) : null),
      companionEnabled() ? studyScene({ study: s, recap: g.visible ? d.recap : null, name: (d.user.name || '').split(' ')[0] }) : null);

    const tiles = h('div', { class: 'tiles' },
      g.visible ? tile('Streak', g.streak.current + (g.streak.current === 1 ? ' day' : ' days'), g.streak.best > g.streak.current ? 'Best ' + g.streak.best : g.streak.activeToday ? 'Counted today' : 'Study today to keep it', g.streak.current ? 'good' : '') : null,
      g.visible ? tile('Level ' + g.level.n, g.xp + ' XP', g.level.name + (g.level.next ? ' - ' + (g.level.next.min - g.xp) + ' to next' : ''), '') : null,
      tile('This week', fmtMin(s.weekMinutes) === '-' ? '0m' : fmtMin(s.weekMinutes), s.weeklyGoalMin ? 'Goal ' + fmtMin(s.weeklyGoalMin) : h('a', { href: '#/settings' }, 'Set a goal')),
      tile('Cards due', String(s.dueCards), s.newCards ? s.newCards + ' new' : 'in Study Studio', s.dueCards ? 'warn' : ''),
      tile('Open mistakes', String(s.openMistakes), 'to revisit', s.openMistakes ? 'warn' : ''));

    const steps = !ob.complete ? section('Get started', h('div', { class: 'stepper' }, ob.steps.map((st) => h('a', { class: 'step' + (st.done ? ' done' : ''), href: st.link }, h('span', { class: 'tick' }, st.done ? icon('check', 14) : null), h('span', { class: 'grow' }, st.label)))), null) : null;

    const today = [...d.agenda.overdue.map((i) => ({ ...i, status: 'overdue', day: i.due_date, type: 'task' })), ...d.agenda.tasks.map((i) => ({ ...i, type: 'task', day: i.due_date })), ...d.agenda.events.map((i) => ({ ...i, type: 'event', day: todayStr(), start: i.start })), ];
    const agenda = section('Today', today.length ? h('div', { class: 'list' }, today.map(agendaItem)) : h('div', null, h('p', { class: 'muted' }, 'Nothing is scheduled for today.'), d.counts.tasks === 0 ? h('a', { class: 'btn soft sm', href: '#/planner', style: { marginTop: '10px' } }, icon('plus', 15), 'Plan something') : null),
      h('a', { href: '#/planner', class: 'small' }, 'Open planner'));
    const coming = (d.agenda.upcoming.length || d.agenda.upcomingEvents.length || d.agenda.exams.length) ? section('Coming up', h('div', { class: 'list' },
      d.agenda.exams.map((e) => h('div', { class: 'li' }, h('i', { class: 'dotc', style: { background: 'var(--bad)' } }), h('div', { class: 'grow' }, h('b', null, e.title || e.name || 'Exam'), h('span', { class: 'muted small' }, e.subject || '')), badge(niceDay(e.day || e.due_date || e.exam_date || e.date), 'bad'))),
      d.agenda.upcoming.slice(0, 5).map((t) => h('div', { class: 'li' }, h('i', { class: 'dotc', style: { background: 'var(--warn)' } }), h('div', { class: 'grow' }, h('b', null, t.title), h('span', { class: 'muted small' }, t.subject || t.kind)), badge(niceDay(t.due_date)))),
      d.agenda.upcomingEvents.slice(0, 4).map((t) => h('div', { class: 'li' }, h('i', { class: 'dotc', style: { background: 'var(--accent)' } }), h('div', { class: 'grow' }, h('b', null, t.title), h('span', { class: 'muted small' }, [t.start, t.end].filter(Boolean).join(' - '))), badge(niceDay(t.day)))))) : null;

    const recap = d.recap;
    const wrapped = recap && (recap.reviews || recap.recovered || recap.papers || s.weekMinutes) ?
      h('details', { class: 'card learning-recap' },
        h('summary', null, '✦ Your week in Lumen'),
        h('div', { class: 'tiles' }, tile('Cards practised', String(recap.cards), recap.reviews + ' total reviews'),
          tile('Mistakes resolved', String(recap.recovered), 'currently resolved'),
          tile('Papers marked', String(recap.papers), 'completed attempts'),
          tile('Study time', fmtMin(s.weekMinutes), 'recorded this week')),
        recap.blindSpots ? h('p', null, recap.blindSpots + ' reviews felt certain but were rated Hard or Again. Try explaining those answers before revealing them.') : null) : null;
    const week = weekChart(s);

    const subs = d.subjects.length ? h('div', { class: 'grid', style: { gridTemplateColumns: 'repeat(auto-fill,minmax(240px,1fr))' } }, d.subjects.map((x) => h('a', { class: 'subcard', href: '#/academics/' + x.id, style: { '--c': x.color || 'var(--accent)' } },
      h('h3', null, x.name),
      x.completion === null ? h('p', { class: 'muted small' }, 'No topics yet - add some to track completion.') : h('div', null, bar(x.completion / 100, x.color || 'var(--accent)'), h('span', { class: 'muted small' }, x.completion + '% of topics done (' + x.topics + ' topics)')),
      h('div', { class: 'minirow' }, x.due ? badge(x.due + ' cards due', 'warn') : null, x.openMistakes ? badge(x.openMistakes + ' mistakes', 'bad') : null, x.exam_date ? badge('Exam ' + niceDay(x.exam_date), 'info') : null, x.current !== null && x.target !== null ? badge(x.current + ' -> ' + x.target) : null)))) : emptyState('book', 'No subjects yet', 'Add your first subject to start organising notes, cards, tasks and practice.', h('a', { class: 'btn', href: '#/academics' }, 'Add a subject'));

    const quests = g.visible ? section('Quests', h('div', { class: 'stack', style: { gap: '10px' } }, g.quests.length ? g.quests.map(questRow) : h('p', { class: 'muted' }, 'No active quests. Pick one you actually want - they are optional and never affect grades.')), h('a', { href: '#/quests', class: 'small' }, g.quests.length ? 'All quests and badges' : 'Choose a quest')) : null;
    const shortcuts = h('div', { class: 'row wrap' }, d.shortcuts.map((x) => h('a', { class: 'chip', href: x.link }, x.label + (x.hint ? ' - ' + x.hint : ''))));
    const goals = d.goals.length ? section('Goals', h('div', { class: 'stack' }, d.goals.map((x) => h('div', { class: 'li' }, h('div', { class: 'grow' }, h('b', null, x.title || x.name || 'Goal'), h('span', { class: 'muted small' }, (x.current_value ?? '-') + ' to ' + x.target_value + (x.unit ? ' ' + x.unit : ''))), x.target_date ? badge(niceDay(x.target_date)) : null))), h('a', { href: '#/goals', class: 'small' }, 'Manage goals')) : null;
    const recent = d.recent.length ? section('Recently', h('div', { class: 'list' }, d.recent.slice(0, 6).map((r) => h('a', { class: 'li', href: r.link || '#/', style: { textDecoration: 'none', color: 'inherit' } }, h('div', { class: 'grow' }, h('b', null, r.title), h('span', { class: 'muted small' }, r.type))))), null) : null;

    // FR-HOME-06: the learner's own arrangement. Widgets with nothing to show (null) stay out regardless of layout.
    const loadWeek = weeklyLoader();
    const nodes = { ...studyWidgets(S.subjects, loadWeek), agenda, coming, subjects: h('div', null, h('h3', { style: { margin: '6px 0 12px' } }, 'Subjects'), subs), recent, quests, week, goals, shortcuts: section('Shortcuts', shortcuts) };
    const hidden = hiddenOf(d.widgets), order = orderOf(d.widgets);
    const column = (c) => h('div', { class: 'stack', style: { gap: '20px' } }, order.filter((id) => WIDGETS.find((w) => w.id === id).col === c && !hidden.has(id)).map((id) => nodes[id]));
    const custom = h('div', { class: 'home-custom row wrap' }, h('h2', { class: 'grow' }, 'Your overview'),
      hidden.size ? h('span', { class: 'muted small', style: { marginRight: '10px' } }, hidden.size + ' section' + (hidden.size === 1 ? '' : 's') + ' hidden') : null,
      h('button', { type: 'button', class: 'btn ghost sm', onclick: () => layoutModal(d.widgets) }, icon('gear', 15), 'Customise Home'));
    const sessionSlot = first ? null : h('div', { class: 'session-slot' });
    if (sessionSlot) import('./session.js').then((m) => m.sessionCard()).then((c) => { if (c) sessionSlot.replaceChildren(c); else sessionSlot.remove(); });
    return h('div', { class: 'view stack lumen-home', style: { gap: '20px' } }, hero, homeLaunch(), workspace(), homeReport(S.subjects, hidden, loadWeek), custom, tiles, practiceLauncher(S.subjects),
      (d.practiceDue || []).map(row => h('a', { class: 'card row between wrap pair-reminder', href: '#/studio/practice?subject=' + row.subject_id },
        h('b', null, row.name + ' · ' + row.count + (row.count === 1 ? ' follow-up ready' : ' follow-ups ready')),
        h('span', null, 'Continue paired practice →'))),
      examSprint(d.agenda.exams), sessionSlot, first ? demo(false) : null, wrapped, steps,
      h('div', { class: 'split' }, column(0), column(1)));
  });
}
