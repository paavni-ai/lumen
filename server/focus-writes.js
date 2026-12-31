// A local FIFO for short cloud timer mutations. Acquire before reading the
// snapshot, so the next request can see the preceding conditional commit.
// Other containers still race. The Blob version check remains authoritative.
function focusWrites(maxWaiting = 16, timeoutMs = 3000) {
  let busy = false;
  const waiting = new Set();

  function grant() {
    busy = true;
    let released = false;
    return () => {
      if (released) return;
      released = true;
      const next = waiting.values().next().value;
      if (next) next();
      else busy = false;
    };
  }

  return function acquire(res) {
    if (res.destroyed) return null;
    if (!busy) return grant();
    if (waiting.size >= maxWaiting) return null;
    return new Promise(resolve => {
      const cancel = () => settle(null);
      const ready = () => settle(grant());
      function settle(release) {
        waiting.delete(ready);
        clearTimeout(timer);
        res.off('close', cancel);
        resolve(release);
      }
      const timer = setTimeout(cancel, timeoutMs);
      res.once('close', cancel);
      waiting.add(ready);
    });
  };
}

module.exports = { focusWrites };
