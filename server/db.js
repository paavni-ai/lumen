const { DatabaseSync } = require('node:sqlite');
const fs = require('fs');
const path = require('path');
const config = require('./config');

fs.mkdirSync(config.dataDir, { recursive: true });
const db = new DatabaseSync(path.join(config.dataDir, 'lumen.db'));
db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;');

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
];

const current = db.prepare('PRAGMA user_version').get().user_version;
for (let v = current; v < MIGRATIONS.length; v++) {
  db.exec('BEGIN');
  try { db.exec(MIGRATIONS[v]); db.exec('PRAGMA user_version = ' + (v + 1)); db.exec('COMMIT'); }
  catch (e) { db.exec('ROLLBACK'); throw e; }
}

const q = {
  get: (sql, ...p) => db.prepare(sql).get(...p),
  all: (sql, ...p) => db.prepare(sql).all(...p),
  run: (sql, ...p) => db.prepare(sql).run(...p),
  tx(fn) { db.exec('BEGIN'); try { const r = fn(); db.exec('COMMIT'); return r; } catch (e) { db.exec('ROLLBACK'); throw e; } },
};
module.exports = { db, ...q };
