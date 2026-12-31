// Only short, unambiguous text cards can be used for automatic checking.
import { playable, shuffle } from './pairs.mjs';

const segmenter = typeof Intl.Segmenter === 'function' ? new Intl.Segmenter(undefined, { granularity: 'grapheme' }) : null;
const letters = text => segmenter ? Array.from(segmenter.segment(text), x => x.segment) : Array.from(text);
const clean = text => text.normalize('NFC').trim().replace(/\s+/gu, ' ');
const hidden = ch => /[\p{L}\p{N}]/u.test(ch);

export function arcadePools(cards, reverse = false) {
  const pool = playable(cards).map(({ front, back, id, subject_id }) => ({
    id, subject_id,
    clue: clean(reverse ? back : front),
    answer: clean(reverse ? front : back)
  }));
  return {
    forge: pool.filter(c => tilesFor(c.answer)),
    signal: pool,
    repair: pool, echo: pool,
    lantern: pool.filter(c => {
      const chars = letters(c.answer);
      return chars.length <= 60 && chars.some(hidden);
    })
  };
}

// Split phrases by words, single words by grapheme. Keep at most 12 buttons.
function tilesFor(answer) {
  const joiner = answer.includes(' ') ? ' ' : '';
  const parts = joiner ? answer.split(joiner) : letters(answer);
  const tiles = [];
  const size = Math.ceil(parts.length / 12);
  for (let i = 0; i < parts.length; i += size) tiles.push(parts.slice(i, i + size).join(joiner));
  const swap = tiles.findIndex((t, i) => i && [tiles[i - 1], t].join(joiner) !== [t, tiles[i - 1]].join(joiner));
  return swap < 0 ? null : { tiles, joiner, swap };
}

export function tilePuzzle(answer) {
  const split = tilesFor(answer);
  if (!split) return null;
  const { tiles, joiner, swap } = split;
  let bank = shuffle(tiles);
  if (bank.join(joiner) === answer) {
    // A permutation can still spell the answer with repeated pieces.
    bank = tiles.slice();
    [bank[swap - 1], bank[swap]] = [bank[swap], bank[swap - 1]];
  }
  const order = [];
  function place(index) {
    if (Number.isInteger(index) && index >= 0 && index < bank.length && !order.includes(index)) order.push(index);
  }
  return {
    bank,
    place,
    undo() { return order.pop(); },
    reset() { order.length = 0; },
    hint() {
      // Keep the correct prefix, even if the learner used identical tiles in a different order.
      let n = 0;
      while (n < order.length && bank[order[n]] === tiles[n]) n++;
      order.length = n;
      place(bank.findIndex((text, i) => text === tiles[n] && !order.includes(i)));
    },
    used: index => order.includes(index),
    get count() { return order.length; },
    get assembled() { return order.map(i => bank[i]).join(joiner); },
    get solved() { return order.length === bank.length && this.assembled === answer; }
  };
}

// A fourth card supplies the misplaced answer. No new statements are saved.
export function transmissions(target, pool) {
  const others = shuffle(pool.filter(c => c !== target));
  if (others.length < 3 || !pool.includes(target)) return [];
  return shuffle([target, others[0], others[1]]).map(card => ({
    ...card, shown: card === target ? others[2].answer : card.answer, changed: card === target
  }));
}

export function lanternPuzzle(answer) {
  const chars = letters(answer);
  const covered = shuffle(chars.map((_, i) => i).filter(i => hidden(chars[i])));
  const step = Math.ceil((covered.length - 1) / 3);
  return {
    get pattern() { return chars.map((ch, i) => covered.includes(i) ? '▢' : ch).join(''); },
    get remaining() { return covered.length; },
    reveal() { if (covered.length > 1) covered.splice(0, Math.min(step, covered.length - 1)); },
    matches: guess => clean(guess) === answer
  };
}
