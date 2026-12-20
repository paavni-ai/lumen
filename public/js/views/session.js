// Today's session: a short, ordered plan built from what is actually due. Steps tick off only from real activity.
import { h, icon, api, live, pageHead, section, badge, emptyState, toast, act } from '../kit.js';
import { confetti } from '../fx.js';

const enc = encodeURIComponent;
const TYPE = { cards: ['Flashcards', 'cards'], mistake: ['Mistake', 'alert'], task: ['Task', 'check'], topic: ['Weak topic', 'target'] };

export function sessionView() {
  return live(() => api.get('/api/session/today'), (p, reload) => {
    const build = async (e) => { await act(e && e.currentTarget, async () => { await api.post('/api/session/today'); reload(); }, p.built ? 'Rebuilt from what is due now.' : 'Your session is ready.'); };
    const head = pageHead({ dept: 'home', title: "Today's session", sub: 'A short plan from what is actually due: cards, mistakes, tasks, then one weak topic. Steps tick off by themselves when you do them.',
      actions: p.built ? [h('button', { class: 'btn ghost', type: 'button', onclick: build }, icon('refresh', 15), 'Rebuild')] : [] });
    if (!p.built) return h('div', { class: 'view stack', style: { gap: '18px' } }, head,
      h('div', { class: 'card session-start stack', style: { gap: '12px', alignItems: 'flex-start' } }, h('h2', { style: { margin: 0 } }, 'Ready when you are'),
        h('p', { class: 'muted', style: { margin: 0 } }, 'One tap looks at your due flashcards, open mistakes, today\'s tasks and your weakest topic, and puts them in a sensible order.'),
        h('button', { class: 'btn', type: 'button', onclick: build }, icon('play', 15), 'Build my session')));
    if (!p.total) return h('div', { class: 'view stack', style: { gap: '18px' } }, head, emptyState('check', 'Nothing is due right now', 'No due cards, open mistakes, tasks for today or weak topics. Enjoy the breather - or add some cards or tasks and rebuild.', h('a', { class: 'btn', href: '#/play' }, 'Play a game')));

    const pct = Math.round((p.done / p.total) * 100);
    const summary = h('div', { class: 'card session-sum' },
      h('div', { class: 'row between wrap', style: { gap: '10px' } },
        h('b', null, p.complete ? 'All done for today!' : p.done + ' of ' + p.total + ' steps done'),
        h('span', { class: 'muted small' }, p.complete ? 'Nice work.' : 'About ' + p.minutes_left + ' min left')),
      h('div', { class: 'bar', role: 'progressbar', 'aria-label': 'Session progress', 'aria-valuemin': '0', 'aria-valuemax': '100', 'aria-valuenow': String(pct), style: { marginTop: '10px' } }, h('i', { style: { width: pct + '%' } })));

    const stepEl = (s, i) => {
      const [label, ic] = TYPE[s.type], isNext = i === p.next;
      const title = s.type === 'cards' ? 'Review ' + s.count + ' due card' + (s.count === 1 ? '' : 's') + ' - ' + s.subject
        : s.type === 'mistake' ? s.title : s.type === 'task' ? s.title : 'Practise ' + s.topic + ' - ' + s.subject;
      const meta = [s.type === 'mistake' && s.topic ? s.topic : null, s.type === 'task' ? (s.overdue ? 'overdue' : 'due today') + (s.subject ? ' - ' + s.subject : '') : null, s.type === 'topic' ? s.why : null, '~' + s.minutes + ' min'].filter(Boolean).join(' - ');
      const body = [];
      if (!s.done && s.type === 'mistake') {
        const ans = h('p', { class: 'session-ans hidden' }, h('b', null, 'Answer: '), s.answer || '(no correction saved)');
        body.push(h('div', { class: 'row wrap', style: { gap: '8px' } },
          h('button', { class: 'btn sm ghost', type: 'button', 'aria-expanded': 'false', onclick: (e) => { ans.classList.toggle('hidden'); e.currentTarget.setAttribute('aria-expanded', String(!ans.classList.contains('hidden'))); } }, 'Show answer'),
          h('button', { class: 'btn sm soft', type: 'button', onclick: async (e) => { await act(e.currentTarget, async () => { await api.post('/api/mistakes/' + s.id + '/review', { result: 'got_it' }); reload(); }, 'Nice. Counted.'); } }, 'I got it'),
          h('button', { class: 'btn sm ghost', type: 'button', onclick: async (e) => { await act(e.currentTarget, async () => { await api.post('/api/mistakes/' + s.id + '/review', { result: 'still_wrong' }); reload(); }, 'Noted. It will come back.'); } }, 'Still wrong')), ans);
      }
      if (!s.done && s.type === 'task') body.push(h('div', null, h('button', { class: 'btn sm soft', type: 'button', onclick: async (e) => { await act(e.currentTarget, async () => { await api.post('/api/tasks/' + s.id + '/status', { status: 'done' }); reload(); }, 'Task done.'); } }, icon('check', 14), 'Mark done')));
      if (!s.done && s.type === 'cards') body.push(h('div', null, h('a', { class: 'btn sm soft', href: '#/studio/cards?subject=' + s.subject_id }, 'Review now')));
      if (!s.done && s.type === 'topic') body.push(h('div', null, s.quiz_pool >= 4 ? h('a', { class: 'btn sm soft', href: '#/play/quiz?topic=' + enc(s.topic) + '&subject=' + s.subject_id }, icon('play', 14), 'Quick quiz on this topic')
        : h('a', { class: 'btn sm soft', href: '#/studio/cards?subject=' + s.subject_id }, 'Add or review cards on ' + s.topic)));
      return h('li', { class: 'session-step' + (s.done ? ' done' : '') + (isNext ? ' next' : '') },
        h('span', { class: 'ss-num', 'aria-hidden': 'true' }, s.done ? icon('check', 14) : String(i + 1)),
        h('div', { class: 'stack', style: { gap: '6px', minWidth: 0, flex: 1 } },
          h('div', { class: 'row wrap', style: { gap: '8px', alignItems: 'center' } }, badge(label, s.done ? 'good' : isNext ? 'info' : ''), s.done ? h('span', { class: 'small muted' }, 'Done' + (s.detail ? ' - ' + s.detail : '')) : isNext ? h('span', { class: 'small', style: { fontWeight: 700 } }, 'Up next') : null),
          h('b', { class: 'ss-title' }, title), h('span', { class: 'small muted' }, meta), ...body));
    };
    const list = h('ol', { class: 'session-list', 'aria-label': 'Session steps' }, p.steps.map(stepEl));
    const view = h('div', { class: 'view stack', style: { gap: '18px' } }, head, summary, p.complete ? h('div', { class: 'banner session-done' }, icon('spark', 20), h('div', null, h('b', null, 'Session complete. '), 'Everything planned for today is done. Rest is part of studying too.')) : null, list);
    if (p.complete && sessionStorage.getItem('lumen.sessionDone') !== p.day) { sessionStorage.setItem('lumen.sessionDone', p.day); setTimeout(() => { confetti(summary, { count: 40 }); window.dispatchEvent(new CustomEvent('lumen:cheer')); }, 150); }
    return view;
  });
}

// Small card for Home: start or continue today's session
export async function sessionCard() {
  let p; try { p = await api.get('/api/session/today'); } catch { return null; }
  const pct = p.built && p.total ? Math.round((p.done / p.total) * 100) : 0;
  return h('a', { class: 'card session-card', href: '#/session' },
    h('span', { class: 'sc-ico', 'aria-hidden': 'true' }, icon(p.complete ? 'check' : 'play', 20)),
    h('div', { class: 'stack', style: { gap: '4px', flex: 1, minWidth: 0 } },
      h('b', null, !p.built ? "Start today's session" : p.complete ? "Today's session: done!" : "Continue today's session"),
      h('span', { class: 'small muted' }, !p.built ? 'One tap builds a short plan from what is due.' : p.total ? p.done + ' of ' + p.total + ' steps - ' + (p.complete ? 'nice work' : 'about ' + p.minutes_left + ' min left') : 'Nothing was due when you built it.'),
      p.built && p.total ? h('div', { class: 'bar', 'aria-hidden': 'true' }, h('i', { style: { width: pct + '%' } })) : null));
}
