// Today's session: a short, ordered plan built from what is actually due. Steps tick off only from real activity.
import { h, icon, api, live, pageHead, section, badge, emptyState, toast, act } from '../kit.js';
import { recallPrompt } from './practice.js';
import { coachPanel, coachLine, startReview } from './study-coach.js';
import { confetti } from '../fx.js';

const enc = encodeURIComponent;
const pairLink = s => '#/studio/practice?subject=' + s.subject_id + '&pack=' + enc(s.pack) + '&topic=' + enc(s.topic) + '&session=1';
const TYPE = { adaptive: ['Spaced review', 'target'], mock: ['Mock retry', 'target'], pair: ['Follow-up', 'target'], cards: ['Flashcards', 'cards'], mistake: ['Mistake', 'alert'], task: ['Task', 'check'], topic: ['Weak topic', 'target'] };

function timePicker(after, rebuilding = false) {
  const input = h('input', { type: 'number', min: 1, max: 180, required: true, value: 15,
    'aria-label': 'Minutes available', style: { maxWidth: '90px' } });
  const form = h('form', { class: 'stack', onsubmit: async e => {
    e.preventDefault();
    if (form.getAttribute('aria-busy') === 'true') return;
    const minutes = Number(e.submitter?.value || input.value);
    form.setAttribute('aria-busy', 'true');
    await act(e.submitter, async () => {
      await api.post('/api/session/today', { minutes });
      if (form.isConnected) after();
    });
    form.removeAttribute('aria-busy');
  } }, h('b', null, 'How much time do you have?'),
  h('div', { class: 'row wrap' }, [5, 15, 30, 60].map(n =>
    h('button', { type: 'submit', class: 'btn soft', value: String(n), formnovalidate: '' }, n + ' min'))),
  h('div', { class: 'row wrap' }, input, 'minutes', h('button', { type: 'submit', class: 'btn' }, 'Build custom plan')),
  h('p', { class: 'small muted' }, (rebuilding ? 'This replaces today’s plan. Your study records stay saved. ' : '') +
    'Times are estimates. Your plan prioritises overdue work, upcoming exams, difficult topics and scheduled reviews.'));
  return form;
}

