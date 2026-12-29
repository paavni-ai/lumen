// Play > Quiz: gamified quizzes built ONLY from the learner's own material (flashcards and multiple-choice bank
// questions). Sessions live on the server, so answers are never sent before they are answered and scores cannot be
// faked. Fun layer only: a small, capped XP award per finished quiz; nothing here touches grades, mastery or SRS.
const { get, all, run } = require('./db');
const G = require('./game');
const { hasCloze, clozeBlank, clozeFilled, clozeAnswers } = require('./util');

const MODES = {
  quick: { size: 10, label: 'Quick quiz' },
  speed: { size: 10, label: 'Speed round', seconds: 15 },        // opt-in timer, chosen by the learner; same XP as quick
  boss:  { size: 12, label: 'Boss battle', hearts: 3, hp: 100 },
  mistakes: { size: 10, label: 'Mistake quiz' },   // open mistakes; answers count toward resolving them (same rule as reviewing)
};
const MIN_POOL = 4, MIN_FOR_XP = 5;
const shuffle = (a, seed) => { const r = a.slice(); let s = seed >>> 0 || 1; for (let i = r.length - 1; i > 0; i--) { s = (s * 1664525 + 1013904223) >>> 0; const j = s % (i + 1); [r[i], r[j]] = [r[j], r[i]]; } return r; };
const clean = (t, n = 300) => String(t || '').replace(/\s+/g, ' ').trim().slice(0, n);

