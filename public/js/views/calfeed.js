// Calendar subscription card: lets a learner see Planner classes, deadlines and exams in Google/Apple/Outlook calendars.
// The server stores only a hash of the link's secret, so the full link is shown once, right after it is created.
import { h, section, badge, toast, api, confirmDialog, fmtDate, ago } from '../kit.js';

const kids = (...xs) => xs.flat(Infinity).filter((x) => x !== null && x !== undefined && x !== false);

export function calendarFeedCard() {
  const body = h('div', { class: 'stack' });
  const card = section('Calendar subscription', body);
  card.setAttribute('aria-label', 'Calendar subscription');
  let status = { enabled: false }, fresh = null, busy = false;

  const intro = () => h('div', { class: 'stack' },
    h('p', { class: 'muted' }, 'Show your Lumen plans in Google Calendar, Apple Calendar or Outlook. It is read-only: changes you make in Lumen appear there; nothing flows back.'),
    h('p', { class: 'small' }, h('b', null, 'Included: '), 'Planner classes and events (from 30 days ago to 6 months ahead), open exams, assignments, tasks and deadlines that have a date, and subject exam dates. Each shows its title, subject name, date and time.'),
    h('p', { class: 'small' }, h('b', null, 'Never included: '), 'notes, journal entries, marks, check-ins, flashcards, files or anything else you have written. Finished tasks drop off.'));

  async function doCreate(rotate) {
    if (busy) return;
    if (rotate && !(await confirmDialog('Make a new link?', 'Your current link will stop working straight away. Any calendar that uses it will stop updating until you subscribe again with the new link.', 'Make new link'))) return;
    busy = true; paint();
    try { const r = await api.post('/api/calendar-feed'); fresh = location.origin + r.url_path; status = { enabled: r.enabled, created_at: r.created_at, last_used_at: r.last_used_at }; toast(rotate ? 'New link ready. The old one no longer works.' : 'Calendar link ready.'); }
    catch (e) { toast(e.message || 'Could not create the link.', true); }
    busy = false; paint();
    const inp = card.querySelector('input[name="calfeed-url"]'); if (inp) { inp.focus(); inp.select(); }
  }
  async function doOff() {
    if (busy) return;
    if (!(await confirmDialog('Turn off the calendar link?', 'The link will stop working. Calendars subscribed to it will stop updating, and may keep showing old entries until you remove the subscription there.', 'Turn off'))) return;
    busy = true; paint();
    try { status = await api.del('/api/calendar-feed'); fresh = null; toast('Calendar link turned off.'); }
    catch (e) { toast(e.message || 'Could not turn the link off.', true); }
    busy = false; paint();
  }
  async function copy(inp) {
    try { await navigator.clipboard.writeText(inp.value); toast('Link copied.'); }
    catch { inp.focus(); inp.select(); toast('Press Ctrl+C (or Cmd+C) to copy the selected link.'); }
  }

  function linkBox() {
    if (!fresh) return null;
    const inp = h('input', { type: 'text', name: 'calfeed-url', id: 'calfeed-url', readonly: true, value: fresh, spellcheck: 'false', autocomplete: 'off', style: { flex: '1 1 260px', minWidth: '0' }, onfocus: (e) => e.target.select() });
    return h('div', { class: 'stack' },
      h('label', { for: 'calfeed-url', class: 'small' }, h('b', null, 'Your private calendar link'), ' (shown only now; copy it before leaving this page)'),
      h('div', { class: 'row wrap' }, inp, h('button', { type: 'button', class: 'btn soft', 'aria-label': 'Copy calendar link', onclick: () => copy(inp) }, 'Copy')),
      h('ul', { class: 'small', style: { margin: 0, paddingLeft: '18px' } },
        h('li', null, h('b', null, 'Google Calendar'), ' (on a computer): Other calendars, then +, then From URL. Paste the link.'),
        h('li', null, h('b', null, 'Apple Calendar'), ': File, then New Calendar Subscription. Paste the link.'),
        h('li', null, h('b', null, 'Outlook'), ': Add calendar, then Subscribe from web. Paste the link.')));
  }

  function paint() {
    const st = status.enabled
      ? h('p', { class: 'row wrap small', style: { gap: '8px' } }, badge('On', 'good'),
          status.created_at ? 'Link made ' + fmtDate(status.created_at) + '.' : null,
          status.last_used_at ? 'Last fetched by a calendar ' + ago(status.last_used_at) + '.' : 'Not fetched by a calendar yet.')
      : h('p', { class: 'row wrap small', style: { gap: '8px' } }, badge('Off'), 'No calendar link is active.');
    const lost = status.enabled && !fresh ? h('p', { class: 'muted small' }, 'For your security the link cannot be shown again. If you have lost it, make a new link (the old one will stop working).') : null;
    const actions = h('div', { class: 'row wrap' }, kids(
      !status.enabled ? h('button', { type: 'button', class: 'btn', disabled: busy, onclick: () => doCreate(false) }, 'Create link') : null,
      status.enabled ? h('button', { type: 'button', class: 'btn soft', disabled: busy, 'aria-label': 'Make a new calendar link; the old link stops working', onclick: () => doCreate(true) }, 'New link') : null,
      status.enabled ? h('button', { type: 'button', class: 'btn ghost', disabled: busy, 'aria-label': 'Turn off the calendar link', onclick: doOff }, 'Turn off') : null));
    const notes = h('p', { class: 'muted small' }, 'Calendar apps refresh subscriptions on their own schedule, often every few hours, so new items can take a while to appear. Anyone who has the link can see these titles and times: keep it private, and make a new link if it may have been shared.');
    body.replaceChildren(...kids(intro(), h('div', { role: 'status', 'aria-live': 'polite' }, st), lost, linkBox(), actions, notes));
  }

  paint();
  api.get('/api/calendar-feed').then((s) => { status = s; paint(); }, (e) => { body.replaceChildren(...kids(intro(), h('p', { class: 'err', role: 'alert' }, e.message || 'Could not load the calendar link status.'))); });
  return card;
}
