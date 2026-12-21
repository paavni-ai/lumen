// Formula rendering. Maths written as $...$ (inline) or $$...$$ (on its own line) is drawn with KaTeX, which is
// bundled with Lumen (public/vendor/katex, MIT licence): nothing is loaded from the internet. KaTeX is only fetched
// when a page actually contains maths. Until it has loaded - or if a formula has a mistake - the text is shown as
// written, so nothing is ever hidden.
let katexPromise = null;
function loadKatex() {
  if (!katexPromise) {
    if (!document.querySelector('link[data-katex]')) { const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = '/vendor/katex/katex.min.css'; l.dataset.katex = '1'; document.head.append(l); }
    katexPromise = import('/vendor/katex/katex.mjs').then((m) => m.default || m).catch((e) => { katexPromise = null; throw e; });
  }
  return katexPromise;
}
// Split text into plain and maths parts. Rules that keep prices safe ("$5 and $10" is not maths):
// an opening $ must be followed by a non-space; a closing $ must follow a non-space and not be followed by a digit;
// \$ is always a literal dollar sign.
export function splitMath(text) {
  const s = String(text ?? ''), out = []; let buf = '', i = 0;
  const push = (t, v) => { if (t === 'text') buf += v; else { if (buf) { out.push({ t: 'text', s: buf }); buf = ''; } out.push({ t, s: v }); } };
  while (i < s.length) {
    const c = s[i];
    if (c === '\\' && s[i + 1] === '$') { push('text', '$'); i += 2; continue; }
    if (c === '$' && s[i + 1] === '$') {
      const end = s.indexOf('$$', i + 2);
      if (end > i + 2 && s.slice(i + 2, end).trim()) { push('block', s.slice(i + 2, end).trim()); i = end + 2; continue; }
    }
    if (c === '$' && s[i + 1] && !/\s/.test(s[i + 1]) && s[i + 1] !== '$') {
      let j = i + 1, end = -1;
      while (j < s.length) { if (s[j] === '\\') { j += 2; continue; } if (s[j] === '\n' && s[j + 1] === '\n') break; if (s[j] === '$') { if (!/\s/.test(s[j - 1]) && !/\d/.test(s[j + 1] || '')) end = j; break; } j++; }
      if (end > 0) { push('inline', s.slice(i + 1, end)); i = end + 1; continue; }
    }
    push('text', c); i++;
  }
  if (buf) out.push({ t: 'text', s: buf });
  return out;
}
export const hasMath = (text) => splitMath(text).some((p) => p.t !== 'text');
const OPTS = { throwOnError: false, trust: false, strict: 'ignore', maxSize: 12, maxExpand: 300, output: 'htmlAndMathml' };
function fill(span, tex, block) {
  loadKatex().then((katex) => {
    try { katex.render(tex, span, { ...OPTS, displayMode: block }); span.classList.add('math-done'); span.setAttribute('data-tex', tex); }
    catch { span.classList.add('math-error'); span.title = 'This formula could not be drawn. It is shown as written.'; }
  }, () => { span.classList.add('math-error'); });
}
// Put `text` into `el`: plain parts as text nodes, maths parts as spans that KaTeX fills in.
export function renderMathInto(el, text) {
  const s = String(text ?? '');
  if (!s.includes('$')) { el.textContent = s; return; }
  const parts = splitMath(s);
  if (!parts.some((p) => p.t !== 'text')) { el.textContent = parts.map((p) => p.s).join(''); return; }
  el.textContent = '';
  for (const p of parts) {
    if (p.t === 'text') { el.append(document.createTextNode(p.s)); continue; }
    const span = document.createElement('span'); span.className = 'math' + (p.t === 'block' ? ' math-block' : '');
    span.textContent = (p.t === 'block' ? '$$' : '$') + p.s + (p.t === 'block' ? '$$' : '$');   // shown as written until drawn
    el.append(span); fill(span, p.s, p.t === 'block');
  }
}
// For already-built DOM (a note): draw maths inside its text, leaving code blocks alone.
export function renderMathInDom(root) {
  const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, { acceptNode: (n) => (n.nodeValue.includes('$') && !n.parentElement.closest('code, pre, .math') ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT) });
  const nodes = []; while (w.nextNode()) nodes.push(w.currentNode);
  for (const n of nodes) { if (!hasMath(n.nodeValue)) continue; const span = document.createElement('span'); renderMathInto(span, n.nodeValue); n.replaceWith(span); }
  return root;
}
