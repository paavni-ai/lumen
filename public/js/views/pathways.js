import { h, api, S, act, live, pageHead, niceDay, query, toast, emptyState } from '../kit.js';
import { key, enrich, pathway, schedule } from '../pathways.mjs';
import { paperSources, paperSpec } from '../exam-intelligence.mjs';

const pct = value => Math.round(100 * value) + '%';
const link = (href, label, style = 'soft sm') => h('a', { href, class: 'btn ' + style }, label);
const hint = text => h('p', { class: 'pw-hint' }, text);
const row = (...children) => h('div', { class: 'row wrap' }, children);
const label = text => h('p', { class: 'pw-label' }, text);
const status = n => n.done ? 'Done' : n.status === 'blocked' ? 'Waiting' : 'Ready';
const option = (value, name, selected) => h('option', { value, selected }, name);
const button = (name, run, style = 'soft sm') => h('button', {
  type: 'button', class: 'btn ' + style, onclick: e => act(e.currentTarget, run)
}, name);

function memoryPanel(node) {
  const { memory, curve, r } = node;
  return h('section', { class: 'pw-memory' },
    h('h3', null, 'Recall outlook'),
    !memory ? hint('Review a flashcard or score a practice answer to get a first estimate.') :
      curve.length ? [
        hint('Estimated recall without another review, based on ' + memory.items + ' reviewed card' + (memory.items === 1 ? '.' : 's.')),
        h('div', { class: 'pw-chart' }, curve.map(({ days, recall }) =>
          h('div', null, h('b', null, pct(recall)), h('div', { 'aria-hidden': 'true' },
            h('i', { style: { height: pct(recall) } })), days ? '+' + days + ' days' : 'Today'))),
        h('details', null, h('summary', null, 'How this estimate works'),
          hint('Each card starts at 100% after a successful review and keeps 90% of its previous estimate each review interval. A missed card stays at zero until recalled. The bars average all reviewed cards for this topic.'))] :
        [h('strong', null, pct(memory.retention) + ' today'),
          hint('Estimated from scored practice and time since success. A recent miss can lower it. Review cards to see a longer forecast.')],
    hint(r.mastery == null ? 'Mastery needs at least three scored answers.' :
      'Measured mastery ' + pct(r.mastery) + ' across ' + r.n + ' scored answers' + (r.trend ? ' · ' + r.trend : '') + '.'));
}

function practice(sid, node) {
  if (!node.bank) return link('#/exams/banks?subject=' + sid, 'Add bank questions');
  const select = h('select', { 'aria-label': 'Practice difficulty' },
    ['easy', 'medium', 'hard', 'mixed'].map(level => option(level, level === 'mixed' ? 'Any difficulty' : level[0].toUpperCase() + level.slice(1), node.level === level)));
  const error = h('p', { class: 'err', role: 'alert' });
  const start = button('Start practice', async () => {
    error.textContent = '';
    const difficulty = select.value;
    try {
      const { attempt } = await api.post('/api/subjects/' + sid + '/attempts', {
        topics: [node.bank.topic], count: 5, mode: 'untimed', name: 'Pathways · ' + node.name,
        ...(difficulty === 'mixed' ? {} : { difficulty })
      });
      if (start.isConnected) location.hash = '#/exams/attempt/' + attempt.id;
    } catch (e) {
      error.textContent = e.status === 400 ? 'No matching questions. Choose another level or Any difficulty to stay on this topic.' : e.message;
    }
  }, '');
  return h('div', { class: 'pw-practice' }, hint('Up to 5 untimed questions from your banks.'), row(select, start), error);
}

