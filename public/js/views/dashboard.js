import { h, icon, emptyState, fmtDate, append } from '../ui.js';
import { api } from '../api.js';
import { S, dotFor } from '../state.js';
import { goalCard, goalModal } from './goals.js';
import { addSubjectModal } from './subjects.js';

const DOC_STATUS = { ready: ['good', 'Ready'], failed: ['bad', 'Failed'], needs_ai: ['warn', 'Needs AI'], queued: ['info', 'Queued'], extracting: ['info', 'Reading'], analysing: ['info', 'Analysing'] };

export async function dashboardView() {
  const d = await api.get('/api/dashboard');
  const first = S.user.name.split(' ')[0];
  const hour = new Date().getHours();
  const greet = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';
  const root = h('div', { class: 'view stack', style: { gap: '24px' } });
  const nextBtn = () => {
    const n = d.next;
    if (n.action === 'subjects') return h('button', { class: 'btn', onclick: () => addSubjectModal(() => (location.hash = '#/subjects')) }, 'Add a subject');
    if (n.action === 'goal') return h('button', { class: 'btn', onclick: () => goalModal(null, () => location.reload()) }, 'Set a goal');
    if (n.action === 'settings') return h('a', { class: 'btn', href: '#/settings' }, 'See how');
    return h('a', { class: 'btn', href: '#/subject/' + n.subject_id + '/' + n.tab }, 'Go');
  };
  const maxAct = Math.max(1, ...d.tutor_activity.map((x) => x.tutor_messages));
  const total = d.tutor_activity.reduce((n, x) => n + x.tutor_messages, 0);
  append(root,
    h('div', { class: 'hero stack', style: { gap: '14px' } },
      h('div', null, h('p', { class: 'muted' }, greet + ','), h('h1', null, first + (S.profile.curriculum ? ' - ' + S.profile.curriculum + (S.profile.level ? ', ' + S.profile.level : '') : ''))),
      h('div', { class: 'row wrap between' }, h('div', { class: 'row' }, h('div', { class: 'logo' }, icon('spark', 18)), h('div', null, h('b', null, 'Recommended next step'), h('p', null, d.next.text))), nextBtn())),
    !d.checkin_done ? h('div', { class: 'card row between wrap', style: { gap: '14px' } }, h('div', null, h('b', null, 'Help your tutor get to know you'), h('p', { class: 'muted' }, 'A two-minute, private check-in about how studying feels for you. Optional.')), h('a', { class: 'btn soft', href: '#/checkin' }, 'Start check-in')) : null,
    !d.ai.configured ? h('div', { class: 'banner' }, icon('alert', 20), h('div', null, h('b', null, 'AI is not connected yet. '), 'Uploads are stored and searchable, but the tutor and topic analysis need an Anthropic API key in the server .env file (ANTHROPIC_API_KEY).')) : null,
    h('div', { class: 'grid g2' },
      h('div', { class: 'stack' },
        h('div', { class: 'row between' }, h('h2', null, 'Goals'), h('a', { href: '#/goals', class: 'small' }, 'All goals')),
        d.goals.length ? d.goals.slice(0, 2).map((g) => goalCard(g, () => location.reload())) : h('div', { class: 'card' }, emptyState('target', 'No goal yet', 'Set one and every recommendation will be measured against it.', h('button', { class: 'btn', onclick: () => goalModal(null, () => location.reload()) }, 'Set a goal')))),
      h('div', { class: 'stack' },
        h('h2', null, 'Upcoming exams'),
        h('div', { class: 'card' }, d.exams.length ? d.exams.map((e) => h('a', { href: '#/subject/' + e.subject_id + '/library', style: { textDecoration: 'none', color: 'inherit' }, class: 'row between', }, h('div', { class: 'row', style: { padding: '8px 0' } }, h('span', { class: 'swatch', style: { width: '14px', height: '14px', background: dotFor(e.subject_id) } }), h('div', null, h('b', null, e.name), h('p', { class: 'muted small' }, fmtDate(e.date)))), h('span', { class: 'pill ' + (e.days <= 14 ? 'warn' : '') }, e.days === 0 ? 'Today' : e.days + ' days')))
          : emptyState('clock', 'No exam dates', 'Add an exam date to a subject and it will appear here with a countdown.')),
        h('h2', null, 'Tutor activity, last 7 days'),
        h('div', { class: 'card' }, total ? [h('div', { class: 'bars' }, d.tutor_activity.map((x) => h('div', { title: x.tutor_messages + ' messages' }, h('i', { class: x.tutor_messages ? 'on' : '', style: { height: Math.max(4, (x.tutor_messages / maxAct) * 60) + 'px' } }), h('span', null, new Date(x.day + 'T00:00:00').toLocaleDateString(undefined, { weekday: 'short' }).slice(0, 2))))), h('p', { class: 'muted small', style: { marginTop: '8px' } }, total + ' messages you sent to your tutor.')]
          : h('p', { class: 'muted' }, 'No tutor conversations this week yet.')))),
    h('div', { class: 'row between' }, h('h2', null, 'Your subjects'), h('a', { href: '#/subjects', class: 'small' }, 'Manage')),
    d.subjects.length ? h('div', { class: 'grid g3' }, d.subjects.map((s) => h('a', { class: 'card stack', style: { textDecoration: 'none', color: 'inherit', gap: '10px', borderTop: '5px solid ' + dotFor(s.id) }, href: '#/subject/' + s.id + '/library' },
      h('h3', { style: { margin: 0 } }, s.name), h('p', { class: 'muted small' }, s.course || 'Open workspace'),
      h('div', { class: 'row small muted' }, h('span', null, s.documents + (s.documents === 1 ? ' document' : ' documents')), h('span', null, s.topics + (s.topics === 1 ? ' topic' : ' topics')))))) : h('div', { class: 'card' }, emptyState('book', 'No subjects yet', 'Add a subject to start uploading materials.')),
    h('h2', null, 'Recent uploads'),
    h('div', { class: 'card' }, d.recent_documents.length ? d.recent_documents.map((doc) => { const [c, l] = DOC_STATUS[doc.status] || ['', doc.status]; const sub = d.subjects.find((s) => s.id === doc.subject_id);
      return h('a', { class: 'doc', href: '#/subject/' + doc.subject_id + '/library', style: { textDecoration: 'none', color: 'inherit' } }, h('div', { class: 'fi' }, doc.filename.split('.').pop().slice(0, 4)), h('div', { class: 'grow' }, h('div', { class: 'name' }, doc.filename), h('p', { class: 'muted small' }, (sub ? sub.name + ' - ' : '') + fmtDate(doc.created_at))), h('span', { class: 'pill ' + c }, l)); })
      : emptyState('upload', 'Nothing uploaded yet', 'Upload notes, slides or past papers inside a subject.')));
  return root;
}
