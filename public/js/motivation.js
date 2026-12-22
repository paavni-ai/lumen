// "Thought for today" card. Short, warm, practical lines, all original. Non-modal: it never takes focus.
import { h } from './ui.js';
import { S } from './state.js';

export const SEEN_KEY = 'lumen.motivation.seen';
export const DISMISS_MS = 20000;

export const MESSAGES = [
  'Starting is the hardest part, and you have already started. Give the next five minutes to one small task.',
  'Ten focused minutes beat an hour of staring at the page. Set a timer and begin.',
  'Mistakes on practice questions are the most useful thing you will do all week. Look at each one calmly.',
  'Rest is part of the work. Your brain sorts what you learned while you are away from the desk.',
  'If a topic feels foggy, that is a signal to slow down, not proof that you cannot do it.',
  'You do not need to feel ready to begin. Readiness often arrives after the first page.',
  'Ask for help early. A question asked on Tuesday saves a panic on Sunday.',
  'Drink some water and stand up for a minute before the next section. Small resets help.',
  'Write your confusions down on paper. Naming a question makes it much smaller.',
  'A tidy desk is not required, but one clear next step is. What is yours?',
  'Sleep helps memory settle. An early night is good study too.',
  'Exam nerves are a sign that you care. Let them sit beside you while you do the next small thing.',
  'Revise one card, then one more. Progress is built from small, honest steps.',
  'You do not have to master everything today. Pick one idea and make it clearer than it was yesterday.',
  'Reread the question slowly before answering. Many careless marks come from rushing the first line.',
  'Your effort counts even on days when the results feel slow. Keep a pace you can sustain.',
  'It is fine to take a different route through a topic. Two explanations often beat one.',
  'Explain what you learned to an imaginary student. Gaps show up quickly when you speak them aloud.',
  'Progress that is hard to see is still progress. Compare your notes with last month\u2019s.',
  'Give yourself the same patience you would offer a classmate.',
  'A short session you finish is worth more than a long one you abandon.',
  'Take a breath before you open the next file. You are allowed to begin gently.',
  'Some days are for reviewing and some are for building. Both belong in the plan.',
  'When a problem feels impossible, try a smaller version of it first.',
  'Check your answers against the marking guide and notice where marks were lost. That is information, not a verdict.',
  'Do not study through exhaustion. Tired practice tends to build tired habits.',
  'You may skip the perfect layout and write the rough draft first.',
  'Keep a list of questions you could not answer. It becomes your plan for next time.',
  'This week the goal is steady, not spectacular. Steady is what adds up.',
  'Your notes do not need to be beautiful to be useful.',
  'Stuck on one step? Move to the next one and come back with fresh eyes.',
  'Celebrate the small win of finishing a task you were dreading.',
  'A mistake you understand today will stick better than a right answer you guessed.',
  'Before a test, write down the three things you are most likely to need. Then trust them.',
  'Breathe out slowly for a count of six. The next thought usually comes a little easier.',
  'Study in daylight if you can. Eyes and minds often feel fresher then.',
  'You can start again at any hour. There is no too late for beginning.',
  'Put your phone in another room for one focused block and notice how much calmer the work feels.',
  'Good habits are small on purpose. A five-minute routine is still a routine.',
  'If you are tired, a short walk may do more for you than another hour at the desk.',
  'It is okay to ask what a word means, even if the class seems to know it already.',
  'Plan one thing for tomorrow before you close the laptop. Tomorrow you will be grateful.',
  'Use a worked example as a map, then try the next question with your own pencil.',
  'Measure yourself against last week, not against someone else\u2019s highlights.',
  'Confidence grows from repetition, not from waiting until you feel brave.',
  'Get the easy marks first. Momentum helps with the harder questions too.',
  'When you feel lost, write the question in your own words. Clarity often follows.',
  'Hydrate, stretch, then return. Focus is a body thing as well as a mind thing.',
  'You may finish a session early if you have done what you planned.',
  'A practice test is a gift: it shows the gap before the real exam does.',
  'A first draft is supposed to be messy. The second one is where it starts to shine.',
  'Look for one pattern in your mistakes. One pattern is easier to fix than a hundred separate errors.',
  'Remember why you chose this subject. A clear reason helps on hard evenings.',
  'Sit with a hard question for a minute before you check the answer. Your brain works harder that way.',
  'If a diagram confuses you, redraw it yourself. Drawing is a form of thinking.',
  'Some topics need a few passes. Coming back to them is how they settle.',
  'Choose a study spot that feels calm. Small comforts make starting easier.',
  'You do not need the whole plan today. One clear step is enough.',
  'Make the next step so small that it feels almost silly. Silly steps still move you forward.',
  'Errors in practice are cheaper than errors in the exam. Make them now, learn from them, and move on.',
  'Note what you did well today, not only what went wrong.',
  'Being unsure is a normal part of learning. You can be unsure and still keep going.',
  'Set a finish line for tonight, then stop when you reach it. Finishing well feels good.',
  'A teacher, a librarian or a classmate can explain the same idea in a different way.',
  'Your brain consolidates memory while you rest, so a break is part of the study plan.',
  'Use a quiet hour for the hardest task while your attention is fresh.',
  'Writing a summary by hand can help more than highlighting a whole page.',
  'If your mind wanders, steer it back gently, like guiding a boat back onto course.',
  'A plan you can follow beats a perfect one you abandon by Wednesday.',
  'Practise the question type, not only the topic. Format is a skill too.',
  'Notice when you are rushing and slow down one notch. Accuracy usually follows.',
  'There is no single right way to study. Keep what works and let go of what does not.',
  'You can learn at any pace. Speed is optional; understanding is not.',
  'After a long session, write one line about what you want to do next time.',
  'Do not fear the blank page. Write one sentence and let it lead to the next.',
  'A calm body helps a calm mind. Take three slow breaths before a timed question.',
  'Ask yourself what you would tell a classmate who was studying this. Then say that to yourself.',
  'Getting something wrong today is part of getting it right later.',
  'When study feels hard, use past successes as evidence. You have done difficult things before.',
  'Try one question out loud. Hearing your reasoning helps you spot the missing step.',
  'When you feel rushed, shrink the task rather than the quality of the work.',
  'Rest before a big test. A good night\u2019s sleep is one of the most useful study tools you have.',
  'Keep a small list of wins. Add one item every day, even if it is tiny.',
  'It is fine to say \u201cI do not know yet.\u201d That is the honest starting point for learning.',
  'Pair a hard task with an easy one so the session does not feel uphill all the way.',
  'Turn the phone face down, pick up the pencil, and begin with the first line.',
  'Progress does not have to be a straight line. Zigzags still get you there.',
  'Name one thing you understand better than last week. Let that be enough for today.',
  'Use the mark scheme from a past paper to see what a strong answer includes.',
  'Study groups work best when each person brings one question and one answer.',
  'You are not behind just because someone else started earlier. Start where you are.',
  'A short review before bed helps the day\u2019s lessons stick.',
  'Keep goals practical: one chapter, one set of cards, one essay plan.',
  'If a result worries you, take the next right action. That is what you control today.',
  'Write a formula on a card, then use it in three different questions.',
  'Practice is for finding out what you do not know yet, so keep the pressure low.',
  'A checklist can calm a busy mind. Tick off each step as it is done.',
  'Give yourself permission to be a beginner in public. Beginners are the ones who get better.',
  'Take notes in your own words. Your phrasing is what you will remember.',
  'Reward a focused block with something small, like a walk or a snack.',
  'Some days, showing up is the whole achievement, and that counts.',
  'Mistakes give you a clearer map than a lucky guess ever will.',
  'Read the instructions twice. Two quiet seconds can save a whole mark.',
  'You can study at your own speed and still be serious about it.',
  'When a topic feels heavy, try a lighter example first, then build up.',
  'If your notes feel messy, summarise each page in three bullet points.',
  'Keep study time separate from scrolling time. Your attention will thank you.',
  'Exams measure what you can do under pressure, and pressure is a skill you can practise.',
  'Revisit yesterday\u2019s hardest question before you start something new.',
  'It is fine to ask your teacher the same question twice. Repetition is how it sinks in.',
  'Plan what to do when you get stuck, so you are never stuck with no next step.',
  'Notice how far you have come, not only how far there is to go.',
  'End each session with a short note about where to pick up next time.',
  'Schedule rest before you need it. Recovery works best when it is planned.',
  'A little every day is more reliable than cramming the night before.',
  'Try explaining the topic in one sentence. If you cannot, that is where to focus.',
  'Speak to yourself kindly while you learn. Clear feedback works better than harsh feedback.',
  'Make your study space a little more comfortable today: good light, water, a warm jumper.',
  'A single finished practice question is a real step forward.',
  'Your best study time may not match someone else\u2019s. Find yours and use it.',
  'When you feel overwhelmed, write down everything on your mind, then choose the first task.',
  'Asking for a second explanation is smart, not weak.',
  'Be curious about your mistakes. They are clues, not verdicts.',
  'Star a question you cannot answer yet, come back to it later, and keep moving.',
  'When a harder problem stops making sense, go back to the basic definitions.',
  'If you can explain a worked example to someone else, you are getting there.',
  'Keep sessions short enough to finish. Finishing builds confidence.',
  'You are allowed to enjoy the subject while you study it.',
  'Plan your next session while the last one is still fresh. It is easier to start that way.',
  'A good night\u2019s rest tonight will help you think more clearly tomorrow.',
  'Small notes, reviewed often, beat big notes you never open.',
  'Set a gentle reminder to stretch and look out of a window every hour.',
  'You do not need to be fast to be thorough. Careful work has real value.',
  'Warm up on your strongest subject, then turn to the harder one.',
  'Understanding grows in stages. Each stage counts.',
  'If you feel behind, pick one overdue item and clear it. One is enough for now.',
  'Good questions show that you are thinking. Keep asking them.',
  'Work with your attention, not against it. Short bursts with breaks can work just as well.',
  'When a practice paper feels long, aim to finish one section well rather than rushing all of it.',
  'Write what you want to remember in your own handwriting. It sticks differently.',
  'Use whatever you have: a whiteboard, a scrap of paper, the back of an envelope.',
  'Let a difficult topic be a puzzle, not a judgement about you.',
  'Decide what a successful hour looks like, then aim for exactly that.',
  'Revision works best when you test yourself before you check the answer.',
  'Look after the basics: water, food, daylight and sleep. They support every good study session.',
  'Before you start, decide what done means for today. Then you will know when you have arrived.',
  'When you finish a tough section, note what helped. Repeat it next time.',
  'A quiet, steady pace is a strong pace.',
  'Breaks do not erase your progress. They protect it.',
  'There is room for a slow day in a good plan.',
  'Your notes from a month ago are proof that you have already learned a lot.',
  'Pick one question you would like to answer by Friday and work toward it gently.',
  'Keep a \u201cnot yet\u201d list. It turns \u201cI cannot\u201d into a clear next step.',
  'Read a paragraph, close the book, and say its main point out loud.',
  'Mistakes are normal in the middle of learning. They do not mean you have stopped learning.',
  'Play calm music if it helps you focus, and switch it off if it does not.',
  'Study a little after school, then do something you enjoy. Balance helps you keep going.',
  'A big task becomes manageable once you split it into three smaller ones.',
  'A timer can keep you honest without turning the work into a race.',
  'Eat something before a hard study block. A hungry brain struggles to hold on.',
  'Ask your question in class even if it feels small. Someone else probably wondered it too.',
  'When your confidence dips, look back at a problem you solved last term.',
  'Sleep is not lost time. It is when memory does some of its best work.',
  'Finish a practice task, then give yourself a clear stopping point.',
  'The best study habit is the one you will repeat tomorrow.',
];

