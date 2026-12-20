// Turns an uploaded file into "units" (pages / slides / sections) of text.
const path = require('path');
const JSZip = require('jszip');
const ai = require('./ai');

const IMAGE_MIME = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif' };
const ALLOWED = ['pdf', 'docx', 'pptx', 'txt', 'md', 'csv', ...Object.keys(IMAGE_MIME)];

// Decide the real type from content, not just the extension.
function sniff(buf, filename) {
  const ext = path.extname(filename).slice(1).toLowerCase();
  if (!ALLOWED.includes(ext)) return { error: 'Unsupported file type ".' + ext + '". Supported: ' + ALLOWED.join(', ') + '.' };
  const head = buf.subarray(0, 12);
  const is = (...bytes) => bytes.every((b, i) => head[i] === b);
  if (ext === 'pdf') return is(0x25, 0x50, 0x44, 0x46) ? { type: 'pdf' } : { error: 'This does not look like a valid PDF.' };
  if (ext === 'docx' || ext === 'pptx') return is(0x50, 0x4b) ? { type: ext } : { error: 'This does not look like a valid .' + ext + ' file.' };
  if (ext === 'png') return is(0x89, 0x50, 0x4e, 0x47) ? { type: 'image', mime: 'image/png' } : { error: 'Not a valid PNG.' };
  if (ext === 'jpg' || ext === 'jpeg') return is(0xff, 0xd8, 0xff) ? { type: 'image', mime: 'image/jpeg' } : { error: 'Not a valid JPEG.' };
  if (ext === 'gif') return is(0x47, 0x49, 0x46) ? { type: 'image', mime: 'image/gif' } : { error: 'Not a valid GIF.' };
  if (ext === 'webp') return head.toString('latin1', 0, 4) === 'RIFF' && head.toString('latin1', 8, 12) === 'WEBP' ? { type: 'image', mime: 'image/webp' } : { error: 'Not a valid WebP.' };
  if (buf.subarray(0, 4096).includes(0)) return { error: 'This file looks binary, not text.' };
  return { type: 'text' };
}

async function extractPdf(buf) {
  const pdfParse = require('pdf-parse/lib/pdf-parse.js');
  const pages = [];
  await pdfParse(buf, {
    pagerender: async (pageData) => {
      const tc = await pageData.getTextContent({ normalizeWhitespace: false, disableCombineTextItems: false });
      let lastY, text = '';
      for (const it of tc.items) {
        if (lastY === undefined || lastY === it.transform[5]) text += it.str; else text += '\n' + it.str;
        lastY = it.transform[5];
      }
      pages.push(text);
      return text;
    },
  });
  return pages.map((t, i) => ({ unit: i + 1, text: t.trim() }));
}

// Zip-bomb guard for .docx/.pptx (both are zip files). Headers can lie about sizes, so every entry is actually
// inflated with a hard output cap; the real total is bounded too. Throws a user-facing error when exceeded.
const LIMITS = { entries: 2000, perEntry: 30 * 1024 * 1024, total: 120 * 1024 * 1024 };
async function zipGuard(buf) {
  const zlib = require('zlib');
  let z; try { z = await JSZip.loadAsync(buf); } catch { throw Object.assign(new Error('This file is damaged or is not a real Office document.'), { userFacing: true }); }
  const files = Object.values(z.files).filter((f) => !f.dir);
  if (files.length > LIMITS.entries) throw Object.assign(new Error('This file has too many internal parts to be a normal document.'), { userFacing: true });
  let total = 0;
  for (const f of files) {
    const d = f._data, raw = d && d.compressedContent;
    if (!raw) continue;
    let size;
    if (d.compression && d.compression.magic === '\x00\x00') size = raw.length;                     // stored, not compressed
    else { try { size = zlib.inflateRawSync(Buffer.from(raw), { maxOutputLength: LIMITS.perEntry }).length; } catch { throw Object.assign(new Error('This file expands to more than ' + (LIMITS.perEntry >> 20) + ' MB when opened, which is too large to read safely.'), { userFacing: true }); } }
    total += size;
    if (total > LIMITS.total) throw Object.assign(new Error('This file expands to more than ' + (LIMITS.total >> 20) + ' MB when opened, which is too large to read safely.'), { userFacing: true });
  }
}
async function extractDocx(buf) {
  await zipGuard(buf);
  const mammoth = require('mammoth');
  const { value } = await mammoth.extractRawText({ buffer: buf });
  // DOCX has no fixed pages; split into ~3000-char sections so citations are still useful.
  const paras = value.split(/\n+/).map((s) => s.trim()).filter(Boolean);
  const units = []; let cur = '';
  for (const p of paras) { if (cur && cur.length + p.length > 3000) { units.push(cur); cur = ''; } cur += (cur ? '\n' : '') + p; }
  if (cur) units.push(cur);
  return units.map((t, i) => ({ unit: i + 1, text: t }));
}

