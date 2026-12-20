// Lumen gamification engine (BRD v2.1 GAM-01..GAM-20).
// Every number is derived from the xp_ledger, which only the server writes, and only for real,
// authorised, de-duplicated academic events. XP never feeds grades, mastery or readiness.
const { get, all, run, tx } = require('./db');
const T = require('./twin');

const RULE_VERSION = 1;
// kind -> { xp per event, dailyCap (xp), label }
const RULES = {
  note:           { xp: 10, cap: 30, label: 'Wrote a substantive note' },
  card_review:    { xp: 3,  cap: 45, label: 'Reviewed a flashcard' },
  mistake_review: { xp: 5,  cap: 30, label: 'Revisited a mistake' },
  task:           { xp: 15, cap: 75, label: 'Completed a task' },
  practice:       { xp: 20, cap: 60, label: 'Finished a practice attempt' },
  focus:          { xp: 10, cap: 30, label: 'Completed a focus session' },
  topic_done:     { xp: 10, cap: 50, label: 'Completed a topic' },
  resource_first: { xp: 5,  cap: 5,  label: 'Added your first resource' },
  weekly_goal:    { xp: 30, cap: 30, label: 'Met your weekly goal' },
  diagnostic:     { xp: 20, cap: 20, label: 'Finished a diagnostic' },
  quiz:           { xp: 10, cap: 30, label: 'Finished a quiz' },
};
// Learning actions that make a day count towards the streak. Quest bonuses and one-off milestones do not.
const STREAK_KINDS = ['note', 'card_review', 'mistake_review', 'task', 'practice', 'focus', 'topic_done', 'diagnostic', 'quiz'];
const LEVELS = [
  { n: 1, name: 'Explorer', min: 0 }, { n: 2, name: 'Builder', min: 100 }, { n: 3, name: 'Pathfinder', min: 250 },
  { n: 4, name: 'Scholar', min: 500 }, { n: 5, name: 'Luminary', min: 900 }, { n: 6, name: 'Sage', min: 1500 },
  { n: 7, name: 'Polymath', min: 2400 }, { n: 8, name: 'Visionary', min: 3800 },
];
const METRICS = {
  note: 'notes written', card_review: 'flashcards reviewed', mistake_review: 'mistakes revisited', task: 'tasks completed',
  practice: 'practice attempts', focus: 'focus sessions', focus_min: 'focus minutes', topic_done: 'topics completed',
};
const MIN_TARGET = { card_review: 10, mistake_review: 3, task: 3, practice: 2, focus: 2, note: 2, focus_min: 30, topic_done: 2 };
const QUEST_TEMPLATES = {
  cards5:    { period: 'day',  metric: 'card_review',    goal: 5, xp: 15, title: 'Review 5 flashcards' },
  task1:     { period: 'day',  metric: 'task',           goal: 1, xp: 15, title: 'Complete a task' },
  practice1: { period: 'day',  metric: 'practice',       goal: 1, xp: 20, title: 'Finish a practice attempt' },
  mistakes3: { period: 'day',  metric: 'mistake_review', goal: 3, xp: 15, title: 'Revisit 3 mistakes' },
  focus1:    { period: 'day',  metric: 'focus',          goal: 1, xp: 10, title: 'Complete a focus session' },
  note1:     { period: 'day',  metric: 'note',           goal: 1, xp: 10, title: 'Write a substantive note' },
  w_days4:   { period: 'week', metric: 'days',           goal: 4, xp: 30, title: 'Study on 4 different days' },
  w_focus120:{ period: 'week', metric: 'focus_min',      goal: 120, xp: 30, title: 'Focus for 2 hours this week' },
  w_cards30: { period: 'week', metric: 'card_review',    goal: 30, xp: 25, title: 'Review 30 flashcards this week' },
  w_practice3:{ period: 'week', metric: 'practice',      goal: 3, xp: 30, title: 'Finish 3 practice attempts this week' },
};
const DIFF_XP = { easy: 10, medium: 20, hard: 35 };

