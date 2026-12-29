const { DatabaseSync } = require('node:sqlite');
const fs = require('fs');
const path = require('path');
const config = require('./config');

// SAFETY: under the test runner (node --test sets NODE_TEST_CONTEXT) the database must live in a temp folder.
// If a test loads a server module before test/helpers.js has redirected LUMEN_DATA_DIR, fail loudly instead of
// silently writing to a real data folder.
if (process.env.NODE_TEST_CONTEXT && !path.resolve(config.dataDir).startsWith(path.resolve(require('os').tmpdir()))) {
  throw new Error('Refusing to open ' + config.dataDir + ' during tests. Require ./helpers before any server module.');
}
const { requests } = require('./storage-context');

// Ordered, append-only migrations. user_version tracks progress.
const MIGRATIONS = [
`
CREATE TABLE users (
  id INTEGER PRIMARY KEY, email TEXT NOT NULL UNIQUE COLLATE NOCASE, name TEXT NOT NULL,
  password_hash TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT (datetime('now')));
CREATE TABLE sessions (
  token_hash TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at INTEGER NOT NULL);
CREATE TABLE profiles (
  user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  country TEXT, region TEXT, institution TEXT, board TEXT, curriculum TEXT, level TEXT,
  exam_system TEXT, grading_system TEXT, language TEXT DEFAULT 'English',
  learning_prefs TEXT NOT NULL DEFAULT '{}', weekly_hours REAL,
  theme TEXT NOT NULL DEFAULT 'lavender', tutor TEXT NOT NULL DEFAULT '{}',
  onboarded INTEGER NOT NULL DEFAULT 0);
CREATE TABLE subjects (
  id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL, course TEXT, exam_date TEXT, grading_scale TEXT,
  baseline TEXT NOT NULL DEFAULT '{}', created_at TEXT NOT NULL DEFAULT (datetime('now')));
CREATE INDEX idx_subjects_user ON subjects(user_id);
CREATE TABLE goals (
  id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  subject_id INTEGER REFERENCES subjects(id) ON DELETE CASCADE,
  title TEXT NOT NULL, unit TEXT NOT NULL DEFAULT '%', scale_max REAL NOT NULL DEFAULT 100,
  current_value REAL, target_value REAL NOT NULL, target_date TEXT, notes TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')));
CREATE INDEX idx_goals_user ON goals(user_id);
CREATE TABLE documents (
  id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  subject_id INTEGER NOT NULL REFERENCES subjects(id) ON DELETE CASCADE,
  filename TEXT NOT NULL, mime TEXT, ftype TEXT, size INTEGER, storage_path TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'queued', status_detail TEXT, unit_label TEXT, unit_count INTEGER DEFAULT 0,
  doc_type TEXT, summary TEXT, analysis TEXT, ai_analysed INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now')));
CREATE INDEX idx_documents_subject ON documents(user_id, subject_id);
CREATE TABLE chunks (
  id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  subject_id INTEGER NOT NULL REFERENCES subjects(id) ON DELETE CASCADE,
  document_id INTEGER NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
  unit INTEGER, idx INTEGER NOT NULL, text TEXT NOT NULL);
CREATE INDEX idx_chunks_subject ON chunks(user_id, subject_id);
CREATE INDEX idx_chunks_doc ON chunks(document_id);
CREATE TABLE topics (
  id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  subject_id INTEGER NOT NULL REFERENCES subjects(id) ON DELETE CASCADE,
  name TEXT NOT NULL, subtopics TEXT NOT NULL DEFAULT '[]', created_at TEXT NOT NULL DEFAULT (datetime('now')));
CREATE UNIQUE INDEX idx_topics_unique ON topics(subject_id, name COLLATE NOCASE);
CREATE TABLE concepts (
  id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  subject_id INTEGER NOT NULL REFERENCES subjects(id) ON DELETE CASCADE,
  document_id INTEGER NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
  topic_id INTEGER REFERENCES topics(id) ON DELETE SET NULL,
  kind TEXT NOT NULL, term TEXT, body TEXT, unit INTEGER);
CREATE INDEX idx_concepts_topic ON concepts(topic_id);
CREATE INDEX idx_concepts_doc ON concepts(document_id);
CREATE TABLE threads (
  id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  subject_id INTEGER NOT NULL REFERENCES subjects(id) ON DELETE CASCADE,
  title TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT (datetime('now')));
CREATE TABLE messages (
  id INTEGER PRIMARY KEY, thread_id INTEGER NOT NULL REFERENCES threads(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role TEXT NOT NULL, content TEXT NOT NULL, sources TEXT NOT NULL DEFAULT '[]',
  created_at TEXT NOT NULL DEFAULT (datetime('now')));
CREATE INDEX idx_messages_thread ON messages(thread_id);
`,
`
ALTER TABLE users ADD COLUMN role TEXT NOT NULL DEFAULT 'student';
ALTER TABLE users ADD COLUMN disabled INTEGER NOT NULL DEFAULT 0;
`,
`
ALTER TABLE profiles ADD COLUMN checkin TEXT;
ALTER TABLE profiles ADD COLUMN checkin_at TEXT;
CREATE TABLE diagnostics (
  id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  subject_id INTEGER NOT NULL REFERENCES subjects(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'open', questions TEXT NOT NULL, answers TEXT, result TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')), marked_at TEXT);
CREATE INDEX idx_diag_subject ON diagnostics(user_id, subject_id);
`,
`
CREATE TABLE flashcards (
  id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  subject_id INTEGER NOT NULL REFERENCES subjects(id) ON DELETE CASCADE,
  topic TEXT, front TEXT NOT NULL, back TEXT NOT NULL, difficulty TEXT NOT NULL DEFAULT 'medium',
  origin TEXT NOT NULL DEFAULT 'manual', source_doc_id INTEGER REFERENCES documents(id) ON DELETE SET NULL, source_ref TEXT,
  ease REAL NOT NULL DEFAULT 2.5, interval_days REAL NOT NULL DEFAULT 0, reps INTEGER NOT NULL DEFAULT 0, lapses INTEGER NOT NULL DEFAULT 0,
  due_at TEXT, last_reviewed TEXT, created_at TEXT NOT NULL DEFAULT (datetime('now')));
CREATE INDEX idx_cards_subject ON flashcards(user_id, subject_id, due_at);
CREATE TABLE evidence (
  id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  subject_id INTEGER NOT NULL REFERENCES subjects(id) ON DELETE CASCADE,
  topic TEXT NOT NULL, topic_key TEXT NOT NULL, skill TEXT NOT NULL, awarded REAL NOT NULL, max REAL NOT NULL,
  source TEXT NOT NULL, ref_id INTEGER, confidence INTEGER, at TEXT NOT NULL DEFAULT (datetime('now')));
CREATE INDEX idx_evidence_subject ON evidence(user_id, subject_id, at);
CREATE TABLE quizzes (
  id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  subject_id INTEGER NOT NULL REFERENCES subjects(id) ON DELETE CASCADE,
  kind TEXT NOT NULL, title TEXT NOT NULL, config TEXT NOT NULL DEFAULT '{}', questions TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open', answers TEXT, result TEXT, duration_min INTEGER, started_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')), marked_at TEXT);
CREATE INDEX idx_quizzes_subject ON quizzes(user_id, subject_id);
CREATE TABLE mistakes (
  id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  subject_id INTEGER NOT NULL REFERENCES subjects(id) ON DELETE CASCADE,
  topic TEXT, qkey TEXT NOT NULL, question TEXT NOT NULL, student_answer TEXT, correct_answer TEXT, explanation TEXT,
  error_type TEXT NOT NULL DEFAULT 'unclassified', severity INTEGER NOT NULL DEFAULT 1, source TEXT, source_ref INTEGER,
  times_wrong INTEGER NOT NULL DEFAULT 1, streak INTEGER NOT NULL DEFAULT 0, transfer_ok INTEGER NOT NULL DEFAULT 0,
  resolved INTEGER NOT NULL DEFAULT 0, resolved_at TEXT, diagnosis TEXT,
  first_seen TEXT NOT NULL DEFAULT (datetime('now')), last_seen TEXT NOT NULL DEFAULT (datetime('now')));
CREATE UNIQUE INDEX idx_mistakes_key ON mistakes(user_id, subject_id, qkey);
CREATE TABLE study_sessions (
  id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  subject_id INTEGER REFERENCES subjects(id) ON DELETE CASCADE, minutes REAL NOT NULL, kind TEXT NOT NULL DEFAULT 'focus',
  at TEXT NOT NULL DEFAULT (datetime('now')));
CREATE INDEX idx_sessions_user ON study_sessions(user_id, at);
CREATE TABLE marks (
  id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  subject_id INTEGER NOT NULL REFERENCES subjects(id) ON DELETE CASCADE,
  name TEXT NOT NULL, kind TEXT, score REAL, max REAL NOT NULL DEFAULT 100, weight REAL NOT NULL DEFAULT 0, date TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')));
CREATE INDEX idx_marks_subject ON marks(user_id, subject_id);
CREATE TABLE plan_items (
  id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  subject_id INTEGER REFERENCES subjects(id) ON DELETE CASCADE,
  kind TEXT NOT NULL, topic TEXT, title TEXT NOT NULL, minutes INTEGER NOT NULL, due_date TEXT NOT NULL, reason TEXT,
  done INTEGER NOT NULL DEFAULT 0, done_at TEXT, rescue INTEGER NOT NULL DEFAULT 0, manual INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now')));
CREATE INDEX idx_plan_user ON plan_items(user_id, due_date);
ALTER TABLE profiles ADD COLUMN plan_dirty INTEGER NOT NULL DEFAULT 1;
ALTER TABLE profiles ADD COLUMN plan_at TEXT;
ALTER TABLE profiles ADD COLUMN plan_mode TEXT;
CREATE TABLE papers (
  id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  subject_id INTEGER NOT NULL REFERENCES subjects(id) ON DELETE CASCADE,
  document_id INTEGER NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
  label TEXT NOT NULL, year INTEGER, kind TEXT NOT NULL DEFAULT 'paper', parsed_at TEXT, notes TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')));
CREATE UNIQUE INDEX idx_papers_doc ON papers(document_id);
CREATE TABLE paper_questions (
  id INTEGER PRIMARY KEY, paper_id INTEGER NOT NULL REFERENCES papers(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  number TEXT, text TEXT NOT NULL, marks INTEGER, command_word TEXT, topic TEXT, topic_by TEXT, format TEXT, unit INTEGER);
CREATE INDEX idx_pq_paper ON paper_questions(paper_id);
CREATE TABLE topic_links (
  id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  subject_id INTEGER NOT NULL REFERENCES subjects(id) ON DELETE CASCADE,
  topic TEXT NOT NULL, requires TEXT NOT NULL, source TEXT NOT NULL DEFAULT 'manual');
CREATE UNIQUE INDEX idx_links ON topic_links(user_id, subject_id, topic COLLATE NOCASE, requires COLLATE NOCASE);
CREATE TABLE explain_log (
  id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  subject_id INTEGER NOT NULL REFERENCES subjects(id) ON DELETE CASCADE,
  topic TEXT, style TEXT NOT NULL, content TEXT NOT NULL, helped INTEGER, created_at TEXT NOT NULL DEFAULT (datetime('now')));
CREATE TABLE explain_back (
  id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  subject_id INTEGER NOT NULL REFERENCES subjects(id) ON DELETE CASCADE,
  topic TEXT NOT NULL, text TEXT NOT NULL, result TEXT, created_at TEXT NOT NULL DEFAULT (datetime('now')));
ALTER TABLE documents ADD COLUMN audit TEXT;
ALTER TABLE threads ADD COLUMN mode TEXT NOT NULL DEFAULT 'teach';
`,
`
-- ===== Gamification (reward ledger is the single source of truth for XP) =====
CREATE TABLE xp_ledger (
  id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  event_key TEXT NOT NULL, kind TEXT NOT NULL, source_type TEXT, source_id INTEGER, subject_id INTEGER,
  xp INTEGER NOT NULL, qty REAL NOT NULL DEFAULT 1, rule_version INTEGER NOT NULL, label TEXT,
  day TEXT NOT NULL, at TEXT NOT NULL DEFAULT (datetime('now')), UNIQUE(user_id, event_key));
CREATE INDEX idx_xp_user_day ON xp_ledger(user_id, day);
CREATE INDEX idx_xp_user_kind ON xp_ledger(user_id, kind);
CREATE TABLE quest_instances (
  id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  template TEXT NOT NULL, period TEXT NOT NULL, period_key TEXT NOT NULL, subject_id INTEGER NOT NULL DEFAULT 0,
  title TEXT NOT NULL, metric TEXT NOT NULL, goal REAL NOT NULL, progress REAL NOT NULL DEFAULT 0, xp INTEGER NOT NULL,
  start_day TEXT NOT NULL, end_day TEXT NOT NULL, difficulty TEXT, state TEXT NOT NULL DEFAULT 'active',
  created_at TEXT NOT NULL DEFAULT (datetime('now')), done_at TEXT,
  UNIQUE(user_id, template, period_key, subject_id));
CREATE INDEX idx_quest_user ON quest_instances(user_id, state);
CREATE TABLE achievements_earned (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, key TEXT NOT NULL, tier INTEGER NOT NULL,
  earned_at TEXT NOT NULL DEFAULT (datetime('now')), evidence TEXT, seen INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, key, tier));
CREATE TABLE user_rewards (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, reward_key TEXT NOT NULL,
  earned_at TEXT NOT NULL DEFAULT (datetime('now')), equipped INTEGER NOT NULL DEFAULT 0, seen INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, reward_key));
CREATE TABLE rest_days (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, day TEXT NOT NULL, kind TEXT NOT NULL DEFAULT 'rest',
  PRIMARY KEY (user_id, day));
CREATE TABLE level_seen (user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE, level INTEGER NOT NULL DEFAULT 1);
ALTER TABLE profiles ADD COLUMN gam TEXT NOT NULL DEFAULT '{}';
ALTER TABLE profiles ADD COLUMN widgets TEXT NOT NULL DEFAULT '{}';
ALTER TABLE profiles ADD COLUMN accent TEXT;
ALTER TABLE profiles ADD COLUMN prefs TEXT NOT NULL DEFAULT '{}';

-- ===== My Academics =====
CREATE TABLE programmes (
  id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL, level TEXT, is_current INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL DEFAULT (datetime('now')));
CREATE TABLE periods (
  id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  programme_id INTEGER NOT NULL REFERENCES programmes(id) ON DELETE CASCADE,
  name TEXT NOT NULL, start_date TEXT NOT NULL, end_date TEXT NOT NULL, is_current INTEGER NOT NULL DEFAULT 0);
CREATE TABLE grade_scales (
  id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL, bands TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT (datetime('now')));
ALTER TABLE subjects ADD COLUMN programme_id INTEGER REFERENCES programmes(id) ON DELETE SET NULL;
ALTER TABLE subjects ADD COLUMN period_id INTEGER REFERENCES periods(id) ON DELETE SET NULL;
ALTER TABLE subjects ADD COLUMN color TEXT;
ALTER TABLE subjects ADD COLUMN archived INTEGER NOT NULL DEFAULT 0;
ALTER TABLE subjects ADD COLUMN credits REAL;
ALTER TABLE subjects ADD COLUMN scale_id INTEGER REFERENCES grade_scales(id) ON DELETE SET NULL;
CREATE TABLE chapters (
  id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  subject_id INTEGER NOT NULL REFERENCES subjects(id) ON DELETE CASCADE, name TEXT NOT NULL, sort INTEGER NOT NULL DEFAULT 0);
ALTER TABLE topics ADD COLUMN chapter_id INTEGER REFERENCES chapters(id) ON DELETE SET NULL;
ALTER TABLE topics ADD COLUMN sort INTEGER NOT NULL DEFAULT 0;
ALTER TABLE topics ADD COLUMN done INTEGER NOT NULL DEFAULT 0;
ALTER TABLE topics ADD COLUMN done_at TEXT;
ALTER TABLE topics ADD COLUMN archived INTEGER NOT NULL DEFAULT 0;
ALTER TABLE topics ADD COLUMN manual INTEGER NOT NULL DEFAULT 0;

-- ===== Study Studio =====
CREATE TABLE notebooks (
  id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  subject_id INTEGER REFERENCES subjects(id) ON DELETE CASCADE, name TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT (datetime('now')));
CREATE TABLE notes (
  id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  notebook_id INTEGER REFERENCES notebooks(id) ON DELETE SET NULL,
  subject_id INTEGER REFERENCES subjects(id) ON DELETE CASCADE, topic_id INTEGER REFERENCES topics(id) ON DELETE SET NULL,
  title TEXT NOT NULL, body TEXT NOT NULL DEFAULT '', words INTEGER NOT NULL DEFAULT 0, pinned INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now')), updated_at TEXT NOT NULL DEFAULT (datetime('now')));
CREATE INDEX idx_notes_user ON notes(user_id, subject_id);
CREATE TABLE note_resources (
  note_id INTEGER NOT NULL REFERENCES notes(id) ON DELETE CASCADE,
  document_id INTEGER NOT NULL REFERENCES documents(id) ON DELETE CASCADE, PRIMARY KEY (note_id, document_id));
CREATE TABLE entries (
  id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  subject_id INTEGER NOT NULL REFERENCES subjects(id) ON DELETE CASCADE, topic TEXT,
  kind TEXT NOT NULL, title TEXT NOT NULL, body TEXT NOT NULL DEFAULT '', extra TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')));
CREATE INDEX idx_entries_user ON entries(user_id, subject_id, kind);
CREATE TABLE revision_lists (
  id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  subject_id INTEGER REFERENCES subjects(id) ON DELETE CASCADE, title TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT (datetime('now')));
CREATE TABLE revision_items (
  id INTEGER PRIMARY KEY, list_id INTEGER NOT NULL REFERENCES revision_lists(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, label TEXT NOT NULL, ref_type TEXT, ref_id INTEGER,
  done INTEGER NOT NULL DEFAULT 0, done_at TEXT, sort INTEGER NOT NULL DEFAULT 0);
ALTER TABLE flashcards ADD COLUMN deck TEXT;
ALTER TABLE mistakes ADD COLUMN reviews INTEGER NOT NULL DEFAULT 0;
ALTER TABLE mistakes ADD COLUMN last_reviewed TEXT;
ALTER TABLE mistakes ADD COLUMN topic_id INTEGER;

-- ===== Academic Planner =====
CREATE TABLE tasks (
  id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  subject_id INTEGER REFERENCES subjects(id) ON DELETE CASCADE, topic TEXT,
  title TEXT NOT NULL, kind TEXT NOT NULL DEFAULT 'task', due_date TEXT, due_time TEXT,
  priority INTEGER NOT NULL DEFAULT 2, status TEXT NOT NULL DEFAULT 'todo', notes TEXT,
  checklist TEXT NOT NULL DEFAULT '[]', planned_min INTEGER, done_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')));
CREATE INDEX idx_tasks_user ON tasks(user_id, due_date);
CREATE TABLE events (
  id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  subject_id INTEGER REFERENCES subjects(id) ON DELETE CASCADE, title TEXT NOT NULL, kind TEXT NOT NULL DEFAULT 'event',
  start_date TEXT NOT NULL, start_time TEXT, end_time TEXT, rrule TEXT, notes TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')));
CREATE INDEX idx_events_user ON events(user_id, start_date);
CREATE TABLE event_skips (event_id INTEGER NOT NULL REFERENCES events(id) ON DELETE CASCADE, day TEXT NOT NULL, PRIMARY KEY (event_id, day));
CREATE TABLE notifications (
  id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind TEXT NOT NULL, source_type TEXT NOT NULL, source_id INTEGER NOT NULL, title TEXT NOT NULL, body TEXT,
  due_at TEXT NOT NULL, read INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(user_id, kind, source_type, source_id, due_at));
CREATE INDEX idx_notif_user ON notifications(user_id, read, due_at);

-- ===== Exam Centre =====
CREATE TABLE banks (
  id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  subject_id INTEGER NOT NULL REFERENCES subjects(id) ON DELETE CASCADE, name TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')));
CREATE TABLE bank_questions (
  id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  bank_id INTEGER NOT NULL REFERENCES banks(id) ON DELETE CASCADE,
  subject_id INTEGER NOT NULL REFERENCES subjects(id) ON DELETE CASCADE, topic TEXT,
  type TEXT NOT NULL, stem TEXT NOT NULL, options TEXT NOT NULL DEFAULT '[]', answer TEXT, marks REAL NOT NULL DEFAULT 1,
  explanation TEXT, difficulty TEXT NOT NULL DEFAULT 'medium', version INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now')), updated_at TEXT NOT NULL DEFAULT (datetime('now')));
CREATE INDEX idx_bq_user ON bank_questions(user_id, subject_id, topic);
CREATE TABLE exams (
  id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  subject_id INTEGER NOT NULL REFERENCES subjects(id) ON DELETE CASCADE, name TEXT NOT NULL,
  duration_min INTEGER, question_ids TEXT NOT NULL DEFAULT '[]', created_at TEXT NOT NULL DEFAULT (datetime('now')));
CREATE TABLE attempts (
  id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  subject_id INTEGER NOT NULL REFERENCES subjects(id) ON DELETE CASCADE, exam_id INTEGER REFERENCES exams(id) ON DELETE SET NULL,
  name TEXT NOT NULL, mode TEXT NOT NULL DEFAULT 'timed', snapshot TEXT NOT NULL, answers TEXT NOT NULL DEFAULT '{}',
  scores TEXT NOT NULL DEFAULT '{}', state TEXT NOT NULL DEFAULT 'in_progress', duration_min INTEGER,
  started_at TEXT NOT NULL DEFAULT (datetime('now')), deadline_at TEXT, submitted_at TEXT, timed_out INTEGER NOT NULL DEFAULT 0,
  total REAL, max REAL, final_at TEXT);
CREATE INDEX idx_attempts_user ON attempts(user_id, subject_id, state);

-- ===== Resource Library =====
CREATE TABLE folders (
  id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  parent_id INTEGER REFERENCES folders(id) ON DELETE CASCADE, name TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT (datetime('now')));
ALTER TABLE documents ADD COLUMN folder_id INTEGER REFERENCES folders(id) ON DELETE SET NULL;
ALTER TABLE documents ADD COLUMN tags TEXT NOT NULL DEFAULT '[]';
ALTER TABLE documents ADD COLUMN title TEXT;
ALTER TABLE documents ADD COLUMN topic_id INTEGER REFERENCES topics(id) ON DELETE SET NULL;

-- ===== Focus Room =====
CREATE TABLE routines (
  id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL, focus_min INTEGER NOT NULL, break_min INTEGER NOT NULL DEFAULT 5, rounds INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now')));
CREATE TABLE focus_sessions (
  id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  subject_id INTEGER REFERENCES subjects(id) ON DELETE SET NULL, topic TEXT, label TEXT, routine_id INTEGER,
  planned_sec INTEGER NOT NULL, credited_sec INTEGER NOT NULL DEFAULT 0, paused_ms INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'running', started_ms INTEGER NOT NULL, paused_at_ms INTEGER, ended_ms INTEGER,
  day TEXT NOT NULL, client_id TEXT, created_at TEXT NOT NULL DEFAULT (datetime('now')), UNIQUE(user_id, client_id));
CREATE INDEX idx_focus_user ON focus_sessions(user_id, day);
`,
`
-- ===== W8: Study Journal (manual reflections, difficulties, achievements by date and subject) =====
CREATE TABLE journal_entries (
  id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  subject_id INTEGER REFERENCES subjects(id) ON DELETE SET NULL,
  day TEXT NOT NULL, kind TEXT NOT NULL CHECK (kind IN ('reflection','difficulty','achievement')),
  body TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT (datetime('now')), updated_at TEXT NOT NULL DEFAULT (datetime('now')));
CREATE INDEX idx_journal_user ON journal_entries(user_id, day);
`,
`
-- ===== W8: themed personal events (GAM-20): optional, deterministic, cosmetic reward only =====
CREATE TABLE themed_events (
  id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  template TEXT NOT NULL, start_day TEXT NOT NULL, state TEXT NOT NULL DEFAULT 'active' CHECK (state IN ('active','done','expired','left')),
  end_day TEXT, joined_at TEXT NOT NULL DEFAULT (datetime('now')), closed_at TEXT, reward_granted INTEGER NOT NULL DEFAULT 0,
  ledger_after INTEGER NOT NULL DEFAULT 0, joined_ms INTEGER NOT NULL DEFAULT 0);   -- watermarks: only activity after joining counts
CREATE INDEX idx_themed_user ON themed_events(user_id, state);
`,
`
-- themed events: freeze progress when an event closes (left / done / expired), so history does not keep counting
ALTER TABLE themed_events ADD COLUMN ledger_until INTEGER;
ALTER TABLE themed_events ADD COLUMN closed_ms INTEGER;
`,
`
-- the old AI features were removed (owner decision, 20 Dec 2026): documents that were waiting for AI are stored, viewable, not searchable
UPDATE documents SET status='ready', status_detail='No selectable text was found. It is stored and can be opened, but its text is not searchable.' WHERE status='needs_ai';
`,
`
-- launch policy (OD-05): which privacy notice version the learner accepted at sign-up, and when
ALTER TABLE users ADD COLUMN consent_version TEXT;
ALTER TABLE users ADD COLUMN consent_at TEXT;
`,
`
-- Play > Quiz: server-held quiz sessions (answers never sent before they are answered)
CREATE TABLE quiz_sessions (
  id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  subject_id INTEGER REFERENCES subjects(id) ON DELETE SET NULL, mode TEXT NOT NULL CHECK (mode IN ('quick','speed','boss')),
  questions TEXT NOT NULL, answers TEXT NOT NULL DEFAULT '{}', correct INTEGER NOT NULL DEFAULT 0, answered INTEGER NOT NULL DEFAULT 0,
  combo INTEGER NOT NULL DEFAULT 0, best_combo INTEGER NOT NULL DEFAULT 0, score INTEGER NOT NULL DEFAULT 0, hearts INTEGER, boss_hp INTEGER,
  state TEXT NOT NULL DEFAULT 'active' CHECK (state IN ('active','done')), started_at TEXT NOT NULL DEFAULT (datetime('now')), finished_at TEXT);
CREATE INDEX idx_quiz_user ON quiz_sessions(user_id, state);
`,
`
-- calendar subscription feed: one revocable secret link per learner; only a SHA-256 of the token is stored
CREATE TABLE calendar_feeds (
  user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE, created_at TEXT NOT NULL DEFAULT (datetime('now')), last_used_at TEXT);
`,
`
-- Today's session: the plan built for a learner's local day (rebuildable); progress is always derived from real activity
CREATE TABLE session_plans (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, day TEXT NOT NULL, steps TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')), PRIMARY KEY (user_id, day));
`,
`
-- Mistake quiz mode: rebuild quiz_sessions without the CHECK on mode (modes are validated in server/quiz.js); rows kept
CREATE TABLE quiz_sessions_v2 (
  id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  subject_id INTEGER REFERENCES subjects(id) ON DELETE SET NULL, mode TEXT NOT NULL,
  questions TEXT NOT NULL, answers TEXT NOT NULL DEFAULT '{}', correct INTEGER NOT NULL DEFAULT 0, answered INTEGER NOT NULL DEFAULT 0,
  combo INTEGER NOT NULL DEFAULT 0, best_combo INTEGER NOT NULL DEFAULT 0, score INTEGER NOT NULL DEFAULT 0, hearts INTEGER, boss_hp INTEGER,
  state TEXT NOT NULL DEFAULT 'active' CHECK (state IN ('active','done')), started_at TEXT NOT NULL DEFAULT (datetime('now')), finished_at TEXT);
INSERT INTO quiz_sessions_v2 SELECT id, user_id, subject_id, mode, questions, answers, correct, answered, combo, best_combo, score, hearts, boss_hp, state, started_at, finished_at FROM quiz_sessions;
DROP TABLE quiz_sessions;
ALTER TABLE quiz_sessions_v2 RENAME TO quiz_sessions;
CREATE INDEX idx_quiz_user ON quiz_sessions(user_id, state);
`,
`
-- Trash: deleted notes, cards, tasks, mistakes, journal entries and formula/vocab entries are kept for 30 days
CREATE TABLE trash (
  id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  type TEXT NOT NULL, title TEXT NOT NULL, subject TEXT, data TEXT NOT NULL, deleted_at TEXT NOT NULL DEFAULT (datetime('now')));
CREATE INDEX idx_trash_user ON trash(user_id, deleted_at);
`,
`
-- exam study plan: tasks generated by the plan carry a key, so re-planning replaces only its own open tasks
ALTER TABLE tasks ADD COLUMN plan_key TEXT;
-- pictures for notes and flashcards
CREATE TABLE images (
  id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  mime TEXT NOT NULL, size INTEGER NOT NULL, storage_path TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT (datetime('now')));
CREATE INDEX idx_images_user ON images(user_id);
ALTER TABLE flashcards ADD COLUMN image_id INTEGER;
`,
`
CREATE TABLE practice_pairs (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  subject_id INTEGER NOT NULL REFERENCES subjects(id) ON DELETE CASCADE,
  pack TEXT NOT NULL, topic TEXT NOT NULL,
  initial TEXT NOT NULL, started_ms INTEGER NOT NULL, due_ms INTEGER NOT NULL,
  followup TEXT, finished_ms INTEGER,
  PRIMARY KEY(user_id, subject_id, pack, topic));
CREATE INDEX practice_due ON practice_pairs(user_id, followup, due_ms);
`,
`
-- Only the latest approved set is reversible. Deleting a linked record invalidates the set.
CREATE TABLE planner_changes (
  id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  batch TEXT NOT NULL, quantity INTEGER NOT NULL,
  task_id INTEGER REFERENCES tasks(id) ON DELETE CASCADE,
  event_id INTEGER REFERENCES events(id) ON DELETE CASCADE,
  previous_date TEXT, expected TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT (datetime('now')));
CREATE INDEX idx_planner_changes ON planner_changes(user_id);
`,
`
CREATE TABLE workbench_sheets (
 id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 subject_id INTEGER NOT NULL REFERENCES subjects(id) ON DELETE CASCADE,
 title TEXT NOT NULL, content TEXT NOT NULL, revision TEXT NOT NULL,
 updated_at TEXT NOT NULL DEFAULT (datetime('now')));
CREATE INDEX idx_workbench_sheets ON workbench_sheets(user_id,subject_id,updated_at);
CREATE TABLE pdf_regions (
 id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 document_id INTEGER NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
 page INTEGER NOT NULL, x REAL NOT NULL, y REAL NOT NULL, w REAL NOT NULL, h REAL NOT NULL,
 comment TEXT NOT NULL, color TEXT NOT NULL,
 UNIQUE(user_id,document_id,page,x,y,w,h));
CREATE TABLE reading_annotations (
 id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 document_id INTEGER NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
 unit INTEGER NOT NULL, position INTEGER NOT NULL, quote TEXT NOT NULL, comment TEXT NOT NULL, color TEXT NOT NULL,
 UNIQUE(user_id,document_id,unit,position,quote));
CREATE INDEX idx_reading_annotations ON reading_annotations(user_id,document_id);
`,
`
CREATE TABLE study_queue (
 id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 subject_id INTEGER NOT NULL REFERENCES subjects(id) ON DELETE CASCADE,
 document_id INTEGER REFERENCES documents(id) ON DELETE CASCADE,
 sheet_id INTEGER REFERENCES workbench_sheets(id) ON DELETE CASCADE,
 tool TEXT NOT NULL, label TEXT NOT NULL, minutes INTEGER NOT NULL,
 position INTEGER NOT NULL, done INTEGER NOT NULL DEFAULT 0, revision INTEGER NOT NULL DEFAULT 1);
CREATE INDEX idx_study_queue ON study_queue(user_id,position);
`,
`
CREATE TABLE study_routines (
 id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 name TEXT NOT NULL COLLATE NOCASE, created_at TEXT NOT NULL DEFAULT (datetime('now')),
 UNIQUE(user_id,name));
CREATE TABLE routine_steps (
 id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 routine_id INTEGER NOT NULL REFERENCES study_routines(id) ON DELETE CASCADE,
 subject_id INTEGER NOT NULL REFERENCES subjects(id) ON DELETE CASCADE,
 document_id INTEGER REFERENCES documents(id) ON DELETE CASCADE,
 sheet_id INTEGER REFERENCES workbench_sheets(id) ON DELETE CASCADE,
 tool TEXT NOT NULL, label TEXT NOT NULL, minutes INTEGER NOT NULL, position INTEGER NOT NULL);
CREATE INDEX idx_routine_steps ON routine_steps(user_id,routine_id,position);
`,
`
CREATE TABLE assignments (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, subject_id INTEGER NOT NULL REFERENCES subjects(id) ON DELETE CASCADE, title TEXT NOT NULL, due_date TEXT, brief TEXT NOT NULL, rubric TEXT NOT NULL, milestones TEXT NOT NULL, checklist TEXT NOT NULL, submitted_at TEXT, revision INTEGER NOT NULL DEFAULT 1, updated_at TEXT NOT NULL DEFAULT (datetime('now')));
CREATE INDEX idx_assignments ON assignments(user_id,subject_id,due_date);
CREATE TABLE research_sources (id INTEGER PRIMARY KEY AUTOINCREMENT,user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,subject_id INTEGER NOT NULL REFERENCES subjects(id) ON DELETE CASCADE,collection TEXT NOT NULL,title TEXT NOT NULL,details TEXT NOT NULL,revision TEXT NOT NULL,updated_at TEXT NOT NULL DEFAULT (datetime('now')));
CREATE INDEX idx_research_sources ON research_sources(user_id,subject_id,updated_at);
CREATE TABLE writing_drafts (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, subject_id INTEGER NOT NULL REFERENCES subjects(id) ON DELETE CASCADE, assignment_id INTEGER REFERENCES assignments(id) ON DELETE SET NULL, title TEXT NOT NULL, goal INTEGER NOT NULL DEFAULT 0, content TEXT NOT NULL, revision TEXT NOT NULL, updated_at TEXT NOT NULL DEFAULT (datetime('now')), UNIQUE(user_id,assignment_id));
CREATE INDEX idx_writing_drafts ON writing_drafts(user_id,subject_id);
CREATE TABLE writing_versions (id INTEGER PRIMARY KEY AUTOINCREMENT,user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,draft_id INTEGER NOT NULL REFERENCES writing_drafts(id) ON DELETE CASCADE,label TEXT NOT NULL,title TEXT NOT NULL,goal INTEGER NOT NULL,content TEXT NOT NULL,created_at TEXT NOT NULL DEFAULT (datetime('now')));
CREATE INDEX idx_writing_versions ON writing_versions(user_id,draft_id);
CREATE TABLE scheduled_blocks (event_id INTEGER PRIMARY KEY REFERENCES events(id) ON DELETE CASCADE,user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,source TEXT NOT NULL,batch TEXT NOT NULL,expected TEXT NOT NULL,quantity INTEGER NOT NULL);
CREATE INDEX idx_scheduled_blocks ON scheduled_blocks(user_id,batch);
CREATE INDEX idx_recent_assignments ON assignments(user_id,updated_at DESC,id DESC);
CREATE INDEX idx_recent_writing_drafts ON writing_drafts(user_id,updated_at DESC,id DESC);
CREATE INDEX idx_recent_research_sources ON research_sources(user_id,updated_at DESC,id DESC);
CREATE INDEX idx_recent_workbench_sheets ON workbench_sheets(user_id,updated_at DESC,id DESC);
CREATE TABLE saved_searches (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, term TEXT NOT NULL, category TEXT NOT NULL, subject_id INTEGER REFERENCES subjects(id) ON DELETE CASCADE);
CREATE UNIQUE INDEX idx_saved_searches ON saved_searches(user_id,term,category,COALESCE(subject_id,0));
`,
];

