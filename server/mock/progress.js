const { all } = require('../db');
const { readDraft } = require('../exam-draft');

// Mock IDs come from the server bank. An editable attempt title is not a pack identifier.
function progress(uid, sid, pack) {
  const serverNow = Date.now();
  const key = 'x-' + pack + '-%';
  const open = all(`SELECT id, state, started_at, deadline_at, snapshot, answers, scores FROM attempts
    WHERE user_id=? AND subject_id=? AND state IN ('in_progress','pending_marking')
    AND json_extract(snapshot, '$[0].id') LIKE ? ORDER BY id DESC LIMIT 5`, uid, sid, key);
  const unfinished = open.map(row => {
    const qs = JSON.parse(row.snapshot), scores = JSON.parse(row.scores), answers = JSON.parse(row.answers);
    const summary = { id: row.id, state: row.state, started: row.started_at, count: qs.length };
    if (row.state === 'pending_marking') {
      return { ...summary, pending: qs.filter(q => scores[q.id]?.status === 'pending').length };
    }
    const draft = readDraft(row);
    const elapsed = !!row.deadline_at && Date.parse(row.deadline_at.replace(' ', 'T') + 'Z') <= serverNow;
    return { ...summary, elapsed, deadline: row.deadline_at, position: draft.index + 1, flagged: draft.flags.length,
      filled: qs.filter(q => String(answers[q.id] ?? '').trim()).length };
  });

  const rows = all(`SELECT id, final_at, snapshot, scores, total, max FROM attempts
    WHERE user_id=? AND subject_id=? AND state='final'
    AND json_extract(snapshot, '$[0].id') LIKE ? ORDER BY final_at DESC, id DESC LIMIT 10`, uid, sid, key);
  // The report window is ten finals. Seed it with identifiers only from earlier
  // finals so that a prompt does not become fresh when it falls out of view.
  const prompts = new Set(), sources = new Set();
  if (rows.length === 10) {
    const older = all(`SELECT DISTINCT json_extract(q.value,'$.id') AS prompt, json_extract(q.value,'$.group') AS source
      FROM (SELECT snapshot FROM attempts WHERE user_id=? AND subject_id=? AND state='final'
        AND json_extract(snapshot, '$[0].id') LIKE ? ORDER BY final_at DESC, id DESC LIMIT -1 OFFSET 10) AS history,
        json_each(history.snapshot) AS q`, uid, sid, key);
    for (const { prompt, source } of older) {
      prompts.add(prompt);
      sources.add(source || prompt);
    }
  }
  const emptyCounts = () => ({ freshPrompts: 0, repeatPrompts: 0, freshSources: 0 });
  const coverage = emptyCounts();
  // Classify chronologically, including unanswered prompts presented in a final.
  for (let i = rows.length - 1; i >= 0; i--) {
    const row = rows[i];
    row.questions = JSON.parse(row.snapshot);
    row.coverage = emptyCounts();
    for (const q of row.questions) {
      const source = q.group || q.id;
      if (!sources.has(source)) row.coverage.freshSources++;
      if (prompts.has(q.id)) row.coverage.repeatPrompts++;
      else row.coverage.freshPrompts++;
      prompts.add(q.id);
      sources.add(source);
    }
    for (const label of Object.keys(coverage)) coverage[label] += row.coverage[label];
  }
  const topics = new Map();
  let earned = 0, possible = 0, blanks = 0;
  const recent = rows.map(row => {
    const scores = JSON.parse(row.scores), qs = row.questions;
    earned += row.total;
    possible += row.max;
    for (const q of qs) {
      const score = scores[q.id];
      if (!score || score.awarded == null) continue;
      if (!topics.has(q.topic)) topics.set(q.topic, { topic: q.topic, earned: 0, possible: 0, count: 0, latest: row.id, lastMissed: 0 });
      const t = topics.get(q.topic);
      t.earned += score.awarded;
      t.possible += q.marks;
      t.count++;
      if (score.status === 'unanswered') blanks += q.marks;
      if (row.id === t.latest) t.lastMissed += q.marks - score.awarded;
    }
    return { id: row.id, date: row.final_at, earned: row.total, possible: row.max, count: qs.length, coverage: row.coverage };
  });
  const breakdown = [...topics.values()].sort((a,b) => b.lastMissed - a.lastMissed ||
    a.earned / a.possible - b.earned / b.possible || a.topic.localeCompare(b.topic));
  return { serverNow, unfinished, recent, coverage, earned, possible, blanks, breakdown };
}

module.exports = { progress };
