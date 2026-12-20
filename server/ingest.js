// Document processing pipeline: extract -> chunk -> AI analysis -> knowledge base.
const fs = require('fs');
const { get, all, run, tx } = require('./db');
const ex = require('./extract');
const ai = require('./ai');

const queue = []; let active = 0; const MAX_ACTIVE = 2;
function enqueue(docId) { queue.push(docId); pump(); }
function pump() {
  while (active < MAX_ACTIVE && queue.length) {
    const id = queue.shift(); active++;
    processDocument(id).catch((e) => console.error('ingest crashed', id, e)).finally(() => { active--; pump(); });
  }
}
const setStatus = (id, status, detail = null) => run('UPDATE documents SET status=?, status_detail=? WHERE id=?', status, detail, id);

async function processDocument(id) {
  const doc = get('SELECT * FROM documents WHERE id=?', id);
  if (!doc) return;
  try {
    setStatus(id, 'extracting');
    let buf;
    try { buf = fs.readFileSync(require('./util').storedPath(doc.storage_path)); } catch { return setStatus(id, 'failed', 'Stored file is missing.'); }
    const sn = ex.sniff(buf, doc.filename);
    if (sn.error) return setStatus(id, 'failed', sn.error);

    let r;
    try { r = await ex.extract(buf, sn); }
    catch (e) { return setStatus(id, 'failed', 'Could not read this file: ' + e.message); }

    if (r.needsAI) {
      if (ai.configured() && sn.type === 'pdf' && !ai.supports('pdf')) return setStatus(id, 'needs_ai', 'This looks like a scanned PDF, and the active AI provider cannot read PDFs directly. Upload the pages as images, use a text-based PDF, or switch the provider to Claude, then press Reprocess.');
      if (!ai.configured()) return setStatus(id, 'needs_ai', r.note + ' Add an AI key to the server to read it, then press Reprocess.');
      try { r.units = await ex.transcribeWithVision(buf, sn.type === 'pdf' ? 'pdf' : 'image', sn.mime); r.transcribed = true; }
      catch (e) { return setStatus(id, 'failed', 'AI transcription failed: ' + e.message); }
    }
    const text = r.units.map((u) => u.text).join('').trim();
    if (!text) return setStatus(id, 'failed', 'No readable text was found in this file.');

    const chunks = ex.chunkUnits(r.units);
    tx(() => {
      run('DELETE FROM chunks WHERE document_id=?', id);
      for (const c of chunks) run('INSERT INTO chunks (user_id, subject_id, document_id, unit, idx, text) VALUES (?,?,?,?,?,?)', doc.user_id, doc.subject_id, id, c.unit, c.idx, c.text);
      run('UPDATE documents SET unit_label=?, unit_count=? WHERE id=?', r.unitLabel, r.units.length, id);
    });

    if (!ai.configured()) {
      run('UPDATE documents SET ai_analysed=0 WHERE id=?', id);
      return setStatus(id, 'ready', 'Text extracted and searchable. AI analysis (topics, concepts, formulas) is waiting for an AI key.' + (r.transcribed ? '' : ''));
    }
    setStatus(id, 'analysing');
    try { await analyse(doc, r.units, r.unitLabel); setStatus(id, 'ready', r.transcribed ? 'Read with AI vision - check the text for transcription errors.' : null); }
    catch (e) { setStatus(id, 'ready', 'Text extracted and searchable, but AI analysis failed: ' + e.message + ' You can retry with Reprocess.'); }
  } catch (e) {
    setStatus(id, 'failed', 'Unexpected error: ' + e.message);
  }
}

