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