function focusPanel(sid, node, reload, due) {
  const { r } = node;
  const title = node.extra ? 'Add to syllabus' : node.done ? 'Reopen topic' : 'Mark topic done';
  const change = button(title, async () => {
    if (node.extra) await api.post('/api/subjects/' + sid + '/topics', { name: node.name });
    else await api.put('/api/topics/' + node.id, { done: !node.done });
    await reload();
    toast('Path updated');
  });
  const reason = r.reasons?.length ? r.reasons.join(' · ') :
    node.needed_by.length ? 'A foundation for ' + node.needed_by.length + ' other topic' + (node.needed_by.length === 1 ? '' : 's') :
    node.done ? 'Review a completed topic' : 'Ready for practice';
  return h('section', { class: 'card pw-focus' },
    h('div', { class: 'pw-stack' },
      label('Next step' + (due ? ' · ' + niceDay(due) : '')), h('h2', null, node.name),
      h('p', null, reason[0].toUpperCase() + reason.slice(1)),
      h('p', null, h('strong', null, 'Suggested level · ' + node.level + '. '), node.instruction),
      practice(sid, node),
      row(r.link && (r.due || r.followup) ? link(r.link, r.cta) : null,
        link('#/studio/cards?subject=' + sid + '&focus=' + encodeURIComponent(node.name), node.deckSize ? 'Review cards' : 'Create cards'),
        change),
      hint('Completion changes your syllabus and prerequisites. Only scored work changes mastery.')),
    memoryPanel(node));
}

// Load the larger catalogue only when the learner asks for a starter.
function starter(sid, graph, banks, reload) {
  const panel = h('details', { class: 'card pw-editor' },
    h('summary', null, 'Start from a question bank or practice pack'));
  panel.addEventListener('toggle', () => {
    if (!panel.open || panel.childElementCount > 1) return;
    const base = '/api/subjects/' + sid;
    panel.append(live(() => api.get(base + '/mock-exams'), ({ packs }) => {
      const sources = paperSources(banks, packs);
      const subject = key(graph.subject.name);
      const suggested = sources.find(s => s.id === 'bank' || subject.includes(s.id));
      const source = h('select', { 'aria-label': 'Starter source', onchange: update },
        sources.map(s => option(s.id, s.name, s === suggested)));
      const topic = h('select', { 'aria-label': 'Starter topic', onchange: describe });
      const actions = h('div', { class: 'pw-stack' });
      const current = () => sources.find(s => s.id === source.value);
      function update() {
        topic.replaceChildren(...current().topics.map(t => option(t.topic, t.topic)));
        describe();
      }
      function describe() {
        const selected = current(), item = selected.topics.find(t => t.topic === topic.value);
        if (!item) return actions.replaceChildren(hint('Choose a different source.'));
        const match = graph.nodes.find(n => key(n.name) === key(item.topic));
        const count = Math.min(3, item.total);
        const start = button('Try ' + count + (count === 1 ? ' question' : ' questions'), async () => {
          const { attempt } = await api.post(base + '/attempts', paperSpec(selected, item, count, 0, false));
          if (start.isConnected) location.hash = '#/exams/attempt/' + attempt.id;
        }, 'sm');
        const save = match ? link('#/pathways?subject=' + sid + '&topic=' + encodeURIComponent(match.name), 'Focus on topic') :
          button('Add to syllabus', async () => {
            await api.post(base + '/topics', { name:item.topic });
            await reload();
            toast('Topic added');
          });
        actions.replaceChildren(hint('Take an untimed diagnostic in ' + graph.subject.name + ' or save the topic to study later.'), row(start, save));
      }
      update();
      return h('div', { class: 'pw-stack' }, row(source, topic), actions);
    }));
  });
  return panel;
}

