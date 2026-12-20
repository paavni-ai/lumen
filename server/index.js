const app = require('./app');
const config = require('./config');
const ingest = require('./ingest');
const ai = require('./ai');
ingest.resumePending();
app.listen(config.port, () => {
  console.log('Lumen running at http://localhost:' + config.port);
  const st = ai.status();
  console.log(!st.enabled ? 'AI: OFF (core product only). Set AI_ENABLED=1 to allow the optional AI features.' : st.configured ? 'AI: provider ' + st.label + ', model ' + st.model + ' (key present; not yet verified - use Admin > AI connection > Test)' : 'AI: NOT configured. ' + st.setup);
});