// Extra lines in each special world's voice (12 or more per world). Used on every third day while that world is active.
export const WORLD_MESSAGES = {
  wizard: [
    'Every spell begins as a few shaky words. Read this one aloud and let it settle.',
    'The candles are low, but one clear page is still a good night\u2019s work.',
    'A potion steeped for a short time is still a potion. Brew one honest study block.',
    'Keep your notebook close, like a well-worn spellbook. Write down what puzzled you.',
    'Apprentices do not master every charm in a day. Master the first one, then the next.',
    'Let the lamp burn steady. Slow, careful reading beats frantic flipping.',
    'Tonight, a mistake is just a misfire. Note it, adjust the recipe, and try again.',
    'Rest your eyes the way a wizard rests a tired owl: gently, and for a while.',
    'Your memory is a library. Shelve what you learned today before you sleep.',
    'The stars come out one at a time. So does understanding. Be patient with the sky.',
    'Ask the old mentor for a hint. Even the greatest sages once needed one.',
    'Practise one incantation until it feels natural. Then you are ready for the next.',
  ],
  quest: [
    'The trail is long, but you have already covered more ground than you think.',
    'Mark your progress on the map tonight: one more stage finished, and the road ahead is shorter.',
    'Fellow travellers stop to rest. You may do the same without giving up the journey.',
    'Pack only what the next stage needs: one topic, one list, one clear goal.',
    'The lantern does not light the whole hill at once. It lights the next few steps, and that is enough.',
    'A wrong turn on a map is not a failure. It tells you where the paths actually run.',
    'Strong travellers pace themselves. Study at a steady walk, not a sprint that ends in a ditch.',
    'Make camp when your legs are tired. Sleep is part of getting over the mountain.',
    'When the way is steep, count ten steps, then look back at how far you have climbed.',
    'Ask a companion for directions when the path forks. Asking is how good guides are made.',
    'Every long journey is a string of short walks. Take the next short one.',
    'The map will still be here tomorrow. Close it for now and enjoy the view.',
  ],
  crown: [
    'Your court is in session, and today\u2019s petition is small and manageable. Begin there.',
    'A clear, brief answer is worth more to the court than a long, tangled scroll.',
    'Crests are earned slowly, one steady decree at a time.',
    'If the steward is busy, leave a note for tomorrow. Good courts keep records.',
    'A setback is a petition sent back for amendment. Amend it with a calm mind.',
    'Even the mightiest hall began as an empty room. Fill yours with one good hour.',
    'Practise the herald\u2019s voice: plain words, correct order, no needless flourishes.',
    'Take the seal off the box and look at the work with fresh eyes before you judge it.',
    'Your standing grows with each honest session, not with a single grand gesture.',
    'Rest your banners tonight. A court that sleeps well makes better decisions.',
    'Ask the wise advisor about the hardest clause. Advisors are there for exactly this.',
    'Write one decree you will keep: a daily review, a set time, a clear goal.',
  ],
  scouts: [
    'Cadets, today\u2019s drill is short and sharp. Give it your full focus for ten minutes.',
    'A good cadet trains the basics until they are automatic. Pick one basic and drill it.',
    'Your post matters. Hold it steadily and the rest of the watch will hold too.',
    'Every stumble on the training ground teaches you where to stand next time.',
    'When the signal horn sounds for rest, take it. Recovery is part of the training.',
    'Check your gear before you start: water, pencil, a clear goal for this session.',
    'Practice under light pressure before the real drill. You will be steadier on the day.',
    'Call for a partner when a problem is bigger than you. Good teams share the load.',
    'A cadet who reviews the last drill is always one step ahead.',
    'The city is safe because many small watches were kept. Keep yours tonight.',
    'Breathe, steady your stance, and begin the next exercise. You have the training for it.',
    'Missed a target? Note the angle and adjust. That is how sharp shots are learned.',
  ],
  sorcery: [
    'The talisman is charged. Let your focus be steady for one clean, honest session.',
    'Spirits respond to calm hands. Work slowly and let each step hold its shape.',
    'Write your practice rune on paper and trace it twice. Hands remember what eyes forget.',
    'A spark of understanding is enough to light the next line. Follow it.',
    'Tonight\u2019s misfire becomes tomorrow\u2019s safeguard. Note what went wrong and why.',
    'Set your wards for a short session: one topic, one timer, one clear stopping point.',
    'The city sleeps better when its practitioners rest. Give your mind the night.',
    'Ask a fellow practitioner to check your seal. Shared checks catch hidden errors.',
    'A well-kept charm is one you use often. Review one card before you close the book.',
    'Electric focus fades fast. Pause, shake out your hands, and return with a clear head.',
    'Every talisman was once a blank sheet. Your notes are the same: blank, then full, one line at a time.',
    'Small habits make strong wards. Ten honest minutes a day is a powerful charm.',
  ],
  regency: [
    'A letter is written one line at a time, and so is a good understanding. Write the first line now.',
    'Begin with a gentle step, like the opening measure of a waltz, then let the rhythm build.',
    'A dropped glove is quickly picked up. A slip in practice is soon set right.',
    'Take a turn about the room when the work feels stiff. Elegant minds move between tasks.',
    'Dear reader, your progress has been graceful even when it was slow. Carry on.',
    'Sign your name to today\u2019s effort with pride: one clear summary, written in your own hand.',
    'A companion can hold the other end of the ribbon. Ask someone to quiz you tonight.',
    'Every ball begins with a short introduction. Your first ten minutes are that introduction.',
    'Seal your notes with a single key point, so the next visit begins where this one ended.',
    'Refined work is patient work. Give each question the courtesy of a second look.',
    'Retire early tonight. A rested mind recalls its lessons with much more poise.',
    'Write a short letter to your future self about what you found hardest. They will be glad you did.',
  ],
  cafe: [
    'Pull up a chair. The table is yours, the coffee is hot, and one small task is waiting.',
    'Nobody solves the whole puzzle over one cup. Work the first piece and let the rest follow.',
    'Mates at the café always swap notes. Message someone and ask how they tackled today\u2019s topic.',
    'The door chimes when someone arrives. Let today\u2019s first question be the one that walks in.',
    'Stretch on the sofa, then come back to the table. A short reset makes the next page easier.',
    'A spilled drink is a story for later. A wrong answer is a story for the next revision.',
    'The best sessions have a clear end. Decide where you will stop, then enjoy getting there.',
    'Nobody here expects a perfect first draft. Write something honest and improve it tomorrow.',
    'Save a seat for your rest. The café stays open, and so will your study plan.',
    'Read one paragraph aloud and tell the table what it means. Explaining makes it stick.',
    'Tonight, pick the easiest question and get it done. Easy wins warm up the whole table.',
    'You are allowed to leave the café a little early if today\u2019s work is finished.',
  ],
  precinct: [
    'Case file open. Your one job tonight is a single clear question. Solve that first.',
    'A good detective writes down every lead, even the odd ones. Jot down what you are unsure of.',
    'Every case has a wrong turn. Note the dead end, check the map, and follow the next clue.',
    'You do not need to crack the whole case before lunch. Start with the easiest lead.',
    'The squad rests between shifts. Clock off on time and let your notes do the overnight work.',
    'Pin your questions on the board where you can see them. Unsolved clues are easier to work with when visible.',
    'Ask the squad for a second look at a tough question. Two sets of eyes catch more.',
    'Your alibi for today is solid: you showed up and did the work. Good enough for the record.',
    'A quick review of yesterday\u2019s case file helps today\u2019s investigation go smoothly.',
    'Take a short coffee break before the interrogation. Clear thinking beats a long, shaky session.',
    'The best cases are cracked one fact at a time. Add one fact to your board tonight.',
    'Write up what you did well today, not only what you missed. Good detectives keep balanced notes.',
  ],
  winter: [
    'The snow is falling and the stove is lit. One small task is enough to start the evening.',
    'Nothing is rushed in a cabin in the snow. Work at a steady pace and the pages still get done.',
    'Wrap up warm, pour something hot and open just the first page. The rest can wait its turn.',
    'Short winter days suit short sessions. Do one focused stretch, then rest by the fire.',
    'Footprints in fresh snow start with a single step. So does a revision plan.',
    'A tricky topic softens a little each time you return to it. Visit it again tomorrow.',
    'Fairy lights on and phone face down. Give yourself ten quiet minutes and see how far they go.',
    'Snow settles one flake at a time. Your notes can build up in exactly the same way.',
    'Before the cocoa cools, tick off one thing. It will feel wonderfully cosy afterwards.',
    'A good winter evening has a clear end. Decide when you will stop, then enjoy getting there.',
    'If the work feels heavy, brush off just one small corner of it first, like clearing the doorstep.',
    'Check what the weather is doing outside, then check one thing off your list inside.',
    'Share a warm drink with someone and quiz each other on one topic. Learning is lighter together.',
  ],
};

