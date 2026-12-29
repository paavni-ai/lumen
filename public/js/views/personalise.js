import { h, icon, api, S, pageHead, section, badge, toast, act, field, seg, formModal, niceDay, todayStr, addDays } from '../kit.js';
import { applyTheme, go, clearStudyTab } from '../state.js';
import { refreshGame, G } from '../game.js';
import { educationFields, examFields, prefsFields } from './forms.js';
import { THEMES } from '../curricula.js';
import { layoutModal } from '../widgets.js';
import { calendarFeedCard } from './calfeed.js';
import { worldsCard, WORLDS } from '../worlds.js';
import { applyWorldExtras } from '../worldfx.js';
import { musicButton, musicState } from '../music.js';
import { redressAll } from '../companion.js';

const parse = (v, d) => { if (v && typeof v === 'object') return v; try { return JSON.parse(v || ''); } catch { return d; } };
const ACCENTS = ['#7c5cff', '#ff5fa2', '#2f7bff', '#12b886', '#ff9a1f', '#f0544f', '#4c5fd7', '#1fb5d4'];
const WD = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

function toggleRow(label, hint, value, onChange) {
  const el = h('input', { type: 'checkbox', checked: !!value, onchange: (e) => onChange(e.target.checked, e.target) });
  return h('label', { class: 'check', style: { alignItems: 'flex-start' } }, el, h('span', null, h('b', null, label), h('span', { class: 'muted small', style: { display: 'block' } }, hint)));
}
function passwordCard() {
  const cur = h('input', { type: 'password', autocomplete: 'current-password' }), nxt = h('input', { type: 'password', autocomplete: 'new-password' });
  const err = h('div', { class: 'err', role: 'alert' });
  const btn = h('button', { class: 'btn soft', onclick: async () => { err.textContent = ''; btn.disabled = true; try { await api.put('/api/account/password', { current: cur.value, next: nxt.value }); cur.value = nxt.value = ''; toast('Password changed.'); } catch (e) { err.textContent = e.message; } btn.disabled = false; } }, 'Change password');
  return section('Password', h('div', { class: 'stack' }, h('div', { class: 'grid g2' }, field('Current password', cur), field('New password', nxt, 'At least 8 characters')), err, h('div', null, btn)));
}
async function downloadExport(btn) {
  await act(btn, async () => {
    const data = await api.get('/api/account/export');
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const a = h('a', { href: URL.createObjectURL(blob), download: 'lumen-export-' + todayStr() + '.json' }); document.body.append(a); a.click(); a.remove();
  }, 'Export downloaded.');
}
function deleteAccount() {
  formModal('Delete your account', [
    { key: 'password', label: 'Your password', type: 'password', required: true },
    { key: 'confirm', label: 'Type DELETE to confirm', type: 'text', required: true },
  ], async (v) => { await api.del('/api/account', { password: v.password, confirm: v.confirm }); clearStudyTab(); toast('Account deleted.'); setTimeout(() => { location.hash = '#/login'; location.reload(); }, 600); },
  { submit: 'Delete everything', danger: true, note: 'This permanently deletes your profile, notes, cards, tasks, attempts, uploaded files and progress. It cannot be undone. Export your data first if you want a copy.' });
}

