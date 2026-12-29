import { h, live, query, act } from '../kit.js';
import { material } from './pathway-material.js';

const pct = n => Math.round(n * 100) + '%';
const text = value => h('p', { class:'pw-book-text' }, value);
const answered = p => !!(p.answer || p.explanation);

function topicSection({node, due, prompts}, i) {
  const measures = [
    due && 'Study by ' + due,
    node.r.mastery != null ? 'Mastery ' + pct(node.r.mastery) + ' from ' + node.r.n + ' results' : 'No mastery score yet',
    node.memory && 'Estimated recall ' + pct(node.memory.retention),
    node.r.open && node.r.open + ' unresolved mistake' + (node.r.open === 1 ? '' : 's')
  ].filter(Boolean);
  return h('section', {class:'pw-book-topic'},
    h('div', {class:'pw-book-intro'},
      h('h2', null, (i+1) + '. ' + node.name),
      h('p', {class:'pw-book-meta'}, measures.join(' · ')),
      node.waiting_on?.length ? text('First review ' + node.waiting_on.join(', ')) : null,
      node.r.reasons?.length ? text('Focus on ' + node.r.reasons.join(' · ')) : null,
      text(node.instruction)),
    prompts.map(p => h('div', {class:'pw-question'},
      h('h3', null, 'Q' + p.number + ' · ' + p.source),
      text(p.prompt),
      p.image ? h('img', {src:'/api/images/' + p.image, alt:'Flashcard illustration for Q' + p.number}) : null,
      p.choices?.length ? h('ul', null, p.choices.map(c => h('li', null, c))) : null,
      h('div', {'aria-hidden':'true'}, Array.from({length:p.lines}, () => h('div', {class:'pw-line'}))),
      !answered(p) ? h('p', {class:'pw-book-meta'}, 'Self-check against your notes. Record one improvement.') : null)),
    h('p', {class:'pw-book-meta'}, 'Confidence after practice   □ Revisit    □ Nearly there    □ Ready'));
}

function sheet(name, rows, data, includeKey, bankName) {
  const answers = rows.flatMap(row => row.prompts).filter(answered);
  return h('article', {class:'psheet fs-m pw-sheet'},
    h('header', {class:'psheet-head'},
      h('p', {class:'psheet-brand'}, 'Lumen · Revision booklet'),
      h('h1', null, name),
      h('p', {class:'pw-book-meta'}, [data.cards.today, data.signals.exam?.date && 'Exam ' + data.signals.exam.date,
        rows.length + ' topic' + (rows.length === 1 ? '' : 's'), bankName].filter(Boolean).join(' · ')),
      text('Answer from memory, then check your work. Circle the topics to revisit.')),
    rows.map(topicSection),
    includeKey && answers.length ? h('section', {class:'pw-key'},
      h('h2', null, 'Answer key'),
      text('Check your answers against the saved material. Self-check questions have no supplied answer.'),
      answers.map(p => h('div', {class:'pw-key-row'}, h('h3', null, 'Q' + p.number + ' · ' + p.source),
        p.answer ? text(p.answer) : null, p.explanation ? text(p.explanation) : null))) : null);
}

export function booklet(plan, data, back) {
  const { graph, banks } = data;
  const subject = graph.subject;
  const backLink = h('a', {class:'btn soft sm',href:back}, 'Back to pathway');
  const root = h('div', {class:'pview pw-booklet'});
  if (!plan.length) {
    root.append(h('h1', null, 'Revision booklet'), text('Choose or add a topic in ' + subject.name + ' to prepare your first booklet.'), backLink);
    return root;
  }
  const available = banks.banks.filter(b => b.questions);
  const options = query();
  const selected = options.bank;
  let showAnswers = options.answers !== 'off';
  let limit = Number(options.limit);
  const bank = selected === 'none' ? null : available.find(b => String(b.id) === selected) || available[0];
  const picker = h('select', {'aria-label':'Booklet question bank', onchange: e => {
    location.hash = back + '&booklet=1&bank=' + e.target.value + (showAnswers ? '' : '&answers=off') + (limit ? '&limit=' + limit : '');
  }}, h('option', {value:'none',selected:!bank}, 'No question bank'),
  available.map(b => h('option', {value:b.id,selected:b === bank}, b.name)));
  root.append(h('div', {class:'ptool'}, backLink, available.length ? picker : null));
  root.append(live(() => material(plan, data, bank), rows => {
    const preview = h('div', {class:'pw-preview'});
    const key = h('input', {type:'checkbox',checked:showAnswers,onchange:update});
    const length = h('select', {'aria-label':'Booklet topics',onchange:update},
      [5,10].filter(n => n < rows.length).map(n => h('option', {value:n}, 'First ' + n + ' topics')),
      h('option', {value:rows.length}, 'All topics (' + rows.length + ')'));
    if ([...length.options].some(o => Number(o.value) === limit)) length.value = limit;
    const print = h('button', {class:'btn', type:'button', onclick:() => act(print, async () => {
      await Promise.all([...preview.querySelectorAll('img')].map(img => img.decode().catch(() => {
        throw new Error('A card image could not load. Refresh before printing.');
      })));
      if (preview.isConnected) window.print();
    })}, 'Print or save PDF');
    function update() {
      limit = Number(length.value);
      showAnswers = key.checked;
      const chosen = rows.slice(0, limit);
      key.disabled = !chosen.some(row => row.prompts.some(answered));
      preview.replaceChildren(sheet(subject.name, chosen, data, key.checked, bank?.name));
    }
    update();
    return h('div', {class:'pw-book-content'},
      h('div', {class:'ptool'}, length, h('label', {class:'ptool-check'}, key, ' Include answer key'), print),
      preview);
  }));
  return root;
}