function openDatabase(dir, local = false) {
  fs.mkdirSync(dir, { recursive: true });
  const db = new DatabaseSync(path.join(dir, 'lumen.db'));
  try {
    db.exec('PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;');
    if (local) db.exec('PRAGMA journal_mode = WAL;');
    const current = db.prepare('PRAGMA user_version').get().user_version;
    if (current > MIGRATIONS.length) throw new Error('Newer database schema. Update Lumen.');
    for (let v = current; v < MIGRATIONS.length; v++) {
      db.exec('BEGIN');
      db.exec(MIGRATIONS[v]);
      db.exec('PRAGMA user_version = ' + (v + 1));
      db.exec('COMMIT');
    }
    return db;
  } catch (e) { db.close(); throw e; }
}

const db = config.cloud ? {
  prepare: (sql) => requests.getStore().db.prepare(sql),
  exec: (sql) => requests.getStore().db.exec(sql),
} : openDatabase(config.dataDir, true);

const q = {
  // SQLite in early Node 22 builds only exposes all() for multi-row results.
  rows: (sql,...params) => {
    const statement=db.prepare(sql);
    return statement.iterate ? statement.iterate(...params) : statement.all(...params);
  },
  get: (sql, ...p) => db.prepare(sql).get(...p),
  all: (sql, ...p) => db.prepare(sql).all(...p),
  run: (sql, ...p) => db.prepare(sql).run(...p),
  tx(fn) { db.exec('BEGIN'); try { const r = fn(); db.exec('COMMIT'); return r; } catch (e) { db.exec('ROLLBACK'); throw e; } },
};
module.exports = { db, openDatabase, ...q };