const dayNum = (s) => {
  const [y, m, d] = String(s).split('-').map(Number);
  return Math.floor(Date.UTC(y, m - 1, d) / 864e5);
};
const mod = (n, m) => ((n % m) + m) % m;
const STEP = 7919;   // prime, so consecutive days always land on different entries of any list shorter than it

// Deterministic message for a local date 'YYYY-MM-DD'. Same text all day; consecutive days differ.
// When a world is active, every third day uses that world's own list.
export function messageFor(dateStr, world) {
  const n = dayNum(dateStr);
  const own = world && WORLD_MESSAGES[world];
  if (own && mod(n, 3) === 0) return own[mod(n * STEP + 5, own.length)];
  return MESSAGES[mod(n * STEP, MESSAGES.length)];
}

const todayLocal = () => {
  const d = new Date();
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
};

const storage = {
  get() { try { return localStorage.getItem(SEEN_KEY); } catch { return null; } },
  set(v) { try { localStorage.setItem(SEEN_KEY, v); } catch { /* private mode: the card may repeat, which is acceptable */ } },
};

const prefsOff = () => !!(S.prefs && S.prefs.motivation === false);

const NS = 'http://www.w3.org/2000/svg';
function face() {
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('class', 'mot-face');
  svg.setAttribute('viewBox', '0 0 40 40');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');
  const add = (tag, attrs) => { const n = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, String(v)); svg.append(n); };
  add('path', { class: 'ear', d: 'M8 16 L9 5 L17 11 Z' });
  add('path', { class: 'ear', d: 'M32 16 L31 5 L23 11 Z' });
  add('ellipse', { class: 'skin', cx: 20, cy: 22, rx: 14, ry: 13 });
  add('circle', { class: 'eye', cx: 15, cy: 21, r: 1.8 });
  add('circle', { class: 'eye', cx: 25, cy: 21, r: 1.8 });
  add('path', { class: 'mouth', d: 'M16 27 q4 3 8 0' });
  return svg;
}

