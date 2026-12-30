const {test} = require('node:test');
const assert = require('node:assert/strict');
const helper = import('../public/js/focus-start.mjs');
const conflict = { status:409, data:{code:'snapshot_conflict'} };
const payload = { client_id:'stable-123', minutes:25 };

test('a rejected snapshot start retries the same request and account', async () => {
  const {startFocus} = await helper;
  const posts = [];
  const api = { async post(path, body) {
    posts.push({ path, body: {...body} });
    if (posts.length === 1) throw conflict;
    return { session: {id:1} };
  }};
  const saved = await startFocus(api, 4, payload, () => true);
  assert.equal(saved.session.id,1);
  assert.equal(posts.length,2);
  assert.deepEqual(posts[0], {path:'/api/focus/start', body:{...payload,expected_user:4}});
  assert.deepEqual(posts[1],posts[0]);
});

test('unknown outcomes, application conflicts and departed views do not retry', async () => {
  const {startFocus} = await helper;
  for (const [error, active, data, user] of [
    [{status:0}, true, payload, 4], [{status:503}, true, payload, 4],
    [{status:409, data:{session:{id:1}}}, true, payload, 4],
    [conflict, false, payload, 4], [conflict,true,{},4], [conflict,true,payload,null]
  ]) {
    let calls = 0;
    const api = { async post(){ calls++; throw error; }};
    await assert.rejects(startFocus(api, user, data, () => active), e => e === error);
    assert.equal(calls,1);
  }
});

test('leaving during the retry delay cancels the next request', async () => {
  const {startFocus} = await helper;
  let active = true, calls = 0;
  const api = { async post(){ calls++; throw conflict; }};
  const result = startFocus(api, 1, payload, () => active);
  await new Promise(resolve=>setTimeout(resolve,5));
  active = false;
  await assert.rejects(result, e => e === conflict);
  assert.equal(calls,1);
});

test('persistent contention stops after three retries', async () => {
  const {startFocus} = await helper;
  let calls = 0;
  const api = { async post(){ calls++; throw conflict; }};
  await assert.rejects(startFocus(api, 1, payload, () => true), e => e === conflict);
  assert.equal(calls,4);
});