// Build questions: a flashcard becomes "front -> pick the back", with wrong options from other cards' backs.
function buildPool(uid, subjectId, topic, seed) {
  const where = ['user_id=?'], args = [uid];
  if (subjectId) { where.push('subject_id=?'); args.push(subjectId); }
  if (topic) { where.push('topic=? COLLATE NOCASE'); args.push(topic); }
  const cards = all('SELECT id, subject_id, topic, front, back, image_id FROM flashcards WHERE ' + where.join(' AND '), ...args).filter((c) => clean(c.front) && clean(c.back));
  const backs = [...new Set(all('SELECT back FROM flashcards WHERE user_id=?' + (subjectId ? ' AND subject_id=?' : ''), ...(subjectId ? [uid, subjectId] : [uid])).map((c) => clean(c.back, 160)).filter(Boolean))];
  const qs = [];
  // fill-in-the-blank cards: the prompt shows blanks, the right option is what goes in them, wrong options are other cards' blanks
  const blanks = [...new Set(all('SELECT front FROM flashcards WHERE user_id=?' + (subjectId ? ' AND subject_id=?' : ''), ...(subjectId ? [uid, subjectId] : [uid])).flatMap((c) => (hasCloze(c.front) ? [clean(clozeAnswers(c.front).join(' / '), 160)] : [])))];
  const groups = new Map();
  const keyFor = c => JSON.stringify([c.subject_id, (c.topic || '').toLowerCase(), hasCloze(c.front)]);
  for (const c of cards) {
    const key = keyFor(c);
    if (!groups.has(key)) groups.set(key, new Set());
    groups.get(key).add(clean(hasCloze(c.front) ? clozeAnswers(c.front).join(' / ') : c.back, 160));
  }
  for (const c of cards) {
    const cloze = hasCloze(c.front);
    const right = cloze ? clean(clozeAnswers(c.front).join(' / '), 160) : clean(c.back, 160);
    const related = groups.get(keyFor(c));
    const source = related.size >= MIN_POOL ? [...related] : cloze && blanks.length >= MIN_POOL ? blanks : backs;
    if (source.length < MIN_POOL && backs.length < MIN_POOL) continue;
    const wrong = shuffle((source.length >= MIN_POOL ? source : backs).filter((b) => b.toLowerCase() !== right.toLowerCase()), seed + c.id).slice(0, 3);
    if (wrong.length < 3) continue;
    const options = shuffle([right, ...wrong], seed * 7 + c.id);
    qs.push({ id: 'c' + c.id, prompt: clean(cloze ? clozeBlank(c.front) : c.front), options, answer: options.indexOf(right), topic: c.topic || null, source: 'card', explanation: cloze ? clean(clozeFilled(c.front), 400) : null, image: c.image_id ? '/api/images/' + c.image_id : null });
  }
  const bq = all("SELECT id, stem, options, answer, topic, explanation FROM bank_questions WHERE type='mcq' AND " + where.join(' AND '), ...args);
  for (const q of bq) {
    let opts; try { opts = JSON.parse(q.options); } catch { continue; }
    if (!Array.isArray(opts) || opts.length < 2) continue;
    const order = shuffle(opts.map((_, i) => i), seed * 13 + q.id);
    qs.push({ id: 'q' + q.id, prompt: clean(q.stem, 600), options: order.map((i) => clean(opts[i], 160)), answer: order.indexOf(Number(q.answer)), topic: q.topic || null, source: 'bank', explanation: q.explanation ? clean(q.explanation, 400) : null });
  }
  return shuffle(qs, seed);
}
// Mistake quiz: each open mistake becomes a question; its correction is the right option, the wrong options are
// corrections from other mistakes (then card backs) in the same subject. Mistakes without a correction are left out.
function buildMistakePool(uid, subjectId, seed) {
  const where = ['m.user_id=?', 'm.resolved=0'], args = [uid];
  if (subjectId) { where.push('m.subject_id=?'); args.push(subjectId); }
  const ms = all('SELECT m.id, m.subject_id, m.question, m.topic, COALESCE(NULLIF(m.correct_answer,\'\'), m.explanation) AS answer, m.explanation, m.streak FROM mistakes m WHERE ' + where.join(' AND ') + ' ORDER BY m.times_wrong DESC, m.id', ...args).filter((m) => clean(m.answer) && clean(m.question));
  const qs = [];
  for (const m of ms) {
    const right = clean(m.answer, 160);
    const others = [...new Set([...all("SELECT COALESCE(NULLIF(correct_answer,''), explanation) AS a FROM mistakes WHERE user_id=? AND subject_id=? AND id!=?", uid, m.subject_id, m.id).map((r) => clean(r.a, 160)),
      ...all('SELECT back AS a FROM flashcards WHERE user_id=? AND subject_id=?', uid, m.subject_id).map((r) => clean(r.a, 160))])].filter((x) => x && x.toLowerCase() !== right.toLowerCase());
    if (others.length < 3) continue;
    const options = shuffle([right, ...shuffle(others, seed + m.id).slice(0, 3)], seed * 11 + m.id);
    qs.push({ id: 'm' + m.id, prompt: clean(m.question, 600), options, answer: options.indexOf(right), topic: m.topic || null, source: 'mistake', explanation: m.explanation && clean(m.explanation, 400) !== right ? clean(m.explanation, 400) : null, mistake_id: m.id, streak_before: m.streak });
  }
  return shuffle(qs, seed);
}
const publicQ = (q) => ({ id: q.id, prompt: q.prompt, options: q.options, topic: q.topic, source: q.source, image: q.image || null });
function view(s) {
  const qs = JSON.parse(s.questions), ans = JSON.parse(s.answers), m = MODES[s.mode];
  return { id: s.id, mode: s.mode, subject_id: s.subject_id, label: m.label, seconds: m.seconds || null, total: qs.length, answered: s.answered, correct: s.correct, combo: s.combo, best_combo: s.best_combo, score: s.score,
    hearts: s.hearts, max_hearts: m.hearts || null, boss_hp: s.boss_hp, boss_max: m.hp || null, state: s.state,
    questions: qs.map((q) => ({ ...publicQ(q), ...(ans[q.id] ? { your: ans[q.id].choice, confidence: ans[q.id].confidence, correct: ans[q.id].correct, answer: q.answer, explanation: q.explanation } : {}) })) };
}
function bestOf(uid, mode) { return get("SELECT MAX(score) AS b FROM quiz_sessions WHERE user_id=? AND mode=? AND state='done'", uid, mode).b || 0; }

