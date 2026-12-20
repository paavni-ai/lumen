// Routes for: flashcards + spaced repetition, study sessions, marks / what-if, digital twin, history.
const ai = require('./ai');
const { get, all, run, tx } = require('./db');
const T = require('./twin');
const srs = require('./srs');
const G = require('./game');
const { search } = require('./retrieval');

module.exports = function mount(api, H) {
  const { wrap, bad, str, num, parse, ownSubject } = H;
  const tz = (req) => req.tz || 0;
  const own = (table, req, res, label) => {
    const r = get('SELECT * FROM ' + table + ' WHERE id=? AND user_id=?', Number(req.params.id), req.user.id);
    if (!r) { bad(res, label + ' not found.', 404); return null; }
    return r;
  };
  const cardOut = (c) => ({ ...c });

  // ---------------- flashcards ----------------
  api.get('/subjects/:id/flashcards', (req, res) => {
    const s = ownSubject(req, res); if (!s) return;
    const t = T.today(tz(req));
    const cards = all('SELECT * FROM flashcards WHERE user_id=? AND subject_id=? ORDER BY id DESC', req.user.id, s.id).map(cardOut);
    res.json({ decks: all("SELECT deck AS name, COUNT(*) AS n FROM flashcards WHERE user_id=? AND subject_id=? AND deck IS NOT NULL GROUP BY deck COLLATE NOCASE ORDER BY deck", req.user.id, s.id), cards, counts: { total: cards.length, due: cards.filter((c) => c.last_reviewed && c.due_at <= t).length, fresh: cards.filter((c) => !c.last_reviewed).length, struggling: cards.filter((c) => c.lapses >= 2).length }, today: t });
  });
  function cardFields(b) {
    const front = str(b.front, 1000), back = str(b.back, 2000);
    if (!front || !back) return { error: 'Both the question and the answer are needed.' };
    const diff = ['easy', 'medium', 'hard'].includes(b.difficulty) ? b.difficulty : 'medium';
    return { front, back, topic: str(b.topic, 120) || null, difficulty: diff, deck: str(b.deck, 60) || null };
  }
  api.post('/subjects/:id/flashcards', (req, res) => {
    const s = ownSubject(req, res); if (!s) return;
    const f = cardFields(req.body || {}); if (f.error) return bad(res, f.error);
    const id = run('INSERT INTO flashcards (user_id, subject_id, topic, deck, front, back, difficulty, due_at) VALUES (?,?,?,?,?,?,?,?)', req.user.id, s.id, f.topic, f.deck, f.front, f.back, f.difficulty, T.today(tz(req))).lastInsertRowid;
    res.status(201).json({ card: get('SELECT * FROM flashcards WHERE id=?', id) });
  });
  api.put('/flashcards/:id', (req, res) => {
    const c = own('flashcards', req, res, 'Card'); if (!c) return;
    const f = cardFields({ ...c, ...(req.body || {}) }); if (f.error) return bad(res, f.error);
    run('UPDATE flashcards SET front=?, back=?, topic=?, difficulty=?, deck=? WHERE id=?', f.front, f.back, f.topic, f.difficulty, f.deck, c.id);
    res.json({ card: get('SELECT * FROM flashcards WHERE id=?', c.id) });
  });
  api.delete('/flashcards/:id', (req, res) => { const c = own('flashcards', req, res, 'Card'); if (!c) return; run('DELETE FROM flashcards WHERE id=?', c.id); res.json({ ok: true }); });

  // Queue: overdue/due first (most-lapsed first), then up to 10 new cards.
  api.get('/subjects/:id/flashcards/queue', (req, res) => {
    const s = ownSubject(req, res); if (!s) return;
    const t = T.today(tz(req)), topic = str(req.query.topic, 120), deck = str(req.query.deck, 60);
    const where = 'user_id=? AND subject_id=?' + (topic ? ' AND topic=? COLLATE NOCASE' : '') + (deck ? ' AND deck=? COLLATE NOCASE' : '');
    const args = [req.user.id, s.id, ...(topic ? [topic] : []), ...(deck ? [deck] : [])];
    const due = all('SELECT * FROM flashcards WHERE ' + where + ' AND last_reviewed IS NOT NULL AND due_at<=? ORDER BY lapses DESC, due_at ASC LIMIT 40', ...args, t);
    const fresh = all('SELECT * FROM flashcards WHERE ' + where + ' AND last_reviewed IS NULL ORDER BY id LIMIT 10', ...args);
    res.json({ queue: [...due, ...fresh], due: due.length, fresh: fresh.length });
  });
  api.post('/flashcards/:id/review', (req, res) => {
    const c = own('flashcards', req, res, 'Card'); if (!c) return;
    const rating = Number(req.body.rating);
    if (![0, 1, 2, 3].includes(rating)) return bad(res, 'Rating must be 0 (again), 1 (hard), 2 (good) or 3 (easy).');
    const t = T.today(tz(req));
    const n = srs.schedule(c, rating, t);
    run("UPDATE flashcards SET ease=?, interval_days=?, reps=?, lapses=?, due_at=?, last_reviewed=datetime('now') WHERE id=?", n.ease, n.interval_days, n.reps, n.lapses, n.due_at, c.id);
    T.record(req.user.id, c.subject_id, [{ topic: c.topic || 'General', skill: 'recall', awarded: [0, 0.5, 1, 1][rating], max: 1, source: 'flashcard', ref_id: c.id }]);
    // Only a genuinely due (or first-time) review earns progression, once per card per local day.
    const wasDue = !c.last_reviewed || (c.due_at && c.due_at <= t);   // new, or due (including a card answered Again)
    const game = wasDue ? G.award(req.user.id, 'card_review', { src: 'flashcard', id: c.id, subject_id: c.subject_id, tz: tz(req), key: 'card:' + c.id + ':' + t }) : null;
    res.json({ card: get('SELECT * FROM flashcards WHERE id=?', c.id), next_due: n.due_at, game });
  });

  api.post('/subjects/:id/flashcards/generate', wrap(async (req, res) => {
    const s = ownSubject(req, res); if (!s) return;
    if (!ai.configured()) return bad(res, ai.notConfiguredMessage('Generating flashcards') + ' You can still write cards by hand.', 503);
    const topic = str(req.body.topic, 120), count = Math.max(3, Math.min(25, Number(req.body.count) || 10));
    const difficulty = ['easy', 'medium', 'hard', 'mixed'].includes(req.body.difficulty) ? req.body.difficulty : 'mixed';
    let src = topic ? search(req.user.id, topic, { subjectId: s.id, limit: 8 }) : all('SELECT c.id, c.document_id, c.unit, c.text, d.filename, d.unit_label FROM chunks c JOIN documents d ON d.id=c.document_id WHERE c.user_id=? AND c.subject_id=? ORDER BY RANDOM() LIMIT 8', req.user.id, s.id);
    if (!src.length) return bad(res, 'There is no extracted material in this subject to build cards from. Upload a document first.', 422);
    const prof = H.profileOf(req.user.id);
    const system = 'You write study flashcards strictly from the passages supplied. Never add facts that are not in the passages.\nStudent level: ' + (prof.level || 'unspecified') + ', curriculum: ' + (prof.curriculum || 'unspecified') + '. Language: ' + (prof.language || 'English') + '.\nPassages:\n' + src.map((x, i) => '[S' + (i + 1) + '] ' + x.filename + (x.unit ? ' ' + x.unit_label + ' ' + x.unit : '') + ':\n' + x.text).join('\n\n') +
      '\n\nWrite up to ' + count + ' cards mixing definitions, formulas, key facts, question-and-answer and application cards. Difficulty: ' + difficulty + '. Each card must be answerable from one passage; reference it by number.\nJSON: {"cards":[{"front": string, "back": string, "topic": string, "difficulty":"easy"|"medium"|"hard", "source": number}]}';
    const out = await ai.completeJSON({ system, maxTokens: 4000, temperature: 0.4, messages: [{ role: 'user', content: 'Write the flashcards' + (topic ? ' on: ' + topic : '') + '.' }] });
    const have = new Set(all('SELECT front FROM flashcards WHERE user_id=? AND subject_id=?', req.user.id, s.id).map((c) => c.front.toLowerCase()));
    const made = [];
    for (const c of out.cards || []) {
      if (!c || typeof c.front !== 'string' || typeof c.back !== 'string' || !c.front.trim() || !c.back.trim() || have.has(c.front.trim().toLowerCase())) continue;
      const sr = src[(Number(c.source) || 1) - 1];
      const ref = sr ? sr.filename + (sr.unit ? ', ' + (sr.unit_label || 'page') + ' ' + sr.unit : '') : null;
      const id = run('INSERT INTO flashcards (user_id, subject_id, topic, front, back, difficulty, origin, source_doc_id, source_ref, due_at) VALUES (?,?,?,?,?,?,?,?,?,?)',
        req.user.id, s.id, str(c.topic, 120) || topic || null, c.front.trim().slice(0, 1000), c.back.trim().slice(0, 2000), ['easy', 'medium', 'hard'].includes(c.difficulty) ? c.difficulty : 'medium', 'ai', sr ? sr.document_id : null, ref, T.today(tz(req))).lastInsertRowid;
      have.add(c.front.trim().toLowerCase()); made.push(get('SELECT * FROM flashcards WHERE id=?', id));
    }
    if (!made.length) return bad(res, 'The AI did not return any usable new cards. Try a different topic.', 502);
    res.status(201).json({ cards: made });
  }));

  // ---------------- study sessions / streaks ----------------
  api.post('/sessions', (req, res) => {
    const minutes = num(req.body.minutes);
    if (minutes === null || minutes < 1 || minutes > 240) return bad(res, 'A session must be between 1 and 240 minutes.');
    let sid = null; if (req.body.subject_id) { const s = get('SELECT id FROM subjects WHERE id=? AND user_id=?', Number(req.body.subject_id), req.user.id); if (!s) return bad(res, 'Subject not found.', 404); sid = s.id; }
    run('INSERT INTO study_sessions (user_id, subject_id, minutes, kind) VALUES (?,?,?,?)', req.user.id, sid, Math.round(minutes * 10) / 10, str(req.body.kind, 20) || 'focus');
    res.status(201).json({ ok: true });
  });
  function weekMinutes(uid, tzv) {
    const t = T.today(tzv), days = [...Array(7)].map((_, i) => T.addDays(t, i - 6));
    const rows = all('SELECT minutes, at, subject_id FROM study_sessions WHERE user_id=? AND at>=?', uid, new Date(Date.now() - 9 * 864e5).toISOString().slice(0, 19).replace('T', ' '));
    return days.map((d) => ({ day: d, minutes: Math.round(rows.filter((r) => T.localDay(r.at, tzv) === d).reduce((n, r) => n + r.minutes, 0)) }));
  }
  api.get('/streaks', (req, res) => res.json({ ...T.streaks(req.user.id, tz(req)), minutes: weekMinutes(req.user.id, tz(req)) }));

  // ---------------- digital twin ----------------
  api.get('/subjects/:id/twin', (req, res) => {
    const s = ownSubject(req, res); if (!s) return;
    const tw = T.twin(req.user.id, s.id, { tz: tz(req) });
    const links = all('SELECT topic, requires FROM topic_links WHERE user_id=? AND subject_id=?', req.user.id, s.id);
    const m = Object.fromEntries(tw.topics.map((t) => [T.norm(t.topic), t]));
    // A weak topic whose prerequisites are also weak is probably a foundation problem, not a topic problem.
    for (const t of tw.topics) {
      const pre = links.filter((l) => T.norm(l.topic) === T.norm(t.topic)).map((l) => l.requires);
      t.prerequisites = pre.map((p) => ({ topic: p, mastery: m[T.norm(p)] ? m[T.norm(p)].mastery : null, status: m[T.norm(p)] ? m[T.norm(p)].status : 'unassessed' }));
      t.foundation_gap = t.status === 'weak' ? t.prerequisites.filter((p) => p.status === 'weak').map((p) => p.topic) : [];
    }
    res.json({ twin: tw, retention: T.retention(req.user.id, s.id, tz(req)), readiness: T.readiness(req.user.id, s.id, tz(req), tw) });
  });
  api.get('/twin', (req, res) => {
    const subs = all('SELECT * FROM subjects WHERE user_id=? ORDER BY name', req.user.id);
    res.json({ subjects: subs.map((s) => { const tw = T.twin(req.user.id, s.id, { tz: tz(req) }); return { id: s.id, name: s.name, exam_date: s.exam_date, overall: tw.overall, assessed: tw.assessed, total_topics: tw.total_topics, evidence_count: tw.evidence_count, skills: tw.skills, topics: tw.topics, readiness: T.readiness(req.user.id, s.id, tz(req), tw) }; }), streaks: T.streaks(req.user.id, tz(req)) });
  });

  // ---------------- academic time machine ----------------
  api.get('/subjects/:id/history', (req, res) => {
    const s = ownSubject(req, res); if (!s) return;
    const t = T.today(tz(req));
    const from = /^\d{4}-\d{2}-\d{2}$/.test(req.query.from || '') ? req.query.from : T.addDays(t, -28);
    const to = /^\d{4}-\d{2}-\d{2}$/.test(req.query.to || '') ? req.query.to : t;
    const a = T.twin(req.user.id, s.id, { asOf: from, tz: tz(req) }), b = T.twin(req.user.id, s.id, { asOf: to, tz: tz(req) });
    const am = Object.fromEntries(a.topics.map((x) => [T.norm(x.topic), x])), bm = Object.fromEntries(b.topics.map((x) => [T.norm(x.topic), x]));
    const rows = [...new Set([...Object.keys(am), ...Object.keys(bm)])].map((k) => { const x = am[k], y = bm[k]; const before = x ? x.mastery : null, after = y ? y.mastery : null; return { topic: (y || x).topic, before, after, delta: before !== null && after !== null ? after - before : null }; });
    // weekly series of overall mastery
    const weeks = []; const first = get('SELECT MIN(at) a FROM evidence WHERE user_id=? AND subject_id=?', req.user.id, s.id).a;
    if (first) { let d = T.localDay(first, tz(req)); const days = []; while (d <= t && days.length < 200) { days.push(d); d = T.addDays(d, 7); } if (days[days.length - 1] !== t) days.push(t);
      for (const day of days.slice(-16)) { const w = T.twin(req.user.id, s.id, { asOf: day, tz: tz(req) }); weeks.push({ day, overall: w.overall, assessed: w.assessed, evidence: w.evidence_count }); } }
    const mm = all('SELECT * FROM mistakes WHERE user_id=? AND subject_id=?', req.user.id, s.id);
    const ts = (x) => T.localDay(x, tz(req));
    res.json({ from, to, rows, weeks, overall_before: a.overall, overall_after: b.overall,
      mistakes: { new_in_period: mm.filter((m) => ts(m.first_seen) > from && ts(m.first_seen) <= to).length, resolved_in_period: mm.filter((m) => m.resolved_at && ts(m.resolved_at) > from && ts(m.resolved_at) <= to).length, open_now: mm.filter((m) => !m.resolved).length },
      minutes: Math.round(all('SELECT minutes, at FROM study_sessions WHERE user_id=? AND subject_id=?', req.user.id, s.id).filter((x) => ts(x.at) > from && ts(x.at) <= to).reduce((n, x) => n + x.minutes, 0)),
      earliest: first ? ts(first) : null });
  });

  // ---------------- marks, target and what-if ----------------
  function markFields(b) {
    const name = str(b.name, 120); if (!name) return { error: 'Give the assessment a name.' };
    const max = num(b.max); if (max === null || max <= 0) return { error: 'The maximum mark must be above zero.' };
    const score = b.score === null || b.score === '' || b.score === undefined ? null : num(b.score);
    if (b.score !== null && b.score !== '' && b.score !== undefined && (score === null || score < 0 || score > max * 2)) return { error: 'The score must be between 0 and the maximum mark.' };
    const weight = num(b.weight) ?? 0; if (weight < 0 || weight > 100) return { error: 'Weight is the percentage of the final result (0-100).' };
    const date = /^\d{4}-\d{2}-\d{2}$/.test(b.date || '') ? b.date : null;
    return { name, max, score, weight, date, kind: str(b.kind, 40) || null };
  }
  function marksSummary(uid, subjectId) {
    const list = all('SELECT * FROM marks WHERE user_id=? AND subject_id=? ORDER BY COALESCE(date, created_at)', uid, subjectId);
    const done = list.filter((m) => m.score !== null && m.weight > 0);
    const doneW = done.reduce((n, m) => n + m.weight, 0), pts = done.reduce((n, m) => n + (m.score / m.max) * m.weight, 0);
    const g = get('SELECT * FROM goals WHERE user_id=? AND subject_id=? ORDER BY id DESC', uid, subjectId);
    const target = g ? Math.round((g.target_value / g.scale_max) * 1000) / 10 : null;
    const sumListed = list.reduce((n, m) => n + m.weight, 0);
    return { list, achieved_points: pts, weight_done: doneW, current_avg: doneW ? (pts / doneW) * 100 : null, remaining_weight: Math.max(0, 100 - doneW), listed_weight: sumListed, target, target_goal: g ? g.title : null };
  }
  api.get('/subjects/:id/marks', (req, res) => { const s = ownSubject(req, res); if (!s) return; res.json(marksSummary(req.user.id, s.id)); });
  api.post('/subjects/:id/marks', (req, res) => { const s = ownSubject(req, res); if (!s) return; const f = markFields(req.body || {}); if (f.error) return bad(res, f.error);
    run('INSERT INTO marks (user_id, subject_id, name, kind, score, max, weight, date) VALUES (?,?,?,?,?,?,?,?)', req.user.id, s.id, f.name, f.kind, f.score, f.max, f.weight, f.date); T.dirty(req.user.id); res.status(201).json(marksSummary(req.user.id, s.id)); });
  api.put('/marks/:id', (req, res) => { const m = own('marks', req, res, 'Assessment'); if (!m) return; const f = markFields({ ...m, ...(req.body || {}) }); if (f.error) return bad(res, f.error);
    run('UPDATE marks SET name=?, kind=?, score=?, max=?, weight=?, date=? WHERE id=?', f.name, f.kind, f.score, f.max, f.weight, f.date, m.id); T.dirty(req.user.id); res.json(marksSummary(req.user.id, m.subject_id)); });
  api.delete('/marks/:id', (req, res) => { const m = own('marks', req, res, 'Assessment'); if (!m) return; run('DELETE FROM marks WHERE id=?', m.id); res.json(marksSummary(req.user.id, m.subject_id)); });

  // What-if. Pure arithmetic over the recorded marks; every answer lists its assumptions.
  api.post('/subjects/:id/whatif', (req, res) => {
    const s = ownSubject(req, res); if (!s) return;
    const sum = marksSummary(req.user.id, s.id), b = req.body || {};
    const r1 = (x) => Math.round(x * 10) / 10;
    const target = num(b.target) ?? sum.target;
    const assumptions = ['Weights are the percentage each assessment contributes to your final result; unlisted weight is assumed to be 100 minus what you have entered.', 'Your school or board may round, scale or drop marks differently; this uses plain weighted averages.'];
    const kind = b.scenario;
    if (kind === 'needed') {
      if (target === null) return bad(res, 'Give a target percentage, or set a goal for this subject first.');
      if (sum.remaining_weight <= 0) return res.json({ scenario: kind, answer: 'All of the weight is already marked, so your result is ' + (sum.current_avg === null ? 'unknown' : r1(sum.current_avg) + '%') + '.', assumptions });
      const need = ((target - sum.achieved_points) / sum.remaining_weight) * 100;
      return res.json({ scenario: kind, required_average: r1(need), remaining_weight: sum.remaining_weight, achieved_points: r1(sum.achieved_points),
        answer: need > 100 ? 'To reach ' + target + '% you would need ' + r1(need) + '% on the remaining ' + sum.remaining_weight + '% of assessment - above full marks, so this target is no longer reachable by marks alone.'
          : need <= 0 ? 'You have already secured ' + target + '% - even 0% on the remaining ' + sum.remaining_weight + '% would still reach it.'
          : 'To finish on ' + target + '% you need an average of ' + r1(need) + '% across the remaining ' + sum.remaining_weight + '% of assessment' + (sum.current_avg !== null ? ' (your average so far is ' + r1(sum.current_avg) + '%).' : '.'), assumptions });
    }
    if (kind === 'next_score') {
      const sc = num(b.score); if (sc === null || sc < 0 || sc > 100) return bad(res, 'Enter the score you want to test, as a percentage from 0 to 100.');
      const m = b.mark_id ? sum.list.find((x) => x.id === Number(b.mark_id)) : sum.list.find((x) => x.score === null);
      const w = m ? m.weight : num(b.weight);
      if (!w) return bad(res, 'Pick an upcoming assessment that has a weight, or give the weight of the test.');
      const pts = sum.achieved_points + (sc / 100) * w, done = sum.weight_done + w;
      const rest = Math.max(0, 100 - done);
      const out = { scenario: kind, assessment: m ? m.name : 'hypothetical test', weight: w, running_average_after: r1((pts / done) * 100), points_secured: r1(pts), remaining_weight: rest, assumptions };
      if (sum.current_avg !== null && rest > 0) { out.if_rest_matches_current_average = r1(pts + (sum.current_avg / 100) * rest); out.assumptions.push('"If the rest matches your current average" assumes every remaining assessment scores ' + r1(sum.current_avg) + '%, which is not a prediction.'); }
      if (target !== null && rest > 0) out.needed_on_rest_for_target = r1(((target - pts) / rest) * 100);
      out.answer = 'Scoring ' + sc + '% on ' + out.assessment + ' (' + w + '% of the result) would put your running average at ' + out.running_average_after + '%' + (out.needed_on_rest_for_target !== undefined ? ', and you would then need ' + out.needed_on_rest_for_target + '% on the remaining ' + rest + '% to reach ' + target + '%.' : '.');
      return res.json(out);
    }
    if (kind === 'hours') {
      const extra = num(b.extra_hours); if (extra === null || extra < 0 || extra > 40) return bad(res, 'Extra hours per week must be between 0 and 40.');
      const weeks = Math.max(1, num(b.weeks) || 4);
      // Observed rate: change in mastery per study hour over the last 28 days. Needs real history.
      const t = T.today(tz(req)), a = T.twin(req.user.id, s.id, { asOf: T.addDays(t, -28), tz: tz(req) }), n = T.twin(req.user.id, s.id, { tz: tz(req) });
      const hrs = all('SELECT minutes FROM study_sessions WHERE user_id=? AND subject_id=? AND at>=?', req.user.id, s.id, new Date(Date.now() - 28 * 864e5).toISOString().slice(0, 19).replace('T', ' ')).reduce((x, y) => x + y.minutes, 0) / 60;
      if (a.overall === null || n.overall === null || hrs < 3 || n.evidence_count - a.evidence_count < 5) return res.json({ scenario: kind, answer: 'There is not enough history to estimate this honestly. It needs a measured mastery level four weeks ago and now, at least 3 logged study hours on this subject and 5 newly scored answers. Use the study timer and practise a little each day, then ask again.', projection: null, assumptions });
      const rate = (n.overall - a.overall) / hrs; const gain = Math.max(-0.2, Math.min(0.25, rate * extra * weeks));
      return res.json({ scenario: kind, observed: { mastery_before: r1(a.overall * 100), mastery_now: r1(n.overall * 100), hours_logged: r1(hrs), points_per_hour: r1(rate * 100) }, projection: { low: r1(Math.max(0, (n.overall + gain * 0.4)) * 100), high: r1(Math.min(1, n.overall + gain * 1.2) * 100) },
        answer: 'Over the last 4 weeks your measured mastery moved from ' + r1(a.overall * 100) + '% to ' + r1(n.overall * 100) + '% with ' + r1(hrs) + ' logged hours. If that rate held, ' + extra + ' extra hours a week for ' + weeks + ' weeks might move mastery to roughly ' + r1(Math.max(0, n.overall + gain * 0.4) * 100) + '-' + r1(Math.min(1, n.overall + gain * 1.2) * 100) + '%.',
        assumptions: [...assumptions, 'This extrapolates your own recent improvement from one month of data. Returns usually diminish, so treat it as a rough range, not a forecast.'] });
    }
    return bad(res, 'Unknown scenario.');
  });
  // Which subject deserves the next hour? Ranks by how much harder the rest of the result must go than you are going.
  api.get('/whatif/priority', (req, res) => {
    const out = all('SELECT * FROM subjects WHERE user_id=?', req.user.id).map((s) => {
      const m = marksSummary(req.user.id, s.id); const tw = T.twin(req.user.id, s.id, { tz: tz(req) });
      let need = null; if (m.target !== null && m.remaining_weight > 0) need = ((m.target - m.achieved_points) / m.remaining_weight) * 100;
      const gap = m.target !== null && m.current_avg !== null ? m.target - m.current_avg : null;
      return { id: s.id, name: s.name, target: m.target, current_avg: m.current_avg, required_on_rest: need, gap, remaining_weight: m.remaining_weight, mastery: tw.overall, exam_date: s.exam_date };
    }).filter((x) => x.required_on_rest !== null || x.gap !== null);
    out.sort((a, b) => ((b.required_on_rest ?? 0) - (b.current_avg ?? 0)) - ((a.required_on_rest ?? 0) - (a.current_avg ?? 0)));
    res.json({ subjects: out, method: 'Ranked by how far the average you still need on the remaining assessments is above the average you have achieved so far. Needs marks and a goal on each subject.' });
  });
};
