// Play > Quiz: gamified quizzes from your own flashcards and multiple-choice questions.
// Checked on the server; scores are for fun; a small capped XP award for finishing (shown, never hidden).
import { h, icon, api, S, section, badge, emptyState, toast, subjectOptions, query } from '../kit.js';
import { rich } from '../rich.js';
import { onLeave } from '../state.js';
import { confetti, floatText, countUp, bump } from '../fx.js';

const MODE_INFO = {
  quick: { emoji: '\u2728', title: 'Quick quiz', blurb: 'Ten questions from your own cards. Build a combo for bonus points.' },
  speed: { emoji: '\u26A1', title: 'Speed round', blurb: 'The same, with 15 seconds per question. Only if you fancy a challenge; it earns the same XP.' },
  mistakes: { emoji: '\uD83E\uDDF9', title: 'Mistake quiz', blurb: 'Questions from your open mistakes. Right answers count toward resolving them: right on two different days and they are gone.' },
  boss: { emoji: '\uD83D\uDC7E', title: 'Boss battle', blurb: 'Beat Grumble the Gloomcloud: right answers hit, three misses and the round ends. Losing costs nothing.' },
};
const NS = 'http://www.w3.org/2000/svg';
function boss() {   // Grumble the Gloomcloud: an original, grumpy-but-cute rain cloud that turns into a sunny smile when beaten
  const svg = document.createElementNS(NS, 'svg'); svg.setAttribute('viewBox', '0 0 160 110'); svg.setAttribute('class', 'boss'); svg.setAttribute('aria-hidden', 'true');
  svg.innerHTML = '<g class="b-body"><ellipse cx="80" cy="62" rx="58" ry="30" class="b-cloud"/><circle cx="52" cy="46" r="24" class="b-cloud"/><circle cx="92" cy="38" r="30" class="b-cloud"/><circle cx="122" cy="56" r="20" class="b-cloud"/>'
    + '<g class="b-grumpy"><path d="M58 52 l14 5" class="b-line"/><path d="M104 52 l-14 5" class="b-line"/><circle cx="66" cy="62" r="4.5" class="b-eye"/><circle cx="96" cy="62" r="4.5" class="b-eye"/><path d="M70 80 q11 -8 22 0" class="b-line"/></g>'
    + '<g class="b-happy"><path d="M60 62 q6 -7 12 0" class="b-line"/><path d="M90 62 q6 -7 12 0" class="b-line"/><path d="M68 74 q13 12 26 0" class="b-line"/><ellipse cx="56" cy="72" rx="6" ry="3.5" class="b-blush"/><ellipse cx="106" cy="72" rx="6" ry="3.5" class="b-blush"/></g></g>'
    + '<g class="b-rain"><path d="M50 98 l-3 8"/><path d="M80 100 l-3 8"/><path d="M110 98 l-3 8"/></g>';
  return svg;
}
const stars = (pct) => (pct >= 0.9 ? 3 : pct >= 0.6 ? 2 : pct > 0 ? 1 : 0);

