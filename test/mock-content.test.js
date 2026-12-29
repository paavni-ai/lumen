const { test } = require('node:test');
const assert = require('node:assert/strict');
const methods = require('../server/mock/methods');
const biology = require('../server/mock/biology');

// Keep numeric keys stable for stored attempts, even when a question is reworded.
const expected = {
  slope: [7,17,-15,-8], vertex: [4,3,1,2.5], rate: [8,12,28,45], chain: [150,225,108,540],
  product: [39,11,24,-7], integral: [-6,4,-4,20], constant: [3,-15,11,-4], rectangle: [20.25,42.25,81,121],
  log: [29,79,121,94], growth: [960,315,1440,432], decay: [160,120,30,36], range: [1,-3,5,7],
  period: [180,120,90,60], quadratic: [5,7,9,11], distance: [5,13,17,25], inverse: [7,4,-1,2],
  compose: [81,16,81,169], bound: [9,24,12,9], conditional: [.25,.6,.45,.32], complement: [.36,.875,.3439,.64],
  joint: [.54,.45,.38,.5], binomial: [.384,.25,.2592,.354294], mean: [-1,1,5,-3], standard: [1.5,-2,.25,-1.5],
  sample: [42.5,48,58,65], margin: [7,7,10,13], median: [5.5,6,9.5,10], sequence: [28,18,56,27],
  series: [80,155,15,63], area: [9,8,48,100],
};

test('Methods keeps every keyed answer and offers varied reasoning across families', () => {
  const families = Object.groupBy(methods, q => q.group);
  assert.deepEqual(Object.keys(families), Object.keys(expected));
  let varied = 0;
  for (const [family, items] of Object.entries(families)) {
    const forms = new Set(items.map(q => q.stem.replace(/[−-]?\d+(?:\.\d+)?/g, '#')));
    if (forms.size > 1) varied++;
    assert.equal(items.length, 4);
    for (const [i, q] of items.entries()) {
      assert.equal(q.key, family + '-' + i);
      assert.equal(Number(q.answer), expected[family][i], q.key);
      assert.ok(q.options.tol <= 1e-6 && q.options.tol > 0);
      assert.doesNotMatch(q.stem + q.explanation, /undefined|NaN|Infinity/);
    }
  }
  assert.ok(varied >= 20);
});

test('biology survey answer keys follow the displayed counts, including missed species', () => {
  const groups = Object.groupBy(biology, q => q.group);
  const surveys = Object.values(groups).filter(rows => rows[0].topic === 'Species richness');
  assert.equal(surveys.length, 6);
  for (const [richness, proportion, evenness] of surveys) {
    const [, siteA, siteB] = richness.stem.match(/Site A has ([\d, ]+)\. Site B has ([\d, ]+)\./);
    const [a, b] = [siteA, siteB].map(site => site.split(', ').map(Number));
    assert.equal(a.length, b.length);
    assert.ok(b.includes(0));
    assert.equal(Number(richness.answer), b.filter(Boolean).length);
    const sum = x => x.reduce((s,v) => s+v, 0);
    assert.equal(Number(proportion.answer), 100*Math.max(...a)/sum(a));
    // Independently compare Simpson concentration for equally rich communities.
    const concentration = x => sum(x.map(v => v*v)) / sum(x)**2;
    assert.equal(a.filter(Boolean).length, b.filter(Boolean).length);
    assert.notEqual(concentration(a), concentration(b));
    const site = concentration(a) < concentration(b) ? 'A' : 'B';
    assert.ok(evenness.answer.startsWith('Site ' + site + ' is more even.'));
    assert.ok(evenness.criteria[0].includes('Site ' + site));
  }
});

test('population, trophic energy and chart keys agree with each displayed dataset', () => {
  const groups = Object.groupBy(biology, q => q.group);
  let checked = 0;
  for (const rows of Object.values(groups)) {
    const [q] = rows;
    const numbers = q.stem.split('\n')[0].match(/\d+/g)?.map(Number);
    let results;
    if (q.topic === 'Population balance') {
      const [area, start, born, died, arrived, left] = numbers;
      const end = start + born + arrived - died - left;
      results = [end, arrived-left, end/area];
    } else if (q.topic === 'Energy transfer') {
      const [plant, grazer, predator] = numbers;
      results = [100*grazer/plant, grazer-predator];
    } else if (q.topic === 'Reading a key') {
      const [end, start] = numbers;
      results = [end-start, 100*(end-start)/start];
    } else continue;
    assert.deepEqual(rows.filter(r => r.type === 'numeric').map(r => Number(r.answer)), results, q.group);
    checked++;
  }
  assert.equal(checked, 18);
});