const GROUP_CHARS = 14000, MAX_GROUPS = 8;
async function analyse(doc, units, unitLabel) {
  const subject = get('SELECT s.name, s.course, p.curriculum, p.level, p.country FROM subjects s LEFT JOIN profiles p ON p.user_id=s.user_id WHERE s.id=?', doc.subject_id) || {};
  const groups = []; let cur = '', n = 0;
  for (const u of units) {
    const piece = '[' + unitLabel.toUpperCase() + ' ' + u.unit + ']\n' + u.text + '\n\n';
    if (cur && cur.length + piece.length > GROUP_CHARS) { groups.push(cur); cur = ''; }
    cur += piece.slice(0, GROUP_CHARS);
  }
  if (cur) groups.push(cur);
  const used = groups.slice(0, MAX_GROUPS);
  const truncated = groups.length > MAX_GROUPS;

  const system = `You analyse a student's study material and turn it into a structured knowledge base.
Student context: subject "${subject.name}"${subject.course ? ' (' + subject.course + ')' : ''}; curriculum: ${subject.curriculum || 'unspecified'}; level: ${subject.level || 'unspecified'}.
RULES: Use ONLY the text provided. Never add facts that are not in it. "unit" values must be taken from the [${unitLabel.toUpperCase()} n] markers. If something is unclear or looks cut off, report it in "unclear" instead of guessing.
JSON schema:
{"matches_subject": boolean, "subject_guess": string, "doc_type": one of ["notes","slides","textbook","worksheet","syllabus","rubric","past_exam","marking_scheme","assignment","report","other"],
"summary": string (2-3 sentences, only if this is the first section; else ""),
"topics": [{"name": string, "subtopics": [string]}],
"concepts": [{"kind": one of ["definition","formula","example","objective","diagram","examinable"], "term": string, "body": string, "unit": integer, "topic": string (must equal one of the topic names)}],
"unclear": [string]}`;

  const merged = { topics: new Map(), concepts: [], unclear: [], doc_type: null, summary: '', matches: true, guess: '' };
  for (let i = 0; i < used.length; i++) {
    const out = await ai.completeJSON({ system, maxTokens: 6000, temperature: 0.1, messages: [{ role: 'user', content: 'Section ' + (i + 1) + ' of ' + used.length + ':\n\n' + used[i] }] });
    if (i === 0) { merged.doc_type = out.doc_type; merged.summary = out.summary || ''; merged.guess = out.subject_guess || ''; }
    if (out.matches_subject === false) merged.matches = false;
    for (const t of out.topics || []) {
      if (!t?.name) continue;
      const k = String(t.name).trim().toLowerCase();
      const e = merged.topics.get(k) || { name: String(t.name).trim().slice(0, 120), subtopics: new Set() };
      (t.subtopics || []).forEach((s) => typeof s === 'string' && e.subtopics.add(s.slice(0, 120)));
      merged.topics.set(k, e);
    }
    for (const c of out.concepts || []) if (c && c.body) merged.concepts.push(c);
    (out.unclear || []).forEach((u) => typeof u === 'string' && merged.unclear.push(u));
  }
  if (truncated) merged.unclear.push('This document is long: only the first ' + MAX_GROUPS + ' sections were analysed for topics and concepts. All text is still searchable.');

  const KINDS = new Set(['definition', 'formula', 'example', 'objective', 'diagram', 'examinable']);
  tx(() => {
    run('DELETE FROM concepts WHERE document_id=?', doc.id);
    const topicIds = new Map();
    for (const [k, t] of merged.topics) {
      run('INSERT INTO topics (user_id, subject_id, name, subtopics) VALUES (?,?,?,?) ON CONFLICT(subject_id, name) DO NOTHING', doc.user_id, doc.subject_id, t.name, JSON.stringify([...t.subtopics]));
      const row = get('SELECT id, subtopics FROM topics WHERE subject_id=? AND name=? COLLATE NOCASE', doc.subject_id, t.name);
      const existing = new Set(JSON.parse(row.subtopics || '[]'));
      t.subtopics.forEach((s) => existing.add(s));
      run('UPDATE topics SET subtopics=? WHERE id=?', JSON.stringify([...existing]), row.id);
      topicIds.set(k, row.id);
    }
    for (const c of merged.concepts.slice(0, 400)) {
      const kind = KINDS.has(c.kind) ? c.kind : 'examinable';
      const unit = Number.isInteger(c.unit) ? c.unit : null;
      run('INSERT INTO concepts (user_id, subject_id, document_id, topic_id, kind, term, body, unit) VALUES (?,?,?,?,?,?,?,?)',
        doc.user_id, doc.subject_id, doc.id, topicIds.get(String(c.topic || '').trim().toLowerCase()) ?? null, kind, String(c.term || '').slice(0, 200), String(c.body).slice(0, 2000), unit);
    }
    run('UPDATE documents SET doc_type=?, summary=?, ai_analysed=1, analysis=? WHERE id=?', merged.doc_type || 'other', merged.summary, JSON.stringify({ unclear: merged.unclear, matches_subject: merged.matches, subject_guess: merged.guess }), doc.id);
  });
}

// On boot, resume anything interrupted.
function resumePending() {
  // A document that was being processed when the server stopped may be what stopped it: never retry it automatically
  // (that would crash-loop). Mark it failed with a clear note; the learner can press Reprocess. Only 'queued' resumes.
  run("UPDATE documents SET status='failed', status_detail='Processing was interrupted. Press Reprocess to try again.' WHERE status IN ('extracting','analysing')");
  for (const d of all("SELECT id FROM documents WHERE status='queued'")) enqueue(d.id);
}
module.exports = { enqueue, resumePending, processDocument };
