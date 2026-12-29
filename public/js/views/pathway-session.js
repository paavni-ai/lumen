import { h, live, query } from '../kit.js';
import { createSession } from '../pathway-session.mjs';
import { material } from './pathway-material.js';

const row = (...children) => h('div', {class:'row wrap'}, children);
const hint = value => h('p', {class:'pw-hint'}, value);
const action = (name, onclick, secondary = false) => h('button', {type:'button', class:secondary ? 'btn soft' : 'btn', onclick}, name);
const title = name => h('h2', {tabindex:'-1'}, name);
const text = value => h('p', {class:'pw-response'}, value);
const link = (name, href) => h('a', {href, class:'btn soft sm'}, name);
const question = p => h('div', {class:'pw-stack'},
  h('p', {class:'pw-label'}, p.topic + ' · ' + p.source),
  text(p.prompt), p.image ? h('img', {src:'/api/images/' + p.image, alt:'Flashcard illustration'}) : null);

function response(prompt, reveal) {
  const choices = prompt.choices?.length;
  const entry = choices ?
    h('fieldset', {class:'pw-choices'}, h('legend', null, 'Select an answer'),
      prompt.choices.map(choice => h('label', null, h('input', {type:'radio', name:'choice', value:choice}), choice))) :
    prompt.numeric ? h('input', {type:'text', 'aria-label':'Your answer', placeholder:'Enter a number', maxlength:80}) :
      h('textarea', {'aria-label':'Your answer', placeholder:'Recall the answer without checking your notes…', rows:4, maxlength:5000});
  const confident = h('input', {type:'checkbox'});
  const error = h('p', {role:'alert', class:'err'});
  const submit = h('button', {type:'submit', class:'btn'}, choices || prompt.numeric ? 'Check answer' : 'Reveal and compare');
  const form = h('form', {class:'pw-stack', onsubmit:e => {
    e.preventDefault();
    const value = choices ? entry.querySelector(':checked')?.value || '' : entry.value;
    try { reveal(value, confident.checked); }
    catch (err) {
      error.textContent = err.message;
      (choices ? entry.querySelector('input') : entry).focus();
    }
  }, onkeydown:e => {
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter' && !e.isComposing) {
      e.preventDefault();
      form.requestSubmit();
    }
  }}, question(prompt), entry,
  h('label', {class:'pw-confidence'}, confident, 'I feel confident about this answer'),
  row(submit, action('I don’t know', () => reveal('', false, true), true)),
  error, hint('Press Ctrl or ⌘ and Enter to submit.'));
  return form;
}

function feedbackPanel(prompt, feedback, advance, last) {
  const self = feedback.correct === null;
  const heading = self ? 'Check your work' : feedback.correct ? 'Correct' : 'Revisit this prompt';
  return h('section', {class:'pw-stack'},
    title(heading), question(prompt),
    h('div', {class:'pw-comparison'},
      h('div', null, h('h3', null, 'Your answer'), text(feedback.input || 'Skipped')),
      h('div', null, h('h3', null, prompt.answer ? 'Saved answer' : 'Review guide'),
        prompt.answer ? text(prompt.answer) : null, prompt.explanation ? text(prompt.explanation) : null,
        !prompt.answer && !prompt.explanation ? text('Check your explanation against your notes. Did you name the main idea, give an example and justify each step?') : null)),
    self ? hint('Rate your own answer. Any misses return in the retry round.') : null,
    self ? row(action('Needs work', () => advance(false), true), action('Got it', () => advance(true))) :
      row(action(last ? 'See summary' : 'Next prompt', () => advance())));
}

