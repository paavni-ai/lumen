const app = require('./app');
const config = require('./config');
const ingest = require('./ingest');
const ai = require('./ai');
ingest.resumePending();
app.listen(config.port, () => {
  console.log('Lumen running at http://localhost:' + config.port);
  const st = ai.status();
  console.log(st.configured ? 'AI: provider ' + st.label + ', model ' + st.model + ' (key present; not yet verified - use Admin > AI connection > Test)' : 'AI: NOT configured. ' + st.setup);
});