export function personaliseView() {
  const d = { ...S.profile, learning_prefs: { ...(S.profile.learning_prefs || {}) }, tutor: { ...(S.profile.tutor || {}) } };
  let name = S.user.name, prefs = parse(S.profile.prefs, {}), gp = { ...(G.summary ? G.summary.prefs : { enabled: true, celebrate: true, reduced_motion: false, quiet: false, reminders: false, rest_weekdays: [], weekly_goal_min: null }) };
  let restDays = [];
  const root = h('div', { class: 'view stack', style: { gap: '20px', maxWidth: '860px' } });

  async function savePrefs(patch, okMsg) { const r = await api.put('/api/prefs', patch); prefs = r.prefs; S.profile.prefs = JSON.stringify(r.prefs); if ('accent' in patch) { S.profile.accent = patch.accent; applyTheme(); } if (okMsg) toast(okMsg); }
  async function saveGame(patch, okMsg) { const r = await api.put('/api/game/prefs', patch); gp = r.prefs; S.gam = gp; await refreshGame(); applyTheme(); if (okMsg) toast(okMsg); draw(); }

  async function loadRest() { try { restDays = (await api.get('/api/game/rest')).days; } catch { restDays = []; } draw(); }
  function draw() {
    const err = h('div', { class: 'err', role: 'alert' });
    const save = h('button', { class: 'btn', onclick: async () => {
      err.textContent = ''; save.disabled = true;
      try {
        const { country, region, institution, board, curriculum, level, exam_system, grading_system, language, learning_prefs, weekly_hours, theme, tutor } = d;
        const r = await api.put('/api/profile', { name, country, region, institution, board, curriculum, level, exam_system, grading_system, language, learning_prefs, weekly_hours, theme, tutor });
        S.profile = r.profile; S.user.name = name; applyTheme(); toast('Settings saved.');
      } catch (e) { err.textContent = e.message; }
      save.disabled = false;
    } }, 'Save education settings');

    const rd = prefs.reading || {};
    const saveReading = async (patch) => { await savePrefs({ reading: patch }); applyTheme(); };
    const reading = section('Reading comfort', h('div', { class: 'stack' },
      h('p', { class: 'muted small', style: { margin: 0 } }, 'Make text easier on your eyes. These change the whole app straight away and are saved to your account.'),
      field('Text size', (() => { const s = seg([['s', 'Small'], ['m', 'Medium'], ['l', 'Large'], ['xl', 'Extra large']], rd.size || 'm', (v) => saveReading({ size: v })); s.setAttribute('aria-label', 'Text size'); return s; })()),
      field('Line spacing', (() => { const s = seg([['normal', 'Normal'], ['relaxed', 'Relaxed'], ['wide', 'Wide']], rd.spacing || 'normal', (v) => saveReading({ spacing: v })); s.setAttribute('aria-label', 'Line spacing'); return s; })()),
      toggleRow('Easy-read font', 'A plain, wide-set font with extra letter and word spacing, which many readers with dyslexia find easier.', rd.font === 'easy', (v) => saveReading({ font: v ? 'easy' : 'default' })),
      h('p', { class: 'small muted', style: { margin: 0 } }, 'Tip: notes and flashcards have a "Read aloud" button that uses your device\'s own voice.')));
    const worlds = worldsCard(prefs.world || 'none', async (key) => {
      try { await savePrefs({ world: key }); } catch (e) { toast(e.message, true); return; }
      // never pretend: if the server did not store it, say why instead of 'World changed'
      if ((prefs.world || 'none') !== key) { toast('The world could not be saved. Lumen\'s server is older than this page - restart Lumen (stop it, then npm start) and try again.', true); return; }
      applyTheme(); applyWorldExtras(); redressAll(); toast(key === 'none' ? 'Back to classic Lumen.' : 'Welcome to ' + (WORLDS.find((w) => w.key === key) || {}).name + '.'); draw();
    });
    const thought = section('Thought for today', h('div', { class: 'stack' },
      toggleRow('Show a thought for today', 'A short, kind message from Lumi the first time you open Home each day. It closes by itself.', prefs.motivation !== false, async (v) => { await savePrefs({ motivation: v }); applyTheme(); draw(); }),
      h('div', null, h('button', { class: 'btn sm soft', type: 'button', onclick: () => import('../motivation.js').then((m) => m.showMotivationNow({ world: prefs.world, name: (S.user.name || '').split(' ')[0] })) }, "Show today's message"))));
    const music = section('Music', h('div', { class: 'stack' },
      h('p', { class: 'muted small', style: { margin: 0 } }, 'Gentle background music for studying: soft keys, a music box, rain, slow waves and more. Your browser makes it as it plays, so nothing is downloaded. It only plays when you press play.'),
      h('div', { class: 'row', style: { gap: '12px', flexWrap: 'wrap' } }, musicButton({ label: true }), h('span', { class: 'small muted' }, 'Last track: ' + musicState().name))));
    const appearance = section('Appearance', h('div', { class: 'stack' },
      h('div', null, h('b', { class: 'small' }, 'Theme'), h('div', { class: 'row wrap', style: { marginTop: '8px' } }, THEMES.map(([k, label, col]) => h('button', { 'aria-pressed': String(d.theme === k), class: 'swatch' + (d.theme === k ? ' on' : ''), title: label, 'aria-label': label, style: { background: col }, onclick: async () => { d.theme = k; S.profile.theme = k; applyTheme(); try { await api.put('/api/profile', { theme: k }); } catch (e) { toast(e.message, true); } draw(); } })))),
      h('div', null, h('b', { class: 'small' }, 'Accent colour'), h('div', { class: 'row wrap', style: { marginTop: '8px' } },
        h('button', { class: 'chip' + (!S.profile.accent ? ' on' : ''), onclick: async () => { await act(null, () => savePrefs({ accent: null }, 'Using the theme colour.')); draw(); } }, 'Theme default'),
        ACCENTS.map((c) => h('button', { 'aria-pressed': String(S.profile.accent === c), class: 'swatch' + (S.profile.accent === c ? ' on' : ''), style: { background: c, width: '34px', height: '34px' }, 'aria-label': 'Accent ' + c, onclick: async () => { await act(null, () => savePrefs({ accent: c }, 'Accent updated.')); draw(); } }))))));

    const layoutCard = section('Home layout', h('div', { class: 'stack' }, h('p', { class: 'muted' }, 'Choose which sections Home shows and in what order. It never deletes anything.'), h('div', null, h('button', { type: 'button', class: 'btn soft', onclick: async () => { const hm = await api.get('/api/home'); layoutModal(hm.widgets); } }, icon('gear', 16), 'Customise Home'))));
    const prog = section('Progression (XP, quests, badges)', h('div', { class: 'stack' },
      toggleRow('Show progression', 'XP, levels, quests, streaks and badges. Turn it off and they disappear everywhere. Your study records are never affected.', gp.enabled, (v) => saveGame({ enabled: v })),
      gp.enabled ? toggleRow('Celebrations', 'Small pop-ups when you earn XP, finish a quest or unlock a badge.', gp.celebrate, (v) => saveGame({ celebrate: v })) : null,
      gp.enabled ? toggleRow('Quiet mode', 'No celebration pop-ups at all, even when enabled above.', gp.quiet, (v) => saveGame({ quiet: v })) : null,
      toggleRow('Reduce motion', 'Switches off animation across the app.', gp.reduced_motion, (v) => saveGame({ reduced_motion: v })),
      toggleRow('Show Lumi', 'Your little study companion in the sidebar (a floating bubble on phones). Purely for fun.', gp.companion !== false, async (v) => { await saveGame({ companion: v }); go(location.hash || '#/settings'); }),
      gp.enabled ? h('div', { class: 'stack' },
        field('Weekly study goal (minutes)', (() => { const i = h('input', { type: 'number', min: 30, max: 3000, value: gp.weekly_goal_min ?? '', placeholder: 'Not set' }); i.onchange = async () => { try { await saveGame({ weekly_goal_min: i.value === '' ? null : Number(i.value) }, 'Weekly goal saved.'); } catch (e) { toast(e.message, true); } }; return i; })(), 'Your own target. It is never a requirement and missing it costs nothing.'),
        h('div', null, h('b', { class: 'small' }, 'Regular rest days'), h('p', { class: 'muted small' }, 'Rest days never break a streak.'), h('div', { class: 'row wrap', style: { marginTop: '6px' } }, WD.map((w, i) => h('button', { class: 'chip' + (gp.rest_weekdays.includes(i) ? ' on' : ''), onclick: () => saveGame({ rest_weekdays: gp.rest_weekdays.includes(i) ? gp.rest_weekdays.filter((x) => x !== i) : [...gp.rest_weekdays, i] }) }, w)))),
        h('div', null, h('b', { class: 'small' }, 'Pause for a few days'), h('p', { class: 'muted small' }, 'Ill, travelling, exams finished? Pause your streak. It will not break.'),
          restDays.length ? h('p', { class: 'small' }, 'Paused: ' + restDays[0].day + (restDays.length > 1 ? ' to ' + restDays[restDays.length - 1].day : '')) : null,
          h('div', { class: 'row wrap', style: { marginTop: '6px' } }, [3, 7, 14].map((n) => h('button', { class: 'btn sm soft', onclick: async (e) => { await act(e.target, async () => { await api.post('/api/game/rest', { days: n }); await refreshGame(); await loadRest(); }, 'Paused for ' + n + ' days.'); } }, n + ' days')), restDays.length ? h('button', { class: 'btn sm ghost', onclick: async (e) => { await act(e.target, async () => { await api.post('/api/game/rest', { clear: true }); await refreshGame(); await loadRest(); }, 'Pause cleared.'); } }, 'End pause') : null))) : null));

    const notify = section('Reminders', h('div', { class: 'stack' },
      toggleRow('In-app reminders', 'A reminder appears under the bell when a task, exam or event you added is coming up. They are generated from your own dates only.', prefs.notify !== false, async (v) => { await act(null, () => savePrefs({ notify: v }, v ? 'Reminders on.' : 'Reminders off.')); draw(); }),
      field('How many days ahead', (() => { const s = h('select', null, [0, 1, 2, 3, 5, 7, 14].map((n) => h('option', { value: n, selected: (prefs.lead_days ?? 2) === n }, n === 0 ? 'On the day' : n + ' day' + (n === 1 ? '' : 's') + ' before'))); s.onchange = () => act(null, () => savePrefs({ lead_days: Number(s.value) }, 'Saved.')); return s; })()),
      browserReminders()));

    const edu = section('Your education', h('div', { class: 'stack' }, field('Display name', h('input', { type: 'text', value: name, maxlength: 80, oninput: (e) => (name = e.target.value) })), educationFields(d, draw), examFields(d), prefsFields(d),
      err, h('div', null, save)));

    const checkin = section('Wellbeing check-in', h('div', { class: 'stack' }, h('p', { class: 'muted' }, 'A private reflection on how studying feels for you. Optional, editable, and never used for grades or progression.'), h('div', null, h('a', { class: 'btn soft', href: '#/checkin' }, 'Open check-in'))));
    const data = section('Your data', h('div', { class: 'stack' }, h('p', { class: 'muted' }, 'Signed in as ' + S.user.email + '. Your records are private to this account. ', h('a', { href: '/privacy.html', target: '_blank', rel: 'noopener' }, 'Read the privacy notice'), '.'),
      h('div', null, h('a', { class: 'btn ghost', href: '#/trash' }, icon('trash', 15), 'Open the trash'), h('span', { class: 'small muted', style: { marginLeft: '10px' } }, 'Deleted items wait there for 30 days.')),
      h('div', { class: 'row wrap' }, h('button', { class: 'btn soft', onclick: (e) => downloadExport(e.currentTarget) }, icon('download', 16), 'Export my data'), h('button', { class: 'btn ghost', onclick: async () => { await api.post('/api/auth/logout'); S.user = null; location.hash = '#/login'; location.reload(); } }, icon('logout', 16), 'Sign out'), S.user.role === 'admin' ? null : h('button', { class: 'btn danger', onclick: deleteAccount }, icon('trash', 16), 'Delete account')),
      S.user.role === 'admin' ? h('p', { class: 'muted small' }, 'Administrator accounts cannot be deleted here.') : null));
    root.replaceChildren(pageHead({ dept: 'personal', title: 'Personalisation', sub: 'Make Lumen your own. Nothing here changes a grade.' }), appearance, worlds, music, reading, thought, layoutCard, prog, notify, calendarFeedCard(), edu, checkin, passwordCard(), data);
  }
  draw(); loadRest();
  return root;
}

