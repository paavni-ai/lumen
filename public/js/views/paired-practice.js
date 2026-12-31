import { h, api, live, badge, meter, subjectName, query, setQuery, toast, confirmDialog } from '../kit.js';
import { onLeave } from '../state.js';

const labels = { independent: 'On my own', assisted: 'With help', missed: 'Not yet' };
const guide = {
  methods: 'Check your method, the calculation and the requested form of the answer.',
  biology: 'Use the numbers or observations, then check how far your conclusion can go.',
  english: 'Look for a claim, a specific detail and an explanation. Other supported readings count.'
};
const delayLabel = { 1: '1 hour', 24: '24 hours', 72: '3 days' };
const time = ms => new Date(ms).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
const btn = (text, onclick, style = 'soft') => h('button', { class: 'btn ' + style, type: 'button', onclick }, text);
const note = text => h('p', { class: 'small muted' }, text);
const readyFirst = { followup: 0, initial: 1, waiting: 2, complete: 3 };

export function pairedPractice(subject) {
  const url = '/api/subjects/' + subject + '/paired-practice';
  const root = h('div', { class: 'paired stack' });
  let timer, hours = 72;
  // Keep only overview controls while this view is mounted. Never cache scratch text.
  let filters;
  onLeave(() => clearTimeout(timer));

  const view = live(() => api.get(url), render);
  function render(data, refresh) {
    const loadedAt = performance.now();
    const name = subjectName(subject);
    const pack = data.packs.find(p => p.id === query().pack)
      || data.packs.find(p => p.items.some(i => i.state === 'followup'))
      || data.packs.find(p => p.items.some(i => i.state !== 'initial'))
      || data.packs.find(p => p.title.toLowerCase().startsWith(name.trim().toLowerCase()))
      || data.packs[0];
    const panel = h('div', { class: 'stack' });
    const items = pack.items.slice().sort((a, b) => readyFirst[a.state] - readyFirst[b.state]);
    const completed = items.filter(i => i.state === 'complete');
    const waiting = items.filter(i => i.state === 'waiting');
    const due = items.filter(i => i.state === 'followup');
    const unseen = items.filter(i => i.state === 'initial');
    const target = due.find(i => i.topic === query().topic);
    const next = target || due[0] || unseen[0];
    const independent = completed.filter(i => i.finalRating === 'independent').length;

    function overview(focus = false) {
      const heading = h('h2', { tabindex: -1 }, 'Paired practice');
      // A slow availability response must not replace a question opened in the meantime.
      let checking = false;
      async function checkAvailability() {
        if (checking) return;
        checking = true;
        try {
          const latest = await api.get(url);
          if (!heading.isConnected) return;
          const active = document.activeElement;
          const restoreFocus = panel.contains(active);
          const caret = active === search ? [search.selectionStart, search.selectionEnd] : null;
          const replacement = render(latest, refresh);
          panel.replaceWith(replacement);
          if (restoreFocus) {
            const control = active === search ? replacement.querySelector('.pair-filters input')
              : active === state ? replacement.querySelector('.pair-filters select') : null;
            if (control) {
              control.focus({ preventScroll: true });
              if (caret) control.setSelectionRange(...caret);
            } else replacement.querySelector('h2')?.focus();
          }
        } catch (e) {
          if (heading.isConnected) toast(e.message, true);
        } finally { checking = false; }
      }
      const sets = h('div', { class: 'pair-sets', role: 'group', 'aria-label': 'Practice sets' },
        data.packs.map(p => {
          const pending = p.items.filter(i => i.state === 'followup').length;
          const done = p.items.filter(i => i.state === 'complete').length;
          return h('button', { type: 'button', class: 'pair-set', 'aria-pressed': String(p.id === pack.id),
            onclick: () => { if (p.id !== pack.id) setQuery('#/studio/practice', { subject, pack: p.id }); } },
            h('b', null, p.title), h('span', { class: 'small' }, pending ? pending + ' ready to revisit' : done + ' of ' + p.items.length + ' pairs complete'));
        }));
      const delay = h('select', { onchange: e => { hours = Number(e.target.value); } },
        data.delays.map(n => h('option', { value: n, selected: n === hours }, delayLabel[n])));
      const rows = items.map(item => {
        const initial = item.state === 'initial';
        const action = item.state === 'waiting' ? h('span', { class: 'small muted' }, 'Opens ' + time(item.due))
          : item.state === 'complete' ? btn('Review pair', () => review(item), 'ghost sm')
          : btn(initial ? 'Try question' : 'Try follow-up', () => attempt(item), initial ? 'soft sm' : 'sm');
        return h('div', { class: 'pair-line row wrap between' },
          h('div', { class: 'stack grow' }, h('b', null, item.topic),
            note(initial ? 'First attempt' : 'First · ' + labels[item.firstRating] + (item.finalRating ? '   /   Follow-up · ' + labels[item.finalRating] : ''))),
          action);
      });
      const search = h('input', { type: 'search', placeholder: 'Find a topic', 'aria-label': 'Find a practice topic' });
      const state = h('select', { 'aria-label': 'Practice status' },
        [['', 'All topics'], ['initial', 'New'], ['followup', 'Ready'], ['waiting', 'Scheduled'], ['complete', 'Completed']]
          .map(([value, title]) => h('option', { value }, title)));
      const count = h('p', { class: 'small muted', role: 'status' });
      const filter = () => {
        filters = { pack: pack.id, text: search.value, state: state.value };
        const term = search.value.trim().toLowerCase();
        rows.forEach((row, i) => {
          row.hidden = !items[i].topic.toLowerCase().includes(term) || (!!state.value && items[i].state !== state.value);
        });
        const n = rows.filter(row => !row.hidden).length;
        count.textContent = n ? n + ' of ' + rows.length + ' topics' : 'No matches. Try another topic or status.';
      };
      search.oninput = state.onchange = filter;
      if (filters?.pack === pack.id) {
        search.value = filters.text;
        state.value = filters.state;
        filter();
      }
      panel.replaceChildren(
        h('div', { class: 'pair-intro stack' }, heading,
          h('p', null, 'Try a question today. Come back for a different one on the same idea.'),
          note('Self-rated practice for ' + name + ' · No effect on marks or XP')),
        sets,
        h('section', { class: 'card stack' },
          h('div', { class: 'row between wrap' }, h('h2', null, pack.title), badge(completed.length + ' / ' + items.length + ' pairs', 'info')),
          meter(items.length - unseen.length + completed.length, items.length * 2),
          completed.length ? h('p', null, 'You rated ' + independent + ' of ' + completed.length + ' follow-ups as solved on your own.') : null,
          due.length ? h('p', { class: 'callout good' }, due.length + ' ready to revisit. Start here while the earlier solution is out of sight.') : null,
          unseen.length ? h('label', { class: 'row wrap pair-delay' }, 'Follow-up delay for new attempts', delay) : null,
          waiting.length ? note('Each delay starts when you save the first rating. Times shown on this device.') : null,
          h('div', { class: 'row wrap' }, next ? btn(due.length ? 'Start follow-up' : unseen.length === items.length ? 'Start practice' : 'Continue practice', () => attempt(next), '') : null,
            waiting.length ? btn('Check availability', checkAvailability, 'ghost') : null),
          h('div', { class: 'pair-filters' }, search, state), count,
          h('div', null, rows),
          h('a', { href: '#/studio/mistakes?subject=' + subject }, 'Open mistake log')));
      if (focus) heading.focus();
      // Refresh only an idle overview. Never replace an answer in progress.
      clearTimeout(timer);
      if (waiting.length) schedule(checkAvailability);
    }

    function schedule(checkAvailability) {
      const nextDue = Math.min(...waiting.map(i => i.due));
      timer = setTimeout(() => { if (panel.isConnected) checkAvailability(); }, Math.max(1000, nextDue - data.now - (performance.now() - loadedAt) + 200));
    }

    function review(item) {
      clearTimeout(timer);
      const heading = h('h2', { tabindex: -1 }, item.topic);
      panel.replaceChildren(heading, ...['initial', 'followup'].map((key, index) =>
        h('section', { class: 'card stack' },
          h('h3', null, (index ? 'Follow-up' : 'First attempt') + ' · ' + labels[index ? item.finalRating : item.firstRating]),
          h('p', null, item[key].question), h('p', { class: 'callout good' }, item[key].answer))),
        btn('Back to practice', () => overview(true)));
      heading.focus();
    }

    function attempt(item) {
      clearTimeout(timer);
      const stage = item.state;
      const card = item[stage];
      const heading = h('h2', { tabindex: -1 }, item.topic);
      const answer = h('textarea', { rows: 4, maxlength: 3000, placeholder: 'Write here or work on paper' });
      const feedback = h('div', { class: 'stack' });
      const back = btn('Back to practice', async () => {
        if (answer.value.trim() && !await confirmDialog('Discard your scratch answer?',
          'This answer only exists on this screen. Cancel to keep working.', 'Discard')) return;
        if (panel.isConnected) overview(true);
      }, 'ghost');
      const reveal = btn('Show example answer', () => {
        reveal.remove();
        const title = h('h3', { tabindex: -1 }, 'Example answer');
        const status = h('p', { role: 'alert', class: 'small' });
        const controls = h('div', { class: 'row wrap' });
        const recovery = h('div', { class: 'stack' });
        const log = h('input', { type: 'checkbox' });
        log.onchange = () => recovery.replaceChildren();
        const saveToLog = h('label', { class: 'row small' }, log,
          'Add this question and example to my mistake log if I choose “With help” or “Not yet”.');
        async function save(rating, logMistake = log.checked) {
          recovery.replaceChildren();
          const buttons = [back, log, ...controls.children];
          buttons.forEach(b => { b.disabled = true; });
          status.textContent = 'Saving…';
          try {
            const result = await api.post(url, { pack: pack.id, topic: item.topic, stage, rating, hours, logMistake });
            if (!panel.isConnected) return;
            if (result.duplicate) toast('This rating was already saved. Your original choices were kept.');
            else if (stage === 'initial') toast('Saved. Follow-up opens ' + time(result.due));
            else toast(logMistake && rating !== 'independent' ? 'Follow-up saved. Revisit it in your mistake log.' : 'Follow-up saved.');
            if (stage === 'followup' && query().session === '1') {
              location.hash = '#/session';
              return;
            }
            await refresh();
            root.querySelector('h2')?.focus();
          } catch (e) {
            if (!panel.isConnected) return;
            status.textContent = e.message;
            buttons.forEach(b => { b.disabled = false; });
            if (e.status === 0 || e.status >= 500 || e.data?.code === 'snapshot_conflict') {
              const retry = btn('Retry save', () => save(rating, logMistake));
              recovery.append(note('Retry “' + labels[rating] + '” with the original settings. Saving clears your scratch answer.'), retry);
              retry.focus();
            }
          }
        }
        for (const [key, text] of Object.entries(labels)) controls.append(btn(text, () => save(key), key === 'independent' ? '' : 'soft'));
        feedback.append(title, h('p', { class: 'callout good' }, card.answer), note(guide[pack.id]),
          h('b', null, 'How did you do before revealing the answer?'),
          note(stage === 'initial' ? 'Save your rating to unlock a new question in ' + delayLabel[hours] + '.' : 'Saving finishes this pair. To practise a missed question again, tick the box below before rating.'),
          saveToLog, controls, status, recovery);
        title.focus();
      }, '');
      panel.replaceChildren(h('section', { class: 'card paired-question stack' },
        h('div', { class: 'row wrap between' }, badge(stage === 'initial' ? 'First attempt' : 'Follow-up', 'info'), back),
        heading, h('p', { class: 'pair-question' }, card.question),
        h('label', { class: 'stack small' }, 'Scratch answer · discarded when you leave', answer),
        reveal, feedback));
      heading.focus();
    }

    if (target) attempt(target);
    else overview();
    return panel;
  }
  root.append(view);
  return root;
}