// Achievements: tiers are cumulative thresholds over real ledger evidence.
const TIER_NAMES = ['Bronze', 'Silver', 'Gold'];
const ACHIEVEMENTS = [
  { key: 'first_spark', name: 'First Spark', cat: 'Study', desc: 'Write substantive notes (40+ words).', metric: 'note', tiers: [1, 10, 50] },
  { key: 'recall_run', name: 'Recall Run', cat: 'Study', desc: 'Review flashcards.', metric: 'card_review', tiers: [5, 100, 500] },
  { key: 'comeback_scholar', name: 'Comeback Scholar', cat: 'Study', desc: 'Revisit and correct recorded mistakes.', metric: 'mistake_review', tiers: [3, 20, 80] },
  { key: 'plan_in_motion', name: 'Plan in Motion', cat: 'Planning', desc: 'Complete planned tasks and assignments.', metric: 'task', tiers: [1, 15, 60] },
  { key: 'practice_pathfinder', name: 'Practice Pathfinder', cat: 'Exams', desc: 'Finish practice attempts and review the answers.', metric: 'practice', tiers: [1, 8, 30] },
  { key: 'focused_start', name: 'Focused Start', cat: 'Focus', desc: 'Complete focus sessions.', metric: 'focus', tiers: [1, 15, 60] },
  { key: 'deep_work', name: 'Deep Work', cat: 'Focus', desc: 'Accumulate focused minutes.', metric: 'focus_min', tiers: [60, 600, 3000] },
  { key: 'topic_tamer', name: 'Topic Tamer', cat: 'Academics', desc: 'Mark topics as completed.', metric: 'topic_done', tiers: [3, 20, 80] },
  { key: 'steady_steps', name: 'Steady Steps', cat: 'Consistency', desc: 'Meet your own weekly study goal.', metric: 'weekly_goal', tiers: [1, 4, 12] },
  { key: 'streak_keeper', name: 'Streak Keeper', cat: 'Consistency', desc: 'Reach a best streak of study days (rest days never break it).', metric: 'best_streak', tiers: [3, 7, 30] },
  { key: 'library_builder', name: 'Library Builder', cat: 'Library', desc: 'Add resources to your library.', metric: 'resources', tiers: [1, 8, 30] },
  { key: 'quest_taker', name: 'Quest Taker', cat: 'Quests', desc: 'Complete quests and challenges.', metric: 'quests_done', tiers: [1, 10, 40] },
];
const REWARDS = [
  { key: 'emblem_spark', type: 'emblem', name: 'Spark', glyph: 'spark', unlock: { level: 1 } },
  { key: 'emblem_book', type: 'emblem', name: 'Open Book', glyph: 'book', unlock: { level: 2 } },
  { key: 'emblem_flame', type: 'emblem', name: 'Flame', glyph: 'flame', unlock: { ach: 'streak_keeper', tier: 1 } },
  { key: 'emblem_target', type: 'emblem', name: 'Bullseye', glyph: 'target', unlock: { level: 3 } },
  { key: 'emblem_cards', type: 'emblem', name: 'Card Fan', glyph: 'cards', unlock: { ach: 'recall_run', tier: 1 } },
  { key: 'emblem_timer', type: 'emblem', name: 'Stopwatch', glyph: 'timer', unlock: { ach: 'focused_start', tier: 1 } },
  { key: 'emblem_chart', type: 'emblem', name: 'Rising Chart', glyph: 'chart', unlock: { level: 4 } },
  { key: 'emblem_map', type: 'emblem', name: 'Compass Map', glyph: 'map', unlock: { level: 5 } },
  { key: 'bg_dawn', type: 'focusbg', name: 'Dawn focus background', css: 'linear-gradient(160deg,#ffe3d1,#ffd1e8 55%,#dccbff)', unlock: { ach: 'focused_start', tier: 1 } },
  { key: 'bg_lagoon', type: 'focusbg', name: 'Lagoon focus background', css: 'linear-gradient(160deg,#c9f3ee,#c6e2ff 60%,#d8d0ff)', unlock: { ach: 'deep_work', tier: 1 } },
  { key: 'bg_dusk', type: 'focusbg', name: 'Dusk focus background', css: 'linear-gradient(160deg,#3a2c6b,#5b3a8f 55%,#b4467f)', unlock: { level: 4 } },
  { key: 'bg_meadow', type: 'focusbg', name: 'Meadow focus background', css: 'linear-gradient(160deg,#e4f7c8,#bff0d4 55%,#c6e8ff)', unlock: { ach: 'deep_work', tier: 2 } },
  // themed events (GAM-20): granted only by completing the event, never by level or badges
  { key: 'emblem_laurel', type: 'emblem', name: 'Sprint Laurel', glyph: 'target', unlock: { event: 'sprint', title: 'Exam Season Sprint' } },
  { key: 'emblem_slate', type: 'emblem', name: 'Clean Slate', glyph: 'check', unlock: { event: 'detox', title: 'Mistake Detox Week' } },
  { key: 'bg_aurora', type: 'focusbg', name: 'Aurora focus background', css: 'linear-gradient(160deg,#c3f0e6,#c9d8ff 50%,#f0c9f2)', unlock: { event: 'deepfocus', title: 'Deep Focus Fortnight' } },
  { key: 'emblem_quill', type: 'emblem', name: 'Quill', glyph: 'pen', unlock: { event: 'notebook', title: 'Notebook Week' } },
];