export function sessionView() {
  return live(() => api.get('/api/session/today?coach=1'), (p, reload) => {
    const build = async (e) => { await act(e && e.currentTarget, async () => { await api.post('/api/session/today', p.steps[0]?.budget ? { minutes: p.steps[0].budget } : undefined); reload(); }, p.built ? 'Rebuilt from what is due now.' : 'Your session is ready.'); };
    const head = pageHead({ dept: 'home', title: "Today's session", sub: 'Pick a time budget or build a full plan. Steps tick off as you practise.',
      actions: p.built ? [h('button', { class: 'btn ghost', type: 'button', onclick: build }, icon('refresh', 15), 'Rebuild')] : [] });
    const guidance = coachPanel(p.coach, p);
    if (!p.built) return h('div', { class: 'view stack', style: { gap: '18px' } }, head, guidance,
      h('div', { class: 'card session-start stack', style: { gap: '12px', alignItems: 'flex-start' } }, h('h2', { style: { margin: 0 } }, 'Ready when you are'), timePicker(reload),
        h('p', { class: 'muted', style: { margin: 0 } }, 'Or build the full plan from your due flashcards, open mistakes, today\'s tasks, weak topics and recent partial mock marks.'),
        h('button', { class: 'btn', type: 'button', onclick: build }, icon('play', 15), 'Build my session')));
    const extra = p.extraPractice;
    const followup = extra && h('section', { class: 'card stack session-extra' },
      h('h2', null, extra.count === 1 ? 'One follow-up outside this plan' : extra.count + ' follow-ups outside this plan'),
      h('p', null, 'Your saved plan stays the same. Try a question now or rebuild to include due work.'),
      h('div', { class: 'row wrap' },
        h('a', { class: 'btn soft', href: pairLink(extra.first) }, 'Try follow-up'),
        h('span', { style: { overflowWrap: 'anywhere', minWidth: 0 } }, extra.first.subject + ' · ' + extra.first.topic)));
    if (!p.total) return h('div', { class: 'view stack', style: { gap: '18px' } },
      head, followup, guidance, timePicker(reload, true),
      !extra ? emptyState('check', 'No steps in this plan', 'Rebuild to check for new work or add a task for today.',
        h('a', { class: 'btn', href: '#/play' }, 'Play a game')) : null);

    const pct = Math.round((p.done / p.total) * 100);
    const summary = h('div', { class: 'card session-sum' },
      h('div', { class: 'row between wrap', style: { gap: '10px' } },
        h('b', null, p.complete ? 'Session complete!' : p.done + ' of ' + p.total + ' steps done'),
        h('span', { class: 'muted small' }, p.complete ? 'Nice work.' : 'About ' + p.minutes_left + ' min left' + (p.steps[0]?.budget ? ' · ' + p.steps[0].budget + ' min budget' : ''))),
      h('div', { class: 'bar', role: 'progressbar', 'aria-label': 'Session progress', 'aria-valuemin': '0', 'aria-valuemax': '100', 'aria-valuenow': String(pct), style: { marginTop: '10px' } }, h('i', { style: { width: pct + '%' } })));

    const stepEl = (s, i) => {
      const [label, ic] = TYPE[s.type], isNext = i === p.next;
      const title = s.type === 'cards' ? 'Review ' + s.count + (s.ids ? ' card' : ' due card') + (s.count === 1 ? '' : 's') + ' - ' + s.subject
        : s.type === 'mistake' ? s.title : s.type === 'task' ? s.title : 'Practise ' + s.topic + ' - ' + s.subject;
      const meta = [s.reason, s.exam ? 'Exam ' + s.exam : null, s.pending && !s.done ? s.detail : null, s.type === 'mistake' && s.topic ? s.topic : null, s.type === 'task' ? (s.overdue ? 'overdue' : 'due today') + (s.subject ? ' - ' + s.subject : '') : null, s.type === 'topic' ? s.why : null, '~' + s.minutes + ' min'].filter(Boolean).join(' - ');
      const body = [];
      if (!s.done && s.type === 'mistake') {
        const ans = h('p', { class: 'session-ans hidden' }, h('b', null, 'Answer: '), s.answer || '(no correction saved)');
        body.push(recallPrompt(s.error_type), h('div', { class: 'row wrap', style: { gap: '8px' } },
          h('button', { class: 'btn sm ghost', type: 'button', 'aria-expanded': 'false', onclick: (e) => { ans.classList.toggle('hidden'); e.currentTarget.setAttribute('aria-expanded', String(!ans.classList.contains('hidden'))); } }, 'Show answer'),
          h('button', { class: 'btn sm soft', type: 'button', onclick: async (e) => { await act(e.currentTarget, async () => { await api.post('/api/mistakes/' + s.id + '/review', { result: 'got_it' }); reload(); }, 'Nice. Counted.'); } }, 'I got it'),
          h('button', { class: 'btn sm ghost', type: 'button', onclick: async (e) => { await act(e.currentTarget, async () => { await api.post('/api/mistakes/' + s.id + '/review', { result: 'still_wrong' }); reload(); }, 'Noted. It will come back.'); } }, 'Still wrong')), ans);
      }
      if (!s.done && s.type === 'adaptive') body.push(h('div', null, p.coach?.open ?
        h('a', { class: 'btn sm soft', href: '#/exams/attempt/' + p.coach.open.id }, 'Finish open attempt') : startReview(s)));
      if (!s.done && s.type === 'mock') body.push(h('div', null, h('a', { class: 'btn sm soft',
        href: '#/exams/mock?subject=' + s.subject_id + '&pack=' + enc(s.pack) + '&topic=' + enc(s.topic) + '&count=1&session=1' }, 'Retry one question')));
      if (!s.done && s.type === 'pair') body.push(h('div', null, h('a', { class: 'btn sm soft',
        href: pairLink(s) }, 'Try follow-up')));
      if (!s.done && s.type === 'task') body.push(h('div', null, h('button', { class: 'btn sm soft', type: 'button', onclick: async (e) => { await act(e.currentTarget, async () => { await api.post('/api/tasks/' + s.id + '/status', { status: 'done' }); reload(); }, 'Task done.'); } }, icon('check', 14), 'Mark done')));
      if (!s.done && s.type === 'cards') body.push(h('div', null, h('a', { class: 'btn sm soft', href: '#/studio/cards?subject=' + s.subject_id + (s.ids ? '&session=1' : '') }, 'Review now')));
      if (!s.done && s.type === 'topic') body.push(h('div', null, s.quiz_pool >= 4 ? h('a', { class: 'btn sm soft', href: '#/play/quiz?topic=' + enc(s.topic) + '&subject=' + s.subject_id }, icon('play', 14), 'Quick quiz on this topic')
        : h('a', { class: 'btn sm soft', href: '#/studio/cards?subject=' + s.subject_id }, 'Add or review cards on ' + s.topic)));
      return h('li', { class: 'session-step' + (s.done ? ' done' : '') + (isNext ? ' next' : '') },
        h('span', { class: 'ss-num', 'aria-hidden': 'true' }, s.done ? icon('check', 14) : String(i + 1)),
        h('div', { class: 'stack', style: { gap: '6px', minWidth: 0, flex: 1 } },
          h('div', { class: 'row wrap', style: { gap: '8px', alignItems: 'center' } }, badge(label, s.done ? 'good' : isNext ? 'info' : ''), s.done ? h('span', { class: 'small muted' }, 'Done' + (s.detail ? ' - ' + s.detail : '')) : isNext ? h('span', { class: 'small', style: { fontWeight: 700 } }, 'Up next') : null),
          h('b', { class: 'ss-title' }, title), h('span', { class: 'small muted' }, meta), ...body));
    };
    const list = h('ol', { class: 'session-list', 'aria-label': 'Session steps' }, p.steps.map(stepEl));
    const view = h('div', { class: 'view stack', style: { gap: '18px' } }, head, followup, summary, guidance,
      h('details', { class: 'card' }, h('summary', null, 'Change my time budget'), timePicker(reload, true)), p.complete ? h('div', { class: 'banner session-done' }, icon('spark', 20), h('div', null, h('b', null, 'Session complete. '), 'You finished this round. Rest is part of studying too.')) : null, list);
    if (p.complete && sessionStorage.getItem('lumen.sessionDone') !== p.day) { sessionStorage.setItem('lumen.sessionDone', p.day); setTimeout(() => { confetti(summary, { count: 40 }); window.dispatchEvent(new CustomEvent('lumen:cheer')); }, 150); }
    return view;
  });
}

