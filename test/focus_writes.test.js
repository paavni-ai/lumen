const {test} = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const { focusWrites } = require('../server/focus-writes');

test('timer writers take turns in arrival order and release only once', async () => {
  const take = focusWrites();
  const release = await take(new EventEmitter());
  const order = [];
  const responses = Array.from({length:4}, () => new EventEmitter());
  const pending = responses.map((res,i) => take(res).then(done => {
    assert.equal(typeof done,'function');
    order.push(i);
    assert.equal(res.listenerCount('close'),0);
    done();
    done();
  }));
  assert.deepEqual(order,[]);
  release();
  release();
  await Promise.all(pending);
  assert.deepEqual(order,[0,1,2,3]);
});

test('a client leaving the queue frees its slot and never runs', async () => {
  const take = focusWrites(1);
  const done = await take(new EventEmitter());
  const closed = new EventEmitter();
  const waiting = take(closed);
  assert.equal(await take(new EventEmitter()),null);
  closed.emit('close');
  assert.equal(await waiting,null);
  assert.equal(closed.listenerCount('close'),0);
  const next = take(new EventEmitter());
  done();
  (await next)();
  assert.equal(await take({destroyed:true}),null);
});

test('a slow holder does not leave waiters pending indefinitely', async () => {
  const take = focusWrites(1,20);
  const done = await take(new EventEmitter());
  const expired = new EventEmitter();
  assert.equal(await take(expired),null);
  assert.equal(expired.listenerCount('close'),0);
  const waiting = take(new EventEmitter());
  done();
  (await waiting)();
});
