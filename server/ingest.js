// Document processing pipeline: extract -> chunk -> searchable text. No AI: files without selectable text
// (images, scans) are stored and viewable but not searchable, and the learner is told so.
const fs = require('fs');
const { get, all, run, tx } = require('./db');
const ex = require('./extract');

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

    const text = (r.units || []).map((u) => u.text).join('').trim();
    if (!text) {
      tx(() => { run('DELETE FROM chunks WHERE document_id=?', id); run('UPDATE documents SET unit_label=?, unit_count=0 WHERE id=?', r.unitLabel, id); });
      return setStatus(id, 'ready', (r.note || 'No selectable text was found in this file.') + ' It is stored and can be opened, but its text is not searchable.');
    }

    const chunks = ex.chunkUnits(r.units);
    tx(() => {
      run('DELETE FROM chunks WHERE document_id=?', id);
      for (const c of chunks) run('INSERT INTO chunks (user_id, subject_id, document_id, unit, idx, text) VALUES (?,?,?,?,?,?)', doc.user_id, doc.subject_id, id, c.unit, c.idx, c.text);
      run('UPDATE documents SET unit_label=?, unit_count=? WHERE id=?', r.unitLabel, r.units.length, id);
    });

    setStatus(id, 'ready', 'Text extracted and searchable.');
  } catch (e) {
    setStatus(id, 'failed', 'Unexpected error: ' + e.message);
  }
}


// On boot, resume anything interrupted.
function resumePending() {
  // A document that was being processed when the server stopped may be what stopped it: never retry it automatically
  // (that would crash-loop). Mark it failed with a clear note; the learner can press Reprocess. Only 'queued' resumes.
  run("UPDATE documents SET status='failed', status_detail='Processing was interrupted. Press Reprocess to try again.' WHERE status IN ('extracting','analysing')");
  for (const d of all("SELECT id FROM documents WHERE status='queued'")) enqueue(d.id);
}
module.exports = { enqueue, resumePending, processDocument };