const prefsOf = (uid) => {
  let g = {}; try { g = JSON.parse(get('SELECT gam FROM profiles WHERE user_id=?', uid)?.gam || '{}'); } catch { g = {}; }
  return { enabled: g.enabled !== false, celebrate: g.celebrate !== false, reduced_motion: !!g.reduced_motion, quiet: !!g.quiet, companion: g.companion !== false,
    reminders: !!g.reminders, rest_weekdays: Array.isArray(g.rest_weekdays) ? g.rest_weekdays.filter((d) => d >= 0 && d <= 6) : [],
    weekly_goal_min: g.weekly_goal_min > 0 ? Math.min(2400, Math.round(g.weekly_goal_min)) : null };
};
const levelFor = (xp) => {
  let cur = LEVELS[0];
  for (const l of LEVELS) if (xp >= l.min) cur = l;
  const next = LEVELS.find((l) => l.n === cur.n + 1) || null;
  return { n: cur.n, name: cur.name, min: cur.min, next: next && { n: next.n, name: next.name, min: next.min },
    into: xp - cur.min, span: next ? next.min - cur.min : null, pct: next ? Math.round(((xp - cur.min) / (next.min - cur.min)) * 100) : 100 };
};
const totalXp = (uid) => get('SELECT COALESCE(SUM(xp),0) AS x FROM xp_ledger WHERE user_id=?', uid).x;
const weekStart = (day) => { const d = new Date(day + 'T00:00:00Z'); const dow = (d.getUTCDay() + 6) % 7; return T.addDays(day, -dow); };

function periodOf(period, day) {
  if (period === 'day') return { key: day, start: day, end: day };
  const s = weekStart(day); return { key: s, start: s, end: T.addDays(s, 6) };
}
// How much real evidence exists for a metric inside a window (optionally one subject).
// Reversible actions (task done, topic done) can be undone. Undoing writes a 'reversal' row of the same kind.
// The honest count of an action is (real rows - reversal rows), never negative, and a reversal is never "study".
const NOT_REV = " AND COALESCE(source_type,'') != 'reversal'";
const netCount = (where, args) => Math.max(0, get("SELECT COALESCE(SUM(CASE WHEN source_type='reversal' THEN -1 ELSE 1 END),0) AS c FROM xp_ledger WHERE " + where, ...args).c);
const heldBySource = (uid, kind, id) => get("SELECT COALESCE(SUM(CASE WHEN source_type='reversal' THEN 0 ELSE 1 END),0) AS pos, COALESCE(SUM(CASE WHEN source_type='reversal' THEN 1 ELSE 0 END),0) AS rev, COALESCE(SUM(xp),0) AS x, COUNT(*) AS c FROM xp_ledger WHERE user_id=? AND kind=? AND source_id=?", uid, kind, id);
function metricValue(uid, metric, start, end, subjectId) {
  const sub = subjectId ? ' AND subject_id=' + Number(subjectId) : '';
  if (metric === 'days') {
    const ks = STREAK_KINDS.map((k) => "'" + k + "'").join(',');
    return get('SELECT COUNT(DISTINCT day) AS c FROM xp_ledger WHERE user_id=? AND day>=? AND day<=? AND kind IN (' + ks + ')' + NOT_REV + sub, uid, start, end).c;
  }
  if (metric === 'focus_min') return Math.round(get("SELECT COALESCE(SUM(qty),0) AS c FROM xp_ledger WHERE user_id=? AND kind='focus' AND day>=? AND day<=?" + sub, uid, start, end).c);
  return netCount('user_id=? AND kind=? AND day>=? AND day<=?' + sub, [uid, metric, start, end]);
}
function lifetime(uid, metric) {
  if (metric === 'focus_min') return Math.round(get("SELECT COALESCE(SUM(qty),0) AS c FROM xp_ledger WHERE user_id=? AND kind='focus'", uid).c);
  if (metric === 'best_streak') return streak(uid, 0).best;
  if (metric === 'resources') return get("SELECT COUNT(*) AS c FROM documents WHERE user_id=?", uid).c;
  if (metric === 'quests_done') return get("SELECT COUNT(*) AS c FROM quest_instances WHERE user_id=? AND state='done'", uid).c;
  return netCount('user_id=? AND kind=?', [uid, metric]);
}

