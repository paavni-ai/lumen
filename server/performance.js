// Performance Lab: reproducible grade/GPA maths, mastery from recorded evidence, weekly recap. Every figure is labelled measured / calculated / estimated.
const { get, all, run } = require('./db');
const T = require('./twin');
const G = require('./game');
const { bandFor } = require('./academics');

// Weighted grade on marked items only: sum(score/max * weight) / sum(marked weights). Weights are % of the whole course.
function weighted(marks) {
  const bad = marks.find((m) => !(m.max > 0) || m.weight < 0);
  const marked = marks.filter((m) => m.score !== null && m.weight > 0 && m.max > 0);
  const totalW = marks.reduce((n, m) => n + (m.weight || 0), 0), doneW = marked.reduce((n, m) => n + m.weight, 0);
  const pts = marked.reduce((n, m) => n + (m.score / m.max) * m.weight, 0);
  return { invalid: !!bad, current: doneW ? (pts / doneW) * 100 : null, markedWeight: doneW, listedWeight: totalW, securedPoints: pts, remainingWeight: Math.max(0, 100 - doneW), weightsExceed100: totalW > 100.0001, items: marked.length };
}
// GPA = sum(points x credits) / sum(credits) over subjects with a grade, a scale with points, and credits. Nothing is defaulted.
function gpa(rows) {
  let num = 0, den = 0; const excluded = [];
  for (const r of rows) {
    if (r.pct === null || r.pct === undefined) { excluded.push({ subject: r.name, reason: 'No marked assessments yet' }); continue; }
    if (!(r.credits > 0)) { excluded.push({ subject: r.name, reason: 'No credits set' }); continue; }
    if (!r.bands) { excluded.push({ subject: r.name, reason: 'No grade scale chosen' }); continue; }
    const b = bandFor(r.bands, r.pct);
    if (!b || b.points === null || b.points === undefined) { excluded.push({ subject: r.name, reason: 'Grade scale has no points for this grade' }); continue; }
    num += b.points * r.credits; den += r.credits;
  }
  return { gpa: den > 0 ? Math.round((num / den) * 1000) / 1000 : null, credits: den, excluded };
}

