// Knowledge Map (BRD FR-ACA-08, GAM-13): how one subject's topics depend on each other.
// Drawn only from the learner's own topics, "done" marks and prerequisite links. Nothing here is a mastery estimate.
import { h, icon, api, live, pageHead, section, badge, emptyState } from '../kit.js';
import { topicHub } from './academics.js';

const NW = 200, NH = 88, GX = 78, GY = 18, PAD = 16;
const STATUS = { done: ['Done', 'good', 'check'], ready: ['Ready to start', 'info', 'play'], blocked: ['Waiting', 'warn', 'clock'] };
const svgNS = 'http://www.w3.org/2000/svg';
const svgEl = (tag, attrs) => { const e = document.createElementNS(svgNS, tag); for (const [k, v] of Object.entries(attrs || {})) e.setAttribute(k, v); return e; };

function nodeButton(n, pos, reload) {
  const [label, , ic] = STATUS[n.status];
  const bits = [];
  if (n.status === 'blocked') bits.push('waits for ' + n.waiting_on.join(', '));
  if (n.open_mistakes) bits.push(n.open_mistakes + ' open mistake' + (n.open_mistakes === 1 ? '' : 's'));
  if (n.cards_due) bits.push(n.cards_due + ' card' + (n.cards_due === 1 ? '' : 's') + ' due');
  return h('button', { type: 'button', class: 'kmnode ' + n.status, 'data-id': n.id, style: { left: pos.x + 'px', top: pos.y + 'px', width: NW + 'px', height: NH + 'px' },
    onclick: () => topicHub({ id: n.id, name: n.name }, reload) },   // accessible name = visible text + hidden detail below
    h('span', { class: 'kmhead' }, h('span', { class: 'kmico', 'aria-hidden': 'true' }, icon(ic, 14)), h('b', { class: 'kmname' }, n.name)),
    h('span', { class: 'kmmeta' }, label + (n.status === 'blocked' ? ' (' + n.waiting_on.length + ')' : '')),
    bits.length && n.status !== 'blocked' ? h('span', { class: 'kmextra' }, bits.join(' - ')) : null,
    h('span', { class: 'sr-only' }, (n.status === 'blocked' ? ', waits for ' + n.waiting_on.join(', ') : '') + '. Open topic.'));
}

function graph(m, reload) {
  const cols = m.layers.length, pos = new Map(), byId = new Map(m.nodes.map((n) => [n.id, n]));
  m.layers.forEach((ids, c) => ids.forEach((id, r) => pos.set(id, { x: PAD + c * (NW + GX), y: PAD + r * (NH + GY) })));
  const rows = Math.max(1, ...m.layers.map((l) => l.length));
  const W = PAD * 2 + cols * NW + (cols - 1) * GX, Hh = PAD * 2 + rows * NH + (rows - 1) * GY;
  const svg = svgEl('svg', { width: W, height: Hh, viewBox: '0 0 ' + W + ' ' + Hh, 'aria-hidden': 'true', class: 'kmedges' });
  svg.append(svgEl('defs')); svg.firstChild.innerHTML = '<marker id="kmarrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z" fill="currentColor"/></marker>';
  for (const e of m.edges) {
    const a = pos.get(e.from), b = pos.get(e.to); if (!a || !b) continue;
    const x1 = a.x + NW, y1 = a.y + NH / 2, x2 = b.x, y2 = b.y + NH / 2, dx = Math.max(24, (x2 - x1) / 2);
    const met = byId.get(e.from).done;
    svg.append(svgEl('path', { d: 'M' + x1 + ' ' + y1 + ' C' + (x1 + dx) + ' ' + y1 + ' ' + (x2 - dx) + ' ' + y2 + ' ' + x2 + ' ' + y2, fill: 'none', 'stroke-width': 2, class: 'kmedge' + (met ? ' met' : ''), 'marker-end': 'url(#kmarrow)', 'stroke-dasharray': met ? '' : '6 5' }));
  }
  const canvas = h('div', { class: 'kmcanvas', style: { width: W + 'px', height: Hh + 'px' } }, svg, m.nodes.map((n) => nodeButton(n, pos.get(n.id), reload)));
  const scroll = h('div', { class: 'kmscroll', tabindex: '0', role: 'region', 'aria-label': 'Knowledge map diagram. Scroll to see all topics; every topic is also listed below.' }, canvas);
  const summary = h('div', { class: 'learning-trace', role: 'status' });
  const select = h('select', { onchange: trace, 'aria-label': 'Trace a topic' },
    h('option', { value: '' }, 'All topics'),
    m.nodes.map(n => h('option', { value: n.id }, n.name)));
  const buttons = Array.from(canvas.querySelectorAll('.kmnode'));
  const paths = Array.from(svg.querySelectorAll('.kmedge'));
  function trace() {
    const focus = byId.get(Number(select.value));
    const related = new Set();
    const lines = new Set();
    const walk = key => {
      const seen = new Set([focus.id]);
      const queue = [focus];
      for (const current of queue) {
        for (const id of current[key]) {
          lines.add(key === 'requires' ? id + '-' + current.id : current.id + '-' + id);
          if (seen.has(id)) continue;
          seen.add(id);
          related.add(id);
          queue.push(byId.get(id));
        }
      }
      return m.nodes.filter(n => n !== focus && seen.has(n.id));
    };
    summary.replaceChildren();
    if (focus) {
      related.add(focus.id);
      const before = walk('requires'), after = walk('needed_by');
      summary.append(h('button', { class: 'btn soft', type: 'button',
        onclick: () => topicHub({ id: focus.id, name: focus.name }, reload) }, 'Open ' + focus.name));
      for (const [label, nodes] of [['Prerequisites', before], ['Depends on this topic', after]]) {
        if (nodes.length) summary.append(h('div', null, h('b', null, label + ' · '),
          nodes.map(n => n.name + ' (' + STATUS[n.status][0] + ')').join(', ')));
      }
      if (!before.length && !after.length) summary.append('No linked topics.');
      const { x, y } = pos.get(focus.id);
      scroll.scrollTo(x + (NW - scroll.clientWidth) / 2, y + (NH - scroll.clientHeight) / 2);
    }
    buttons.forEach((b, i) => {
      b.classList.toggle('learning-focus', m.nodes[i] === focus);
      b.classList.toggle('learning-muted', !!focus && !related.has(m.nodes[i].id));
    });
    paths.forEach((p, i) => p.classList.toggle('learning-muted',
      !!focus && !lines.has(m.edges[i].from + '-' + m.edges[i].to)));
  }
  return h('div', { class: 'stack' }, h('label', { class: 'learning-selector' }, 'Trace a topic', select), summary, scroll);
}

