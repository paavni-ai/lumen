// Is the server that is running the same code as the files on disk? Lumen has no build step and serves its screens
// straight from disk, so after an update the browser gets new screens while an un-restarted server keeps old logic.
// We fingerprint the server's own source at boot and compare it with the files now; a mismatch means "restart me".
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

function fingerprint(dir) {
  const h = crypto.createHash('sha1');
  const walk = (d) => { for (const e of fs.readdirSync(d, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) { const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else if (e.name.endsWith('.js')) { h.update(path.relative(dir, p)); h.update(fs.readFileSync(p)); } } };
  try { walk(dir); } catch { return 'unknown'; }
  return h.digest('hex').slice(0, 12);
}
const DIR = __dirname;
const boot = fingerprint(DIR);
let cache = { at: 0, disk: boot };
function status() {
  if (Date.now() - cache.at > 15000) cache = { at: Date.now(), disk: fingerprint(DIR) };
  return { id: boot, stale: cache.disk !== boot };
}
module.exports = { fingerprint, status, boot };
