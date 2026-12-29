import { h, icon, api, S, live, pageHead, section, tile, badge, niceDay, formModal, toast, act, confirmDialog, emptyState, todayStr } from '../kit.js';
import { refreshGame } from '../game.js';
import { WARDROBE, lumiWith } from '../companion.js';
import { modal } from '../ui.js';

const METRIC_LABEL = { card_review: 'flashcards reviewed', mistake_review: 'mistakes revisited', task: 'tasks completed', practice: 'practice attempts', focus: 'focus sessions', note: 'notes written', focus_min: 'focus minutes', topic_done: 'topics completed' };
const GLYPH = { spark: 'spark', book: 'book', flame: 'flame', target: 'target', cards: 'cards', timer: 'timer', chart: 'chart', map: 'map', check: 'check', pen: 'pen' };

function questCard(q, reload) {
  const pct = Math.min(100, Math.round((q.progress / q.goal) * 100));
  return h('div', { class: 'quest' + (q.state === 'done' ? ' done' : '') },
    h('div', { class: 'row between' }, h('span', { class: 'qt' }, q.title), h('div', { class: 'row' }, badge('+' + q.xp + ' XP', q.state === 'done' ? 'good' : 'info'), q.state === 'active' ? h('button', { class: 'btn sm ghost', onclick: async (e) => { await act(e.target, async () => { await api.post('/api/game/quests/' + q.id + '/skip'); await refreshGame(); reload(); }, 'Quest dropped. No penalty.'); } }, 'Drop') : null)),
    h('div', { class: 'bar' }, h('i', { style: { width: pct + '%' } })),
    h('span', { class: 'muted small' }, q.state === 'done' ? 'Completed' : q.progress + ' of ' + q.goal + ' ' + (METRIC_LABEL[q.metric] || '') + (q.period === 'custom' ? ' - ends ' + niceDay(q.end_day) : q.period === 'week' ? ' - this week' : ' - today')));
}
function customChallenge(reload) {
  formModal('Make your own challenge', [
    { key: 'title', label: 'Name', type: 'text', max: 80, placeholder: 'e.g. Biology cards sprint', required: true },
    { key: 'metric', label: 'What counts', type: 'select', value: 'card_review', options: Object.entries(METRIC_LABEL) },
    { key: 'target', label: 'Target amount', type: 'number', min: 1, value: 20, hint: 'Each type has a minimum so a challenge cannot be trivial.', required: true },
    { key: 'days', label: 'Days to finish', type: 'number', min: 1, max: 90, value: 7 },
    { key: 'difficulty', label: 'Difficulty (sets the XP)', type: 'select', value: 'medium', options: [['easy', 'Easy - 10 XP'], ['medium', 'Medium - 20 XP'], ['hard', 'Hard - 35 XP']] },
  ], async (v) => { await api.post('/api/game/challenges', { ...v, target: v.target, days: v.days }); toast('Challenge created.'); await refreshGame(); reload(); }, { submit: 'Create challenge', note: 'XP comes only from real recorded activity. You can have up to 5 active quests.' });
}