// ---- streaks: qualifying LOCAL study days; planned rest/pause days bridge gaps and never count or break ----
function streak(uid, tz) {
  const prefs = prefsOf(uid);
  const ks = STREAK_KINDS.map((k) => "'" + k + "'").join(',');
  const active = new Set(all('SELECT DISTINCT day FROM xp_ledger WHERE user_id=? AND kind IN (' + ks + ')' + NOT_REV, uid).map((r) => r.day));
  const rest = new Set(all('SELECT day FROM rest_days WHERE user_id=?', uid).map((r) => r.day));
  const isRest = (d) => rest.has(d) || prefs.rest_weekdays.includes(new Date(d + 'T00:00:00Z').getUTCDay());
  const t = T.today(tz);
  let current = 0;
  for (let d = t, i = 0; i < 4000; d = T.addDays(d, -1), i++) {
    if (active.has(d)) current++;
    else if (isRest(d)) continue;
    else if (d === t) continue; // today is not over yet
    else break;
  }
  let best = 0, run_ = 0;
  if (active.size) {
    const first = [...active].sort()[0];
    for (let d = first; d <= t; d = T.addDays(d, 1)) {
      if (active.has(d)) { run_++; best = Math.max(best, run_); }
      else if (isRest(d) || d === t) continue;
      else run_ = 0;
    }
  }
  return { current, best: Math.max(best, current), activeToday: active.has(t), restToday: isRest(t), today: t };
}

function award(uid, kind, o = {}) {
  const rule = RULES[kind] || (kind === 'quest' ? { xp: o.xp, cap: 1e9, label: o.label } : null);
  if (!rule) throw new Error('unknown reward kind ' + kind);
  const tz = o.tz || 0, day = T.today(tz);
  const key = o.key || (kind + ':' + (o.id ?? ''));
  const before = totalXp(uid), lvBefore = levelFor(before).n;
  const existing = get('SELECT id FROM xp_ledger WHERE user_id=? AND event_key=?', uid, key);
  if (existing) return { duplicate: true, xp: 0 };
  const used = get('SELECT COALESCE(SUM(xp),0) AS x FROM xp_ledger WHERE user_id=? AND kind=? AND day=?', uid, kind, day).x;
  const xp = Math.max(0, Math.min(rule.xp, rule.cap - used));
  run('INSERT INTO xp_ledger (user_id, event_key, kind, source_type, source_id, subject_id, xp, qty, rule_version, label, day) VALUES (?,?,?,?,?,?,?,?,?,?,?)',
    uid, key, kind, o.src || kind, o.id ?? null, o.subject_id ?? null, xp, o.qty ?? 1, RULE_VERSION, o.label || rule.label, day);
  return finish(uid, tz, { xp, capped: xp < rule.xp, before, lvBefore });
}
// Reversal for a source that was un-done (e.g. a task re-opened). Auditable: a negative ledger row, never a delete.
function reverse(uid, kind, srcId, tz = 0) {
  const h = heldBySource(uid, kind, srcId);
  if (h.pos <= h.rev) return null;                       // nothing currently credited for this item
  run('INSERT INTO xp_ledger (user_id, event_key, kind, source_type, source_id, xp, qty, rule_version, label, day) VALUES (?,?,?,?,?,?,?,?,?,?)',
    uid, kind + ':' + srcId + ':rev' + h.c, kind, 'reversal', srcId, -Math.max(0, h.x), 0, RULE_VERSION, 'Adjustment: item re-opened', T.today(tz));
  syncQuests(uid, tz);
  return { reversed: Math.max(0, h.x) };
}
// Reversible award: completing again after a reversal is allowed, but only ever nets one reward per source.
function awardOnce(uid, kind, id, o = {}) {
  const h = heldBySource(uid, kind, id);
  if (h.pos > h.rev) return { duplicate: true, xp: 0 };   // already credited (even if the daily cap made it 0 XP)
  return award(uid, kind, { ...o, id, key: kind + ':' + id + ':c' + h.c });
}

function finish(uid, tz, ctx) {
  const done = syncQuests(uid, tz);
  const newAch = checkAchievements(uid);
  const after = totalXp(uid), lv = levelFor(after);
  const out = { xp: ctx.xp, total: after, level: { n: lv.n, name: lv.name }, leveledUp: lv.n > ctx.lvBefore, capped: !!ctx.capped,
    quests: done, achievements: newAch.map((a) => ({ key: a.key, name: a.name, tier: a.tier, tierName: TIER_NAMES[a.tier - 1] || 'Starter' })) };
  grantRewards(uid, lv.n);
  return out;
}

