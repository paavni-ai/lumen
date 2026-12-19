// Student check-in: self-reported study wellbeing and habits. NOT a clinical screen; used only to adapt tone and pacing.
const LIKERT = [
  { id: 'anxiety', domain: 'exam', text: 'I feel nervous or panicky before tests and exams.' },
  { id: 'blank', domain: 'exam', text: 'My mind sometimes goes blank in exams even when I have studied.' },
  { id: 'overwhelm', domain: 'load', text: 'I often feel overwhelmed by how much I have to study.' },
  { id: 'pressure', domain: 'load', text: 'I feel a lot of pressure from other people to get top marks.' },
  { id: 'sleep', domain: 'load', reverse: true, text: 'I usually get enough sleep on study days.' },
  { id: 'motivated', domain: 'drive', reverse: true, text: 'I feel motivated to do well in my studies.' },
  { id: 'procrastinate', domain: 'drive', text: 'I put off studying until the last minute.' },
  { id: 'focus', domain: 'drive', reverse: true, text: 'I can stay focused for 30 minutes or more when I study.' },
  { id: 'mistakes', domain: 'mindset', reverse: true, text: 'When I get something wrong, I treat it as a chance to learn.' },
  { id: 'compare', domain: 'mindset', text: 'Comparing myself with other students makes me feel worse about myself.' },
  { id: 'growth', domain: 'mindset', reverse: true, text: 'I believe I can improve in my hardest subject if I put in effort.' },
];
const CHOICES = [
  { id: 'when_stuck', text: 'When I am stuck on a problem, I usually...', options: ['Give up or skip it', 'Ask someone for help', 'Keep trying on my own', 'Look up the answer'] },
  { id: 'support_style', text: 'The kind of support that helps me most is...', options: ['Gentle encouragement', 'Straight, honest feedback', 'Clear structure and checklists', 'Challenges and a bit of competition'] },
  { id: 'best_time', text: 'I study best in the...', options: ['Morning', 'Afternoon', 'Evening', 'Late at night'] },
];
const METHODS = ['Re-reading notes', 'Flashcards', 'Past papers', 'Summarising', 'Videos', 'Group study', 'Practice problems', 'Teaching it to someone'];
const TEXTS = [
  { id: 'easier', text: 'What would make studying feel easier for you?' },
  { id: 'tell_us', text: 'Is there anything else you would like your tutor to know about you?' },
];
const DEFS = { likert: LIKERT.map(({ id, domain, text }) => ({ id, domain, text })), choices: CHOICES, methods: METHODS, texts: TEXTS };

function validate(b) {
  const out = { likert: {}, choices: {}, methods: [], text: {} };
  for (const q of LIKERT) {
    const v = b.likert && b.likert[q.id];
    if (v === undefined || v === null || v === '') continue;
    const n = Number(v); if (!Number.isInteger(n) || n < 1 || n > 5) return { error: 'Answers must be between 1 and 5.' };
    out.likert[q.id] = n;
  }
  for (const c of CHOICES) {
    const v = b.choices && b.choices[c.id]; if (!v) continue;
    if (!c.options.includes(v)) return { error: 'Invalid choice for "' + c.text + '".' };
    out.choices[c.id] = v;
  }
  if (Array.isArray(b.methods)) out.methods = b.methods.filter((m) => METHODS.includes(m));
  for (const t of TEXTS) { const v = b.text && b.text[t.id]; if (typeof v === 'string' && v.trim()) out.text[t.id] = v.trim().slice(0, 1000); }
  if (!Object.keys(out.likert).length && !Object.keys(out.choices).length && !out.methods.length && !Object.keys(out.text).length) return { error: 'Answer at least one question, or skip the check-in for now.' };
  return { value: out };
}
const mean = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);
// Higher score = more difficulty/strain in every domain (reverse-scored items flipped).
function summarise(c) {
  if (!c) return null;
  const dom = {};
  for (const q of LIKERT) { const v = c.likert[q.id]; if (v) (dom[q.domain] = dom[q.domain] || []).push(q.reverse ? 6 - v : v); }
  const s = {}; for (const [k, v] of Object.entries(dom)) s[k] = +mean(v).toFixed(2);
  const needsSupport = (s.exam >= 4) || (s.load >= 4);
  return { scores: s, needs_support: !!needsSupport };
}
// Plain-language notes for the tutor prompt. Never numbers, never diagnoses.
function tutorNotes(c) {
  if (!c) return '';
  const s = summarise(c).scores, n = [], v = c.likert;
  if (s.exam >= 3.5) n.push('Gets anxious around tests/exams: keep exam practice low-pressure, normalise nerves, build confidence step by step.');
  if (v.blank >= 4) n.push('Reports minds going blank in exams: teach recall and calming strategies alongside content.');
  if (s.load >= 3.5) n.push('Often feels overwhelmed or under pressure: break work into small steps, avoid piling on tasks, acknowledge effort.');
  if (v.procrastinate >= 4) n.push('Tends to leave studying late: suggest small, easy starts.');
  if (s.drive >= 3.5) n.push('Motivation/focus is low right now: keep sessions short and rewarding.');
  if (v.compare >= 4) n.push('Compares self to others and feels worse: focus on their own progress, not rankings.');
  if (v.mistakes >= 4 || v.growth >= 4) n.push('Tends to see mistakes as failure / doubts they can improve: frame errors as information and point out real progress.');
  if (c.choices.when_stuck) n.push('When stuck they usually: ' + c.choices.when_stuck.toLowerCase() + '.');
  if (c.choices.support_style) n.push('Prefers support style: ' + c.choices.support_style.toLowerCase() + '.');
  if (c.methods.length) n.push('Current study methods: ' + c.methods.join(', ').toLowerCase() + '.');
  if (c.text.easier) n.push('In their words, what would make studying easier: "' + c.text.easier + '"');
  if (c.text.tell_us) n.push('They also told us: "' + c.text.tell_us + '"');
  return n.join('\n');
}
module.exports = { DEFS, validate, summarise, tutorNotes };
