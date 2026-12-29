import { h, api, confirmDialog } from '../kit.js';

// One writer per open tab. A late response cannot acknowledge a newer edit.
export function examDraft(id, { position, onClosed, reload }) {
  const url = '/api/attempts/' + id;
  const writer = Array.from(crypto.getRandomValues(new Uint32Array(4)), n => n.toString(16).padStart(8, '0')).join('');
  const changed = new Map();
  const message = h('span', { role: 'status', 'aria-live': 'polite' });
  const action = h('button', { type: 'button', class: 'btn sm soft', hidden: true, onclick: retry });
  const status = h('div', { class: 'row wrap exam-save small' }, message, action);
  let revision = 0, sequence = 0, edit = 0, saved = 0, delay, busy = false;
  let closed = false, conflict = false, submitting = false, failed = false;
  function show(text, button) {
    message.textContent = text;
    action.hidden = !button;
    action.textContent = button || '';
    status.classList.toggle('exam-save-warning', !!button);
  }
  function init(attempt) {
    clearTimeout(delay);
    changed.clear();
    revision = attempt.revision || 0;
    saved = edit;
    closed = attempt.state !== 'in_progress';
    conflict = failed = false;
    show(revision ? 'Changes saved' : 'Answers save automatically');
  }
  function update(key, value) {
    if (closed || submitting) return;
    edit++;
    if (key !== undefined) changed.set(String(key), value);
    if (conflict) return;
    clearTimeout(delay);
    if (!failed) show('Saving…');
    delay = setTimeout(save, 550);
  }
  function payload() {
    return { ...position(), answers: Object.fromEntries(changed), revision, writer, sequence: ++sequence };
  }
  function failure(e, sending) {
    if (e.data?.conflict) {
      conflict = true;
      show('A newer draft exists. Copy any text you want to keep before loading it.', 'Load saved draft');
    } else if (e.data?.attempt && e.data.attempt.state !== 'in_progress') {
      closed = true;
      onClosed(e.data.attempt);
    } else {
      failed = true;
      show((sending ? 'Submission unconfirmed. ' : 'Changes unsaved. ') +
        (e.message || 'Check your connection.') + ' Keep this page open.', 'Retry save');
    }
  }
  async function retry() {
    if (!conflict) return save();
    if (await confirmDialog('Load the saved draft?', 'Any unsaved edits in this tab will be replaced.', 'Load saved draft')) {
      await reload();
    }
  }
  async function save() {
    clearTimeout(delay);
    if (closed || conflict || submitting || busy || (edit === saved && !failed)) return;
    const sent = edit;
    busy = true;
    show('Saving…');
    try {
      const result = await api.put(url + '/answers', payload());
      if (closed || submitting || conflict) return;
      revision = result.revision;
      saved = sent;
      failed = false;
      if (saved === edit) {
        changed.clear();
        show('Changes saved');
      }
    } catch (e) {
      if (!closed && !submitting) failure(e, false);
    } finally {
      busy = false;
      if (!closed && !submitting && !conflict && sent !== edit) save();
    }
  }
  // Only changed answers travel on page exit, to keep the browser's keepalive body small.
  function flush() {
    clearTimeout(delay);
    if (closed || conflict || submitting || saved === edit) return;
    fetch(url + '/answers', {
      method: 'PUT', keepalive: true, credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'lumen', 'X-TZ-Offset': String(new Date().getTimezoneOffset()) },
      body: JSON.stringify(payload())
    }).catch(() => {});
  }
  function online() { if (failed) save(); }
  // A tab switch is not an exit. Wait for confirmation so returning students see the
  // actual save state. pagehide still sends the latest edits if the page goes away.
  function visibility() {
    if (document.visibilityState === 'hidden' && edit !== saved && !failed) save();
  }
  window.addEventListener('online', online);
  window.addEventListener('beforeunload', flush);
  window.addEventListener('pagehide', flush);
  document.addEventListener('visibilitychange', visibility);
  function dispose() {
    flush();
    closed = true;
    window.removeEventListener('online', online);
    window.removeEventListener('beforeunload', flush);
    window.removeEventListener('pagehide', flush);
    document.removeEventListener('visibilitychange', visibility);
  }
  async function submit() {
    if (closed || submitting || conflict) return;
    clearTimeout(delay);
    submitting = true;
    show('Submitting…');
    try {
      const result = await api.post(url + '/submit', payload());
      closed = true;
      return result.attempt;
    } catch (e) {
      if (!closed) failure(e, true);
    } finally {
      submitting = false;
    }
  }
  return { init, update, save, submit, dispose, status };
}