// Small card for Home: start or continue today's session
export async function sessionCard() {
  let p; try { p = await api.get('/api/session/today?coach=1'); } catch { return null; }
  const pct = p.built && p.total ? Math.round((p.done / p.total) * 100) : 0;
  const link = h('a', { class: 'card session-card', href: '#/session' },
    h('span', { class: 'sc-ico', 'aria-hidden': 'true' }, icon(p.complete ? 'check' : 'play', 20)),
    h('div', { class: 'stack', style: { gap: '4px', flex: 1, minWidth: 0 } },
      h('b', null, !p.built ? "Start today's session" : p.complete ? "Today's session: done!" : "Continue today's session"),
      h('span', { class: 'small muted' }, !p.built ? coachLine(p.coach) || 'Choose a time below, or open the full plan.' : p.total ? p.done + ' of ' + p.total + ' steps - ' + (p.complete ? 'nice work' : 'about ' + p.minutes_left + ' min left') : 'Nothing was due when you built it.'),
      p.extraPractice ? h('span', { class: 'small' }, 'Ready outside your plan · ' + p.extraPractice.count) : null,
      p.built && p.total ? h('div', { class: 'bar', 'aria-hidden': 'true' }, h('i', { style: { width: pct + '%' } })) : null));
  return h('div', { class: 'stack' }, link,
    !p.built ? h('div', { class: 'card' }, timePicker(() => { location.hash = '#/session'; })) :
    p.next >= 0 ? h('p', { class: 'small muted' }, 'Up next — ' + TYPE[p.steps[p.next].type][0] + ' · ' +
      (p.steps[p.next].subject || p.steps[p.next].title) + ' · about ' + p.steps[p.next].minutes + ' min') : null);
}
