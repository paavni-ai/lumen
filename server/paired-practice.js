// Topic is the stable pair key. Published topics must retain their meaning across releases.
const fs = require('node:fs');
const path = require('node:path');
const { parseCSV } = require('./cardsio');
const { all, get, run, tx } = require('./db');
const { recordMistake } = require('./studio');

const titles = { methods: 'Mathematical Methods', biology: 'Biology', english: 'English Literary Studies' };
const ratings = ['independent', 'assisted', 'missed'];
const delays = [1, 24, 72];

function readForm(pack, form) {
  const file = path.join(__dirname, '../docs/exam-practice', pack + '-' + form + '.csv');
  const rows = parseCSV(fs.readFileSync(file, 'utf8')).slice(1);
  const cards = new Map();
  for (const [question, answer, topic] of rows) {
    if (!topic || !question || !answer || cards.has(topic)) throw new Error('Invalid practice pair in ' + file);
    cards.set(topic, { question, answer });
  }
  return cards;
}

const packs = Object.keys(titles).map(id => {
  const first = readForm(id, 'A'), later = readForm(id, 'B');
  if (first.size !== later.size || !first.size) throw new Error('Incomplete practice set ' + id);
  const items = Array.from(first, ([topic, initial]) => {
    const followup = later.get(topic);
    if (!followup || initial.question === followup.question) throw new Error('Missing variant for ' + topic);
    return { topic, initial, followup };
  });
  return { id, title: titles[id], items };
});

function phase(row, now) {
  if (!row) return 'initial';
  if (row.followup) return 'complete';
  return now >= row.due_ms ? 'followup' : 'waiting';
}

module.exports = function mount(api, { ownSubject, bad }) {
  const url = '/subjects/:id/paired-practice';
  api.get(url, (req, res) => {
    const subject = ownSubject(req, res);
    if (!subject) return;
    const now = Date.now();
    const rows = all('SELECT * FROM practice_pairs WHERE user_id=? AND subject_id=?', req.user.id, subject.id);
    res.json({ now, delays, packs: packs.map(({ id, title, items }) => ({
      id, title, items: items.map(({ topic, initial, followup }) => {
        const row = rows.find(r => r.pack === id && r.topic === topic);
        const state = phase(row, now);
        // No second question or answer in the payload before its own due time.
        return { topic, state, initial, followup: ['followup', 'complete'].includes(state) ? followup : undefined,
          firstRating: row?.initial, due: row?.due_ms, finalRating: row?.followup, finished: row?.finished_ms };
      })
    })) });
  });

  api.post(url, (req, res) => {
    const subject = ownSubject(req, res);
    if (!subject) return;
    const { pack, topic, stage, rating, hours, logMistake = false } = req.body || {};
    const item = packs.find(p => p.id === pack)?.items.find(i => i.topic === topic);
    if (!item || typeof logMistake !== 'boolean' || !['initial', 'followup'].includes(stage) || !ratings.includes(rating) ||
        (stage === 'initial' && !delays.includes(hours))) return bad(res, 'Check the practice question, rating and delay.');
    const key = [req.user.id, subject.id, pack, topic];
    const where = 'user_id=? AND subject_id=? AND pack=? AND topic=?';
    const row = get('SELECT * FROM practice_pairs WHERE ' + where, ...key);
    // Replaying the same save after a lost acknowledgement must not move the deadline.
    if (row?.[stage] === rating) return res.json({ saved: true, duplicate: true, due: row.due_ms });
    const now = Date.now();
    if (phase(row, now) !== stage) return bad(res, 'This question is not available at that stage. Refresh practice to see its current status.', 409);
    const due = row?.due_ms ?? now + hours * 3600000;
    tx(() => {
      if (stage === 'initial') {
        run('INSERT INTO practice_pairs(user_id, subject_id, pack, topic, initial, started_ms, due_ms) VALUES(?,?,?,?,?,?,?)',
          ...key, rating, now, due);
      } else {
        run('UPDATE practice_pairs SET followup=?, finished_ms=? WHERE ' + where, rating, now, ...key);
      }
      if (logMistake && rating !== 'independent') {
        const card = item[stage];
        recordMistake(req.user.id, subject.id, {
          qkey: 'pair:' + pack + ':' + topic + ':' + stage,
          question: card.question, explanation: card.answer, topic, source: 'practice'
        });
      }
    });
    res.json({ saved: true, due });
  });
};