export function questsView() {
  return live(async () => ({ g: await api.get('/api/game/summary'), hist: await api.get('/api/game/history'), ledger: await api.get('/api/game/ledger'), ev: await api.get('/api/game/events') }), ({ g, hist, ledger, ev }, reload) => {
    const head = pageHead({ dept: 'home', title: 'Quests and progress', sub: 'Optional goals that reward real study. They never change a grade, and skipping them costs nothing.', actions: [g.prefs.enabled ? h('a',{class:'btn soft',href:'#/challenges'},'Challenges') : null, h('button', { class: 'btn', onclick: () => customChallenge(reload) }, icon('plus', 16), 'Custom challenge'), h('a', { class: 'btn ghost', href: '#/settings' }, 'Progression settings')] });
    if (!g.prefs.enabled) return h('div', { class: 'view stack' }, head, emptyState('flame', 'Progression is switched off', 'XP, quests and badges are hidden. Your study records are unaffected.', h('a', { class: 'btn', href: '#/settings' }, 'Turn it back on')));
    const l = g.level;
    const top = h('div', { class: 'tiles' }, tile('Level ' + l.n, l.name, l.next ? (l.next.min - g.xp) + ' XP to ' + l.next.name : 'Top level'), tile('Total XP', String(g.xp), 'Today +' + g.todayXp), tile('Streak', g.streak.current + ' days', 'Best ' + g.streak.best + (g.streak.restToday ? ' - resting today' : '')), tile('Badges', String(g.achievements.reduce((n, a) => n + a.reached, 0)), 'tiers earned'));
    const active = g.quests.filter((q) => q.state === 'active'), done = g.quests.filter((q) => q.state === 'done');
    const sugg = g.suggestions.filter((s) => !g.quests.some((q) => q.template === s.template && q.period_key === s.window.key));
    const quests = section('Your quests', h('div', { class: 'stack', style: { gap: '10px' } }, active.length ? active.map((q) => questCard(q, reload)) : h('p', { class: 'muted' }, 'You have no active quests. Add one below if you want one.'), done.map((q) => questCard(q, reload))));
    const pick = section('Pick a quest', h('div', { class: 'stack', style: { gap: '10px' } }, sugg.map((s) => h('div', { class: 'quest' + (s.available ? '' : ' locked') },
      h('div', { class: 'row between' }, h('span', { class: 'qt' }, s.title), badge('+' + s.xp + ' XP', 'info')), h('span', { class: 'muted small' }, s.available ? s.why : s.needs),
      h('div', null, h('button', { class: 'btn sm ' + (s.available ? 'soft' : 'ghost'), disabled: !s.available, onclick: async (e) => { await act(e.target, async () => { await api.post('/api/game/quests', { template: s.template }); await refreshGame(); reload(); }, 'Quest accepted.'); } }, s.available ? 'Accept' : 'Locked'))))), h('span', { class: 'prov calculated' }, 'Starter templates'));
    const badges = section('Badges', h('div', { class: 'badges' }, g.achievements.map((a) => h('div', { class: 'badge' + (a.tiers.some((t) => t.earned) ? ' earned' : '') },
      h('div', { class: 'row between' }, h('b', null, a.name), h('span', { class: 'tag' }, a.cat)), h('p', { class: 'muted small' }, a.desc),
      h('div', { class: 'medals' }, a.tiers.map((t) => h('span', { class: 'medal on t' + t.tier + (t.earned ? '' : ' off'), style: t.earned ? null : { background: 'transparent', border: '2px dashed var(--line)', color: 'var(--muted)' }, title: t.name + ' at ' + t.threshold + (t.earned ? ' - earned' : '') }, t.tier === 1 ? 'B' : t.tier === 2 ? 'S' : 'G'))),
      h('div', { class: 'bar' }, h('i', { style: { width: Math.round(a.pct) + '%' } })), h('span', { class: 'muted small' }, a.count + ' ' + a.metricLabel + (a.next ? ' - next tier at ' + a.next : ' - all tiers earned'))))));
    const lv = g.level.n;
    const wardrobe = section("Lumi's wardrobe", h('div', { class: 'stack', style: { gap: '10px' } },
      h('p', { class: 'muted small', style: { margin: 0 } }, 'Lumi dresses up as you level up. Just for fun - it never changes anything about your study.'),
      h('div', { class: 'wardrobe' }, WARDROBE.map((w) => h('div', { class: 'wi' + (lv >= w.level ? '' : ' lock') }, (() => { const s2 = lumiWith(w.key); s2.setAttribute('class', 'lumi'); s2.setAttribute('aria-hidden', 'true'); return s2; })(),
        h('b', { class: 'small' }, w.name), h('span', { class: 'small muted' }, lv >= w.level ? 'Wearing it' : 'Unlocks at level ' + w.level))))));
    const rewards = section('Cosmetics', h('div', { class: 'stack' }, h('p', { class: 'muted small' }, 'Cosmetic only. They unlock from levels, badges and optional themed events, and never change anything about your study.'),
      h('div', { class: 'row wrap' }, g.rewards.filter((r) => r.type === 'emblem').map((r) => h('button', { class: 'emblem' + (r.equipped ? ' eq' : '') + (r.locked ? ' lock' : ''), title: r.name + (r.locked ? ' - ' + r.unlock : r.equipped ? ' - equipped' : ''), disabled: r.locked, onclick: async () => { await act(null, async () => { await api.post('/api/game/rewards/' + r.key + '/equip', { equipped: !r.equipped }); await refreshGame(); reload(); }); } }, icon(GLYPH[r.glyph] || 'spark', 22)))),
      h('div', { class: 'row wrap' }, g.rewards.filter((r) => r.type === 'focusbg').map((r) => h('button', { class: 'bgpick' + (r.equipped ? ' eq' : '') + (r.locked ? ' lock' : ''), title: r.name + (r.locked ? ' - ' + r.unlock : ''), disabled: r.locked, style: { background: BG[r.key] || 'var(--accent-soft)' }, onclick: async () => { await act(null, async () => { await api.post('/api/game/rewards/' + r.key + '/equip', { equipped: !r.equipped }); await refreshGame(); reload(); }); } })))));
    const ledgerRows = ledger.rows.slice(0, 15);
    const hist2 = section('XP history', ledgerRows.length ? h('div', { class: 'tbl-wrap' }, h('table', { class: 'tbl' }, h('thead', null, h('tr', null, ['When', 'Activity', 'XP'].map((x) => h('th', null, x)))), h('tbody', null, ledgerRows.map((r) => h('tr', null, h('td', null, r.day), h('td', null, r.label || r.kind), h('td', { style: { color: r.xp < 0 ? 'var(--bad)' : null, fontWeight: 700 } }, (r.xp > 0 ? '+' : '') + r.xp)))))) : h('p', { class: 'muted' }, 'Nothing yet. Every XP you earn is listed here with the activity behind it.'), h('span', { class: 'prov measured' }, 'measured'));
    const events = themedEvents(ev, reload);
    return h('div', { class: 'view stack', style: { gap: '20px' } }, head, top, events, h('div', { class: 'split' }, h('div', { class: 'stack', style: { gap: '20px' } }, quests, badges), h('div', { class: 'stack', style: { gap: '20px' } }, pick, wardrobe, rewards, hist2)));
  });
}
export const BG = { bg_dawn: 'linear-gradient(135deg,#ffd9c0,#ffb3d1)', bg_lagoon: 'linear-gradient(135deg,#bdf0f0,#8cc7ff)', bg_dusk: 'linear-gradient(135deg,#c9b8ff,#7f8cff)', bg_aurora: 'linear-gradient(135deg,#c3f0e6,#c9d8ff 50%,#f0c9f2)', bg_meadow: 'linear-gradient(135deg,#d3f7c8,#9fe0b4)' };

