const test = require('node:test');
const assert = require('node:assert/strict');
const models = import('../public/js/arcade.mjs');

test('arcade pools skip ambiguity, pictures, blanks and unsuitable answers in either direction', async () => {
  const { arcadePools } = await models;
  const cards = [
    ['A', 'Mars'], ['a', 'MARS'], ['Blue', 'Bleu'], ['Blue', 'Navy'], ['Sky', 'BLEU'],
    ['Sum', '42'], ['Number', '5'], ['Symbol', '!!'], ['Note', 'z'.repeat(61)],
    ['Hidden {{word}}', 'word'], ['Too long', 'x'.repeat(141)], ['Same', ' same ']
  ].map(([front, back]) => ({ front, back }));
  cards.push({ front: 'Image', back: 'Yes', image_id: 2 });
  const pools = arcadePools(cards);
  assert.deepEqual(pools.signal.map(c => c.answer), ['Mars', '42', '5', '!!', 'z'.repeat(61)]);
  assert.deepEqual(pools.forge.map(c => c.answer), ['Mars', '42']);
  assert.deepEqual(pools.lantern.map(c => c.answer), ['Mars', '42', '5']);
  assert.deepEqual(arcadePools(cards, true).forge.map(c => c.answer), ['Sum', 'Number', 'Symbol', 'Note']);
  assert.deepEqual(arcadePools([]), { forge: [], signal: [], repair: [], echo: [], lantern: [] });
});

test('forge preserves graphemes, protects against reusing a tile and repairs a bad prefix', async () => {
  const { tilePuzzle } = await models;
  const game = tilePuzzle('a b a');
  game.place(game.bank.indexOf('b'));
  game.place(game.bank.indexOf('b'));
  game.place(-1);
  assert.equal(game.count, 1);
  game.hint();
  assert.equal(game.assembled, 'a');
  game.hint();
  game.hint();
  assert.equal(game.solved, true);
  game.undo();
  assert.equal(game.assembled, 'a b');
  game.reset();
  assert.equal(game.count, 0);
  assert.deepEqual(tilePuzzle('👩‍🔬🎈').bank, ['🎈', '👩‍🔬']);
  assert.equal(tilePuzzle('aaa'), null);
});

test('forge is shuffled and solvable for repeated letters and long phrases', async () => {
  const { tilePuzzle } = await models;
  for (const text of ['Blue', 'a'.repeat(123) + 'b', 'go go there', 'yes or '.repeat(18).trim(), 'ABBA', 'abcabcabcabcabcabcx']) {
    for (let n = 0; n < 10; n++) {
      const game = tilePuzzle(text);
      assert.ok(game.bank.length <= 12);
      assert.notEqual(game.bank.join(text.includes(' ') ? ' ' : ''), text);
      for (const _ of game.bank) game.hint();
      assert.equal(game.assembled, text);
      assert.equal(game.solved, true);
    }
  }
});

test('signal sweep changes exactly one answer and does not mutate any source', async () => {
  const { transmissions } = await models;
  const pool = ['One', 'Two', 'Three', 'Four'].map((answer, clue) => Object.freeze({ clue, answer }));
  for (const card of pool) {
    const rows = transmissions(card, pool);
    assert.equal(new Set(rows.map(x => x.shown)).size, 3);
    assert.equal(new Set(rows.map(x => x.clue)).size, 3);
    assert.deepEqual(rows.filter(x => x.shown !== x.answer).map(x => x.clue), [card.clue]);
    assert.equal(rows.filter(x => x.changed).length, 1);
  }
  assert.deepEqual(transmissions(pool[0], pool.slice(0, 3)), []);
});

test('lantern reveals in stages, keeps one square and checks case, accents and punctuation', async () => {
  const { lanternPuzzle } = await models;
  const game = lanternPuzzle('Été 42!');
  assert.equal(game.pattern, '▢▢▢ ▢▢!');
  game.reveal();
  assert.equal(game.remaining, 3);
  for (let i = 0; i < 4; i++) game.reveal();
  assert.equal(game.remaining, 1);
  assert.equal(game.matches(' E\u0301té   42! '), true);
  assert.equal(game.matches('été 42!'), false);
  assert.equal(game.matches('Été 42'), false);
  assert.equal(lanternPuzzle('C++').pattern, '▢++');
});
