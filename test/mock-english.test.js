const { test } = require('node:test');
const assert = require('node:assert/strict');
const english = require('../server/mock/english');

const original = 'crossing hem tide bench laundry weather dictionary lift apricots receipt chalk understudy quiet map lantern museum sprint wintercoat watch paint ice tutor orchard radio stairs violas shadow tickets kite seed'.split(' ');
const added = {
  band: 'Narrative voice', umbrellas: 'Colour', timetable: 'Tone', misprint: 'Time',
  microphone: 'Hyperbole', citygate: 'World building', equaliser: 'Figurative language',
  ladder: 'Values', breadvan: 'Motivation', landing: 'Typography', postbox: 'Repetition',
  lemontree: 'Perception', wheelbarrow: 'Expectation',
};

test('English keeps original attempt keys and covers every topic in independent passages', () => {
  const byGroup = Object.groupBy(english, q => q.group);
  assert.equal(Object.keys(byGroup).length, 43);
  for (const group of original) {
    assert.deepEqual(byGroup[group].map(q => q.key), [0,1,2,3].map(i => group + '-' + i));
  }
  for (const [group, topic] of Object.entries(added)) {
    assert.equal(byGroup[group].length, 1);
    assert.equal(byGroup[group][0].key, group + '-0');
    assert.equal(byGroup[group][0].topic, topic);
  }
  const passages = rows => new Set(rows.map(q => q.stem.split('\n\n')[0]));
  assert.equal(passages(english).size, 43);
  for (const [topic, items] of Object.entries(Object.groupBy(english, q => q.topic))) {
    assert.ok(passages(items).size >= 2, topic);
  }
});

test('English samples quote passage evidence and mark interpretation separately', () => {
  for (const q of english) {
    const [source, prompt] = q.stem.split('\n\n');
    const [, quote, reading] = q.answer.match(/^“(.+)” — (.+)$/);
    assert.equal(q.type, 'long');
    assert.equal(q.marks, 2);
    assert.equal(q.criteria.length, 2);
    assert.ok(source.includes(quote) && q.criteria[0].includes(quote), q.key);
    assert.match(q.criteria[0], /quotation or accurate reference/);
    assert.ok(reading.length > 20 && q.criteria[1].length > 20 && q.criteria[1] !== q.criteria[0]);
    assert.ok(prompt.includes('?') && !q.stem.includes(reading), q.key);
  }
});

test('landing passage makes letter case explicit for readers who cannot see the typography', () => {
  const { stem } = english.find(q => q.group === 'landing');
  assert.match(stem, /landing clear’.*landing CLEAR’/);
  assert.match(stem, /lower case.*last word is in capitals/);
});
