import { h, icon, api, S, live, pageHead, section, tile, badge, fmtMin, todayStr, emptyState, toast, act, formModal, subjectOptions, field, addDays } from '../kit.js';
import { musicButton } from '../music.js';
import { growingPlant, setStage, gardenRow } from '../garden.js';
import { startFocus } from '../focus-start.mjs';
import { onLeave } from '../state.js';
import { ring } from '../charts.js';
import { G, celebrate } from '../game.js';
import { BG } from './quests.js';

const clock = (sec) => { sec = Math.max(0, Math.round(sec)); const m = Math.floor(sec / 60), s = sec % 60; return String(m).padStart(2, '0') + ':' + String(s).padStart(2, '0'); };
let plan = { round: 1, routine: null, breakEnd: null };   // routine rounds and breaks are guidance only: the server records focus sessions

export function focusView() {
  const root = h('div', { class: 'view stack', style: { gap: '20px' } });
  let stopped = false;
  let timer = null, state = null, fetchedAt = 0, hist = null, busy = false;
  const stageBg = () => { const eq = (G.summary && G.summary.rewards || []).find((r) => r.type === 'focusbg' && r.equipped); return eq ? BG[eq.key] : null; };
  const remaining = () => { if (!state || !state.session) return 0; const s = state.session; return s.status === 'running' ? s.remaining_sec - (Date.now() - fetchedAt) / 1000 : s.remaining_sec; };

  async function load() {
    if (stopped) return;
    try {
      state = await api.get('/api/focus/state?history=1');
      hist = state.history ?? await api.get('/api/focus/history');
      if (stopped) return;
      fetchedAt = Date.now();
      paint();
    }
    catch (e) { root.replaceChildren(h('div', { class: 'empty' }, h('h3', null, 'Focus Room did not load'), h('p', null, e.message), h('button', { class: 'btn soft', onclick: load }, 'Try again'))); }
  }
  function startForm(preset) {
    const subj = h('select', null, h('option', { value: '' }, 'No subject'), ...subjectOptions(S.subjects).map(([v, l]) => h('option', { value: v }, l)));
    const label = h('input', { type: 'text', maxlength: 80, placeholder: 'What will you work on?' });
    const mins = h('input', { type: 'number', min: 5, max: 180, value: preset ? preset.focus_min : 25 });
    const err = h('p', { class: 'err', role: 'status' });
    const go = h('button', { class: 'btn', onclick: async () => {
      err.className = 'small muted';
      err.textContent = 'Starting your timer…';
      go.disabled = true;
      try {
        await startFocus(api, S.user.id, {
          minutes: Number(mins.value), subject_id: subj.value ? Number(subj.value) : null,
          label: label.value, client_id: 'c' + Date.now() + Math.random().toString(36).slice(2, 8),
          routine_id: preset?.id
        }, () => !stopped && go.isConnected);
        if (stopped) return;
        plan.routine = preset || null; if (!plan.routine) plan.round = 1; plan.breakEnd = null; await load();
      } catch (e) {
        if (stopped) return;
        err.className = 'err';
        err.textContent = e.data?.code === 'snapshot_conflict'
          ? 'Your timer could not start because other changes were being saved. Your settings are still here. Try Start focus again.'
          : e.message;
        go.disabled = false;
      }
    } }, icon('play', 16), 'Start focus');
    const presets = h('div', { class: 'presets' }, [15, 25, 45, 60].map((m) => h('button', { class: 'chip', onclick: () => { mins.value = m; } }, m + ' min')));
    return h('div', { class: 'stage', style: { '--stage': stageBg() } },
      h('h2', null, 'Ready when you are'), h('p', { class: 'muted', style: { maxWidth: '44ch' } }, 'Time is measured on the server, so refreshing or closing the tab will not lose your session.'),
      h('div', { class: 'stack', style: { width: 'min(440px,100%)', textAlign: 'left' } }, field('Subject', subj), field('Focus on', label), field('Minutes (5 to 180)', mins), presets, err, go));
  }
  function runningView() {
    const s = state.session, paused = s.status === 'paused';
    const big = h('div', { class: 'bigtime', 'aria-live': 'off' }, clock(remaining()));
    const rg = h('div', { id: 'focusring' });
    const plant = growingPlant();
    const drawRing = () => { const pct = 1 - Math.max(0, remaining()) / s.planned_sec; rg.replaceChildren(ring(Math.min(1, pct), { size: 220, label: 'Progress', sub: paused ? 'Paused' : 'Focusing', color: 'var(--accent)' })); setStage(plant, Math.min(0.99, pct)); };
    drawRing();
    timer = setInterval(() => { const r = remaining(); big.textContent = clock(r); drawRing(); document.title = (paused ? 'Paused ' : '') + clock(r) + ' - Lumen'; if (r <= 0 && !paused && !busy) { busy = true; finish(true); } }, 1000);
    onLeave(() => { clearInterval(timer); document.title = 'Lumen - your personal study space'; });
    return h('div', { class: 'stage', style: { '--stage': stageBg() } },
      h('div', { class: 'row' }, badge(s.label || 'Focus', 'info'), s.subject_id ? badge((S.subjects.find((x) => x.id === s.subject_id) || {}).name || '') : null, plan.routine ? badge('Round ' + plan.round + ' of ' + plan.routine.rounds) : null),
      h('div', { class: 'focus-grow' }, rg, h('div', { class: 'gplant-box' + (paused ? ' paused' : '') }, plant, h('span', { class: 'small muted' }, 'Your plant grows while you focus'))), big,
      h('div', { class: 'row wrap', style: { justifyContent: 'center' } },
        h('button', { class: 'btn soft', onclick: async (e) => { await act(e.target, async () => { await api.post('/api/focus/' + s.id + '/' + (paused ? 'resume' : 'pause')); clearInterval(timer); await load(); }); } }, icon(paused ? 'play' : 'timer', 16), paused ? 'Resume' : 'Pause'),
        h('button', { class: 'btn', onclick: () => finish(false) }, icon('check', 16), 'Finish'),
        h('button', { class: 'btn ghost', onclick: async (e) => { if (!window.confirm('Cancel this session? Nothing will be recorded.')) return; await act(e.target, async () => { await api.post('/api/focus/' + s.id + '/cancel'); clearInterval(timer); await load(); }, 'Session cancelled.'); } }, 'Cancel')),
      h('p', { class: 'muted small' }, 'Progression needs at least 80% of the planned time and 10 minutes. Shorter sessions are still saved as study time.'));
  }
  async function finish(auto) {
    const s = state.session; clearInterval(timer);
    try {
      const r = await api.post('/api/focus/' + s.id + '/finish', { automatic: auto });
      busy = false;
      if (r.deferred || r.duplicate) return load();
      toast(auto ? 'Time is up. Session saved.' : (r.counted ? 'Session saved and counted.' : 'Session saved.'));
      if (r.note && !r.counted) toast(r.note);
      if (plan.routine && plan.routine.break_min > 0 && plan.round < plan.routine.rounds) plan.breakEnd = Date.now() + plan.routine.break_min * 60000;
      await load();
    } catch (e) { busy = false; toast(e.message, true); await load(); }
  }
  function breakView() {
    const big = h('div', { class: 'bigtime' }, clock((plan.breakEnd - Date.now()) / 1000));
    timer = setInterval(() => { const r = (plan.breakEnd - Date.now()) / 1000; big.textContent = clock(r); if (r <= 0) { clearInterval(timer); paint(); } }, 1000);
    onLeave(() => clearInterval(timer));
    return h('div', { class: 'stage', style: { '--stage': stageBg() } }, h('h2', null, 'Break'), big, h('p', { class: 'muted' }, 'Stand up, drink some water, look away from the screen.'),
      h('div', { class: 'row' }, h('button', { class: 'btn', onclick: e => { clearInterval(timer); e.currentTarget.disabled = true; startNext(); } }, 'Start round ' + (plan.round + 1)), h('button', { class: 'btn ghost', onclick: () => { clearInterval(timer); plan = { round: 1, routine: null, breakEnd: null }; paint(); } }, 'I am done')));
  }
  async function startNext() {
    const r = plan.routine, next = plan.round + 1;
    try {
      await startFocus(api, S.user.id, {
        minutes: r.focus_min, routine_id: r.id || undefined, label: 'Round ' + next,
        client_id: 'c' + Date.now() + Math.random().toString(36).slice(2, 8)
      }, () => !stopped && plan.routine === r);
      if (plan.routine === r) {
        plan.round = next;
        plan.breakEnd = null;
      }
      await load();
    } catch (e) {
      if (stopped) return;
      toast(e.message, true);
      await load();
    }
  }
  function routines() {
    const tpl = state.templates.map((t) => ({ ...t, id: null }));
    const mine = state.routines;
    const card = (r) => h('button', { class: 'libcard', onclick: () => { plan = { round: 1, routine: r, breakEnd: null }; root.replaceChildren(page(startForm(r))); } }, h('b', null, r.name), h('span', { class: 'muted small' }, r.focus_min + ' min focus, ' + r.break_min + ' min break, ' + r.rounds + ' rounds'));
    return section('Routines', h('div', { class: 'stack' }, h('div', { class: 'libgrid' }, [...mine, ...tpl].map(card)), h('div', { class: 'row' }, h('button', { class: 'btn soft sm', onclick: () => formModal('New routine', [
      { key: 'name', label: 'Name', type: 'text', max: 60, required: true }, { key: 'focus_min', label: 'Focus minutes', type: 'number', value: 25, min: 5, max: 180 }, { key: 'break_min', label: 'Break minutes', type: 'number', value: 5, min: 0, max: 60 }, { key: 'rounds', label: 'Rounds', type: 'number', value: 4, min: 1, max: 12 }],
      async (v) => { await api.post('/api/routines', v); toast('Routine saved.'); load(); }) }, icon('plus', 15), 'New routine'), mine.length ? h('span', { class: 'muted small' }, 'Yours first, then starter templates.') : h('span', { class: 'muted small' }, 'The routines shown are starter templates, not your history.'))));
  }
  function garden() {
    const weekAgo = addDays(todayStr(), -6), n = hist.sessions.filter((x) => x.status === 'done' && x.credited_sec >= 60 && x.day >= weekAgo).length;
    return section('Your focus garden', h('div', { class: 'stack', style: { gap: '8px' } },
      n ? gardenRow(n) : null,
      h('p', { class: n ? 'small' : 'muted', style: { margin: 0 } }, n ? n + ' flower' + (n === 1 ? '' : 's') + ' this week - one for every focus session you finished.' + (n > 14 ? ' (Showing 14.)' : '') : 'Finish a focus session and your first flower grows here.')));
  }
  function history() {
    const days = hist.days, mx = Math.max(30, ...days.map((d) => d.minutes));
    return section('Last 14 days', h('div', { class: 'stack' }, hist.totalMinutes ? h('div', { class: 'weekbars' }, days.map((d) => h('div', { class: d.day === todayStr() ? 'today' : '', title: d.day + ': ' + d.minutes + ' min' }, h('i', { class: d.minutes ? 'on' : '', style: { height: Math.max(5, d.minutes / mx * 100) + '%' } }), h('span', null, d.day.slice(8))))) : h('p', { class: 'muted' }, 'No focus time recorded in the last 14 days.'),
      hist.bySubject.length ? h('div', { class: 'row wrap' }, hist.bySubject.map((b) => badge(b.name + ' ' + fmtMin(b.minutes)))) : null,
      hist.sessions.length ? h('div', { class: 'list' }, hist.sessions.slice(0, 8).map((x) => h('div', { class: 'li' }, h('div', { class: 'grow' }, h('b', null, x.label || 'Focus session'), h('span', { class: 'muted small' }, [x.subject, x.day].filter(Boolean).join(' - '))), badge(fmtMin(Math.round(x.credited_sec / 60)), x.status === 'done' ? 'good' : '')))) : null));
  }
  const page = (main) => h('div', { class: 'stack', style: { gap: '20px' } }, main);
  function paint() {
    clearInterval(timer);
    const head = pageHead({ dept: 'focus', title: 'Focus Room', sub: 'One block of focused time at a time.', actions: [musicButton({ label: true, size: 15 }), h('a', { class: 'btn soft', href: '#/focus/flight' }, icon('send', 15), 'Take a focus flight')] });
    const tiles = h('div', { class: 'tiles' }, tile('Today', fmtMin(state.today.minutes) === '-' ? '0m' : fmtMin(state.today.minutes), state.today.sessions + ' session' + (state.today.sessions === 1 ? '' : 's')), tile('This week', fmtMin(hist.weekMinutes) === '-' ? '0m' : fmtMin(hist.weekMinutes), state.weeklyGoalMin ? 'Goal ' + fmtMin(state.weeklyGoalMin) : 'No weekly goal set'), tile('Last 14 days', fmtMin(hist.totalMinutes) === '-' ? '0m' : fmtMin(hist.totalMinutes), 'recorded'));
    let main;
    if (state.session) main = runningView();
    else if (plan.breakEnd && plan.breakEnd > Date.now()) main = breakView();
    else main = startForm(null);
    root.replaceChildren(...[head, main, tiles, state.session ? null : garden(), state.session ? null : routines(), history()].filter(Boolean));   // replaceChildren would print 'null'
  }
  load(); onLeave(() => { stopped = true; clearInterval(timer); });
  return root;
}
