// SAFETY: tests never touch real data. Anything that loads server modules before boot() lands in this throwaway directory.
process.env.LUMEN_DATA_DIR = require('fs').mkdtempSync(require('path').join(require('os').tmpdir(), 'lumen-early-'));
const http = require('http');
const fs = require('fs');
const os = require('os');
const path = require('path');
const JSZip = require('jszip');

// Mock of the Anthropic Messages API, used ONLY by tests. It inspects the request and returns canned structured output.
function startMockAI() {
  const calls = [], handlers = [], failures = [];
  const server = http.createServer((req, res) => {
    let body = ''; req.on('data', (c) => (body += c));
    req.on('end', () => {
      const j0 = JSON.parse(body);
      const isGroq = req.url.includes('/chat/completions');
      let j = j0;
      if (isGroq) j = { ...j0, system: j0.messages[0].content, messages: j0.messages.slice(1).map((m) => ({ role: m.role, content: Array.isArray(m.content) ? m.content.map((b) => (b.type === 'image_url' ? { type: 'image' } : b)) : m.content })) };
      calls.push({ headers: req.headers, body: j, path: req.url, raw: j0 });
      const f = failures.shift();
      if (f) { res.statusCode = f.status; res.setHeader('content-type', 'application/json'); if (f.retryAfter !== undefined) res.setHeader('retry-after', String(f.retryAfter)); return res.end(JSON.stringify(f.body || { error: { message: 'injected failure' } })); }
      const sys = j.system || '';
      let text;
      const hh = handlers.find((x) => sys.includes(x.match));
      if (hh) text = typeof hh.reply === 'function' ? hh.reply(j) : hh.reply;
      else if (sys.includes('turn it into a structured knowledge base') || sys.includes('structured knowledge base')) {
        text = JSON.stringify({ matches_subject: true, subject_guess: 'Biology', doc_type: 'notes', summary: 'Notes on photosynthesis.',
          topics: [{ name: 'Photosynthesis', subtopics: ['Light reactions'] }],
          concepts: [{ kind: 'definition', term: 'Photosynthesis', body: 'Process converting light energy to chemical energy.', unit: 1, topic: 'Photosynthesis' },
                     { kind: 'formula', term: 'Equation', body: '6CO2 + 6H2O -> C6H12O6 + 6O2', unit: 1, topic: 'Photosynthesis' }], unclear: [] });
      } else if (sys.includes('write a diagnostic assessment')) {
        const L = ['foundational', 'conceptual', 'application', 'problem_solving', 'critical_thinking', 'explain', 'exam_technique'];
        text = JSON.stringify({ questions: L.map((level, i) => i % 2 === 0
          ? { level, topic: 'Cells', type: 'mcq', question: 'MCQ ' + i, options: ['a', 'b', 'c', 'd'], answer_index: 1, marks: 1 }
          : { level, topic: 'Cells', type: 'short', question: 'Explain ' + i, model_answer: 'Model', rubric: [{ point: 'p', marks: 2 }], marks: 2 }).concat([{ level: 'application', type: 'mcq', question: 'Bad', options: ['x'], answer_index: 9 }]) });
      } else if (sys.includes("mark a student's diagnostic")) {
        const u = JSON.parse(j.messages[0].content);
        text = JSON.stringify({ marks: u.written_answers.map((w) => ({ id: w.id, awarded: w.student_answer.length > 15 ? w.marks : 99, feedback: 'ok', uncertain: w.student_answer.length > 15 && w.id === 4 })), strengths: ['Good basics'], gaps: ['Needs work on application'], next_steps: ['Practise'] });
      } else if (sys.includes('transcribe study materials')) {
        text = '=== PAGE 1 ===\nTranscribed handwriting about mitosis.';
      } else {
        text = 'Photosynthesis converts light into chemical energy [S1]. Can you tell me where it happens?';
      }
      res.setHeader('content-type', 'application/json');
      if (isGroq) res.end(JSON.stringify({ choices: [{ message: { role: 'assistant', content: text }, finish_reason: 'stop' }], model: j0.model, usage: { prompt_tokens: 1, completion_tokens: 1 } }));
      else res.end(JSON.stringify({ content: [{ type: 'text', text }], stop_reason: 'end_turn', model: j0.model, usage: {} }));
    });
  });
  return new Promise((r) => server.listen(0, () => r({ server, calls, handlers, failNext: (status, body, retryAfter) => failures.push({ status, body, retryAfter }), on: (match, reply) => handlers.unshift({ match, reply }), url: 'http://127.0.0.1:' + server.address().port })));
}