function syncQuests(uid, tz) {
  const t = T.today(tz), completed = [];
  for (const q of all("SELECT * FROM quest_instances WHERE user_id=? AND state='active'", uid)) {
    if (q.end_day < t) { run("UPDATE quest_instances SET state='expired' WHERE id=?", q.id); continue; }
    const v = metricValue(uid, q.metric, q.start_day, q.end_day, q.subject_id);
    if (v !== q.progress) run('UPDATE quest_instances SET progress=? WHERE id=?', v, q.id);
    if (v >= q.goal) {
      run("UPDATE quest_instances SET state='done', done_at=datetime('now'), progress=? WHERE id=? AND state='active'", v, q.id);
      const key = 'quest:' + q.id;
      if (!get('SELECT 1 AS x FROM xp_ledger WHERE user_id=? AND event_key=?', uid, key)) {
        run('INSERT INTO xp_ledger (user_id, event_key, kind, source_type, source_id, xp, qty, rule_version, label, day) VALUES (?,?,?,?,?,?,?,?,?,?)',
          uid, key, 'quest', 'quest', q.id, q.xp, 1, RULE_VERSION, 'Quest: ' + q.title, t);
        completed.push({ id: q.id, title: q.title, xp: q.xp });
      }
    }
  }
  return completed;
}

function achievementStatus(uid) {
  return ACHIEVEMENTS.map((a) => {
    const n = lifetime(uid, a.metric);
    const earned = all('SELECT tier, earned_at FROM achievements_earned WHERE user_id=? AND key=?', uid, a.key);
    const reached = a.tiers.filter((t) => n >= t).length;
    const next = a.tiers[reached] ?? null;
    return { key: a.key, name: a.name, cat: a.cat, desc: a.desc, count: n, tiers: a.tiers.map((th, i) => ({ tier: i + 1, name: TIER_NAMES[i], threshold: th, earned: earned.find((e) => e.tier === i + 1)?.earned_at || null })),
      reached, next, pct: next ? Math.min(100, Math.round((n / next) * 100)) : 100, metricLabel: METRICS[a.metric] || a.metric };
  });
}
function checkAchievements(uid) {
  const fresh = [];
  for (const a of ACHIEVEMENTS) {
    const n = lifetime(uid, a.metric);
    a.tiers.forEach((th, i) => {
      if (n >= th && !get('SELECT 1 AS x FROM achievements_earned WHERE user_id=? AND key=? AND tier=?', uid, a.key, i + 1)) {
        run('INSERT INTO achievements_earned (user_id, key, tier, evidence) VALUES (?,?,?,?)', uid, a.key, i + 1, JSON.stringify({ metric: a.metric, count: n, threshold: th }));
        fresh.push({ key: a.key, name: a.name, tier: i + 1 });
      }
    });
  }
  return fresh;
}
function grantRewards(uid, level) {
  for (const r of REWARDS) {
    if (get('SELECT 1 AS x FROM user_rewards WHERE user_id=? AND reward_key=?', uid, r.key)) continue;
    const u = r.unlock;
    if (u.event) continue;   // themed-event cosmetics are granted only by completing that event (server/themes.js)
    const ok = u.level ? level >= u.level : !!get('SELECT 1 AS x FROM achievements_earned WHERE user_id=? AND key=? AND tier>=?', uid, u.ach, u.tier);
    if (ok) run('INSERT INTO user_rewards (user_id, reward_key) VALUES (?,?)', uid, r.key);
  }
}
function unlockText(r) { const u = r.unlock; if (u.event) return 'Complete the optional "' + u.title + '" themed event'; if (u.level) return 'Reach level ' + u.level + ' (' + LEVELS[u.level - 1].name + ')'; const a = ACHIEVEMENTS.find((x) => x.key === u.ach); return 'Earn ' + TIER_NAMES[u.tier - 1] + ' in ' + a.name; }

