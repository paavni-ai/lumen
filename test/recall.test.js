const test=require('node:test');
const assert=require('node:assert/strict');
const lib=import('../public/js/recall.mjs');

test('Recall accepts pasted pairs and preserves scientific notation',async()=>{
  const {parseLines}=await lib;
  const {cards,rejected}=parseLines('• A: 12:30\r\nB → 1.4 × 10⁻²\nC\t-17\nD => a:b\nE – 7\nF::x²\nG {{H₂O}}.');
  assert.deepEqual(cards.map(x=>x.back),['12:30','1.4 × 10⁻²','-17','a:b','7','x²','H₂O']);
  assert.equal(cards[6].front,'G _____.');
  assert.deepEqual(rejected,[]);
});
test('Recall reveals line numbers for rejected and duplicate prompts',async()=>{
  const {parseLines}=await lib;
  const result=parseLines('A: yes\n\na: no\n{{all}}\nTwo {{one}} {{two}}\nwhy\n→ no\n'+ 'a'.repeat(1001)+': long\nx → '+'b'.repeat(2001));
  assert.deepEqual(result.duplicates,[3]);
  assert.deepEqual(result.rejected,[4,5,6,7,8,9]);
  assert.equal(result.cards.length,1);
});
test('Marking ignores whitespace and canonical accent differences only',async()=>{
  const {matches}=await lib;
  assert.ok(matches(' e\u0301  \nb','é b'));
  for(const pair of [['',''],['Co','CO'],['1.0','10'],['-1','1'],['kg','KG']])assert.ok(!matches(...pair));
});
test('Choices are unique, include the key, and never change source cards',async()=>{
  const {choicesFor,shuffle}=await lib;
  const pool=['a','b','b ','c','d','e'].map(back=>Object.freeze({back}));
  Object.freeze(pool);
  for(let i=0;i<50;i++){
    const list=choicesFor('a',pool);
    assert.equal(new Set(list.map(x=>x.trim())).size,4);
    assert.ok(list.includes('a'));
    assert.equal(shuffle(pool).length,6);
  }
  assert.deepEqual(choicesFor('a',[{back:'a'}]),['a']);
});
test('CSV quotes delimiters and protects spreadsheet formulas',async()=>{
  const {csvText}=await lib;
  assert.equal(csvText([{front:'Where, "here"?',back:'-1'},{front:'+q',back:'=1'}],'@abc','deck'),
    'front,back,topic,deck\r\n"Where, ""here""?","\'-1","\'@abc","deck"\r\n"\'+q","\'=1","\'@abc","deck"');
});
test('Malformed gaps and long runs of spaces do not generate broken pairs',async()=>{
  const {parseLines}=await lib;
  const parsed=parseLines('A: {{unfinished\nB → }}\nC'+ ' '.repeat(49000)+'D\nD: -4');
  assert.deepEqual(parsed.rejected,[1,2,3]);
  assert.equal(parsed.cards[0].back,'-4');
});
