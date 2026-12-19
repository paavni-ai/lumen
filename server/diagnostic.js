// Per-subject academic diagnostic: generate, mark (MCQ deterministically, written answers with AI + rubric), summarise.
const ai = require('./ai');
const { get, all } = require('./db');

const LEVELS = ['foundational', 'conceptual', 'application', 'problem_solving', 'critical_thinking', 'explain', 'exam_technique'];
const LEVEL_LABEL = { foundational: 'Foundational knowledge', conceptual: 'Conceptual understanding', application: 'Application', problem_solving: 'Problem-solving', critical_thinking: 'Critical thinking', explain: 'Explaining concepts', exam_technique: 'Exam technique' };

async function generate(user, profile, subject) {
  const topics = all('SELECT name FROM topics WHERE subject_id=? AND user_id=? LIMIT 25', subject.id, user.id).map((t) => t.name);
  const bl = JSON.parse(subject.baseline || '{}');
  const system = `You write a diagnostic assessment to establish where a student currently stands. Be fair, clear and curriculum-appropriate.
Student: ${profile.level || 'level unspecified'}, curriculum: ${profile.curriculum || 'unspecified'}, exam board: ${profile.board || 'unspecified'}, country: ${profile.country || 'unspecified'}. Language: ${profile.language || 'English'}.
Subject: ${subject.name}${subject.course ? ' (' + subject.course + ')' : ''}.
${topics.length ? 'Topics from the student\'s own materials (prefer these): ' + topics.join('; ') + '.' : 'No materials uploaded yet: use the standard content for this subject and level.'}
${bl.not_started ? 'Not yet started (avoid testing these): ' + bl.not_started : ''}
Write exactly 8 questions covering these skill levels, at least one each: ${LEVELS.join(', ')}. Mix "mcq" (4 options) and "short" (written, 1-4 marks). Use marking conventions and command words of the student's own system. No trick questions; difficulty should span easy to challenging.
JSON schema: {"questions":[{"level": one of the levels, "topic": string, "type":"mcq"|"short", "question": string, "options":[4 strings] (mcq only), "answer_index": 0-3 (mcq only), "model_answer": string (short only), "rubric":[{"point": string, "marks": integer}] (short only), "marks": integer 1-4 (mcq = 1)}]}`;
  const out = await ai.completeJSON({ system, maxTokens: 5000, temperature: 0.5, messages: [{ role: 'user', content: 'Write the diagnostic.' }] });
  const qs = [];
  for (const q of out.questions || []) {
    if (!q || typeof q.question !== 'string' || !LEVELS.includes(q.level)) continue;
    const base = { id: qs.length + 1, level: q.level, topic: String(q.topic || '').slice(0, 100), question: q.question.slice(0, 1500) };
    if (q.type === 'mcq' && Array.isArray(q.options) && q.options.length === 4 && Number.isInteger(q.answer_index) && q.answer_index >= 0 && q.answer_index < 4)
      qs.push({ ...base, type: 'mcq', options: q.options.map((o) => String(o).slice(0, 300)), answer_index: q.answer_index, marks: 1 });
    else if (q.type === 'short' && typeof q.model_answer === 'string') {
      const marks = Math.min(4, Math.max(1, Number.isInteger(q.marks) ? q.marks : 2));
      qs.push({ ...base, type: 'short', model_answer: q.model_answer.slice(0, 2000), rubric: (Array.isArray(q.rubric) ? q.rubric : []).slice(0, 6).map((r) => ({ point: String(r.point || '').slice(0, 300), marks: Number(r.marks) || 1 })), marks });
    }
  }
  if (qs.length < 4) throw new ai.AIError('The AI did not produce a usable diagnostic. Please try again.', 502, 'ai_bad_json');
  return qs;
}
// Never send answer keys to the browser before marking.
const strip = (qs) => qs.map(({ answer_index, model_answer, rubric, ...rest }) => rest);

