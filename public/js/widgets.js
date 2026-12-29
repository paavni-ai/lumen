// Home widget layout (BRD FR-HOME-06, FR-PREF-04): arrange within a column, hide, and reset to the default.
// Stored per account as { order: [ids], hidden: [ids] }; an empty object means "default layout".
import { h, icon, api, modal, toast, section } from './kit.js';
import { go } from './state.js';
import { count, milestoneText } from './home-report.mjs';

export const WIDGETS = [
  { id: 'agenda', label: 'Today', col: 0 }, { id: 'coming', label: 'Coming up', col: 0 }, { id: 'subjects', label: 'Subjects', col: 0 }, { id: 'recent', label: 'Recently opened', col: 0 },
  { id: 'quests', label: 'Quests', col: 1 }, { id: 'week', label: 'Study time this week', col: 1 }, { id: 'goals', label: 'Goals', col: 1 }, { id: 'shortcuts', label: 'Shortcuts', col: 1 },
  { id: 'activity', label: 'Practice this week', col: 0 }, { id: 'milestones', label: 'Next milestone', col: 1 },
];
const DEFAULT_ORDER = WIDGETS.map((w) => w.id);
// Saved order first (known ids only), then any widget the saved order does not mention, in default order.
export function orderOf(layout) {
  const saved = Array.isArray(layout && layout.order) ? layout.order.filter((id) => DEFAULT_ORDER.includes(id)) : [];
  return [...new Set([...saved, ...DEFAULT_ORDER])];
}
export const hiddenOf = (layout) => new Set(Array.isArray(layout && layout.hidden) ? layout.hidden.filter((id) => DEFAULT_ORDER.includes(id)) : []);

const PRESETS = [
  { label: 'Balanced', hidden: [] },
  { label: 'Exam prep', order: ['coming', 'agenda', 'subjects', 'recent', 'goals', 'week', 'quests', 'shortcuts'], hidden: ['recent', 'quests'] },
  { label: 'Quiet desk', hidden: ['coming', 'recent', 'quests', 'goals', 'shortcuts', 'activity', 'milestones'] }
];