function editor(sid, graph, reload, target) {
  const base = '/api/subjects/' + sid;
  const input = h('input', { placeholder: 'Topic name', 'aria-label': 'New topic', maxlength: 120, required: true });
  const submit = h('button', { class: 'btn sm', type: 'submit' }, 'Add topic');
  const add = h('form', { class: 'row wrap', onsubmit: e => {
    e.preventDefault();
    if (submit.disabled) return;
    act(submit, async () => {
      await api.post(base + '/topics', { name: input.value.trim() });
      await reload();
      toast('Topic added');
    });
  } }, input, submit);
  const choose = (name, selected) => h('select', { 'aria-label': name }, graph.nodes.map(n => option(n.name, n.name, selected === n.id)));
  const topic = choose('Dependent topic', target?.id ?? graph.nodes[1]?.id);
  const first = choose('Required topic', graph.nodes.find(n => n.name !== topic.value)?.id);
  return h('details', { class: 'card pw-editor', open: !graph.nodes.length },
    h('summary', null, 'Build your pathway'),
    h('div', { class: 'pw-stack' }, hint('Add syllabus topics, then connect each topic to what you need to know first.'), add,
      graph.nodes.length > 1 ? row(topic, 'requires', first, button('Add prerequisite', async () => {
        await api.post(base + '/links', { topic: topic.value, requires: first.value });
        await reload();
        toast('Prerequisite added');
      })) : null,
      row(link('#/academics/' + sid, 'Edit syllabus and links'), link('#/academics/' + sid + '/map', 'Knowledge map'))));
}

function render(sid, targetName, data, reload) {
  const { graph, signals, cards, rest, tasks } = data;
  const nodes = enrich(data);
  const target = nodes.find(n => key(n.name) === key(targetName));
  const path = pathway(nodes, target);
  const plan = schedule(path.steps, cards.today, rest.days, signals.exam?.date, tasks.tasks);
  const url = name => '#/pathways?subject=' + sid + (name ? '&topic=' + encodeURIComponent(name) : '');
  const back = url(target?.name);
  const guided = query().session === '1';
  if (guided || query().booklet === '1') {
    const rows = targetName && !target ? [] : plan.length ? plan : nodes.filter(n => n.done && !target).map(node => ({ node }));
    if (guided) return live(() => import('./pathway-session.js'), m => m.guidedSession(rows, data, back));
    return live(() => import('./pathway-booklet.js'), m => m.booklet(rows, data, back));
  }
  const taskUrl = '#/planner/tasks?subject=' + sid;
  const add = ({ node, minutes, due }) => button('Add to planner', async () => {
    const current = await api.get('/api/tasks?open=1&subject=' + sid);
    if (current.tasks.some(t => t.kind === 'revision' && key(t.topic) === key(node.name))) {
      toast('Revision already planned');
    } else {
      await api.post('/api/tasks', { subject_id: sid, kind: 'revision', topic: node.name,
        title: 'Revise ' + node.name, planned_min: minutes, due_date: due, notes: node.instruction });
      toast('Revision added to your planner');
    }
    await reload();
  });
  const root = h('div', { class: 'pw-stack' });
  if (targetName && !target) root.append(hint('That topic is unavailable. Showing the whole subject.'));
  if (!nodes.length) {
    root.append(h('h2', null, 'Choose a first topic'), editor(sid, graph, reload), starter(sid, graph, data.banks, reload));
    return root;
  }
  root.append(h('div', { class: 'pw-controls' },
    h('label', null, 'Learning goal', h('select', { 'aria-label': 'Learning goal', onchange: e => { location.hash = url(e.target.value); } },
      option('', 'Whole subject', !target), nodes.map(n => option(n.name, n.name, n === target)))),
    h('div', null, h('strong', null, graph.nodes.filter(n => n.done).length + ' of ' + graph.nodes.length + ' syllabus topics done'),
      signals.exam?.date ? hint('Exam · ' + niceDay(signals.exam.date)) : null),
    row(link(back + '&session=1', 'Guided revision', 'sm'), link(back + '&booklet=1', 'Revision booklet'))));
  if (path.blocked.length || graph.warnings.length || graph.unresolved.length)
    root.append(hint('Some dependencies need attention. Check for missing topics or loops in your syllabus.'));
  if (plan.length) root.append(focusPanel(sid, plan[0].node, reload, plan[0].due));
  else root.append(hint(path.blocked.length ? 'Resolve blocked links to continue.' : 'Syllabus complete. Pick a topic above for an extra review.'));
  const context = target || plan.reduce((best, { node }) => !best || node.depth > (best.depth ?? 0) ? node : best, null);
  const tree = target ? path.tree : pathway(nodes, context).tree;
  const steps = h('ol', { class: 'pw-list' }, plan.map(({ node, due, task, minutes, conflict }, i) =>
    h('li', null, h('span', { class: 'pw-number', 'aria-hidden': 'true' }, i + 1),
      h('div', null, h('a', { href: url(node.name) }, node.name),
        hint([due ? niceDay(due) : task ? 'No date' : 'No day before exam', task ? 'Planned' : minutes + ' min', status(node)].join(' · ')),
        node.waiting_on?.length ? hint('Needs ' + node.waiting_on.join(', ')) : null,
        conflict ? hint('Check this task’s date in the planner.') : null),
      task ? link(taskUrl, 'View task') : due ? add({ node, due, minutes }) : null)));
  const dependencies = h('section', { class: 'card pw-stack' }, h('h2', null, 'Prerequisites'),
    context ? hint('Indented topics are needed for the topic above. Select a name to focus on its branch.') : null,
    tree.map(({ node, depth, shared }) => h('div', { class: 'pw-branch', style: { '--depth': Math.min(depth, 6) } },
      h('a', { href: url(node.name) }, depth ? '↳ ' + node.name : node.name),
      h('span', null, status(node) + (shared ? ' · shared' : '')))),
    context && !context.requires.length ? hint('No prerequisites linked for this topic.') : null,
    link('#/academics/' + sid + '/map', 'See full map'));
  const roadmap = h('section', { class: 'card pw-stack' }, h('h2', null, 'Revision roadmap'),
    hint('Unfinished prerequisites come first. Corrections, weak scores and lower estimated recall raise priority. Suggested dates skip rest days and stop before your exam.'),
    steps, link(taskUrl, 'Open planner'));
  root.append(h('div', { class: 'pw-columns' }, roadmap, dependencies), editor(sid, graph, reload, target), starter(sid, graph, data.banks, reload));
  return root;
}