async function mark(user, subject, questions, answers) {
  const per = [];
  const shorts = [];
  for (const q of questions) {
    const a = answers[q.id] || {};
    const conf = Number.isInteger(Number(a.confidence)) && a.confidence >= 1 && a.confidence <= 5 ? Number(a.confidence) : null;
    const row = { id: q.id, level: q.level, topic: q.topic, type: q.type, max: q.marks, awarded: 0, confidence: conf, feedback: '', uncertain: false };
    if (q.type === 'mcq') {
      const pick = Number.isInteger(a.answer) ? a.answer : null;
      row.answer = pick; row.awarded = pick === q.answer_index ? 1 : 0; row.correct_index = q.answer_index;
      row.feedback = pick === null ? 'No answer given.' : row.awarded ? 'Correct.' : 'The correct answer was: ' + q.options[q.answer_index];
    } else {
      const text = typeof a.answer === 'string' ? a.answer.trim().slice(0, 3000) : '';
      row.answer = text;
      if (!text) row.feedback = 'No answer given.'; else shorts.push({ id: q.id, question: q.question, marks: q.marks, rubric: q.rubric, model_answer: q.model_answer, student_answer: text });
    }
    per.push(row);
  }
  let narrative = { strengths: [], gaps: [], next_steps: [] };
  const system = `You mark a student's diagnostic fairly and consistently, following the rubric and awarding marks for correct reasoning even if wording differs from the model answer. Do not award marks for points not made. If an answer is ambiguous or you are unsure, set "uncertain" true.
Subject: ${subject.name}. Then write short, specific, encouraging-but-honest findings.
JSON: {"marks":[{"id": number, "awarded": integer, "feedback": string (1-2 sentences, what earned/lost marks), "uncertain": boolean}], "strengths":[string], "gaps":[string] (specific knowledge gaps or misconceptions), "next_steps":[string]}`;
  const mcqSummary = per.filter((r) => r.type === 'mcq').map((r) => ({ id: r.id, level: r.level, topic: r.topic, correct: !!r.awarded }));
  const out = await ai.completeJSON({ system, maxTokens: 3000, temperature: 0.2, messages: [{ role: 'user', content: JSON.stringify({ written_answers: shorts, multiple_choice_results: mcqSummary }) }] });
  for (const m of out.marks || []) {
    const r = per.find((p) => p.id === m.id && p.type === 'short'); if (!r) continue;
    r.awarded = Math.max(0, Math.min(r.max, Math.round(Number(m.awarded) || 0)));
    r.feedback = String(m.feedback || '').slice(0, 600); r.uncertain = !!m.uncertain;
  }
  for (const k of ['strengths', 'gaps', 'next_steps']) narrative[k] = (Array.isArray(out[k]) ? out[k] : []).slice(0, 6).map((x) => String(x).slice(0, 400));
  const sum = (arr, f) => arr.reduce((n, x) => n + f(x), 0);
  const total = sum(per, (r) => r.max), got = sum(per, (r) => r.awarded);
  const levels = {};
  for (const L of LEVELS) { const rs = per.filter((r) => r.level === L); if (rs.length) levels[L] = { awarded: sum(rs, (r) => r.awarded), max: sum(rs, (r) => r.max) }; }
  const withConf = per.filter((r) => r.confidence);
  const overconfident = withConf.filter((r) => r.confidence >= 4 && r.awarded / r.max < 0.5).map((r) => r.id);
  const underconfident = withConf.filter((r) => r.confidence <= 2 && r.awarded / r.max >= 0.8).map((r) => r.id);
  return { total, awarded: got, percent: total ? Math.round((got / total) * 100) : 0, levels, per_question: per, overconfident, underconfident, ...narrative,
    caveat: 'A short diagnostic gives a rough starting estimate, not a prediction of your exam result. Written answers are marked by AI; questions flagged "uncertain" may deserve a second look.' };
}

function tutorNotes(userId, subjectId) {
  const d = get("SELECT result FROM diagnostics WHERE user_id=? AND subject_id=? AND status='marked' ORDER BY id DESC LIMIT 1", userId, subjectId);
  if (!d) return '';
  const r = JSON.parse(d.result), n = [];
  n.push('Diagnostic score: ' + r.awarded + '/' + r.total + ' (rough estimate only).');
  const weak = Object.entries(r.levels).filter(([, v]) => v.awarded / v.max < 0.5).map(([k]) => LEVEL_LABEL[k]);
  const strong = Object.entries(r.levels).filter(([, v]) => v.awarded / v.max >= 0.8).map(([k]) => LEVEL_LABEL[k]);
  if (weak.length) n.push('Weaker skill levels: ' + weak.join(', ') + '.'); if (strong.length) n.push('Stronger skill levels: ' + strong.join(', ') + '.');
  if (r.gaps.length) n.push('Identified gaps: ' + r.gaps.join('; '));
  if (r.overconfident.length) n.push('Was confident but wrong on ' + r.overconfident.length + ' question(s): check understanding rather than trusting self-assessment.');
  return n.join('\n');
}
module.exports = { generate, mark, strip, tutorNotes, LEVEL_LABEL, LEVELS };
