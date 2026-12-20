// Learning Vault (BRD W8): one place to see everything in a subject, grouped by topic, searchable.
import { h, icon, api, live, pageHead, section, badge, emptyState, toast, act } from '../kit.js';

const TYPE = { notes: ['Notes', 'pen'], cards: ['Flashcards', 'cards'], resources: ['Resources', 'file'], questions: ['Questions', 'target'], mistakes: ['Mistakes', 'alert'], tasks: ['Tasks', 'check'] };
const enc = encodeURIComponent;
function linkFor(type, it, sid) {
  if (type === 'notes') return '#/studio/notes/' + it.id + '?subject=' + sid;
  if (type === 'cards') return '#/studio/cards?subject=' + sid;
  if (type === 'resources') return '#/library?subject=' + sid;
  if (type === 'questions') return '#/exams?subject=' + sid;
  if (type === 'mistakes') return '#/studio/mistakes?subject=' + sid + '&q=' + enc(it.title.slice(0, 40));
  return '#/planner/tasks?subject=' + sid;
}
function metaText(type, m) {
  if (!m) return '';
  if (type === 'notes') return m.words + ' words';
  if (type === 'cards') return (m.deck ? m.deck + ', ' : '') + (m.reviewed ? 'reviewed' : 'not reviewed yet');
  if (type === 'questions') return m.qtype + ', ' + m.marks + ' mark' + (m.marks === 1 ? '' : 's');
  if (type === 'mistakes') return m.resolved ? 'resolved' : 'open';
  if (type === 'tasks') return m.status === 'done' ? 'done' : m.due_date ? 'due ' + m.due_date : 'no date';
  if (type === 'resources') return m.ftype || '';
  return '';
}
function groupBody(g, types, sid) {
  const parts = types.filter((t) => g.items[t].length).map((t) => h('div', { class: 'stack', style: { gap: '4px' } },
    h('b', { class: 'small row', style: { gap: '6px', alignItems: 'center' } }, icon(TYPE[t][1], 14), TYPE[t][0] + ' (' + g.items[t].length + ')'),
    h('ul', { class: 'kmlist' }, g.items[t].slice(0, 50).map((it) => h('li', null, h('a', { href: linkFor(t, it, sid) }, it.title.length > 120 ? it.title.slice(0, 120) + '...' : it.title), metaText(t, it.meta) ? h('span', { class: 'muted small' }, ' - ' + metaText(t, it.meta)) : null))),
    g.items[t].length > 50 ? h('p', { class: 'muted small', style: { margin: 0 } }, 'Showing 50 of ' + g.items[t].length + '. Search to narrow it down.') : null));
  return parts.length ? h('div', { class: 'grid g2', style: { gap: '14px' } }, parts) : h('p', { class: 'muted small', style: { margin: 0 } }, 'Nothing linked to this topic yet.');
}

export function vaultView(sid) {
  let q = '';
  return live(() => api.get('/api/subjects/' + sid + '/vault' + (q ? '?q=' + enc(q) : '')), (v, reload) => {
    const head = pageHead({ dept: 'academics', title: v.subject.name + ' - learning vault', sub: 'Every note, card, resource, question, mistake and task in this subject, grouped by topic.', actions: [h('a', { class: 'btn soft', href: '#/academics/' + sid }, 'Back to subject')] });
    if (!v.total && !q) return h('div', { class: 'view stack' }, head, emptyState('layers', 'Nothing in the vault yet', 'Write notes, cards or questions for ' + v.subject.name + ', or upload a file. Everything shows up here, grouped by topic.', h('a', { class: 'btn', href: '#/studio/notes?subject=' + sid }, 'Write a note')));
    const search = h('input', { type: 'search', value: q, placeholder: 'Search titles, questions and topic labels', 'aria-label': 'Search the vault', onkeydown: (e) => { if (e.key === 'Enter') { q = e.target.value.trim(); reload(); } } });
    const totals = h('div', { class: 'row wrap', style: { gap: '8px' } }, v.types.map((t) => badge(TYPE[t][0] + ': ' + v.totals[t])));
    const topicCards = v.topics.map((g) => h('details', { class: 'card', open: g.count > 0 && v.topics.length <= 8 ? true : null },
      h('summary', { class: 'row between wrap', style: { cursor: 'pointer', gap: '8px' } }, h('span', { class: 'row', style: { gap: '8px', alignItems: 'center' } }, h('b', null, g.name), g.done ? badge('Done', 'good') : null, g.archived ? badge('Archived') : null), h('span', { class: 'muted small' }, g.count + ' item' + (g.count === 1 ? '' : 's'))),
      h('div', { style: { marginTop: '12px' } }, groupBody(g, v.types, sid))));
    const labels = v.labels.length ? section('Labels that match no topic', h('div', { class: 'stack', style: { gap: '12px' } },
      h('p', { class: 'muted small', style: { margin: 0 } }, 'These items name a topic that this subject does not have. Add it as a topic to group them, or fix the label on the item.'),
      v.labels.map((g) => h('div', { class: 'card flat stack', style: { gap: '8px' } },
        h('div', { class: 'row between wrap' }, h('b', null, '"' + g.name + '"'), h('button', { class: 'btn sm soft', type: 'button', onclick: async (e) => { await act(e.currentTarget, async () => { await api.post('/api/subjects/' + sid + '/topics', { name: g.name }); reload(); }, 'Added "' + g.name + '" as a topic.'); } }, icon('plus', 14), 'Add as a topic')),
        groupBody(g, v.types, sid))))) : null;
    const unfiled = v.unfiled.count ? section('Not linked to a topic', groupBody(v.unfiled, v.types, sid)) : null;
    return h('div', { class: 'view stack', style: { gap: '18px' } }, head,
      section('Find anything', h('div', { class: 'stack', style: { gap: '10px' } }, search, totals, q ? h('p', { class: 'muted small', style: { margin: 0 } }, v.total + ' match' + (v.total === 1 ? '' : 'es') + ' for "' + q + '". ', h('a', { href: '#/academics/' + sid + '/vault', onclick: (e) => { e.preventDefault(); q = ''; reload(); } }, 'Clear search')) : null, h('p', { class: 'muted small', style: { margin: 0 } }, v.basis))),
      v.topics.length ? h('div', { class: 'stack', style: { gap: '12px' } }, h('h2', { style: { margin: '4px 0 0' } }, 'By topic'), topicCards) : h('p', { class: 'muted' }, q ? 'No topic has a match.' : 'This subject has no topics yet. Items appear below until you add some.'),
      labels, unfiled);
  });
}
