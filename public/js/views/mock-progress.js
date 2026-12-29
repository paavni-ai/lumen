import { onLeave } from '../state.js';
import { h, api, section, ago, badge } from '../kit.js';
import { bar } from '../charts.js';

const attemptLink = id => '#/exams/attempt/' + id;
const plural = (n, unit) => n + ' ' + unit + (n === 1 ? '' : 's');

function resumeRow(item) {
  const marking = item.state === 'pending_marking';
  const deadline = item.deadline && new Date(item.deadline.replace(' ', 'T') + 'Z');
  const elapsed = item.elapsed;
  const action = marking ? 'Finish marking' : elapsed ? 'Check result' : 'Resume';
  const detail = marking ? plural(item.pending, 'answer') + ' to mark' :
    item.filled + ' of ' + item.count + ' answered · ' + item.flagged + ' flagged' +
    (elapsed ? ' · Check saved work' : ' · Question ' + item.position);
  const timing = deadline ? (elapsed ? 'Time elapsed' : 'Ends ' + deadline.toLocaleString(undefined, {
    day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit'
  })) : 'Untimed';
  return h('a', { class: 'mock-resume', href: attemptLink(item.id) },
    h('div', null, h('b', null, item.name), h('div', { class: 'small muted' },
      detail, ' · ', marking ? 'Started ' + ago(item.started) : timing)),
    h('span', { class: 'btn sm soft' }, action));
}

export function unfinishedMocks(packs, subject, onRefresh) {
  const host = h('div', { 'aria-live': 'polite' });
  let timer, disposed = false, revision = 0;
  // Anchor deadlines to the server response. A manual device clock change
  // cannot extend an exam or make the resume action disappear early.
  function render() {
    clearTimeout(timer);
    const rows = packs.flatMap(p => p.progress.unfinished.map(r => ({
      ...r, name: p.name, serverNow: p.progress.serverNow
    }))).sort((a,b) => b.id - a.id).slice(0, 3);
    host.hidden = !rows.length;
    if (!rows.length) { host.replaceChildren(); return; }
    const list = h('div', { class: 'mock-open' });
    const anchor = performance.now();
    const links = rows.map(resumeRow);
    const active = host.contains(document.activeElement) && document.activeElement.href;
    list.append(...links);
    host.replaceChildren(section('Continue a mock', list,
      [h('a', { class: 'small', href: '#/exams/history?subject=' + subject }, 'All attempts')]));
    if (active) Array.from(host.querySelectorAll('a')).find(link => link.href === active)?.focus({ preventScroll: true });
    function tick() {
      if (disposed) return;
      let next = Infinity;
      rows.forEach((row, i) => {
        if (!row.deadline || row.elapsed) return;
        const end = Date.parse(row.deadline.replace(' ', 'T') + 'Z');
        const ms = end - row.serverNow - (performance.now() - anchor);
        if (ms > 0) { next = Math.min(next, ms); return; }
        row.elapsed = true;
        links[i].replaceChildren(...resumeRow(row).childNodes);
      });
      if (Number.isFinite(next)) timer = setTimeout(tick, Math.ceil(next));
    }
    tick();
  }
  async function refresh() {
    if (disposed || !host.isConnected || document.visibilityState !== 'visible') return;
    const attempt = ++revision;
    try {
      const latest = await api.get('/api/subjects/' + subject + '/mock-exams');
      if (disposed || attempt !== revision || !host.isConnected) return;
      const workspace = host.closest('.mock-workspace');
      const selected = workspace?.querySelector('[aria-label="Mock pack"]')?.value;
      for (const pack of packs) {
        const fresh = latest.packs.find(p => p.key === pack.key);
        if (!fresh) continue;
        const changed = JSON.stringify(pack.progress.recent) !== JSON.stringify(fresh.progress.recent);
        Object.assign(pack, fresh);
        if (changed && pack.key === selected) {
          workspace.querySelector('.mock-report-wrap')?.replaceChildren(packProgress(pack, subject));
        }
      }
      render();
      onRefresh?.();
    } catch {
      // Keep the existing links and monotonic deadline running while offline.
      if (!disposed && attempt === revision && !host.querySelector('[role=status]')) {
        host.hidden = false;
        host.append(h('p', { class: 'small muted', role: 'status' }, 'Could not refresh mock progress. Showing the last saved update.'));
      }
    }
  }
  render();
  document.addEventListener('visibilitychange', refresh);
  window.addEventListener('online', refresh);
  onLeave(() => {
    disposed = true;
    clearTimeout(timer);
    document.removeEventListener('visibilitychange', refresh);
    window.removeEventListener('online', refresh);
  });
  return host;
}

function coverageText(counts) {
  return plural(counts.freshPrompts, 'fresh prompt') + ' · ' +
    plural(counts.repeatPrompts, 'repeat prompt') + ' · ' + plural(counts.freshSources, 'fresh source');
}

export function packProgress(pack, subject) {
  const { recent, earned, possible, blanks, breakdown } = pack.progress;
  if (!recent.length) return h('p', { class: 'muted small' }, 'Finish a ' + pack.name + ' mock to see your marks by topic here.');
  function topicRow(row) {
    const retry = '#/exams/mock?subject=' + subject + '&pack=' + pack.key + '&count=1&topic=' + encodeURIComponent(row.topic);
    return h('div', { class: 'mock-topic' },
      h('div', null, h('b', null, row.topic),
        h('div', { class: 'small muted' }, plural(row.count, 'question'), ' · ',
          row.lastMissed ? plural(row.lastMissed, 'mark') + ' missed last time' : 'Full marks last time')),
      h('div', { class: 'mock-score' }, h('b', null, row.earned + ' / ' + row.possible), bar(row.earned / row.possible, 'var(--accent)')),
      h('a', { class: 'btn soft sm', href: retry, 'aria-label': 'Retry one question on ' + row.topic }, 'Retry one'));
  }
  const remaining = breakdown.slice(3);
  return section(pack.name + ' progress', h('div', { class: 'stack mock-report' },
    h('p', null, recent.length === 1 ? 'Based on your first finished mock in this pack.' : 'Based on your last ' + recent.length + ' finished mocks. Each set can cover different topics.'),
    h('div', { class: 'mock-totals' },
      h('div', null, h('b', null, earned + ' / ' + possible), 'Marks earned'),
      h('div', null, h('b', null, possible - earned - blanks), 'Missed on attempts'),
      h('div', null, h('b', null, blanks), 'Left blank')),
    pack.progress.coverage ? h('div', { class: 'mock-coverage' },
      h('b', null, coverageText(pack.progress.coverage)),
      h('p', { class: 'small muted' }, 'A fresh prompt is a question appearing for the first time in a finished mock for this subject and pack. It can reuse a familiar passage, data set or problem family. A fresh source counts only its first appearance. Blank responses count too.')) : null,
    h('h4', null, 'By topic'),
    h('div', null, breakdown.slice(0, 3).map(topicRow),
      remaining.length ? h('details', null, h('summary', null, 'Show ' + remaining.length + ' more'), remaining.map(topicRow)) : null),
    h('details', null, h('summary', null, 'Review recent results'),
      recent.map(r => h('a', { class: 'mock-resume', href: attemptLink(r.id) },
        h('div', null, plural(r.count, 'question'), ' · ', ago(r.date),
          r.coverage ? h('div', { class: 'small muted' }, coverageText(r.coverage)) : null), badge(r.earned + ' / ' + r.possible + ' marks'))))));
}
