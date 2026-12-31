import { h, icon, live, api, S, field, query } from '../kit.js';
import { shuffle } from '../pairs.mjs';
import { arcadePools, tilePuzzle, transmissions, lanternPuzzle } from '../arcade.mjs';

const games = {
  forge: {
    title: 'Tile forge', description: 'Rebuild each answer from scrambled words or letters.',
    need: 'Needs an answer that can be scrambled.', min: 1,
    art: () => ['B', 'A', 'C'].map(letter => h('span', null, letter))
  },
  signal: {
    title: 'Signal sweep', description: 'Scan three cards. Find the one answer that slipped onto the wrong card.',
    need: 'Needs four different cards.', min: 4,
    art: () => [...[14, 27, 52, 30, 45, 22, 12].map(n => h('i', { style: { height: n + 'px' } })), h('span', null, icon('search', 50))]
  },
  repair: {
    title: 'Pair repair', description: 'Spot the two answers that traded places and swap them back.',
    need: 'Needs three different cards.', min: 3, art: () => 'A ⇄ B'
  },
  echo: {
    title: 'Echo', description: 'Study three pairs, hide them and recall the missing answer.',
    need: 'Needs three different cards.', min: 3, art: () => '1 2 ?'
  },
  lantern: {
    title: 'Lantern', description: 'Type the hidden answer. Light up a few letters when you need a clue.',
    need: 'Needs a letter or number in an answer up to 60 characters.', min: 1,
    art: () => h('span', null, icon('spark', 30))
  }
};
const example = [
  ['Our home galaxy', 'Milky Way'], ['The red planet', 'Mars'], ['Our closest star', 'Sun'],
  ['Largest planet in our solar system', 'Jupiter'], ['Planet closest to the Sun', 'Mercury'],
  ['Planet known for its great dark spot', 'Neptune'], ['Our natural satellite', 'Moon'],
  ['Second planet from the Sun', 'Venus'], ['Sixth planet from the Sun', 'Saturn'], ['Seventh planet from the Sun', 'Uranus']
].map(([front, back]) => ({ front, back }));

const button = (label, onclick, cls = 'ghost') => h('button', { type: 'button', class: 'btn ' + cls, onclick }, label);
const primary = (text, fn) => button(text, fn, 'arc-primary');
const row = (...items) => h('div', { class: 'row wrap' }, items);
const option = (value, label, selected = false) => h('option', { value, selected }, label);
const countText = count => count + (count === 1 ? ' card' : ' cards');

export function arcadeView() {
  const subjects = S.subjects.filter(s => !s.archived);
  const q = query();
  const subject = q.subject ? subjects.find(s => s.id === Number(q.subject)) : subjects[0];
  const sample = q.sample === '1' || !subjects.length;
  return live(() => {
    if (sample) return { cards: example };
    return subject ? api.get('/api/subjects/' + subject.id + '/flashcards') : { cards: [] };
  }, ({ cards }) => {
    const picker = h('select', { onchange: e => {
      location.hash = '#/arcade?' + (e.target.value === 'sample' ? 'sample=1' : 'subject=' + e.target.value);
    } }, !subject && !sample ? h('option', { disabled: true, selected: true }, 'Choose a subject') : null,
    subjects.map(s => option(s.id, s.name, !sample && subject === s)), option('sample', 'Example · Space', sample));
    const decks = [...new Set(cards.map(c => c.deck).filter(Boolean))].sort();
    const deck = h('select', { onchange: setup, disabled: !decks.length }, option('', 'All decks'), decks.map(d => option(d, d)));
    const side = h('select', { onchange: setup }, option('back', 'Back'), option('front', 'Front'));
    const size = h('select', null, [3, 5, 10].map(n => option(n, 'Up to ' + n, n === 5)));
    const controls = h('div', { class: 'card arc-controls' }, field('Card source', picker), field('Deck', deck),
      field('Guess side', side), field('Round size', size));
    const count = h('p', { role: 'status' });
    const menu = h('div', { class: 'arc-menu' });
    const library = h('div', { class: 'stack arc-library' }, controls,
      h('div', { class: 'row wrap between arc-toolbar' }, count,
        !sample && subject ? h('a', { href: '#/decks?subject=' + subject.id }, 'Manage cards') : null,
        sample && !subjects.length ? h('a', { href: '#/academics' }, 'Add a subject') : null),
      menu,
      h('p', { class: 'small' }, 'Use distinct text cards up to 140 characters on each side. Pictures, fill-in blanks and repeated or ambiguous pairs are skipped. ',
        !sample ? h('a', { href: '#/arcade?sample=1' }, 'Try the space example') : null));
    const stage = h('section', { class: 'card stack arc-stage', hidden: true });

    function setup() {
      const selected = cards.filter(c => !deck.value || c.deck === deck.value);
      const pools = arcadePools(selected, side.value === 'front');
      count.textContent = !subject && !sample ? 'That subject is unavailable. Choose another source.' :
        (sample ? 'Space example · ' : '') + pools.signal.length + ' of ' + countText(selected.length) + ' ready';
      menu.replaceChildren(...Object.entries(games).map(([key, game]) => {
        const pool = pools[key];
        const play = primary('Play ' + game.title, () => {
          library.hidden = true;
          stage.hidden = false;
          stage.dataset.game = key;
          const source = sample ? 'Space example' : subject.name + (deck.value ? ' · ' + deck.value : '');
          function fresh() {
            runRound(stage, key, source, pool, shuffle(pool).slice(0, Number(size.value)), fresh, () => {
              stage.hidden = true;
              stage.replaceChildren();
              library.hidden = false;
              play.focus();
            });
          }
          fresh();
        });
        play.disabled = pool.length < game.min;
        return h('article', { class: 'card stack arc-game', 'data-game': key },
          h('div', { class: 'arc-scene', 'aria-hidden': 'true' }, game.art()),
          h('h2', null, game.title), h('p', null, game.description),
          h('p', { class: 'small arc-availability' }, play.disabled ? game.need : countText(pool.length) + ' available'), play);
      }));
    }

    setup();
    return h('div', { class: 'view stack arcade-view' },
      h('header', null, h('h1', null, 'Study arcade'),
        h('p', null, 'Play at your own pace. Results stay in this round and never change grades or review dates.')),
      library, stage);
  });
}