async function boot({ ai = true, provider = process.env.TEST_PROVIDER || 'anthropic' } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lumen-test-'));
  process.env.LUMEN_DATA_DIR = dir;
  // Never let a real key, model or URL from the machine's .env reach a test: clear all provider settings first.
  process.env.ANTHROPIC_API_KEY = ''; process.env.GROQ_API_KEY = ''; process.env.OPENROUTER_API_KEY = '';
  process.env.ANTHROPIC_MODEL = ''; process.env.GROQ_MODEL = ''; process.env.GROQ_VISION_MODEL = '';
  process.env.OPENROUTER_MODEL = ''; process.env.OPENROUTER_VISION_MODEL = '';
  process.env.ANTHROPIC_BASE_URL = ''; process.env.GROQ_BASE_URL = ''; process.env.OPENROUTER_BASE_URL = '';
  process.env.AI_PROVIDER = provider; process.env.AI_ENABLED = ai ? '1' : '';
  let mock;
  if (ai) {
    mock = await startMockAI();
    if (provider === 'groq') { process.env.GROQ_API_KEY = 'test-groq-key'; process.env.GROQ_BASE_URL = mock.url + '/openai/v1'; }
    else if (provider === 'openrouter') { process.env.OPENROUTER_API_KEY = 'test-openrouter-key'; process.env.OPENROUTER_BASE_URL = mock.url + '/openai/v1'; }
    else { process.env.ANTHROPIC_API_KEY = 'test-key'; process.env.ANTHROPIC_BASE_URL = mock.url; }
  }
  delete require.cache[require.resolve('../server/config')];
  const app = require('../server/app');
  const server = await new Promise((r) => { const s = app.listen(0, () => r(s)); });
  const base = 'http://127.0.0.1:' + server.address().port;
  return { base, mock, dir, close: () => { server.close(); mock?.server.close(); } };
}

// Cookie-jar client
function client(base) {
  let cookie = '';
  async function call(method, url, body, extra = {}) {
    const headers = { 'x-requested-with': 'lumen', ...(cookie ? { cookie } : {}), ...extra };
    if (url === '/api/auth/register' && body && typeof body === 'object' && !('consent' in body)) body = { ...body, consent: true };   // launch policy
    let b = body;
    if (body && !(body instanceof FormData)) { headers['content-type'] = 'application/json'; b = JSON.stringify(body); }
    const r = await fetch(base + url, { method, headers, body: b, redirect: 'manual' });
    const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0];
    const ct = r.headers.get('content-type') || '';
    return { status: r.status, body: ct.includes('json') ? await r.json() : await r.text(), headers: r.headers };
  }
  return { request: (m, u, b) => call(m, u, b), get: (u, headers) => call('GET', u, undefined, headers), post: (u, b) => call('POST', u, b), put: (u, b) => call('PUT', u, b), del: (u) => call('DELETE', u),
    upload: (u, files) => { const fd = new FormData(); for (const [name, data, type] of files) fd.append('files', new Blob([data], { type }), name); return call('POST', u, fd); },
    clearCookie: () => (cookie = '') };
}

async function makeDocx(paragraphs) {
  const z = new JSZip();
  z.file('[Content_Types].xml', '<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>');
  z.file('_rels/.rels', '<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>');
  z.file('word/document.xml', '<?xml version="1.0"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>' + paragraphs.map((p) => '<w:p><w:r><w:t>' + p + '</w:t></w:r></w:p>').join('') + '</w:body></w:document>');
  return z.generateAsync({ type: 'nodebuffer' });
}
async function makePptx(slides) {
  const z = new JSZip();
  slides.forEach((s, i) => z.file('ppt/slides/slide' + (i + 1) + '.xml', '<p:sld xmlns:a="a"><a:p><a:r><a:t>' + s + '</a:t></a:r></a:p></p:sld>'));
  return z.generateAsync({ type: 'nodebuffer' });
}
function makePdf(pages) {
  // Minimal valid PDF with one text line per page.
  const objs = []; const kids = [];
  objs[1] = '<< /Type /Catalog /Pages 2 0 R >>';
  objs[3] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>';
  pages.forEach((t, i) => {
    const pid = 4 + i * 2, cid = 5 + i * 2; kids.push(pid + ' 0 R');
    const stream = 'BT /F1 14 Tf 50 700 Td (' + t.replace(/[()\\]/g, '') + ') Tj ET';
    objs[pid] = '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents ' + cid + ' 0 R /Resources << /Font << /F1 3 0 R >> >> >>';
    objs[cid] = '<< /Length ' + stream.length + ' >>\nstream\n' + stream + '\nendstream';
  });
  objs[2] = '<< /Type /Pages /Kids [' + kids.join(' ') + '] /Count ' + pages.length + ' >>';
  let out = '%PDF-1.4\n'; const offs = [];
  for (let i = 1; i < objs.length; i++) { offs[i] = out.length; out += i + ' 0 obj\n' + objs[i] + '\nendobj\n'; }
  const x = out.length;
  out += 'xref\n0 ' + objs.length + '\n0000000000 65535 f \n' + offs.slice(1).map((o) => String(o).padStart(10, '0') + ' 00000 n \n').join('') + 'trailer\n<< /Size ' + objs.length + ' /Root 1 0 R >>\nstartxref\n' + x + '\n%%EOF';
  return Buffer.from(out, 'latin1');
}
async function waitFor(fn, ms = 8000) { const t = Date.now(); for (;;) { const v = await fn(); if (v) return v; if (Date.now() - t > ms) throw new Error('timeout waiting'); await new Promise((r) => setTimeout(r, 100)); } }
module.exports = { boot, client, makeDocx, makePptx, makePdf, waitFor };