function mount(api, H) {
  const { bad } = H, tz = (req) => req.tz || 0;
  api.get('/quiz/stats', (req, res) => {
    const uid = req.user.id;
    const sid = req.query.subject_id ? Number(req.query.subject_id) : null;
    const pool = buildPool(uid, sid, null, 1).length, mistakePool = buildMistakePool(uid, sid, 1).length;
    res.json({ modes: Object.fromEntries(Object.entries(MODES).map(([k, m]) => [k, { label: m.label, size: m.size, seconds: m.seconds || null, best: bestOf(uid, k) }])),
      played: get("SELECT COUNT(*) AS n FROM quiz_sessions WHERE user_id=? AND state='done'", uid).n, pool, mistake_pool: mistakePool, min_pool: MIN_POOL,
      recent: all("SELECT id, mode, score, correct, answered, best_combo, finished_at FROM quiz_sessions WHERE user_id=? AND state='done' ORDER BY id DESC LIMIT 5", uid) });
  });
  api.post('/quiz/start', (req, res) => {
    const uid = req.user.id, b = req.body || {}, mode = MODES[b.mode] ? b.mode : null;
    if (!mode) return bad(res, 'Choose quick, speed or boss.');
    let subjectId = null;
    if (b.subject_id) { const s = get('SELECT id FROM subjects WHERE id=? AND user_id=?', Number(b.subject_id), uid); if (!s) return bad(res, 'Subject not found.', 404); subjectId = s.id; }
    const topic = typeof b.topic === 'string' && b.topic.trim() ? b.topic.trim().slice(0, 120) : null;
    const seed = (Date.now() ^ (uid * 2654435761)) >>> 0;
    const pool = mode === 'mistakes' ? buildMistakePool(uid, subjectId, seed) : buildPool(uid, subjectId, topic, seed);
    if (mode === 'mistakes' && !pool.length) return bad(res, 'No open mistakes can be quizzed yet. A mistake needs a correction, and there need to be at least 3 other corrections or card answers in the same subject to make the wrong options. You can still revisit mistakes in the Mistake Museum.', 422);
    if (mode !== 'mistakes' && pool.length < MIN_POOL) return bad(res, 'A quiz needs at least ' + MIN_POOL + ' questions. Add flashcards (at least ' + MIN_POOL + ' with different answers) or multiple-choice questions' + (topic ? ' on this topic' : '') + ', then come back.', 422);
    // one active quiz at a time per learner: starting a new one closes the old one without reward
    run("UPDATE quiz_sessions SET state='done', finished_at=datetime('now') WHERE user_id=? AND state='active'", uid);
    const qs = pool.slice(0, MODES[mode].size), m = MODES[mode];
    const id = run('INSERT INTO quiz_sessions (user_id, subject_id, mode, questions, hearts, boss_hp) VALUES (?,?,?,?,?,?)', uid, subjectId, mode, JSON.stringify(qs), m.hearts || null, m.hp || null).lastInsertRowid;
    const s = get('SELECT * FROM quiz_sessions WHERE id=?', id);
    res.status(201).json({ quiz: view(s), best: bestOf(uid, mode) });
  });
  api.post('/quiz/:id/answer', (req, res) => {
    const s = get('SELECT * FROM quiz_sessions WHERE id=? AND user_id=?', Number(req.params.id), req.user.id);
    if (!s) return bad(res, 'Quiz not found.', 404);
    if (s.state !== 'active') return bad(res, 'This quiz is finished.', 409);
    const qs = JSON.parse(s.questions), ans = JSON.parse(s.answers), q = qs.find((x) => x.id === String(req.body?.qid));
    if (s.answered >= qs.length || (s.mode === 'boss' && (s.hearts === 0 || s.boss_hp === 0))) return bad(res, 'This round is over. Finish it to see your results.', 409);
    if (!q) return bad(res, 'Question not found.', 404);
    if (ans[q.id]) return bad(res, 'Already answered.', 409);
    const choice = Number(req.body?.choice);
    if (!(Number.isInteger(choice) && choice >= -1 && choice < q.options.length)) return bad(res, 'Pick one of the options.');   // -1 = ran out of time
    const correct = choice === q.answer, m = MODES[s.mode];
    const combo = correct ? s.combo + 1 : 0, best = Math.max(s.best_combo, combo);
    const ms = Math.max(0, Math.min(60000, Number(req.body?.ms) || 0));
    const speedBonus = s.mode === 'speed' && correct ? Math.max(0, Math.round(50 * (1 - ms / (m.seconds * 1000)))) : 0;
    const gained = correct ? 100 + Math.min(combo - 1, 5) * 20 + speedBonus : 0;
    let hearts = s.hearts, hp = s.boss_hp;
    if (s.mode === 'boss') { if (correct) hp = Math.max(0, hp - (10 + Math.min(combo, 5) * 2)); else hearts = Math.max(0, hearts - 1); }
    const confidence = req.body?.confidence;
    if (confidence != null && ![1, 2, 3].includes(confidence)) return bad(res, 'Invalid confidence level.');
    ans[q.id] = { choice, correct, confidence };
    const answered = s.answered + 1, done = answered >= qs.length || (s.mode === 'boss' && (hp === 0 || hearts === 0));
    run('UPDATE quiz_sessions SET answers=?, answered=?, correct=correct+?, combo=?, best_combo=?, score=score+?, hearts=?, boss_hp=? WHERE id=?', JSON.stringify(ans), answered, correct ? 1 : 0, combo, best, gained, hearts, hp, s.id);
    // Mistake quiz: the answer is a real revisit of that mistake, under the one shared rule (two different days to resolve)
    let mistake = null, game = null;
    if (s.mode === 'mistakes' && q.mistake_id) {
      const m = get('SELECT * FROM mistakes WHERE id=? AND user_id=?', q.mistake_id, req.user.id);
      if (m && !m.resolved) {
        const g = require('./studio').reviewMistake(req.user.id, m, correct ? 'got_it' : 'still_wrong', tz(req)); game = g.duplicate ? null : g;
        const after = get('SELECT resolved, streak FROM mistakes WHERE id=?', m.id);
        mistake = { id: m.id, resolved: !!after.resolved, streak: after.streak, needed: 2, note: after.resolved ? 'Resolved! Right on two different days.' : correct ? (after.streak >= 1 ? 'Counted: ' + after.streak + ' of 2 different days. Get it right again on another day to resolve it.' : 'Counted.') : 'Not yet: this mistake stays open and comes back.' };
      }
    }
    res.json({ correct, answer: q.answer, explanation: q.explanation, gained, combo, score: s.score + gained, hearts, boss_hp: hp, done, boss_defeated: s.mode === 'boss' && hp === 0, mistake, game });
  });
  api.post('/quiz/:id/finish', (req, res) => {
    const uid = req.user.id, s = get('SELECT * FROM quiz_sessions WHERE id=? AND user_id=?', Number(req.params.id), uid);
    if (!s) return bad(res, 'Quiz not found.', 404);
    const before = bestOf(uid, s.mode);
    let game = null;
    if (s.state === 'active') {
      run("UPDATE quiz_sessions SET state='done', finished_at=datetime('now') WHERE id=? AND state='active'", s.id);
      // small XP for genuinely playing (enough questions answered); once per quiz; daily cap via the ledger rules
      if (s.answered >= Math.min(MIN_FOR_XP, JSON.parse(s.questions).length)) { const g = G.award(uid, 'quiz', { src: 'quiz', id: s.id, subject_id: s.subject_id, tz: tz(req), key: 'quiz:' + s.id }); game = g.duplicate ? null : g; }
    }
    const f = get('SELECT * FROM quiz_sessions WHERE id=?', s.id);
    res.json({ quiz: view(f), summary: { score: f.score, correct: f.correct, answered: f.answered, total: JSON.parse(f.questions).length, best_combo: f.best_combo, best: Math.max(before, f.score), new_best: f.score > before && f.score > 0,
      boss_defeated: f.mode === 'boss' && f.boss_hp === 0, xp_rule: 'Finishing a quiz with at least ' + MIN_FOR_XP + ' answers gives ' + G.RULES.quiz.xp + ' XP (up to ' + G.RULES.quiz.cap + ' a day). Scores are just for fun.' }, game });
  });
}
module.exports = { mount, buildPool, MODES };