function runRound(stage, key, source, pool, cards, fresh, leave) {
  const name = games[key].title;
  const results = [];
  const heading = h('h2', { tabindex: -1 });
  const progress = h('div', { class: 'arc-progress', 'aria-hidden': 'true' }, cards.map(() => h('i')));
  const board = h('div', { class: 'stack arc-board' });
  stage.replaceChildren(h('div', { class: 'row wrap between' }, h('b', { class: 'small' }, name + ' · ' + source),
    button('Change game', leave)), progress, heading, board);

  function next() {
    const index = results.length;
    if (index === cards.length) return summary();
    heading.textContent = 'Puzzle ' + (index + 1) + ' of ' + cards.length;
    progress.children[index].className = 'current';
    const card = cards[index];
    const finish = (label, clear) => {
      if (results.length !== index || !board.isConnected) return;
      results.push({ card, label, clear });
      progress.children[index].className = clear ? 'solved' : 'review';
      const feedback = h('h3', { tabindex: -1 }, label);
      board.replaceChildren(feedback, h('div', { class: 'arc-answer' },
        h('p', null, card.clue), h('strong', null, card.answer)),
      row(primary(index + 1 === cards.length ? 'See results' : 'Next puzzle', next)));
      feedback.focus();
    };
    if (key === 'repair') repair(board, card, pool, finish);
    if (key === 'echo') echo(board, card, pool, finish);
    if (key === 'forge') forge(board, card, finish);
    if (key === 'signal') sweep(board, card, pool, finish);
    if (key === 'lantern') lantern(board, card, finish);
    heading.focus();
  }

  function summary() {
    const retry = results.filter(r => !r.clear).map(r => r.card);
    heading.textContent = 'Round complete';
    board.replaceChildren(h('p', null, h('b', null, cards.length - retry.length + ' of ' + cards.length), ' solved on the first try without hints.'),
      row(retry.length ? primary('Retry with ' + countText(retry.length),
        () => runRound(stage, key, source, pool, shuffle(retry), fresh, leave)) : null, button('New round', fresh)),
      h('ol', { class: 'arc-recap' }, results.map(({ card, label }, i) => h('li', null,
        h('div', { class: 'row wrap between small' }, h('b', null, label),
          card.id ? h('a', { href: '#/decks?subject=' + card.subject_id + '&card=' + card.id }, 'Open card ' + (i + 1)) : null),
        h('p', null, card.clue), h('strong', null, card.answer)))));
    heading.focus();
  }
  next();
}

function forge(board, card, finish) {
  const game = tilePuzzle(card.answer);
  let hintUsed = false, retried = false;
  const line = h('div', { class: 'arc-line', role: 'status' });
  const pieces = game.bank.map((text, i) => h('button', { type: 'button', class: 'arc-piece', onclick: () => {
    game.place(i);
    paint((i + 1) % pieces.length);
  } }, text));
  const undo = button('Undo', () => paint(game.undo()));
  const reset = button('Clear', () => { game.reset(); paint(0); });
  const hint = button('Place next tile', () => { hintUsed = true; game.hint(); paint(0); });
  function paint(start) {
    if (game.solved) return finish(hintUsed ? 'Solved with a hint' : retried ? 'Solved on retry' : 'Solved', !hintUsed && !retried);
    const full = game.count === pieces.length;
    if (full) retried = true;
    line.textContent = (game.assembled || 'Your answer') + (full ? ' · Try a different order.' : '');
    pieces.forEach((piece, i) => { piece.disabled = game.used(i); });
    undo.disabled = reset.disabled = !game.count;
    if (start !== undefined) {
      const next = [...pieces.slice(start), ...pieces.slice(0, start)].find(b => !b.disabled);
      (next || undo).focus();
    }
  }
  board.replaceChildren(h('h3', { class: 'arc-question' }, card.clue),
    h('p', null, 'Choose the pieces in answer order. “Place next tile” fixes the first mistake and clears later pieces.'),
    line, h('div', { class: 'arc-bank', role: 'group', 'aria-label': 'Pieces' }, pieces),
    row(undo, reset, hint, button('Show answer', () => finish('Answer shown', false))));
  paint();
}