function summary(session, retry, restart, back, bank) {
  const result = session.report();
  const topicResults = new Map();
  for (const item of result.items) {
    const topic = item.prompt.topic;
    if (!topicResults.has(topic)) topicResults.set(topic, []);
    topicResults.get(topic).push(item);
  }
  const metric = (value, name) => h('div', null, h('b', null, value), name);
  return h('section', {class:'pw-stack'},
    title('Session summary'),
    h('div', {class:'pw-score'},
      metric(result.first.length + ' / ' + result.items.length, 'First try'),
      metric(result.recovered.length, 'Recovered'),
      metric(result.missed.length, 'To revisit')),
    hint(result.confidentMisses.length ? 'You felt confident on ' + result.confidentMisses.length + ' first-round ' + (result.confidentMisses.length === 1 ? 'miss.' : 'misses.') + ' Look for the confidence notes below.' :
      'First-try results stay fixed when you retry. Self-checks count here only.'),
    row(result.missed.length ? action('Retry missed prompts', retry) : null, action('Start over', restart, true)),
    [...topicResults].map(([topic, items]) => h('div', {class:'pw-topic-result'},
      h('h3', null, topic),
      items.map(({prompt, first, last, tries}) => h('details', null,
        h('summary', null, 'Q' + prompt.number + ' · ' + (first.correct ? 'First try' : last.correct ? 'Recovered' : 'Revisit') +
          (first.confident && !first.correct ? ' · Confident miss' : '') + (last.manual ? ' · Self-checked' : '')),
        text(prompt.prompt), text('First response · ' + (first.input || 'Skipped')),
        tries > 1 ? text('Latest response · ' + (last.input || 'Skipped')) : null,
        prompt.answer ? text('Saved answer · ' + prompt.answer) : null,
        prompt.explanation ? text(prompt.explanation) : null)))),
    row(link('Revision booklet', back + '&booklet=1&bank=' + (bank?.id || 'none')), link('Back to pathway', back)));
}

function play(prompts, back, bank) {
  const session = createSession(prompts);
  const stage = h('div', {class:'pw-stack'});
  const reveal = (...args) => { session.reveal(...args); draw(); };
  const advance = judgement => { session.advance(judgement); draw(); };
  function draw() {
    const { current, feedback, position, total, round } = session.state;
    if (current) {
      const heading = title((round === 1 ? 'Recall' : 'Retry ' + (round - 1)) + ' · ' + position + ' of ' + total);
      const progress = h('progress', {max:total, value:position - 1, 'aria-label':'Completed prompts'});
      stage.replaceChildren(heading, progress, feedback ? feedbackPanel(current, feedback, advance, position === total) : response(current, reveal));
    } else {
      stage.replaceChildren(summary(session, () => { session.retry(); draw(); }, () => {
        const fresh = play(prompts, back, bank);
        stage.replaceWith(fresh);
        fresh.querySelector('h2').focus();
      }, back, bank));
    }
    stage.querySelector(feedback ? 'section h2' : 'h2').focus();
  }
  draw();
  return stage;
}

export function guidedSession(plan, data, back) {
  const { graph, banks } = data;
  const root = h('div', {class:'pw-guided pw-stack'},
    row(link('Back to pathway', back), h('span', null, graph.subject.name)),
    h('h1', null, 'Guided revision'));
  if (!plan.length) {
    root.append(hint('Add a topic or choose an available branch to start a revision session.'));
    return root;
  }
  const sources = banks.banks.filter(b => b.questions);
  const requested = query().bank;
  const bank = requested === 'none' ? null : sources.find(b => String(b.id) === requested) || sources[0];
  const picker = h('select', {'aria-label':'Session question bank', onchange:e => {
    location.hash = back + '&session=1&bank=' + e.target.value;
  }}, h('option', {value:'none',selected:!bank}, 'No question bank'),
  sources.map(b => h('option', {value:b.id,selected:b === bank}, b.name)));
  const container = h('div', {class:'card pw-stack'});
  const setup = h('div', {class:'pw-stack'}, title('Practise from memory'),
    h('p', null, 'Write an answer or pick a choice before checking the source. Retry misses at the end.'),
    sources.length ? picker : null);
  setup.append(live(() => material(plan, data, bank), rows => {
    const prompts = rows.flatMap(row => row.prompts.map(p => ({...p, topic:row.node.name})));
    const count = h('select', {'aria-label':'Session length'},
      [5,10,20].filter(n => n < prompts.length).map(n => h('option', {value:n}, 'First ' + n + ' prompts')),
      h('option', {value:prompts.length}, 'All prompts (' + prompts.length + ')'));
    const begin = action('Start guided revision', () => {
      const stage = play(prompts.slice(0, Number(count.value)), back, bank);
      container.replaceChildren(stage);
      stage.querySelector('h2').focus();
    });
    const description = h('p', {class:'pw-hint'});
    const describe = () => {
      const chosen = prompts.slice(0, Number(count.value));
      const topics = [...new Set(chosen.map(p => p.topic))];
      description.textContent = topics.slice(0, 3).join(' · ') + (topics.length > 3 ? ' and ' + (topics.length - 3) + ' more topics' : '');
    };
    count.addEventListener('change', describe);
    describe();
    return h('div', {class:'pw-stack'}, count, description, row(begin));
  }));
  container.append(setup);
  root.append(container, hint('Answers and results stay on this page until you leave. Guided revision does not change mastery, grades or review dates.'));
  return root;
}