// The same information as plain text: always shown, works with a screen reader, and on a narrow phone.
function pathList(m) {
  const nm = new Map(m.nodes.map((n) => [n.id, n.name]));
  const group = (title, hint, items, render) => items.length ? h('div', { class: 'stack', style: { gap: '8px' } }, h('h3', { style: { margin: 0 } }, title), h('p', { class: 'muted small', style: { margin: 0 } }, hint), h('ul', { class: 'kmlist' }, items.map(render))) : null;
  const li = (n, extra) => h('li', null, h('a', { href: '#/academics/' + m.subject.id + '/map', onclick: (e) => { e.preventDefault(); const b = document.querySelector('.kmnode[data-id="' + n.id + '"]'); if (b) b.click(); } }, n.name), extra ? h('span', { class: 'muted small' }, ' - ' + extra) : null);
  const next = m.next.map((id) => m.nodes.find((n) => n.id === id));
  return h('div', { class: 'stack', style: { gap: '18px' } },
    group('Start here', 'Topics inside your dependency links whose prerequisites are all done.', next, (n) => li(n, n.unlocks.length ? 'unlocks ' + n.unlocks.map((i) => nm.get(i)).join(', ') : '')),
    group('Waiting on prerequisites', 'Not blocked forever: finish the prerequisite and this opens up.', m.nodes.filter((n) => n.status === 'blocked'), (n) => li(n, 'needs ' + n.waiting_on.join(', '))),
    group('Done', 'Topics you marked complete.', m.nodes.filter((n) => n.status === 'done'), (n) => li(n, '')),
    group('Not linked yet', 'These topics have no prerequisite links, so they do not appear in the diagram\'s connections.', m.nodes.filter((n) => !n.linked && n.status !== 'done'), (n) => li(n, '')));
}

export function mapView(id) {
  return live(() => api.get('/api/subjects/' + id + '/map'), (m, reload) => {
    const head = pageHead({ dept: 'academics', title: m.subject.name + ' - knowledge map', sub: 'How the topics in this subject depend on each other. Built from your own prerequisite links and completion marks.',
      actions: [h('a', { class: 'btn soft', href: '#/academics/' + id }, 'Back to subject')] });
    if (!m.nodes.length) return h('div', { class: 'view stack' }, head, emptyState('map', 'No topics yet', 'Add chapters and topics to ' + m.subject.name + ' first. Then link the ones that depend on each other.', h('a', { class: 'btn', href: '#/academics/' + id }, 'Add topics')));
    const sm = m.summary;
    const legend = h('div', { class: 'row wrap kmlegend' }, badge(sm.done + ' done', 'good'), badge(sm.ready + ' ready', 'info'), badge(sm.blocked + ' waiting', 'warn'), h('span', { class: 'muted small' }, sm.links + ' prerequisite link' + (sm.links === 1 ? '' : 's')),
      h('span', { class: 'muted small' }, 'Solid arrow = prerequisite done. Dashed arrow = still to do.'));
    return h('div', { class: 'view stack', style: { gap: '18px' } }, head,
      sm.links === 0 ? h('div', { class: 'banner' }, icon('alert', 20), h('div', null, h('b', null, 'No links yet. '), 'Topics appear in a single column until you say which depend on which. Open the subject page and add prerequisites.', ' ', h('a', { href: '#/academics/' + id }, 'Go to prerequisites'))) : null,
      section('Map', h('div', { class: 'stack', style: { gap: '12px' } }, legend, graph(m, reload), h('p', { class: 'muted small' }, m.basis))),
      m.unresolved.length ? h('p', { class: 'muted small' }, m.unresolved.length + ' link' + (m.unresolved.length === 1 ? ' points' : 's point') + ' to a topic that no longer exists and is not drawn.') : null,
      m.warnings.length ? h('p', { class: 'err' }, m.warnings.join(' ')) : null,
      section('As a list', pathList(m)));
  });
}