// ---- rule-based quest suggestions from real, current data. No AI. ----
function suggestions(uid, tz) {
  const t = T.today(tz), wk = periodOf('week', t);
  const due = get("SELECT COUNT(*) AS c FROM flashcards WHERE user_id=? AND (last_reviewed IS NULL OR due_at<=?)", uid, t).c;
  const openTasks = get("SELECT COUNT(*) AS c FROM tasks WHERE user_id=? AND status!='done' AND (due_date IS NULL OR due_date<=?)", uid, T.addDays(t, 2)).c;
  const bankQs = get('SELECT COUNT(*) AS c FROM bank_questions WHERE user_id=?', uid).c;
  const openMistakes = get('SELECT COUNT(*) AS c FROM mistakes WHERE user_id=? AND resolved=0', uid).c;
  const taken = new Set(all("SELECT template||':'||period_key AS k FROM quest_instances WHERE user_id=? AND state IN ('active','done','skipped') AND start_day>=?", uid, wk.start).map((r) => r.k));
  const out = [];
  const push = (tpl, why, available, needs) => {
    const q = QUEST_TEMPLATES[tpl], p = periodOf(q.period, t);
    if (taken.has(tpl + ':' + p.key)) return;
    out.push({ template: tpl, ...q, window: p, why, available, needs: available ? null : needs });
  };
  push('cards5', due ? 'You have ' + due + ' flashcard' + (due === 1 ? '' : 's') + ' due or new.' : 'Starter quest: it unlocks once you have flashcards.', due >= 5, 'Add at least 5 flashcards in Study Studio.');
  push('task1', openTasks ? openTasks + ' open task' + (openTasks === 1 ? '' : 's') + ' due soon.' : 'Starter quest: add a task in the Planner first.', openTasks > 0, 'Add a task in the Academic Planner.');
  push('practice1', bankQs ? 'Your question banks hold ' + bankQs + ' question' + (bankQs === 1 ? '' : 's') + '.' : 'Starter quest: write some questions in the Exam Centre first.', bankQs > 0, 'Add questions to a bank in the Exam Centre.');
  push('mistakes3', openMistakes ? openMistakes + ' mistake' + (openMistakes === 1 ? '' : 's') + ' still open.' : 'Starter quest: log a mistake to revisit.', openMistakes >= 3, 'Log at least 3 mistakes in Study Studio.');
  push('focus1', 'A short focused block counts, nothing more.', true);
  push('note1', 'Notes under 40 words do not count.', true);
  push('w_days4', 'Weekly consistency without needing every day.', true);
  push('w_focus120', 'A flexible weekly focus total.', true);
  push('w_cards30', 'Spread across the week.', true);
  push('w_practice3', 'Needs questions in the Exam Centre.', bankQs > 0, 'Add questions to a bank in the Exam Centre.');
  return out;
}

function summary(uid, tz) {
  syncQuests(uid, tz);
  const total = totalXp(uid), lv = levelFor(total), t = T.today(tz);
  const st = streak(uid, tz), prefs = prefsOf(uid);
  const quests = all("SELECT * FROM quest_instances WHERE user_id=? AND (state='active' OR (state='done' AND end_day>=?)) ORDER BY state, end_day", uid, weekStart(t));
  const week = [];
  const ws = weekStart(t), restSet = new Set(all('SELECT day FROM rest_days WHERE user_id=?', uid).map((r) => r.day));
  const wkRows = all('SELECT day, SUM(CASE WHEN xp>0 THEN xp ELSE 0 END) AS xp, COUNT(*) AS n FROM xp_ledger WHERE user_id=? AND day>=? AND day<=? GROUP BY day', uid, ws, T.addDays(ws, 6));
  for (let i = 0; i < 7; i++) {
    const d = T.addDays(ws, i), r = wkRows.find((x) => x.day === d);
    const dow = new Date(d + 'T00:00:00Z').getUTCDay();
    week.push({ day: d, xp: r?.xp || 0, active: !!r, rest: restSet.has(d) || prefs.rest_weekdays.includes(dow), future: d > t });
  }
  const goalMin = prefs.weekly_goal_min;
  const wkFocus = metricValue(uid, 'focus_min', ws, T.addDays(ws, 6), 0);
  return {
    version: RULE_VERSION, prefs, xp: total, level: lv, todayXp: get('SELECT COALESCE(SUM(xp),0) AS x FROM xp_ledger WHERE user_id=? AND day=?', uid, t).x,
    streak: st, quests, suggestions: suggestions(uid, tz), week,
    weeklyGoal: goalMin ? { minutes: goalMin, done: wkFocus, met: wkFocus >= goalMin } : null,
    achievements: achievementStatus(uid),
    unseen: { achievements: all('SELECT key, tier FROM achievements_earned WHERE user_id=? AND seen=0', uid), rewards: all('SELECT reward_key FROM user_rewards WHERE user_id=? AND seen=0', uid).map((r) => r.reward_key) },
    rewards: REWARDS.map((r) => { const own = get('SELECT earned_at, equipped FROM user_rewards WHERE user_id=? AND reward_key=?', uid, r.key); return { key: r.key, type: r.type, name: r.name, glyph: r.glyph, css: r.css, locked: !own, equipped: !!own?.equipped, earned_at: own?.earned_at || null, unlock: unlockText(r) }; }),
    recent: all('SELECT kind, xp, label, day, at FROM xp_ledger WHERE user_id=? ORDER BY id DESC LIMIT 12', uid),
    rules: { version: RULE_VERSION, levels: LEVELS, xp: Object.fromEntries(Object.entries(RULES).map(([k, v]) => [k, { xp: v.xp, dailyCap: v.cap, label: v.label }])), metrics: METRICS, minTarget: MIN_TARGET },
  };
}