async function extractPptx(buf) {
  await zipGuard(buf);
  const zip = await JSZip.loadAsync(buf);
  const num = (n) => Number(n.match(/(\d+)\.xml$/)[1]);
  const names = Object.keys(zip.files).filter((n) => /^ppt\/slides\/slide\d+\.xml$/.test(n)).sort((a, b) => num(a) - num(b));
  const dec = (s) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
  const units = [];
  for (const n of names) {
    const xml = await zip.files[n].async('string');
    const paras = [...xml.matchAll(/<a:p[ >][\s\S]*?<\/a:p>/g)].map((m) => [...m[0].matchAll(/<a:t[^>]*>([\s\S]*?)<\/a:t>/g)].map((t) => dec(t[1])).join('')).filter((s) => s.trim());
    let text = paras.join('\n');
    const notes = zip.files['ppt/notesSlides/notesSlide' + num(n) + '.xml'];
    if (notes) {
      const nx = await notes.async('string');
      const nt = [...nx.matchAll(/<a:t[^>]*>([\s\S]*?)<\/a:t>/g)].map((t) => dec(t[1])).join(' ').trim();
      if (nt) text += '\n[Speaker notes] ' + nt;
    }
    units.push({ unit: num(n), text: text.trim() });
  }
  return units;
}

function extractText(buf) {
  const t = buf.toString('utf8').replace(/\r\n/g, '\n');
  const units = []; let cur = '';
  for (const p of t.split(/\n{2,}/)) { if (cur && cur.length + p.length > 3000) { units.push(cur.trim()); cur = ''; } cur += p + '\n\n'; }
  if (cur.trim()) units.push(cur.trim());
  return units.map((x, i) => ({ unit: i + 1, text: x }));
}

// Scanned PDFs / images / handwriting: transcribe with Claude vision. Requires AI.
async function transcribeWithVision(buf, kind, mime) {
  const block = kind === 'pdf'
    ? { type: 'document', source: { type: 'base64', media_type: 'application/pdf', data: buf.toString('base64') } }
    : { type: 'image', source: { type: 'base64', media_type: mime, data: buf.toString('base64') } };
  const r = await ai.complete({
    maxTokens: 16000, temperature: 0,
    system: 'You transcribe study materials faithfully. Output only the transcription. Never add commentary or invent content. If text is illegible write [illegible]. Describe diagrams/figures briefly in [Figure: ...] and write formulas in plain text. ' +
      (kind === 'pdf' ? 'Start each page with a line "=== PAGE n ===" (n = page number).' : 'Output a single section.'),
    messages: [{ role: 'user', content: [block, { type: 'text', text: 'Transcribe this document.' }] }],
  });
  if (kind !== 'pdf') return [{ unit: 1, text: r.text.trim() }];
  const parts = r.text.split(/^=== PAGE (\d+) ===\s*$/m);
  const units = [];
  for (let i = 1; i < parts.length; i += 2) units.push({ unit: Number(parts[i]), text: (parts[i + 1] || '').trim() });
  return units.length ? units : [{ unit: 1, text: r.text.trim() }];
}

// Returns { units, unitLabel, needsAI, note }
async function extract(buf, sniffed) {
  switch (sniffed.type) {
    case 'pdf': {
      const units = await extractPdf(buf);
      const chars = units.reduce((n, u) => n + u.text.replace(/\s/g, '').length, 0);
      if (!units.length || chars / Math.max(1, units.length) < 15) return { units: [], unitLabel: 'page', needsAI: 'vision', note: 'No selectable text found - this looks like a scanned PDF.' };
      return { units, unitLabel: 'page' };
    }
    case 'docx': return { units: await extractDocx(buf), unitLabel: 'section' };
    case 'pptx': return { units: await extractPptx(buf), unitLabel: 'slide' };
    case 'text': return { units: extractText(buf), unitLabel: 'section' };
    case 'image': return { units: [], unitLabel: 'image', needsAI: 'vision', note: 'Images need AI vision to read the text.' };
  }
  throw new Error('Unsupported type');
}

function chunkUnits(units, max = 1200) {
  const out = []; let idx = 0;
  for (const u of units) {
    const paras = u.text.split(/\n+/).map((s) => s.trim()).filter(Boolean);
    let cur = '';
    const flush = () => { if (cur.trim()) out.push({ unit: u.unit, idx: idx++, text: cur.trim() }); cur = ''; };
    for (let p of paras) {
      while (p.length > max) { flush(); out.push({ unit: u.unit, idx: idx++, text: p.slice(0, max) }); p = p.slice(max); }
      if (cur && cur.length + p.length > max) flush();
      cur += (cur ? '\n' : '') + p;
    }
    flush();
  }
  return out;
}
module.exports = { zipGuard, sniff, extract, transcribeWithVision, chunkUnits, ALLOWED };