function sweep(board, card, pool, finish) {
  const signals = transmissions(card, pool);
  const notices = h('p', { role: 'status' });
  let assisted = false;
  const buttons = signals.map((signal, i) => h('button', { type: 'button', class: 'arc-signal', onclick: () => {
    if (signal.changed) return finish(assisted ? 'Found after a retry' : 'Signal found', !assisted);
    assisted = true;
    const button = buttons[i];
    button.disabled = true;
    button.append(h('b', null, 'Correct pair'));
    notices.textContent = 'That pair matches your card. Find the one with a different answer.';
    buttons.find(b => !b.disabled).focus();
  } }, h('b', null, signal.clue), h('span', null, signal.shown)));
  board.replaceChildren(h('h3', null, 'Which answer has changed?'),
    h('p', null, 'One of these three answers belongs on another card. Pick that row to restore it.'),
    h('div', { class: 'stack arc-signals' }, buttons), notices);
}

function lantern(board, card, finish) {
  const game = lanternPuzzle(card.answer);
  let hintUsed = false, retried = false;
  const mask = h('div', { class: 'arc-line arc-pattern', role: 'status' });
  const feedback = h('p', { role: 'status' });
  const input = h('input', { type: 'text', required: true, maxlength: 240, spellcheck: 'false', autocomplete: 'off', autocapitalize: 'off' });
  const reveal = button('Light a clue', () => { hintUsed = true; game.reveal(); paint(); input.focus(); });
  function paint() {
    reveal.disabled = game.remaining <= 1;
    mask.replaceChildren(h('span', { 'aria-hidden': 'true' }, game.pattern),
      h('span', { class: 'sr-only' }, game.pattern.replaceAll('▢', ' blank ')));
  }
  const form = h('form', { class: 'stack', onsubmit: e => {
    e.preventDefault();
    if (game.matches(input.value)) return finish(hintUsed ? 'Solved with a hint' : retried ? 'Solved on retry' : 'Solved', !hintUsed && !retried);
    retried = true;
    feedback.textContent = 'That differs from your card. Check the spelling, capitals and punctuation.';
    input.focus();
  } }, field('Your answer', input), feedback, row(h('button', { type: 'submit', class: 'btn arc-primary' }, 'Check answer'),
    reveal, button('Show answer', () => finish('Answer shown', false))));
  board.replaceChildren(h('h3', { class: 'arc-question' }, card.clue),
    h('p', null, 'Each square hides a letter or number. Match capitals and punctuation. The last square stays hidden.'), mask, form);
  paint();
}

// One pair stays intact. The target and a second card have traded answers.
function repair(board, card, pool, finish) {
  const [partner, intact] = shuffle(pool.filter(c => c !== card));
  let first;
  const status = h('p', { role: 'status' });
  const choices = shuffle([card, partner, intact]).map(c => {
    const answer = c === intact ? c.answer : c === card ? partner.answer : card.answer;
    const choice = h('button', { type: 'button', class: 'arc-signal', 'aria-pressed': 'false', onclick() {
      if (first && first !== choice) {
        const correct = c !== intact && first.dataset.answer !== intact.answer;
        return finish(correct ? 'Pairs repaired' : 'Review this pair', correct);
      }
      first = first ? null : choice;
      choice.setAttribute('aria-pressed', String(!!first));
      status.textContent = first ? 'Selected ' + c.clue + '. Choose the other row or tap again to undo.' : 'Selection cleared.';
    } }, h('b', null, c.clue), h('span', null, answer));
    choice.dataset.answer = answer;
    return choice;
  });
  board.replaceChildren(h('h3', null, 'Which two answers need to swap?'),
    h('p', null, 'Select both rows with mismatched answers. Leave the matching pair alone.'),
    h('div', { class: 'stack arc-signals' }, choices), status);
}

function echo(board, card, pool, finish) {
  const trio = shuffle([card, ...shuffle(pool.filter(c => c !== card)).slice(0, 2)]);
  let assisted = false;
  function study() {
    const start = primary('Hide answers', recall);
    board.replaceChildren(h('h3', null, 'Remember these three pairs'),
      ...trio.map(c => h('div', { class: 'arc-answer' }, h('p', null, c.clue), h('strong', null, c.answer))), start);
    start.focus();
  }
  function recall() {
    const prompt = h('h3', { tabindex: -1 }, card.clue);
    board.replaceChildren(prompt, h('p', null, 'Which answer went with this clue?'),
      ...shuffle(trio).map(c => button(c.answer, () => finish(c !== card ? 'Review this pair' :
        assisted ? 'Recalled with help' : 'Recalled', c === card && !assisted), 'soft')),
      button('See pairs again', () => { assisted = true; study(); }));
    prompt.focus();
  }
  study();
}
