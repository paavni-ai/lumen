// Start Lumen. The port is checked FIRST, before the database is opened: if an older Lumen is still running on it, we
// stop with clear instructions instead of updating the database and then failing to start (which left the old server
// answering the browser, so new features silently did nothing).
const net = require('net');
const config = require('./config');
if (!process.env.LUMEN_LOG) process.env.LUMEN_LOG = 'json';   // real runs log; tests and scripts stay silent (set LUMEN_LOG=off to silence)

function portFree(port) {
  return new Promise((resolve) => {
    const s = net.createServer();
    s.once('error', (e) => {
      if (e.code === 'EADDRINUSE') return resolve(false);
      console.error('Lumen cannot listen on port ' + port + ' (' + e.code + '). Check local network permissions.');
      process.exit(1);
    });
    s.once('listening', () => s.close(() => resolve(true)));
    s.listen(port);
  });
}
function whoHas(port) {
  try { return require('child_process').execFileSync('lsof', ['-ti', 'tcp:' + port, '-sTCP:LISTEN'], { encoding: 'utf8', timeout: 3000 }).trim().split('\n').filter(Boolean); } catch { return []; }
}
(async () => {
  if (!(await portFree(config.port))) {
    const pids = whoHas(config.port);
    console.error('\nLumen could not start: port ' + config.port + ' is already in use.');
    console.error('Most likely an older Lumen is still running, so your browser is still talking to the old one.');
    console.error(pids.length ? 'Stop it with:   kill ' + pids.join(' ') + '\nthen run:       npm start' : 'Close the Terminal window where Lumen is already running (or press Ctrl+C in it), then run npm start again.');
    console.error('(Nothing was changed. Your data was not touched.)\n');
    process.exit(1);
  }
  const app = require('./app');
  const ingest = require('./ingest');
  const ai = require('./ai');
  if (!config.cloud) ingest.resumePending();
  const server = app.listen(config.port, () => {
    console.log('Lumen running at http://localhost:' + config.port);
    const st = ai.status();
    console.log(!st.enabled ? 'AI: OFF (core product only). Set AI_ENABLED=1 to allow the optional AI features.' : st.configured ? 'AI: provider ' + st.label + ', model ' + st.model + ' (key present; not yet verified - use Admin > AI connection > Test)' : 'AI: NOT configured. ' + st.setup);
  });
  // hosts stop the old copy with SIGTERM on every deploy: finish what is in flight, then leave
  const bye = () => { server.close(() => process.exit(0)); setTimeout(() => process.exit(0), 8000).unref(); };
  process.once('SIGTERM', bye); process.once('SIGINT', bye);
})();
