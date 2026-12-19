import { h, icon, toast, modal, confirmDialog, emptyState, field, clear, append } from '../ui.js';
import { api } from '../api.js';
import { S, onLeave } from '../state.js';

const RATINGS = [[0, 'Again', 'Forgot it', 'bad'], [1, 'Hard', 'Got it, barely', 'warn'], [2, 'Good', 'Remembered', 'good'], [3, 'Easy', 'Instantly', 'info']];
const dueLabel = (c, today) => c.reps === 0 ? 'New' : c.due_at <= today ? 'Due now' : 'Due ' + c.due_at;

export async function flashcardsTab(subject) {
  const root = h('div', { class: 'stack', style: { gap: '18px' } });
  let data, filter = '', topicFilter = '';
  async function load() { data = await api.get('/api/subjects/' + subject.id + '/flashcards'); paint(); }

  function cardForm(card, done) {
    const front = h('textarea', { rows: 3, maxlength: 1000 }, card ? card.front : ''), back = h('textarea', { rows: 4, maxlength: 2000 }, card ? card.back : '');
    const topic = h('input', { value: card ? card.topic || '' : '', maxlength: 120, list: 'topiclist' });
    const diff = h('select', null, ['easy', 'medium', 'hard'].map((d) => h('option', { value: d, selected: (card ? card.difficulty : 'medium') === d }, d)));
    const err = h('p', { class: 'err hidden' });
    const save = h('button', { class: 'btn' }, card ? 'Save changes' : 'Add card');
    save.onclick = async () => {
      save.disabled = true; err.classList.add('hidden');
      try {
        const body = { front: front.value, back: back.value, topic: topic.value, difficulty: diff.value };
        if (card) await api.put('/api/flashcards/' + card.id, body); else await api.post('/api/subjects/' + subject.id + '/flashcards', body);
        close(); toast(card ? 'Card updated.' : 'Card added.'); await load();
      } catch (e) { err.textContent = e.message; err.classList.remove('hidden'); save.disabled = false; }
    };
    const close = modal(card ? 'Edit card' : 'New flashcard', h('div', { class: 'stack' }, field('Question / front', front), field('Answer / back', back), field('Topic', topic), field('Difficulty', diff), err, save));
    setTimeout(() => front.focus(), 30);
  }

  function generateForm() {
    const topic = h('input', { maxlength: 120, placeholder: 'Leave blank to sample across everything', list: 'topiclist' });
    const count = h('input', { type: 'number', min: 3, max: 25, value: 10 });
    const diff = h('select', null, ['mixed', 'easy', 'medium', 'hard'].map((d) => h('option', { value: d }, d)));
    const err = h('p', { class: 'err hidden' });
    const go = h('button', { class: 'btn' }, icon('spark', 16), 'Generate from my materials');
    go.onclick = async () => {
      go.disabled = true; go.textContent = 'Reading your materials...'; err.classList.add('hidden');
      try { const r = await api.post('/api/subjects/' + subject.id + '/flashcards/generate', { topic: topic.value, count: Number(count.value), difficulty: diff.value }); close(); toast(r.cards.length + ' cards added, each linked to its source.'); await load(); }
      catch (e) { err.textContent = e.message; err.classList.remove('hidden'); go.disabled = false; go.replaceChildren(icon('spark', 16), 'Generate from my materials'); }
    };
    const close = modal('Generate flashcards', h('div', { class: 'stack' }, h('p', { class: 'muted' }, 'Cards are written only from passages in your own documents, and each keeps a reference to where it came from.'), field('Topic (optional)', topic), field('How many', count), field('Difficulty', diff), err, go));
  }

  function study(queue) {
    let i = 0, shown = false; const tally = [0, 0, 0, 0];
    const stage = h('div', { class: 'stack', style: { gap: '16px', alignItems: 'stretch' } });
    const onKey = (e) => {
      if (e.target.closest && e.target.closest('input,textarea,select')) return;
      if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); if (!shown) { shown = true; draw(); } }
      else if (shown && ['1', '2', '3', '4'].includes(e.key)) rate(Number(e.key) - 1);
    };
    document.addEventListener('keydown', onKey); onLeave(() => document.removeEventListener('keydown', onKey));
    async function rate(r) {
      const c = queue[i]; tally[r]++;
      try { await api.post('/api/flashcards/' + c.id + '/review', { rating: r }); } catch (e) { toast(e.message, true); return; }
      if (r === 0) queue.push(c);                // forgotten cards come round again in this session
      i++; shown = false; draw();
    }
    function draw() {
      clear(stage);
      if (i >= queue.length) {
        document.removeEventListener('keydown', onKey);
        return append(stage, h('div', { class: 'card stack', style: { textAlign: 'center', alignItems: 'center', gap: '10px' } }, h('div', { class: 'ico' }, icon('check', 26)), h('h2', null, 'Session complete'),
          h('p', { class: 'muted' }, tally[0] + tally[1] + tally[2] + tally[3] + ' reviews. Forgotten: ' + tally[0] + ', hard: ' + tally[1] + ', good: ' + tally[2] + ', easy: ' + tally[3] + '.'),
          h('p', { class: 'small muted' }, 'Each card is now scheduled to come back just before you are likely to forget it.'), h('button', { class: 'btn', onclick: load }, 'Back to my cards')));
      }
      const c = queue[i];
      append(stage,
        h('div', { class: 'row between' }, h('button', { class: 'btn ghost sm', onclick: () => { document.removeEventListener('keydown', onKey); load(); } }, 'End session'), h('span', { class: 'small muted' }, 'Card ' + (i + 1) + ' of ' + queue.length)),
        h('div', { class: 'bar' }, h('i', { style: { width: (i / queue.length) * 100 + '%' } })),
        h('div', { class: 'fc' + (shown ? ' shown' : ''), onclick: () => { if (!shown) { shown = true; draw(); } } },
          c.topic ? h('span', { class: 'tag' }, c.topic) : null,
          h('div', { class: 'fc-front' }, c.front),
          shown ? [h('hr'), h('div', { class: 'fc-back' }, c.back), c.source_ref ? h('p', { class: 'small muted' }, 'Source: ' + c.source_ref) : null] : h('p', { class: 'small muted', style: { marginTop: 'auto' } }, 'Try to recall the answer, then reveal it')),
        shown ? h('div', { class: 'ratings' }, RATINGS.map(([r, l, sub, c2]) => h('button', { class: 'rate ' + c2, onclick: () => rate(r) }, h('b', null, l), h('span', null, sub), h('kbd', null, r + 1))))
          : h('button', { class: 'btn', onclick: () => { shown = true; draw(); } }, 'Show answer ', h('kbd', null, 'space')));
    }
    clear(root); root.append(stage); draw();
  }

  async function begin(topic) {
    try {
      const q = await api.get('/api/subjects/' + subject.id + '/flashcards/queue' + (topic ? '?topic=' + encodeURIComponent(topic) : ''));
      if (!q.queue.length) return toast('Nothing is due right now. Come back later or add more cards.');
      study(q.queue);
    } catch (e) { toast(e.message, true); }
  }

  function paint() {
    clear(root);
    const c = data.counts, topics = [...new Set(data.cards.map((x) => x.topic).filter(Boolean))].sort();
    const shown = data.cards.filter((x) => (!topicFilter || x.topic === topicFilter) && (!filter || (x.front + ' ' + x.back).toLowerCase().includes(filter.toLowerCase())));
    append(root,
      h('datalist', { id: 'topiclist' }, topics.map((t) => h('option', { value: t }))),
      h('div', { class: 'card row between wrap', style: { gap: '14px' } },
        h('div', { class: 'row', style: { gap: '28px' } },
          h('div', null, h('div', { class: 'stat' }, c.due), h('p', { class: 'small muted' }, 'due for review')), h('div', null, h('div', { class: 'stat' }, c.fresh), h('p', { class: 'small muted' }, 'new')),
          h('div', null, h('div', { class: 'stat' }, c.total), h('p', { class: 'small muted' }, 'total')), c.struggling ? h('div', null, h('div', { class: 'stat' }, c.struggling), h('p', { class: 'small muted' }, 'struggling')) : null),
        h('div', { class: 'row wrap' }, h('button', { class: 'btn', onclick: () => begin(topicFilter), disabled: !(c.due + c.fresh) }, icon('play', 16), c.due + c.fresh ? 'Study ' + Math.min(50, c.due + c.fresh) + ' cards' : 'All caught up'),
          h('button', { class: 'btn soft', onclick: () => cardForm(null) }, icon('plus', 16), 'New card'),
          h('button', { class: 'btn ghost', onclick: generateForm, disabled: !S.ai.configured, title: S.ai.configured ? '' : 'Needs the AI service (not configured)' }, icon('spark', 16), 'Generate from materials'))),
      !S.ai.configured ? h('p', { class: 'small muted' }, 'Generating cards needs the AI service. Writing and studying your own cards works without it.') : null,
      data.cards.length ? h('div', { class: 'row wrap' },
        h('input', { type: 'search', placeholder: 'Search cards', value: filter, 'aria-label': 'Search cards', style: { maxWidth: '260px' }, oninput: (e) => { filter = e.target.value; paintList(); } }),
        topics.length ? h('select', { 'aria-label': 'Filter by topic', style: { maxWidth: '220px' }, onchange: (e) => { topicFilter = e.target.value; paint(); } }, h('option', { value: '' }, 'All topics'), topics.map((t) => h('option', { value: t, selected: t === topicFilter }, t))) : null) : null,
      list = h('div', { class: 'card' }));
    paintList();
    function paintList() {
      const f = data.cards.filter((x) => (!topicFilter || x.topic === topicFilter) && (!filter || (x.front + ' ' + x.back).toLowerCase().includes(filter.toLowerCase())));
      clear(list);
      if (!data.cards.length) return append(list, emptyState('cards', 'No flashcards yet', 'Write your own, or generate cards from your uploaded materials. Each review is scheduled for just before you would forget.'));
      if (!f.length) return append(list, h('p', { class: 'muted' }, 'No cards match.'));
      f.forEach((x) => list.append(h('div', { class: 'cardrow' },
        h('div', { class: 'grow' }, h('div', { style: { fontWeight: 600 } }, x.front), h('div', { class: 'muted small cardback' }, x.back),
          h('div', { class: 'row wrap small', style: { marginTop: '6px', gap: '6px' } }, x.topic ? h('span', { class: 'tag' }, x.topic) : null, h('span', { class: 'pill ' + (x.reps > 0 && x.due_at <= data.today ? 'warn' : '') }, dueLabel(x, data.today)),
            x.lapses >= 2 ? h('span', { class: 'pill bad' }, 'Forgotten ' + x.lapses + 'x') : null, x.origin === 'ai' ? h('span', { class: 'pill info' }, 'AI written') : null, x.source_ref ? h('span', { class: 'muted' }, x.source_ref) : null)),
        h('div', { class: 'row', style: { gap: '4px' } }, h('button', { class: 'iconbtn', 'aria-label': 'Edit card', onclick: () => cardForm(x) }, icon('edit', 17)),
          h('button', { class: 'iconbtn', 'aria-label': 'Delete card', onclick: async () => { if (await confirmDialog('Delete this card?', 'Its review history stays in your progress record.')) { try { await api.del('/api/flashcards/' + x.id); toast('Card deleted.'); await load(); } catch (e) { toast(e.message, true); } } } }, icon('trash', 17))))));
    }
  }
  let list;
  await load();
  return root;
}
