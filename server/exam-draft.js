// Until submission the scores column holds only temporary navigation and edit metadata.
// Submission replaces it with marks. Existing attempts with {} start at revision zero.
function readDraft(row) {
  const draft = JSON.parse(row.scores).draft || {};
  return { revision: 0, flags: [], index: 0, ...draft };
}

function change(row, body, res) {
  const reject = (error, status = 400) => {
    res.status(status).json({ error, ...(status === 409 ? { conflict: true } : {}) });
    return null;
  };
  const current = readDraft(row);
  const { answers = {}, revision, writer, sequence, flags = current.flags, index = current.index } = body;
  if (revision !== undefined) {
    if (!Number.isSafeInteger(revision) || revision < 0 || typeof writer !== 'string' ||
        !/^[a-zA-Z0-9-]{8,64}$/.test(writer) || !Number.isSafeInteger(sequence) || sequence < 1) {
      return reject('Invalid draft revision.');
    }
    // A keepalive sent while the previous request is in flight can arrive in either order.
    const sameTab = writer === current.writer;
    if (revision > current.revision || (sameTab ? sequence <= current.sequence : revision !== current.revision)) {
      return reject('A newer draft has been saved. Review the saved copy before continuing.', 409);
    }
  }
  const snapshot = JSON.parse(row.snapshot);
  const ids = new Set(snapshot.map(q => String(q.id)));
  if (!Number.isInteger(index) || index < 0 || index >= snapshot.length) return reject('Invalid question position.');
  if (!Array.isArray(flags) || flags.length > ids.size || flags.some(id => typeof id !== 'string' || !ids.has(id))) {
    return reject('Unknown flagged question.');
  }
  if (!answers || typeof answers !== 'object' || Array.isArray(answers)) return reject('Send your answers.');
  const merged = JSON.parse(row.answers);
  for (const [key, value] of Object.entries(answers)) {
    if (!ids.has(key)) return reject('Unknown question.');
    if (value !== null && !['string', 'number', 'boolean'].includes(typeof value)) return reject('Invalid answer.');
    const text = String(value ?? '');
    if (text.length > 8000) return reject('Keep each answer within 8,000 characters.');
    merged[key] = text;
  }
  const draft = { revision: current.revision + 1, flags: [...new Set(flags)], index };
  if (revision !== undefined) Object.assign(draft, { writer, sequence });
  return { answers: merged, draft };
}

module.exports = { readDraft, change };
