// Trash: things you deleted in the last 30 days. Restore them or remove them for good.
import { h, icon, api, live, pageHead, section, badge, emptyState, toast, act, confirmDialog, ago } from '../kit.js';

export function trashView() {
  return live(() => api.get('/api/trash'), (d, reload) => {
    const head = pageHead({ dept: 'personal', title: 'Trash', sub: 'Notes, flashcards, tasks, mistakes, journal entries and formulas you deleted stay here for ' + d.keep_days + ' days, then they are removed for good.',
      actions: d.items.length ? [h('button', { class: 'btn ghost', type: 'button', onclick: async () => { if (await confirmDialog('Empty the trash?', d.items.length + ' item' + (d.items.length === 1 ? '' : 's') + ' will be removed for good. This cannot be undone.', 'Empty trash')) await act(null, async () => { await api.del('/api/trash'); reload(); }, 'Trash emptied.'); } }, icon('trash', 15), 'Empty trash')] : [] });
    if (!d.items.length) return h('div', { class: 'view stack', style: { gap: '18px' } }, head, emptyState('trash', 'The trash is empty', 'When you delete something it waits here for ' + d.keep_days + ' days, in case you change your mind.'));
    const row = (x) => h('li', { class: 'trash-row' },
      h('div', { class: 'stack', style: { gap: '2px', minWidth: 0, flex: 1 } }, h('div', { class: 'row wrap', style: { gap: '6px', alignItems: 'center' } }, badge(x.label), x.subject ? h('span', { class: 'small muted' }, x.subject) : null),
        h('b', { class: 'trash-title' }, x.title), h('span', { class: 'small muted' }, 'Deleted ' + ago(x.deleted_at) + ' - ' + (x.days_left <= 1 ? 'removed for good tomorrow' : x.days_left + ' days left'))),
      h('div', { class: 'row', style: { gap: '6px' } },
        h('button', { class: 'btn sm soft', type: 'button', 'aria-label': 'Restore ' + x.label.toLowerCase() + ': ' + x.title, onclick: async (e) => { const b = e.currentTarget; b.disabled = true; try { await api.post('/api/trash/' + x.id + '/restore'); toast('Restored.'); reload(); } catch (er) { toast(er.message, true); b.disabled = false; } } }, 'Restore'),
        h('button', { class: 'iconbtn', type: 'button', 'aria-label': 'Delete forever: ' + x.title, onclick: async () => { if (await confirmDialog('Delete forever?', '"' + x.title + '" will be removed for good.', 'Delete forever')) await act(null, async () => { await api.del('/api/trash/' + x.id); reload(); }); } }, icon('x', 16))));
    return h('div', { class: 'view stack', style: { gap: '18px' } }, head, section(d.items.length + ' item' + (d.items.length === 1 ? '' : 's'), h('ul', { class: 'trash-list' }, d.items.map(row))));
  });
}