// Browser pop-ups for the same reminders, opt-in and per browser (the permission belongs to this browser, not the account)
function browserReminders() {
  const box = h('div', { class: 'stack', style: { gap: '6px' } });
  const paint = async () => {
    const R = await import('../reminders.js');
    const perm = R.permission(), on = R.enabled();
    const msg = perm === 'unsupported' ? 'This browser cannot show pop-up notifications.' : perm === 'denied' ? 'Notifications are blocked for Lumen in this browser. Allow them in the browser\'s site settings, then come back.'
      : on ? 'On in this browser. While Lumen is open, new reminders also pop up (at most three at a time).' : 'Off. Pop-ups only appear while Lumen is open in this browser; nothing is sent by email or to your phone.';
    box.replaceChildren(h('b', { class: 'small' }, 'Pop-up reminders in this browser'), h('p', { class: 'muted small', style: { margin: 0 } }, msg),
      perm === 'unsupported' || perm === 'denied' ? h('span') : h('div', null, on
        ? h('button', { class: 'btn sm ghost', type: 'button', onclick: () => { R.disableReminders(); toast('Pop-ups off in this browser.'); paint(); } }, 'Turn off pop-ups')
        : h('button', { class: 'btn sm soft', type: 'button', onclick: async () => { const p = await R.enableReminders(); toast(p === 'granted' ? 'Pop-ups on in this browser.' : 'Notifications were not allowed.', p !== 'granted'); paint(); } }, 'Turn on pop-ups')));
  };
  paint();
  return box;
}
