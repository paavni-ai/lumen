const test = require('node:test');
const assert = require('node:assert/strict');
const helpers = import('../public/js/home-report.mjs');

test('weekly charts show missing points distinctly from zero and preserve relative heights', async () => {
  const { chartValues } = await helpers;
  const days = [
    { possible:0, earned:0, answers:0 },
    { possible:4, earned:0, answers:2 },
    { possible:4, earned:1, answers:4 }
  ];
  assert.deepEqual(chartValues('points',days),[
    {text:'—',missing:true,height:0},
    {text:'0%',missing:false,height:0},
    {text:'25%',missing:false,height:25}
  ]);
  assert.deepEqual(chartValues('answers', days).map(d => d.height), [0,50,100]);
  assert.equal(chartValues('answers', [days[0]])[0].height, 0);
});

test('weekly summaries use earned points over all possible points and retain short focus time', async () => {
  const { duration, stat } = await helpers;
  assert.equal(stat('points',{ earned:1.5, possible:6 }), '25%');
  assert.equal(duration(0), '0m');
  assert.equal(duration(5), '5s');
  assert.equal(duration(3665), '1h 1m 5s');
  assert.equal(duration(7200), '2h');
});

test('weekly exports include the selected scope, both periods, active days, missed topic scores and opt-in milestones', async () => {
  const { weeklyText } = await helpers;
  const empty = {active:0,answers:0,cards:0,possible:0,earned:0,seconds:0,tasks:0};
  const now = {active:1,answers:2,cards:1,possible:5,earned:2.5,seconds:45,tasks:1};
  const data = {
    start:'2026-12-26',end:'2027-01-01',
    days:[{date:'2026-12-26',...empty},{date:'2027-01-01',...now}], current:now,previous:empty,
    topics:[{topic:'Limits',subject_id:2,earned:2.5,possible:5,n:2}],
    milestones:[{title:'First steps',value:2,target:1,unit:'scored responses'}]
  };
  const report = weeklyText(data, 'Methods', id=>id===2?'Methods':'', true);
  for (const phrase of ['Methods','2026-12-26 to 2027-01-01','1 active day · 2 scored responses · 1 card review',
    '45s focus time','1 task completed','2.5 / 5 points (50%)','Previous seven days','2026-12-26 · No recorded activity',
    'Methods · Limits · 2 responses','First steps · Reached · 1 scored response']) {
    assert.ok(report.includes(phrase),phrase);
  }
  assert.ok(!weeklyText(data,'Methods',()=>'',false).includes('First steps'));
});

test('completed milestones state the goal once rather than showing a fraction above 100%', async () => {
  const { milestoneText } = await helpers;
  assert.equal(milestoneText({ unit:'scored responses', value:0, target:1 }), '0 / 1 scored response');
  assert.equal(milestoneText({ unit:'scored responses', value:203, target:1 }), 'Reached · 1 scored response');
  assert.equal(milestoneText({ unit:'practice days', value:21, target:30 }), '21 / 30 practice days');
});