// Build and show the card. Returns the element, or null when nothing was shown.
function present({ world, name, dismissMs, date }) {
  document.querySelectorAll('.mot-card').forEach((n) => n.remove());
  const text = messageFor(date, world);
  const prevFocus = document.activeElement;
  let remaining = dismissMs, started = 0, timer = null;
  let el;

  const close = () => {
    clearTimeout(timer); timer = null;
    const hadFocus = el && el.contains(document.activeElement);
    if (el) el.remove();
    if (hadFocus && prevFocus && prevFocus.isConnected && typeof prevFocus.focus === 'function') prevFocus.focus({ preventScroll: true });
  };
  const held = () => el.matches(':hover') || el.contains(document.activeElement);
  const pause = () => {
    if (!timer) return;
    clearTimeout(timer); timer = null;
    remaining = Math.max(0, remaining - (Date.now() - started));
  };
  const resume = () => {
    if (timer || !el || !el.isConnected || held()) return;
    started = Date.now();
    timer = setTimeout(close, remaining);
  };

  el = h('div', { class: 'mot-card', role: 'status', 'aria-label': name ? 'Today\u2019s thought for ' + name : 'Today\u2019s thought' },
    h('div', { class: 'mot-head' },
      face(),
      h('strong', { class: 'mot-title' }, 'Lumi says'),
      h('button', { type: 'button', class: 'mot-close', 'aria-label': "Close today's message", onclick: close }, '\u00d7')),
    h('p', { class: 'mot-text' }, text),
    h('p', { class: 'mot-note muted small' }, 'New one tomorrow.'));
  el.addEventListener('mouseenter', pause);
  el.addEventListener('mouseleave', () => { if (!el.contains(document.activeElement)) resume(); });
  el.addEventListener('focusin', pause);
  el.addEventListener('focusout', () => setTimeout(resume, 0));
  document.body.append(el);
  started = Date.now();
  timer = setTimeout(close, remaining);
  return el;
}

// Shows today's card once per local day, unless `quiet` is set or the learner has switched it off in Personalisation.
export function showDailyMotivation({ world, name, quiet = false, dismissMs = DISMISS_MS } = {}) {
  if (quiet || prefsOff()) return null;
  const today = todayLocal();
  if (storage.get() === today) return null;
  storage.set(today);
  return present({ world, name, dismissMs, date: today });
}

// Shows today's card now, even if it was already seen today (for a "Show today's message" button).
export function showMotivationNow({ world, name, dismissMs = DISMISS_MS } = {}) {
  const today = todayLocal();
  storage.set(today);
  return present({ world, name, dismissMs, date: today });
}
