const app = require('./app');
const config = require('./config');
const ingest = require('./ingest');
const ai = require('./ai');
ingest.resumePending();
app.listen(config.port, () => {
  console.log('Lumen running at http://localhost:' + config.port);
  console.log(ai.configured() ? 'AI: enabled (' + config.model + ')' : 'AI: NOT configured - set ANTHROPIC_API_KEY in .env to enable the tutor and document analysis.');
});