module.exports = function mount(api, H) {
  const { bad, parse } = H;
  const tz = (req) => req.tz || 0;
  const r1 = (x) => (x === null || x === undefined ? null : Math.round(x * 10) / 10);

  function subjectLab(uid, s, tzv) {
    const marks = all('SELECT * FROM marks WHERE user_id=? AND subject_id=? ORDER BY COALESCE(date, created_at)', uid, s.id);
    const w = weighted(marks);
    const scale = s.scale_id ? get('SELECT * FROM grade_scales WHERE id=? AND user_id=?', s.scale_id, uid) : null, bands = scale ? parse(scale.bands, []) : null;
    const band = bands && w.current !== null ? bandFor(bands, w.current) : null;
    const goal = get('SELECT * FROM goals WHERE user_id=? AND subject_id=? ORDER BY id DESC LIMIT 1', uid, s.id);
    const att = all("SELECT total, max, final_at FROM attempts WHERE user_id=? AND subject_id=? AND state='final' AND max>0 ORDER BY id", uid, s.id);
    const tw = T.twin(uid, s.id, { tz: tzv });
    const focus = get("SELECT COALESCE(SUM(credited_sec),0) AS s FROM focus_sessions WHERE user_id=? AND subject_id=? AND status='done' AND day>=?", uid, s.id, T.addDays(T.today(tzv), -29)).s;
    const topicsDone = get('SELECT COUNT(*) AS n, COALESCE(SUM(done),0) AS d FROM topics WHERE subject_id=? AND user_id=? AND archived=0', s.id, uid);
    const assessed = tw.topics.filter((t) => t.mastery !== null);
    return {
      id: s.id, name: s.name, color: s.color, credits: s.credits, exam_date: s.exam_date,
      grade: { pct: r1(w.current), markedWeight: w.markedWeight, listedWeight: w.listedWeight, remainingWeight: w.remainingWeight, securedPoints: r1(w.securedPoints), items: w.items, letter: band?.label || null, points: band?.points ?? null, scale: scale?.name || null, invalid: w.invalid, weightsExceed100: w.weightsExceed100,
        provenance: 'calculated', method: 'Marked items only: sum(score/max x weight) / sum(marked weights). Final result depends on the ' + r1(w.remainingWeight) + '% still unmarked.' },
      target: goal ? { value: goal.target_value, max: goal.scale_max, unit: goal.unit, pct: r1((goal.target_value / goal.scale_max) * 100), title: goal.title } : null,
      trend: marks.filter((m) => m.score !== null && m.max > 0).map((m) => ({ date: m.date || String(m.created_at).slice(0, 10), name: m.name, pct: r1((m.score / m.max) * 100), weight: m.weight })),
      practice: { attempts: att.length, avgPct: att.length ? r1((att.reduce((n, a) => n + a.total, 0) / att.reduce((n, a) => n + a.max, 0)) * 100) : null, last: att.length ? r1((att[att.length - 1].total / att[att.length - 1].max) * 100) : null, series: att.slice(-12).map((a) => ({ at: a.final_at, pct: r1((a.total / a.max) * 100) })), provenance: 'measured' },
      focusMinutes30: Math.round(focus / 60),
      topics: { total: topicsDone.n, completed: topicsDone.d, completion: topicsDone.n ? Math.round((topicsDone.d / topicsDone.n) * 100) : null },
      mastery: { overall: tw.overall === null ? null : r1(tw.overall * 100), assessed: assessed.length, total: tw.total_topics, evidence: tw.evidence_count, provenance: 'calculated from your recorded answers',
        weak: tw.topics.filter((t) => t.status === 'weak').map((t) => ({ topic: t.topic, mastery: r1(t.mastery * 100), n: t.n, trend: t.trend, basis: t.n + ' scored answers' })),
        strong: tw.topics.filter((t) => t.status === 'strong').map((t) => ({ topic: t.topic, mastery: r1(t.mastery * 100), n: t.n })),
        partial: tw.topics.filter((t) => t.status === 'partial').map((t) => ({ topic: t.topic, mastery: r1(t.mastery * 100), n: t.n })),
        unassessed: tw.topics.filter((t) => t.status === 'unassessed' || t.status === 'insufficient').map((t) => t.topic),
        illusions: tw.topics.filter((t) => t.illusion).map((t) => ({ topic: t.topic, recognition: r1(t.illusion.recognition * 100), applied: r1(t.illusion.applied * 100) })) },
      bands,
    };
  }

  api.get('/performance', (req, res) => {
    const uid = req.user.id, tzv = tz(req);
    const subjects = all('SELECT * FROM subjects WHERE user_id=? AND archived=0 ORDER BY name', uid).map((s) => subjectLab(uid, s, tzv));
    const g = gpa(subjects.map((s) => ({ name: s.name, pct: s.grade.pct, credits: s.credits, bands: s.bands })));
    const t = T.today(tzv), ws = G.weekStart(t);
    const days = [...Array(7)].map((_, i) => { const d = T.addDays(ws, i); return { day: d, minutes: Math.round(all("SELECT credited_sec FROM focus_sessions WHERE user_id=? AND day=? AND status='done'", uid, d).reduce((n, r) => n + r.credited_sec, 0) / 60) }; });
    const weak = subjects.flatMap((s) => s.mastery.weak.map((w) => ({ ...w, subject_id: s.id, subject: s.name }))).sort((a, b) => a.mastery - b.mastery).slice(0, 8);
    res.json({ subjects: subjects.map(({ bands, ...x }) => x), gpa: { ...g, provenance: 'calculated', method: 'sum(grade points x credits) / sum(credits). Only subjects with marks, credits and a grade scale that has points are included.' }, weak, studyWeek: { days, minutes: days.reduce((n, d) => n + d.minutes, 0) }, empty: !subjects.some((s) => s.grade.items || s.mastery.evidence || s.practice.attempts) });
  });
  api.get('/subjects/:id/performance', (req, res) => { const s = H.ownSubject(req, res); if (!s) return; const lab = subjectLab(req.user.id, get('SELECT * FROM subjects WHERE id=?', s.id), tz(req)); delete lab.bands; res.json({ subject: lab }); });

  // Weekly recap and personal bests: only from the learner's own saved events; never compared with other people.
  // Study DNA: descriptive patterns (see studydna.js)
  api.get('/performance/dna', (req, res) => {
    const uid = req.user.id, D = require('./studydna');
    const since = Date.now() - D.RULES.days * 864e5, sinceSql = new Date(since).toISOString().slice(0, 19).replace('T', ' ');
    const sessions = all('SELECT f.status, f.credited_sec, f.started_ms, f.subject_id, s.name AS subject FROM focus_sessions f LEFT JOIN subjects s ON s.id=f.subject_id WHERE f.user_id=? AND f.started_ms>=?', uid, since);
    // a reopened task/topic writes a 'reversal' row: drop it AND the completion it undid (latest first), so undo is not study
    const rows = all("SELECT id, kind, at, subject_id, source_type, source_id FROM xp_ledger WHERE user_id=? AND at>=? AND kind IN ('note','card_review','mistake_review','task','practice','focus','topic_done','quiz') ORDER BY id DESC", uid, sinceSql);
    const undo = new Map(); for (const r of rows) if (r.source_type === 'reversal') undo.set(r.kind + ':' + r.source_id, (undo.get(r.kind + ':' + r.source_id) || 0) + 1);
    const events = rows.filter((r) => { if (r.source_type === 'reversal') return false; const k = r.kind + ':' + r.source_id, n = undo.get(k); if (n) { undo.set(k, n - 1); return false; } return true; });
    const recalls = all("SELECT awarded, max, at FROM evidence WHERE user_id=? AND source='flashcard' AND at>=?", uid, sinceSql);
    res.json(D.buildDNA({ sessions, events, recalls }, { tz: req.tz || 0 }));
  });
  api.get('/performance/recap', (req, res) => {
    const uid = req.user.id, t = T.today(tz(req)), ws = G.weekStart(t), pw = T.addDays(ws, -7);
    const count = (kind, a, b) => get('SELECT COUNT(*) AS n FROM xp_ledger WHERE user_id=? AND kind=? AND day>=? AND day<=? AND xp>=0', uid, kind, a, b).n;
    const focus = (a, b) => Math.round(get("SELECT COALESCE(SUM(qty),0) AS n FROM xp_ledger WHERE user_id=? AND kind='focus' AND day>=? AND day<=?", uid, a, b).n);
    const mk = (a, b) => ({ cards: count('card_review', a, b), tasks: count('task', a, b), practice: count('practice', a, b), mistakes: count('mistake_review', a, b), notes: count('note', a, b), focusMinutes: focus(a, b), topics: count('topic_done', a, b), xp: get('SELECT COALESCE(SUM(xp),0) AS n FROM xp_ledger WHERE user_id=? AND day>=? AND day<=?', uid, a, b).n });
    const thisWeek = mk(ws, T.addDays(ws, 6)), lastWeek = mk(pw, T.addDays(pw, 6));
    const has = get('SELECT COUNT(*) AS n FROM xp_ledger WHERE user_id=?', uid).n;
    const best = (kind) => get("SELECT day, COUNT(*) AS n FROM xp_ledger WHERE user_id=? AND kind=? AND xp>=0 GROUP BY day ORDER BY n DESC LIMIT 1", uid, kind);
    const bestDayXp = get('SELECT day, SUM(xp) AS n FROM xp_ledger WHERE user_id=? GROUP BY day ORDER BY n DESC LIMIT 1', uid);
    const bestFocusDay = get("SELECT day, SUM(qty) AS n FROM xp_ledger WHERE user_id=? AND kind='focus' GROUP BY day ORDER BY n DESC LIMIT 1", uid);
    const st = G.streak(uid, tz(req));
    res.json({ weekStart: ws, thisWeek, lastWeek, hasData: has > 0, bests: has ? { cardsInADay: best('card_review'), focusMinutesInADay: bestFocusDay && { day: bestFocusDay.day, n: Math.round(bestFocusDay.n) }, xpInADay: bestDayXp, longestStreak: st.best } : null,
      note: 'Progress recap shows your own activity only. It is motivational and separate from grades, GPA, mastery and readiness.' });
  });
  api.get('/performance/achievements', (req, res) => res.json({ earned: all('SELECT key, tier, earned_at FROM achievements_earned WHERE user_id=? ORDER BY earned_at DESC', req.user.id).map((e) => { const a = G.ACHIEVEMENTS.find((x) => x.key === e.key); return { ...e, name: a?.name, tierName: ['Bronze', 'Silver', 'Gold'][e.tier - 1], desc: a?.desc }; }), levelHistory: all("SELECT label, xp, day FROM xp_ledger WHERE user_id=? AND kind IN ('quest','weekly_goal') ORDER BY id DESC LIMIT 20", req.user.id), note: 'Badges and XP do not change grades, GPA, mastery or readiness.' }));
};
module.exports.weighted = weighted; module.exports.gpa = gpa;