export function pathwaysView() {
  const params = query();
  const subjects = S.subjects.filter(s => !s.archived);
  const selected = subjects.find(s => s.id === Number(params.subject));
  const revision = params.booklet === '1' || params.session === '1';
  if (revision && params.subject && !selected)
    return emptyState('target', 'Subject unavailable', 'Choose an active subject for revision.', link('#/pathways', 'Open pathways'));
  const sid = (selected || subjects[0])?.id;
  const picker = h('select', { 'aria-label': 'Pathway subject', onchange: e => { location.hash = '#/pathways?subject=' + e.target.value; } },
    subjects.map(s => option(s.id, s.name, sid === s.id)));
  const root = h('div', { class: 'view pw-root pw-stack' }, sid && revision ? null : pageHead({ dept: 'academics', title: 'Learning pathways',
    sub: 'Choose a goal and work through its foundations.', actions: sid ? picker : null }));
  if (!sid) {
    root.append(emptyState('target', 'Add a subject first', 'Each pathway follows one subject.', link('#/academics', 'Open Academics')));
    return root;
  }
  const base = '/api/subjects/' + sid;
  root.append(live(async () => {
    const [graph, signals, cards, banks, rest, tasks] = await Promise.all([
      api.get(base + '/map'), api.get(base + '/twin'), api.get(base + '/flashcards'),
      api.get(base + '/banks'), api.get('/api/game/rest'), api.get('/api/tasks?open=1&subject=' + sid)
    ]);
    return { graph, signals, cards, banks, rest, tasks };
  }, (data, reload) => render(sid, params.topic, data, reload)));
  return root;
}