export function layoutModal(layout) {
  let order = orderOf(layout); const hidden = hiddenOf(layout);
  const list = h('ul', { class: 'stack home-options', style: { gap: '8px', listStyle: 'none', padding: 0, margin: 0 }, 'aria-label': 'Home widgets' });
  const live = h('div', { class: 'sr-only', role: 'status', 'aria-live': 'polite' });
  const byId = Object.fromEntries(WIDGETS.map((w) => [w.id, w]));
  const summary = h('span', { class: 'muted small', role: 'status' });
  const choices = PRESETS.map((preset) => h('button', {
    type: 'button', onclick: () => {
      order = orderOf(preset);
      hidden.clear();
      preset.hidden.forEach((id) => hidden.add(id));
      draw();
    }
  }, preset.label));
  function syncChoices() {
    let active = 'Custom';
    PRESETS.forEach((preset, i) => {
      const match = orderOf(preset).every((id, j) => id === order[j] && hidden.has(id) === preset.hidden.includes(id));
      choices[i].setAttribute('aria-pressed', String(match));
      if (match) active = preset.label;
    });
    summary.textContent = active + ' · ' + (order.length - hidden.size) + ' of ' + order.length + ' sections selected';
  }
  function move(id, dir) {
    const col = order.filter((x) => byId[x].col === byId[id].col), i = col.indexOf(id), j = i + dir;
    if (j < 0 || j >= col.length) return;
    const a = order.indexOf(id), b = order.indexOf(col[j]); [order[a], order[b]] = [order[b], order[a]];
    draw(); live.textContent = byId[id].label + ' moved ' + (dir < 0 ? 'up' : 'down');
    const nb = list.querySelector('[data-id="' + id + '"] button[data-dir="' + (dir < 0 ? 'up' : 'down') + '"]:not([disabled])') || list.querySelector('[data-id="' + id + '"] input'); if (nb) nb.focus();
  }
  function draw() {
    syncChoices();
    list.replaceChildren(...[0, 1].flatMap((c) => {
      const ids = order.filter((id) => byId[id].col === c);
      return [h('li', { class: 'muted small', style: { fontWeight: 600, marginTop: c ? '8px' : 0 } }, c === 0 ? 'Left column' : 'Right column'),
        ...ids.map((id, i) => h('li', { class: 'row between', 'data-id': id, style: { gap: '10px' } },
          h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: !hidden.has(id), onchange: (e) => { if (e.target.checked) hidden.delete(id); else hidden.add(id); syncChoices(); } }), h('span', null, h('b', null, byId[id].label))),
          h('span', { class: 'row', style: { gap: '4px' } },
            h('button', { type: 'button', class: 'iconbtn', 'data-dir': 'up', 'aria-label': 'Move ' + byId[id].label + ' up', disabled: i === 0, onclick: () => move(id, -1) }, icon('chevron-up', 16)),
            h('button', { type: 'button', class: 'iconbtn', 'data-dir': 'down', 'aria-label': 'Move ' + byId[id].label + ' down', disabled: i === ids.length - 1, onclick: () => move(id, 1) }, icon('chevron-down', 16)))))];
    }));
  }
  draw();
  const err = h('div', { class: 'err', role: 'alert' });
  async function persist(widgets, msg) {
    try { await api.put('/api/prefs', { widgets }); close(); toast(msg); go('#/'); } catch (e) { err.textContent = e.message; }
  }
  const close = modal('Customise Home', h('div', { class: 'stack' },
    h('p', { class: 'muted' }, 'Choose a layout, then show, hide or move sections. Hiding a section keeps your work safe.'),
    h('div', { class: 'home-presets', role: 'group', 'aria-label': 'Layout presets' }, choices),
    summary, list, live, err,
    h('div', { class: 'row between wrap home-actions' },
      h('button', { type: 'button', class: 'btn ghost', onclick: () => persist({}, 'Home layout reset to the default.') }, 'Reset to default'),
      h('button', { type: 'button', class: 'btn', onclick: () => persist({ order, hidden: [...hidden] }, 'Home layout saved.') }, 'Save layout'))));
}

// The dashboard shares this weekly request with both cards. Skip hidden slots.
export function studyWidgets(subjects, loadWeek) {
  const activity = h('div'), milestones = h('div');
  if (!subjects.some(s => !s.archived)) return { activity: null, milestones: null };
  const load = async () => {
    if (!activity.isConnected && !milestones.isConnected) return;
    try {
      const d = await loadWeek();
      const stats = d.current;
      activity.replaceChildren(section('Practice this week', h('div', { class: 'ins-brief' },
        h('b', null, count(stats.answers, 'scored response') + ' · ' + count(stats.active, 'active day')),
        h('div', { class: 'ins-strip' }, d.days.map(day => h('a', {
          href: '#/performance/activity?days=7&day=' + day.date, title: day.date + ' · ' + day.answers + ' responses',
          'aria-label': day.date + ', ' + day.answers + ' scored responses', 'data-active': String(day.active)
        }, new Date(day.date + 'T12:00:00').toLocaleDateString(undefined, { weekday: 'narrow' }))))),
        h('a', { class: 'small', href: '#/performance/activity' }, 'Explore activity')));
      const next = d.milestones.find(m => m.value < m.target);
      milestones.replaceChildren(section(next ? 'Next milestone' : 'Practice milestones', next ? h('div', { class: 'ins-brief' },
        h('b', null, next.title), h('progress', { max: next.target, value: Math.min(next.value, next.target), 'aria-label': next.title }),
        h('span', { class: 'small' }, milestoneText(next))) : h('b', null, 'All milestones reached'),
        h('a', { class: 'small', href: '#/performance/activity' }, 'All milestones')));
    } catch {
      for (const slot of [activity, milestones]) slot.replaceChildren(h('button', { class: 'btn soft', onclick: load }, 'Reload activity'));
    }
  };
  setTimeout(load, 0);
  return { activity, milestones };
}