function mount(api, H) {
  const { bad, str, num } = H;
  const tzOf = (req) => req.tz || 0;
  api.get('/game/summary', (req, res) => { checkAchievements(req.user.id); grantRewards(req.user.id, levelFor(totalXp(req.user.id)).n); res.json(summary(req.user.id, tzOf(req))); });
  api.get('/game/ledger', (req, res) => {
    const lim = Math.min(200, Math.max(1, Number(req.query.limit) || 50));
    res.json({ rows: all('SELECT id, kind, xp, qty, label, day, at, rule_version, source_type, source_id FROM xp_ledger WHERE user_id=? ORDER BY id DESC LIMIT ?', req.user.id, lim), total: totalXp(req.user.id) });
  });
  api.post('/game/quests', (req, res) => {
    const tpl = QUEST_TEMPLATES[req.body?.template];
    if (!tpl) return bad(res, 'Unknown quest.');
    const sub = req.body.subject_id ? H.ownSubject({ ...req, params: { id: req.body.subject_id } }, res) : null;
    if (req.body.subject_id && !sub) return;
    const p = periodOf(tpl.period, T.today(tzOf(req)));
    try {
      const id = run('INSERT INTO quest_instances (user_id, template, period, period_key, subject_id, title, metric, goal, xp, start_day, end_day) VALUES (?,?,?,?,?,?,?,?,?,?,?)',
        req.user.id, req.body.template, tpl.period, p.key, sub?.id || 0, tpl.title, tpl.metric, tpl.goal, tpl.xp, p.start, p.end).lastInsertRowid;
      syncQuests(req.user.id, tzOf(req));
      res.status(201).json({ quest: get('SELECT * FROM quest_instances WHERE id=?', id) });
    } catch (e) { if (/UNIQUE/.test(String(e.message))) return bad(res, 'You already picked that quest for this period.', 409); throw e; }
  });
  api.post('/game/challenges', (req, res) => {
    const b = req.body || {};
    const metric = String(b.metric || '');
    if (!MIN_TARGET[metric]) return bad(res, 'Choose what to count.');
    const target = Math.round(num(b.target) ?? 0), days = Math.round(num(b.days) ?? 0);
    if (!(target >= MIN_TARGET[metric] && target <= 1000)) return bad(res, 'For ' + METRICS[metric] + ', pick a target between ' + MIN_TARGET[metric] + ' and 1000.');
    if (!(days >= 1 && days <= 90)) return bad(res, 'Pick a window between 1 and 90 days.');
    const diff = DIFF_XP[b.difficulty] ? b.difficulty : 'medium';
    const title = str(b.title, 80) || ('Challenge: ' + target + ' ' + METRICS[metric]);
    let sub = null;
    if (b.subject_id) { sub = H.ownSubject({ ...req, params: { id: b.subject_id } }, res); if (!sub) return; }
    const t = T.today(tzOf(req));
    const open = get("SELECT COUNT(*) AS c FROM quest_instances WHERE user_id=? AND period='custom' AND state='active'", req.user.id).c;
    if (open >= 5) return bad(res, 'You already have 5 active challenges. Finish or drop one first.');
    const id = run('INSERT INTO quest_instances (user_id, template, period, period_key, subject_id, title, metric, goal, xp, start_day, end_day, difficulty) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)',
      req.user.id, 'custom', 'custom', 'c' + Date.now() + Math.floor(Math.random() * 1000), sub?.id || 0, title, metric, target, DIFF_XP[diff], t, T.addDays(t, days - 1), diff).lastInsertRowid;
    res.status(201).json({ quest: get('SELECT * FROM quest_instances WHERE id=?', id) });
  });
  api.post('/game/quests/:id/skip', (req, res) => {
    const q = get('SELECT * FROM quest_instances WHERE id=? AND user_id=?', Number(req.params.id), req.user.id);
    if (!q) return bad(res, 'Quest not found.', 404);
    if (q.state !== 'active') return bad(res, 'That quest is already finished.');
    run("UPDATE quest_instances SET state='skipped' WHERE id=?", q.id); res.json({ ok: true });
  });
  api.get('/game/history', (req, res) => res.json({ quests: all("SELECT id, title, period, metric, goal, progress, xp, state, start_day, end_day, done_at, difficulty FROM quest_instances WHERE user_id=? AND state IN ('done','expired','skipped') ORDER BY id DESC LIMIT 60", req.user.id) }));
  api.put('/game/prefs', (req, res) => {
    const cur = prefsOf(req.user.id), b = req.body || {};
    const nx = { ...cur };
    for (const k of ['enabled', 'celebrate', 'reduced_motion', 'quiet', 'reminders', 'companion']) if (k in b) nx[k] = !!b[k];
    if ('rest_weekdays' in b) { if (!Array.isArray(b.rest_weekdays)) return bad(res, 'Invalid rest days.'); nx.rest_weekdays = [...new Set(b.rest_weekdays.map(Number).filter((d) => Number.isInteger(d) && d >= 0 && d <= 6))]; if (nx.rest_weekdays.length > 5) return bad(res, 'Pick at most five rest days a week.'); }
    if ('weekly_goal_min' in b) { const m = b.weekly_goal_min === null || b.weekly_goal_min === '' ? null : Number(b.weekly_goal_min); if (m !== null && !(m >= 15 && m <= 2400)) return bad(res, 'A weekly focus goal is between 15 and 2400 minutes.'); nx.weekly_goal_min = m; }
    run('UPDATE profiles SET gam=? WHERE user_id=?', JSON.stringify(nx), req.user.id);
    res.json({ prefs: prefsOf(req.user.id) });
  });
  api.post('/game/rest', (req, res) => {
    const b = req.body || {}, t = T.today(tzOf(req));
    if (b.clear) { run('DELETE FROM rest_days WHERE user_id=? AND day>=?', req.user.id, t); return res.json({ ok: true }); }
    const from = /^\d{4}-\d{2}-\d{2}$/.test(b.from || '') ? b.from : t, days = Math.round(num(b.days) ?? 0);
    if (!(days >= 1 && days <= 60)) return bad(res, 'Choose 1 to 60 rest days.');
    for (let i = 0; i < days; i++) run("INSERT OR IGNORE INTO rest_days (user_id, day, kind) VALUES (?,?,'pause')", req.user.id, T.addDays(from, i));
    res.json({ ok: true, from, to: T.addDays(from, days - 1) });
  });
  api.get('/game/rest', (req, res) => res.json({ days: all('SELECT day, kind FROM rest_days WHERE user_id=? AND day>=? ORDER BY day', req.user.id, T.today(tzOf(req))) }));
  api.post('/game/seen', (req, res) => { run('UPDATE achievements_earned SET seen=1 WHERE user_id=?', req.user.id); run('UPDATE user_rewards SET seen=1 WHERE user_id=?', req.user.id); res.json({ ok: true }); });
  api.post('/game/rewards/:key/equip', (req, res) => {
    const r = REWARDS.find((x) => x.key === req.params.key);
    const own = r && get('SELECT * FROM user_rewards WHERE user_id=? AND reward_key=?', req.user.id, r.key);
    if (!r) return bad(res, 'Unknown reward.', 404);
    if (!own) return bad(res, 'Still locked. ' + unlockText(r) + '.', 403);
    const on = req.body?.equipped !== false;
    if (on) for (const o of REWARDS.filter((x) => x.type === r.type)) run('UPDATE user_rewards SET equipped=0 WHERE user_id=? AND reward_key=?', req.user.id, o.key);
    run('UPDATE user_rewards SET equipped=? WHERE user_id=? AND reward_key=?', on ? 1 : 0, req.user.id, r.key);
    res.json({ ok: true });
  });
}

module.exports = { mount, award, awardOnce, reverse, syncQuests, summary, streak, levelFor, totalXp, checkAchievements, metricValue, weekStart, RULES, LEVELS, ACHIEVEMENTS, REWARDS, QUEST_TEMPLATES, RULE_VERSION, STREAK_KINDS };