export function quizView() {
  const root = h('div', { class: 'stack quiz', style: { gap: '18px' } });
  const fill = (el, ...kids) => el.replaceChildren(...kids.filter((k) => k !== null && k !== undefined && k !== false));   // replaceChildren would print 'null'
  const put = (...kids) => fill(root, ...kids);
  let timer = null;
  const stopTimer = () => { clearInterval(timer); timer = null; };
  onLeave(stopTimer);

  async function menu() {
    stopTimer();
    put(h('div', { class: 'spinner', style: { margin: '30px auto' } }));
    let st; try { st = await api.get('/api/quiz/stats'); } catch (e) { put(h('p', { class: 'err' }, e.message)); return; }
    if (st.pool < st.min_pool && !st.mistake_pool) {
      put(emptyState('cards', 'Quizzes need a little material first', 'Add at least ' + st.min_pool + ' flashcards with different answers (or multiple-choice questions in the Exam Centre) and your quizzes are built from them.', h('a', { class: 'btn', href: '#/studio/cards' }, 'Add flashcards')));
      return;
    }
    const subj = h('select', { 'aria-label': 'Quiz subject' }, h('option', { value: '' }, 'All my subjects'), ...subjectOptions(S.subjects).map(([v, l]) => h('option', { value: v }, l)));
    const cards = Object.entries(MODE_INFO).map(([k, m]) => h('div', { class: 'quiz-mode card flat', 'data-mode': k },
      h('div', { class: 'qm-emoji', 'aria-hidden': 'true' }, m.emoji),
      h('h3', { style: { margin: 0 } }, m.title), h('p', { class: 'muted small', style: { margin: 0 } }, m.blurb),
      h('div', { class: 'row between wrap' }, k === 'mistakes' ? h('span', { class: 'small' }, h('b', null, String(st.mistake_pool)), ' open mistake' + (st.mistake_pool === 1 ? '' : 's') + ' ready') : h('span', { class: 'small' }, 'Best: ', h('b', null, String(st.modes[k].best || 0))),
        h('button', { class: 'btn', type: 'button', disabled: k === 'mistakes' ? !st.mistake_pool : st.pool < st.min_pool, title: k === 'mistakes' && !st.mistake_pool ? 'Needs open mistakes with corrections' : '', onclick: () => start(k, subj.value) }, icon('play', 15), 'Play'))));
    put(
      section('Choose a quiz', h('div', { class: 'stack', style: { gap: '14px' } },
        h('p', { class: 'muted small', style: { margin: 0 } }, 'Questions come from your own flashcards and multiple-choice questions (' + st.pool + ' available). Scores are just for fun. Finishing a quiz with 5+ answers gives 10 XP, up to 30 a day. Quizzes never change your flashcard schedule or grades.'),
        h('label', { class: 'row', style: { gap: '8px', alignItems: 'center' } }, h('span', { class: 'small' }, 'Subject'), subj),
        h('div', { class: 'quiz-modes' }, cards))),
      st.recent.length ? section('Recent rounds', h('ul', { class: 'kmlist small' }, st.recent.map((r) => h('li', null, MODE_INFO[r.mode].title + ': ' + r.score + ' points, ' + r.correct + '/' + r.answered + ' right, best combo ' + r.best_combo)))) : null);
  }

  async function start(mode, subjectId, topic) {
    let r; try { r = await api.post('/api/quiz/start', { mode, subject_id: subjectId || null, topic: topic || null }); } catch (e) { toast(e.message, true); return; }
    play(r.quiz, r.best);
  }

  function play(qz, best) {
    let i = 0, score = 0, combo = 0, hearts = qz.hearts, hp = qz.boss_hp, answeredAt = 0;
    const scoreEl = h('b', { class: 'q-score', 'data-v': '0' }, '0');
    const comboEl = h('span', { class: 'q-combo', 'aria-live': 'off' });
    const progress = h('div', { class: 'q-progress', role: 'progressbar', 'aria-label': 'Quiz progress', 'aria-valuemin': '0', 'aria-valuemax': String(qz.total) }, h('i'));
    const live = h('div', { class: 'sr-only', role: 'status', 'aria-live': 'polite' });
    const timerEl = qz.seconds ? h('div', { class: 'q-timer', role: 'timer' }) : null;
    const bossBox = qz.mode === 'boss' ? h('div', { class: 'boss-box' }, boss(), h('div', { class: 'boss-hp', role: 'progressbar', 'aria-label': 'Boss health', 'aria-valuemin': '0', 'aria-valuemax': '100' }, h('i')), h('div', { class: 'hearts', 'aria-label': 'Hearts' })) : null;
    const card = h('div', { class: 'q-card card' });
    const paintBoss = () => { if (!bossBox) return; const bar = bossBox.querySelector('.boss-hp'); bar.firstChild.style.width = hp + '%'; bar.setAttribute('aria-valuenow', String(hp)); bossBox.querySelector('.hearts').replaceChildren(...Array.from({ length: qz.max_hearts }, (_, k) => h('span', { class: 'heart' + (k < hearts ? '' : ' lost'), 'aria-hidden': 'true' }, '\u2665'))); bossBox.querySelector('.hearts').setAttribute('aria-label', hearts + ' of ' + qz.max_hearts + ' hearts left'); bossBox.classList.toggle('beaten', hp === 0); };
    const paintTop = () => { progress.firstChild.style.width = (i / qz.total) * 100 + '%'; progress.setAttribute('aria-valuenow', String(i)); comboEl.textContent = combo >= 2 ? '\uD83D\uDD25 Combo x' + combo : ''; comboEl.classList.toggle('hot', combo >= 3); };
    put(
      h('div', { class: 'q-top row between wrap' }, h('span', { class: 'row', style: { gap: '10px', alignItems: 'center' } }, badge(MODE_INFO[qz.mode].title), comboEl), h('span', { class: 'small' }, 'Score ', scoreEl), timerEl),
      progress, bossBox, card, live);
    paintBoss();

    function ask() {
      stopTimer(); paintTop();
      const q = qz.questions[i];
      const certainty = h('select', { 'aria-label': 'Confidence before answering', style: { width: 'auto', maxWidth: '100%' } },
        ['Confidence (optional)', 'Guessing', 'Unsure', 'Certain'].map((text, i) => h('option', { value: String(i) }, text)));
      const opts = q.options.map((o, k) => h('button', { class: 'q-opt', type: 'button', 'data-k': String(k), onclick: () => answer(k) }, h('span', { class: 'q-key', 'aria-hidden': 'true' }, String(k + 1)), h('span', null, rich(o))));
      fill(card, h('p', { class: 'muted small', style: { margin: 0 } }, 'Question ' + (i + 1) + ' of ' + qz.total + (q.topic ? ' - ' + q.topic : '')), q.image ? h('img', { class: 'fc-img', src: q.image, alt: 'Picture for this question' }) : null, h('h2', { class: 'q-prompt' }, rich(q.prompt)), qz.seconds ? null : certainty, h('div', { class: 'q-opts' }, opts), h('div', { class: 'q-after' }));
      bump(card, 'q-in');
      opts[0].focus();
      answeredAt = performance.now();
      if (qz.seconds) {
        let left = qz.seconds; timerEl.textContent = left + 's'; timerEl.classList.remove('low');
        timer = setInterval(() => { left--; timerEl.textContent = Math.max(0, left) + 's'; timerEl.classList.toggle('low', left <= 5); if (left <= 0) { stopTimer(); answer(-1); } }, 1000);
      }
    }
    let busy = false;
    async function answer(k) {
      if (busy) return; busy = true; stopTimer();
      const q = qz.questions[i], btns = [...card.querySelectorAll('.q-opt')];
      btns.forEach((b) => (b.disabled = true));
      const selector = card.querySelector('select');
      const confidence = Number(selector?.value) || undefined;
      let r; try { r = await api.post('/api/quiz/' + qz.id + '/answer', { qid: q.id, choice: k, confidence, ms: Math.round(performance.now() - answeredAt) }); } catch (e) { toast(e.message, true); busy = false; btns.forEach((b) => (b.disabled = false)); return; }
      combo = r.combo; score = r.score; hearts = r.hearts ?? hearts; hp = r.boss_hp ?? hp;
      if (selector) selector.disabled = true;
      if (btns[r.answer]) btns[r.answer].classList.add('right');
      if (!r.correct && k >= 0 && btns[k]) { btns[k].classList.add('wrong'); bump(card, 'shake'); }
      if (r.correct) { floatText(btns[k], '+' + r.gained); if (combo >= 3) confetti(btns[k], { count: 14 }); window.dispatchEvent(new CustomEvent('lumen:cheer')); if (bossBox) bump(bossBox, 'hit'); }
      countUp(scoreEl, score); paintBoss(); paintTop();
      if (r.mistake && r.mistake.resolved) { confetti(card, { count: 24 }); }
      live.textContent = (r.mistake ? r.mistake.note + ' ' : '') + (r.correct ? 'Correct! Plus ' + r.gained + ' points.' + (combo >= 2 ? ' Combo ' + combo + '.' : '') : (k === -1 ? 'Time is up. ' : 'Not quite. ') + 'The answer was: ' + q.options[r.answer] + '.');
      const after = card.querySelector('.q-after');
      fill(after, 
        h('p', { class: r.correct ? 'q-good' : 'q-bad' }, r.correct ? (combo >= 3 ? 'On fire! ' : 'Nice! ') + '+' + r.gained : (k === -1 ? 'Out of time. ' : 'Not quite. ') + 'Answer: ', r.correct ? null : rich(q.options[r.answer])),
        confidence === 3 && !r.correct ? h('p', { class: 'callout warn' }, 'You felt certain. Compare the two answers and explain which detail changes your choice.') :
          confidence && confidence < 3 && r.correct ? h('p', { class: 'callout info' }, 'Right but unsure? Hide the choices and say why this answer fits.') : null,
        r.explanation ? h('p', { class: 'small muted', style: { margin: 0 } }, r.explanation) : null,
        r.mistake ? h('p', { class: 'q-mistake small' + (r.mistake.resolved ? ' resolved' : '') }, r.mistake.resolved ? '\u2728 ' : '', r.mistake.note) : null,
        h('button', { class: 'btn', type: 'button', onclick: () => { if (r.done || i + 1 >= qz.total) finish(); else { i++; busy = false; ask(); } } }, r.done || i + 1 >= qz.total ? 'See results' : 'Next', icon('play', 14)));
      after.querySelector('button').focus();
    }
    const onKey = (e) => { if (busy || !/^[1-4]$/.test(e.key) || e.target.closest('input,textarea,select')) return; const b = card.querySelector('.q-opt[data-k="' + (Number(e.key) - 1) + '"]'); if (b && !b.disabled) { e.preventDefault(); b.click(); } };
    document.addEventListener('keydown', onKey); onLeave(() => document.removeEventListener('keydown', onKey));

    async function finish() {
      stopTimer(); document.removeEventListener('keydown', onKey);
      let r; try { r = await api.post('/api/quiz/' + qz.id + '/finish'); } catch (e) { toast(e.message, true); return; }
      const s = r.summary, n = stars(s.answered ? s.correct / s.answered : 0);   // a boss beaten early is judged on the questions actually asked
      const big = h('b', { class: 'q-final', 'data-v': '0' }, '0');
      put(section('Results', h('div', { class: 'stack q-results', style: { gap: '12px', alignItems: 'center', textAlign: 'center' } },
        qz.mode === 'boss' ? h('p', { class: 'q-banner' }, s.boss_defeated ? 'You beat Grumble! The sun comes out.' : 'Grumble wins this time. Rematch whenever you like.') : null,
        h('div', { class: 'q-stars', 'aria-label': n + ' of 3 stars' }, [1, 2, 3].map((k) => h('span', { class: 'q-star' + (k <= n ? ' on' : ''), 'aria-hidden': 'true', style: { '--i': k } }, '\u2605'))),
        h('div', null, big, h('span', { class: 'muted' }, ' points')),
        s.new_best ? badge('New personal best!', 'good') : h('span', { class: 'small muted' }, 'Personal best: ' + s.best),
        h('p', { style: { margin: 0 } }, s.correct + ' of ' + s.answered + ' right - best combo ' + s.best_combo),
        h('p', { class: 'small muted', style: { margin: 0 } }, r.game ? '+' + r.game.xp + ' XP for finishing.' : s.answered < 5 ? 'Answer at least 5 to earn XP.' : 'XP for quizzes is capped at 30 a day - you have had today\'s.'),
        h('div', { class: 'row wrap', style: { justifyContent: 'center' } }, h('button', { class: 'btn', type: 'button', onclick: () => start(qz.mode, qz.subject_id) }, 'Play again'), h('button', { class: 'btn ghost', type: 'button', onclick: menu }, 'Back to quizzes')))),
        query().topic ? h('a', { class: 'btn soft', href: '#/session' }, 'Return to session') : null,
        ...r.quiz.questions.filter(q => q.confidence === 3 && !q.correct).map(q =>
          h('div', { class: 'callout warn' }, h('b', null, 'Revisit this confident miss'), h('p', null, q.prompt), h('p', null, q.options[q.answer]))),
        section('Review', h('ol', { class: 'q-review' }, r.quiz.questions.filter((q) => q.your !== undefined).map((q) => h('li', { class: q.correct ? 'ok' : 'no' }, h('b', null, rich(q.prompt)), h('div', { class: 'small' }, (q.correct ? 'Right: ' : 'Answer: ') + q.options[q.answer] + (q.correct || q.your < 0 ? '' : ' (you chose ' + q.options[q.your] + ')')))))));
      countUp(big, s.score, 900);
      if (s.new_best || s.boss_defeated || n === 3) confetti(big, { count: 34 });
      root.querySelector('.q-results button').focus();
    }
    ask();
  }
  // deep link from Today's session: #/play/quiz?topic=...&subject=... starts a quick quiz on that topic straight away
  const q = query();
  if (q.topic || q.mode === 'mistakes') start(q.mode === 'mistakes' ? 'mistakes' : 'quick', q.subject, q.topic).then(() => { if (!root.querySelector('.q-card')) menu(); }); else menu();
  return root;
}
