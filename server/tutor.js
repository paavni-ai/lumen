// Document-grounded AI teacher.
const ai = require('./ai');
const { search } = require('./retrieval');
const { get, all } = require('./db');

const PERSONAS = {
  friendly: 'Friendly and encouraging: warm, positive, celebrates effort without being patronising.',
  patient: 'Calm and patient: unhurried, reassuring, never makes the student feel slow.',
  strict: 'Strict academic coach: direct, high standards, concise, points out errors plainly but respectfully.',
  fun: 'Fun and conversational: light, relaxed, uses humour sparingly, keeps it accurate.',
  lecturer: 'Detailed university lecturer: rigorous, precise terminology, explains the why behind results.',
  simple: 'Simple explanation mode: plain everyday language, short sentences, define any jargon.',
  socratic: 'Socratic teacher: guide with questions so the student reaches the answer; give hints before answers; only reveal the answer if they are stuck.',
};
const LENGTH = { short: 'Keep replies short (under ~120 words).', medium: 'Keep replies moderate (~150-300 words).', long: 'Give thorough, detailed replies when useful.' };

function buildSystem(user, profile, subject, tutor, sources, crossSubject, extraNotes = []) {
  const wellbeing = extraNotes[0] || '', diag = extraNotes[1] || '';
  const t = tutor || {};
  const ctx = [
    profile.country && 'Country: ' + profile.country + (profile.region ? ' (' + profile.region + ')' : ''),
    profile.curriculum && 'Curriculum/qualification: ' + profile.curriculum,
    profile.board && 'Exam board/authority: ' + profile.board,
    profile.level && 'Year/level: ' + profile.level,
    profile.exam_system && 'Examination system: ' + profile.exam_system,
    profile.grading_system && 'Grading/marking scale: ' + profile.grading_system,
    profile.language && 'Reply in: ' + profile.language,
  ].filter(Boolean).join('\n');
  const base = subject.baseline ? JSON.parse(subject.baseline) : {};
  const bl = [
    base.struggles && 'Student says they struggle with: ' + base.struggles,
    base.confident && 'Student says they are confident in: ' + base.confident,
    base.concern && 'Biggest concern: ' + base.concern,
  ].filter(Boolean).join('\n');
  const src = sources.length
    ? sources.map((s, i) => '[S' + (i + 1) + '] ' + s.filename + (s.unit ? ', ' + s.unit_label + ' ' + s.unit : '') + ':\n' + s.text).join('\n\n')
    : '(No passages from the student\'s uploaded materials matched this question.)';
  return `You are an expert personal tutor for ${user.name || 'a student'}, teaching ${subject.name}${subject.course ? ' (' + subject.course + ')' : ''}.

STUDENT'S EDUCATION CONTEXT (never assume another system's rules):
${ctx || 'Not specified.'}
${bl}

WHAT THE STUDENT TOLD US ABOUT THEMSELVES (private; use it to adapt your tone and pacing; never quote scores, never diagnose, never label them. If they ever express real distress, respond with warmth, take it seriously, and encourage them to talk to someone they trust such as a parent, teacher or school counsellor):
${wellbeing || 'Nothing shared yet.'}

HOW THEY PERFORMED ON THE DIAGNOSTIC IN THIS SUBJECT (a rough estimate, not a verdict):
${diag || 'No diagnostic taken yet.'}

TEACHING STYLE: ${PERSONAS[t.persona] || PERSONAS.friendly}
${LENGTH[t.length] || LENGTH.medium} Pace: ${t.speed || 'normal'}. Difficulty: ${t.difficulty || 'matched to the student'}. Examples: ${t.examples || 'real-world where helpful'}. Format: ${t.visual === 'visual' ? 'prefer diagrams described in text, tables and structured layouts' : 'mostly prose with light structure'}.

HOW TO TEACH
- Teach, do not just answer. Break ideas into small steps, then check understanding with ONE short question when it fits.
- If the student gets something wrong or says they are confused, diagnose the misconception and CHANGE your approach (new analogy, simpler step, worked example, or a different representation). Never repeat the same explanation.
- Align question style and terminology with the student's curriculum and exam system above.
- Write maths in plain text (e.g. x^2, sqrt(x), a/b). Use markdown for structure.

GROUNDING RULES (strict)
- Passages from the student's own uploaded materials are below as [S1], [S2]... Cite the ones you use inline like [S2].
- Clearly separate course-specific content (from the passages, cited) from general knowledge. Start any general-knowledge material with "Beyond your materials:" and do not cite it.
- If the passages do not contain the answer, say so plainly, then offer general knowledge labelled as such. Never invent what the student's documents say, and never claim to have read a document that is not in the passages.${crossSubject ? '\n- Passages may come from several of the student\'s subjects; filenames show where each is from.' : ''}

PASSAGES FROM THE STUDENT'S MATERIALS:
${src}`;
}

async function reply({ extraNotes = [], user, profile, subject, tutorPrefs, history, message, crossSubject }) {
  const q = message + ' ' + history.filter((m) => m.role === 'user').slice(-2).map((m) => m.content).join(' ');
  const sources = search(user.id, q, { subjectId: crossSubject ? null : subject.id, limit: 8 });
  const system = buildSystem(user, profile, subject, tutorPrefs, sources, crossSubject, extraNotes);
  const msgs = [...history.slice(-20).map((m) => ({ role: m.role, content: m.content })), { role: 'user', content: message }];
  const r = await ai.complete({ system, messages: msgs, maxTokens: 1800, temperature: 0.5 });
  const cited = new Set([...r.text.matchAll(/\[S(\d+)\]/g)].map((m) => Number(m[1])));
  const list = sources.map((s, i) => ({ n: i + 1, document_id: s.document_id, filename: s.filename, unit: s.unit, unit_label: s.unit_label, excerpt: s.text.slice(0, 300), cited: cited.has(i + 1) }));
  return { text: r.text, sources: list };
}
module.exports = { reply, PERSONAS };
