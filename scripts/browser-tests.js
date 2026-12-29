// Each test has its own Chrome and temporary server. Run serially so animation
// and focus checks don't compete for CPU. Report all failures in one run.
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const dir = path.resolve(__dirname, '../test');
const suites = fs.readdirSync(dir).filter(f=>/^e2e_[a-z0-9_]+\.js$/.test(f) && f !== 'e2e_lib.js').sort();
if (!suites.length) throw new Error('Browser tests missing from this checkout');
const failed = [];
for (const file of suites) {
  console.log('\nRunning '+file);
  const run = spawnSync(process.execPath,[path.join(dir,file)],{stdio:'inherit', timeout:360000});
  if (run.error) console.error(run.error.message);
  if (run.status !== 0) failed.push(file);
}
console.log((suites.length-failed.length)+' of '+suites.length+' browser suites passed');
if (failed.length) {
  console.error('Failed suites: '+failed.join(', '));
  process.exitCode=1;
}
