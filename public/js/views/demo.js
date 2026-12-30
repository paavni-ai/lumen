// Sample material stays in this view. No account, storage, or API calls.
import { h } from '../ui.js';

const lessons = {
  Maths: [
    ['Solve 3x + 4 = 19.', ['5', '7', '15'], 0, 'Subtract 4 from both sides to get 3x = 15. Divide both sides by 3.'],
    ['Solve 4x − 3 = 17.', ['3.5', '20', '5'], 2, 'Add 3 to get 4x = 20. Divide by 4, then check that 4 × 5 − 3 = 17.'],
    ['A bike costs $6 to unlock and $2 per hour. You spent $14. How many hours did you ride?', ['7', '4', '10'], 1, 'Take the $6 fee out of $14 first. The remaining $8 pays for four hours.']
  ],
  Biology: [
    ['Which structure controls movement into and out of a cell?', ['Nucleus', 'Cell membrane', 'Ribosome'], 1, 'The membrane forms a selective boundary. The nucleus stores DNA and ribosomes make proteins.'],
    ['A drop of dye spreads through still water. What is this process?', ['Diffusion', 'Osmosis', 'Active transport'], 0, 'Random movement causes a net spread from higher to lower dye concentration. Osmosis concerns water across a membrane.'],
    ['A plant cell takes in water through its membrane in pure water. What is the process called?', ['Respiration', 'Active transport', 'Osmosis'], 2, 'Water moves across a partially permeable membrane towards the more concentrated solution inside the cell.']
  ],
  English: [
    ['“The wind whispered through the streets.” Which technique gives the wind a human quality?', ['Simile', 'Personification', 'Irony'], 1, 'Whispering gives the wind a human action. It also makes the scene feel quiet and secretive.'],
    ['Which sentence uses a simile?', ['The lake was glass.', 'The lake slept.', 'The lake shone like glass.'], 2, '“Like” explicitly compares the surface with glass. The first sentence is a metaphor.'],
    ['“The city swallowed the last train.” What does the verb suggest?', ['The city feels vast and alive.', 'The train ran early.', 'The city is deserted.'], 0, 'Swallowing makes the city seem like a creature large enough to consume a train.']
  ]
};

export function demo(guest = true) {
  const root = h('div', { class: 'trial' });
  const panel = h('div', { class: 'trial-panel', tabindex: '-1' });
  let subject = 'Maths', round, index, missed, initial;
  const button = (label, onclick, cls = 'btn soft') => h('button', { type: 'button', class: cls, onclick }, label);
  const tabs = Object.keys(lessons).map(name => button(name, () => start(name), 'chip'));
  function start(name, focus = true) {
    subject = name;
    tabs.forEach(tab => tab.setAttribute('aria-pressed', String(tab.textContent === name)));
    initial = true;
    round = lessons[name];
    reset(focus);
  }
  function reset(focus) { index = 0; missed = []; draw(focus); }
  function draw(focus = true) {
    const item = round[index];
    const score = index - missed.length;
    if (!item) {
      panel.replaceChildren(
        h('h3', null, score + ' of ' + index + ' correct' + (initial ? '' : ' on this retry')),
        h('p', null, missed.length ? 'Try the tricky ones again. Explain the first step before you choose.' : 'Nicely done! Try explaining one answer without looking at the choices.'),
        h('div', { class: 'row wrap' }, missed.length ? button('Retry missed questions', () => { round = missed; initial = false; reset(true); }, 'btn') : button('Play again', () => start(subject)),
          guest ? h('a', { class: 'btn', href: '#/register' }, 'Create my study space →') : h('a', { class: 'btn', href: '#/academics' }, 'Add my subject →')));
    } else {
      const [prompt, options, correct, why] = item;
      const feedback = h('div', { role: 'status' });
      const picks = options.map((answer, i) => button(answer, () => {
        picks.forEach((b, k) => { b.disabled = true; if (k === correct) b.classList.add('trial-correct'); });
        if (i !== correct) missed.push(item);
        const next = button(index + 1 === round.length ? 'See results' : 'Next question →', () => { index++; draw(); }, 'btn');
        feedback.replaceChildren(h('b', null, i === correct ? 'Correct!' : 'Answer — ' + options[correct]), h('p', null, why), next);
        next.focus({ preventScroll: true });
        next.scrollIntoView({ block: 'nearest', behavior: 'instant' });
      }, 'btn ghost'));
      panel.replaceChildren(h('b', { class: 'small muted' }, subject + ' · ' + (index + 1) + ' / ' + round.length),
        h('h3', null, prompt), h('div', { class: 'trial-options' }, picks), feedback);
    }
    if (focus) {
      panel.focus({ preventScroll: true });
      panel.scrollIntoView({ block: 'nearest', behavior: 'instant' });
    }
  }
  root.append(h('div', { class: 'trial-side' }, h('b', null, 'Sample workspace'),
    h('div', { class: 'row wrap', role: 'group', 'aria-label': 'Choose a sample subject' }, tabs),
    h('p', { class: 'small' }, 'Switch subjects to restart. Practice here stays separate from your grades and disappears when you leave.')), panel);
  start(subject, false);
  return root;
}
