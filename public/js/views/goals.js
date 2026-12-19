import { h, icon, field, modal, toast, confirmDialog, emptyState, fmtDate } from '../ui.js';
import { api } from '../api.js';
import { S } from '../state.js';

const STATUS = { achieved: ['good', 'On target'], steady: ['good', 'Steady pace'], ambitious: ['warn', 'Ambitious'], stretch: ['bad', 'Stretch goal'], needs_current: ['info', 'Add current result'], no_date: ['info', 'Add a date'], past: ['warn', 'Date passed'] };

export function goalCard(g, onChange) {
  const st = g.stats || {}; const sub = S.subjects.find((s) => s.id === g.subject_id);
  const [cls, label] = STATUS[st.status] || ['', ''];
  return h('div', { class: 'card stack', style: { gap: '12px' } },
    h('div', { class: 'row between' },
      h('div', null, h('h3', { style: { margin: 0 } }, g.title), h('p', { class: 'muted small' }, (sub ? sub.name + ' - ' : '') + (g.target_date ? 'by ' + fmtDate(g.target_date) : 'no date set'))),
      h('span', { class: 'pill ' + cls }, label)),
    g.current_value !== null ? h('div', { class: 'stack', style: { gap: '6px' } },
      h('div', { class: 'row between small' }, h('span', null, 'Now ', h('b', null, g.current_value + ' ' + g.unit)), h('span', null, 'Target ', h('b', null, g.target_value + ' ' + g.unit))),
      h('div', { class: 'bar', role: 'progressbar', 'aria-valuenow': st.progressPct, 'aria-valuemin': 0, 'aria-valuemax': 100 }, h('i', { style: { width: (st.progressPct || 0) + '%' } }))) : null,
    st.message ? h('p', null, st.message) : null,
    st.gap > 0 && st.weeksLeft ? h('p', { class: 'muted small' }, 'Gap: ' + st.gap + ' ' + g.unit + ' over ' + st.weeksLeft + ' weeks.') : null,
    st.milestones ? h('div', { class: 'stack', style: { gap: '4px' } }, h('b', { class: 'small' }, 'Suggested milestones'),
      st.milestones.map((m) => h('div', { class: 'row between small' }, h('span', { class: 'muted' }, fmtDate(m.date)), h('span', null, m.value + ' ' + g.unit)))) : null,
    st.assumptions && st.assumptions.length ? h('p', { class: 'muted small' }, st.assumptions.join(' ')) : null,
    h('div', { class: 'row', style: { justifyContent: 'flex-end' } },
      h('button', { class: 'btn ghost sm', onclick: () => goalModal(g, onChange) }, icon('edit', 14), 'Edit'),
      h('button', { class: 'btn ghost sm', onclick: async () => { if (await confirmDialog('Delete goal?', 'This removes the goal "' + g.title + '".')) { try { await api.del('/api/goals/' + g.id); toast('Goal deleted.'); onChange(); } catch (e) { toast(e.message, true); } } } }, icon('trash', 14), 'Delete')));
}

export function goalModal(g, onDone) {
  const v = g || { title: '', unit: '%', scale_max: 100, current_value: '', target_value: '', target_date: '', subject_id: null, notes: '' };
  const err = h('div', { class: 'err', role: 'alert' });
  const f = {
    title: h('input', { type: 'text', value: v.title, maxlength: 150, placeholder: 'e.g. 90% in Biology' }),
    subject: h('select', null, h('option', { value: '' }, 'Overall / none'), S.subjects.map((s) => h('option', { value: s.id, selected: s.id === v.subject_id }, s.name))),
    unit: h('input', { type: 'text', value: v.unit, maxlength: 20 }),
    scale: h('input', { type: 'number', value: v.scale_max, min: 1, step: 'any' }),
    cur: h('input', { type: 'number', step: 'any', value: v.current_value ?? '' }),
    tgt: h('input', { type: 'number', step: 'any', value: v.target_value }),
    date: h('input', { type: 'date', value: v.target_date || '' }),
  };
  const save = h('button', { class: 'btn', onclick: async () => {
    err.textContent = ''; save.disabled = true;
    const body = { title: f.title.value, subject_id: f.subject.value || null, unit: f.unit.value, scale_max: f.scale.value, current_value: f.cur.value === '' ? null : f.cur.value, target_value: f.tgt.value, target_date: f.date.value || null };
    try { g ? await api.put('/api/goals/' + g.id, body) : await api.post('/api/goals', body); close(); toast('Goal saved.'); onDone(); }
    catch (e) { err.textContent = e.message; save.disabled = false; }
  } }, 'Save goal');
  const close = modal(g ? 'Edit goal' : 'New goal', h('div', { class: 'stack' },
    field('Goal', f.title), field('Subject', f.subject),
    h('div', { class: 'grid g3' }, field('Unit', f.unit, '%, ATAR, GPA...'), field('Scale maximum', f.scale, 'e.g. 100, 99.95, 4'), field('Target date', f.date)),
    h('div', { class: 'grid g2' }, field('Current result', f.cur, 'Optional'), field('Target', f.tgt)), err, save));
}

export async function goalsView() {
  const root = h('div', { class: 'view stack', style: { gap: '22px' } });
  async function load() {
    const { goals } = await api.get('/api/goals');
    root.replaceChildren(
      h('div', { class: 'row between wrap' }, h('div', null, h('h1', null, 'Goals'), h('p', { class: 'muted' }, 'Real numbers from what you enter - never a promise of a result.')),
        h('button', { class: 'btn', onclick: () => goalModal(null, load) }, icon('plus', 16), 'New goal')),
      goals.length ? h('div', { class: 'grid g2' }, goals.map((g) => goalCard(g, load)))
        : h('div', { class: 'card' }, emptyState('target', 'No goals yet', 'Set a target like "90% in Biology" and see the gap, the weekly pace needed and milestones.', h('button', { class: 'btn', onclick: () => goalModal(null, load) }, 'Set a goal'))));
  }
  await load();
  return root;
}