/* Themed events (GAM-20): optional, always joinable, cosmetic reward only, rest respected, history kept */
const EV_STATE = { done: ['Finished', 'good'], expired: ['Ran out', ''], left: ['Left', ''] };
function themedEvents(ev, reload) {
  const goalLine = (g) => h('div', { class: 'stack', style: { gap: '4px' } }, h('div', { class: 'row between small' }, h('span', null, g.label), h('b', null, g.value + ' / ' + g.target)),
    h('div', { class: 'bar', role: 'progressbar', 'aria-label': g.label, 'aria-valuemin': '0', 'aria-valuemax': String(g.target), 'aria-valuenow': String(g.value) }, h('i', { style: { width: Math.round((g.value / g.target) * 100) + '%' } })));
  const active = ev.active.map((i) => h('div', { class: 'card flat stack', style: { gap: '10px' } },
    h('div', { class: 'row between wrap' }, h('b', null, i.title), h('span', { class: 'muted small' }, 'Ends ' + niceDay(i.end_day) + (i.rest_days_inside ? ' (moved back ' + i.rest_days_inside + ' rest day' + (i.rest_days_inside === 1 ? '' : 's') + ')' : ''))),
    i.goals.map(goalLine),
    h('div', { class: 'row between wrap' }, h('span', { class: 'muted small' }, 'Unlocks: ' + i.reward.name + (i.reward.owned ? ' (you already have it)' : '')),
      h('button', { class: 'btn sm ghost', type: 'button', onclick: async () => { if (await confirmDialog('Leave ' + i.title + '?', 'Nothing is lost. Your study still counts everywhere else, and you can join again any time.', 'Leave event')) await act(null, async () => { await api.post('/api/game/events/instances/' + i.id + '/leave'); reload(); }, 'You left the event.'); } }, 'Leave'))));
  const full = ev.active.length >= ev.max_active;
  const cat = ev.catalogue.map((c) => h('div', { class: 'card flat stack', style: { gap: '8px' } },
    h('div', { class: 'row between wrap' }, h('b', null, c.title), badge(c.study_days + ' study days')),
    h('p', { class: 'muted small', style: { margin: 0 } }, c.blurb),
    h('ul', { class: 'kmlist small' }, c.goals.map((g) => h('li', null, g.target + ' ' + g.label))),
    h('div', { class: 'row between wrap' }, h('span', { class: 'small' }, 'Cosmetic: ' + c.reward.name + (c.reward.owned ? ' (owned)' : '')),
      c.active ? badge('In progress', 'info') : h('button', { class: 'btn sm soft', type: 'button', disabled: full, title: full ? 'You can run ' + ev.max_active + ' at once' : '', onclick: async (e) => { await act(e.currentTarget, async () => { await api.post('/api/game/events/' + c.key + '/join'); reload(); }, 'Joined ' + c.title + '. Only study from now on counts.'); } }, 'Join'))));
  const hist = ev.history.length ? h('details', null, h('summary', { class: 'small' }, 'Past events (' + ev.history.length + ')'),
    h('ul', { class: 'kmlist small', style: { marginTop: '8px' } }, ev.history.map((i) => h('li', null, h('b', null, i.title), ' - ', badge(EV_STATE[i.state][0], EV_STATE[i.state][1]), ' ', niceDay(i.start_day) + ' to ' + niceDay(i.end_day), i.reward_granted ? ' - unlocked ' + i.reward.name : '')))) : null;
  return section('Themed events (optional)', h('div', { class: 'stack', style: { gap: '14px' } },
    h('p', { class: 'muted small', style: { margin: 0 } }, ev.rules),
    ev.active.length ? h('div', { class: 'grid g2', style: { gap: '12px' } }, active) : null,
    full ? h('p', { class: 'muted small', style: { margin: 0 } }, 'You are running ' + ev.max_active + ' events, the most at once. Finish or leave one to join another.') : null,
    h('div', { class: 'grid g2', style: { gap: '12px' } }, cat), hist));
}
