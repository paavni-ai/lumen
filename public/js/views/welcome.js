import { practiceLauncher } from './practice-launcher.js';
// Public landing page shown to signed-out visitors before sign-in / sign-up.
// Entirely static and local: no external services, no tracker, no AI call. Uses the app's own artwork:
// the animated study room (scene.js), Lumi (companion.js) and the nine original worlds (worlds.js).
// Choosing a world previews it on this page only (html[data-world]); it is cleared on leaving and never saved.
import { demo } from './demo.js';
import { h, icon, storageNotice } from '../ui.js';
import { onLeave } from '../state.js';
import { WORLDS } from '../worlds.js';
import { roomArt, partOfDay } from '../scene.js';
import { lumiDressed } from '../companion.js';

const reduceMotion = () => !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);

const NAV = [
  ['lan-features', 'Features'],
  ['lan-worlds', 'Worlds'],
  ['lan-day', 'How it works'],
  ['lan-faq', 'FAQ'],
  ['lan-trust', 'About us'],
];

const CURRICULA = ['HSC', 'VCE', 'GCSE', 'A-Level', 'IB', 'CBSE', 'AP', 'University'];

const FEATURES = [
  ['Study Studio', 'pen', 'Notes that remember for you.', 'Write notes in your own words, turn them into flashcards, and let spaced review bring them back at the right time.', '#ff5fa2', '#ffe1ee'],
  ['Exam Centre', 'target', 'Practice exams without the guesswork.', 'Build papers from your own material, check answers against mark schemes, and keep a list of mistakes to beat.', '#f0544f', '#ffe3e1'],
  ['Academic Planner', 'cal', 'Plan exam week, one calm day at a time.', 'Break topics into small tasks, see what is due, and let the planner spread what is left over before the exam.', '#12b886', '#d6f5ea'],
  ['My Academics', 'book', 'Subjects, topics and goals in one place.', 'A tree of subjects and topics that every department shares, so you never enter the same thing twice.', '#2f7bff', '#dfeaff'],
  ['Performance Lab', 'chart', 'See what is actually working.', 'Honest progress from your own marks and reviews: what you know, where marks come from and what to revisit next.', '#4c5fd7', '#e2e6ff'],
  ['Resource Library', 'layers', 'Upload it once, find it again.', 'Bring in PDFs, slides, pictures and documents. Tag them, search them and attach them to your topics.', '#1fb5d4', '#d8f3fa'],
  ['Focus Room', 'timer', 'A quiet place to start.', 'A calm timer, gentle music, a focus flight to watch and one thought for today. Nothing shouts at you.', '#ff9a1f', '#ffecd0'],
  ['Play', 'play', 'A little fun that still helps.', 'Quiz yourself from your own cards or take a small break game. XP is just for fun and never touches your grades.', '#c026d3', '#fae8ff'],
  ['Personalisation', 'gear', 'Make studying feel like yours.', 'Nine worlds, themes, reading comfort, keyboard shortcuts and Lumi, all optional and easy to change.', '#6b7a99', '#e6e9f0'],
];

const TENETS = [
  ['flame', 'Earned, never bought', 'XP comes from real study: finishing a task, reviewing cards or fixing a mistake. No paid boosts and no chance mechanics.'],
  ['check', 'Streaks never punish', 'Miss a day and nothing breaks. Streak counts sit quietly off to the side, and you can hide the whole progression layer.'],
  ['spark', 'Calm by design', 'Gentle motion, no flashing, no ads and no leaderboards. Reduce motion turns decoration off while every feature keeps working.'],
];

const DAY = [
  ['Morning', 'Plan the day', 'Open the Planner and pick one clear next step. Tasks, subjects and exams all point at the same place.'],
  ['Afternoon', 'Make it stick', 'Write a note, turn it into flashcards, then let a quick quiz show what is sticking and what needs another look.'],
  ['On the bus', 'Review in a minute', 'Run through the cards that are due on your phone, or have your notes read aloud from Study Studio.'],
  ['Before bed', 'Wind down', 'A short Focus Room timer, then close the laptop knowing tomorrow is already planned.'],
];

const TRUST = [
  ['No ads, ever', 'Lumen exists to help you study, not to sell your attention.'],
  ['No AI required', 'Write your own cards, test your recall and track what you know without AI.'],
  ['Your data is yours', 'Export it or delete your account any time from Personalisation.'],
  ['Built for any curriculum', 'HSC, VCE, GCSE, A-level, IB, CBSE, AP, university and more.'],
];

export function welcomeView() {
  const part = partOfDay();
  let selected = 'none';
  const options = [{ key: 'none', name: 'Classic Lumen', tagline: 'The original calm study room.', swatch: ['#fbf8f4', '#6e60d5', '#ece9fd'] },
    ...WORLDS.filter((w) => w.key !== 'none')];
  const byKey = (key) => options.find((w) => w.key === key) || options[0];

  function scrollToId(id) {
    const el = document.getElementById(id);
    if (!el) return;
    el.tabIndex = -1;
    el.focus({ preventScroll: true });
    el.scrollIntoView({ behavior: reduceMotion() ? 'instant' : 'smooth', block: 'start' });
  }

  // ---- worlds preview ----
  const roomHost = h('div', { class: 'scene landing-room', 'data-part': part, 'data-mood': 'idle', 'aria-hidden': 'true' });
  const ctaLumi = h('div', { class: 'landing-cta-lumi', 'data-mood': 'idle', 'aria-hidden': 'true' });
  const status = h('p', { class: 'landing-world-status', role: 'status', 'aria-live': 'polite' }, 'Classic Lumen is on. Pick any world to try it across the page.');
  let ambient = null;

  function paintAmbient(key) {
    if (key === 'none') { if (ambient) { ambient.remove(); ambient = null; } return; }
    if (!ambient) {
      ambient = h('div', { class: 'world-ambient', 'aria-hidden': 'true' });
      for (let i = 0; i < 10; i++) ambient.append(h('i', { style: { '--x': (4 + i * 10 + (i % 3) * 2) + '%', '--d': (-i * 3.1).toFixed(1) + 's', '--t': (22 + (i % 5) * 4) + 's', '--s': (0.7 + (i % 4) * 0.18).toFixed(2) } }));
      document.body.append(ambient);
    }
    ambient.dataset.for = key;
  }

  function syncWorld() {
    const w = byKey(selected);
    const active = selected === 'none' ? null : selected;
    if (selected === 'none') delete document.documentElement.dataset.world;
    else document.documentElement.dataset.world = selected;
    for (const b of root.querySelectorAll('[data-world-pick]')) {
      const on = b.dataset.worldPick === selected;
      b.classList.toggle('on', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    }
    roomHost.replaceChildren(roomArt({ part, world: active }));
    ctaLumi.replaceChildren(lumiDressed(active));
    paintAmbient(selected);
    status.textContent = selected === 'none' ? 'Classic Lumen is on. Pick any world to try it across the page.' : w.name + ' is on. The colours, wallpaper, room and Lumi changed for this preview.';
  }
  function pickWorld(key) {
    if (key === selected) return;
    selected = key;
    syncWorld();
  }

  onLeave(() => {
    delete document.documentElement.dataset.world;
    if (ambient) { ambient.remove(); ambient = null; }
  });

  // ---- top bar ----
  const nav = h('nav', { class: 'landing-nav', 'aria-label': 'Main' },
    h('a', { class: 'brand landing-brand', href: '#/', onclick: (e) => { e.preventDefault(); window.scrollTo({ top: 0, behavior: reduceMotion() ? 'instant' : 'smooth' }); } },
      h('span', { class: 'logo' }, icon('spark', 20)), 'Lumen'),
    h('div', { class: 'landing-navlinks' }, NAV.map(([id, label]) => h('a', { href: '#' + id, class: 'landing-navlink', onclick: (e) => { e.preventDefault(); scrollToId(id); } }, label))),
    h('div', { class: 'landing-navactions' },
      h('a', { class: 'btn sm ghost', href: '#/login' }, 'Log in'),
      h('a', { class: 'btn sm', href: '#/register' }, 'Sign up')));

  // ---- hero ----
  const roomCard = h('div', { class: 'landing-room-card' },
    h('img', { class: 'landing-window', src: '/study-window.jpg', fetchpriority: 'high', alt: 'A cat naps on a stack of books beside a sunny window overlooking the hills.' }),
    h('button', { type: 'button', class: 'landing-room-cap', onclick: () => scrollToId('lan-worlds') },
      h('span', { class: 'landing-samples', 'aria-hidden': 'true' }, h('i'), h('i'), h('i')),
      'Try a study world', h('span', { 'aria-hidden': 'true' }, '↘')));

  const hero = h('header', { class: 'landing-hero' },
    h('div', { class: 'landing-hero-copy' },
      h('a', { class: 'landing-eyebrow landing-release', href:'#/whats-new' }, icon('spark', 15), 'What’s new in Lumen 7.0.1',h('span',{'aria-hidden':'true'},'→')),
      h('h1', null, 'Your study life, ', h('span', { class: 'landing-hl' }, 'in one place.')),
      h('p', { class: 'landing-lead' }, 'Plan your week, turn notes into flashcards and practise for exams in your own study space.'),
      h('div', { class: 'landing-ctas' },
        h('a', { class: 'btn landing-btn-lg landing-btn-main', href: '#/register' }, 'Sign up free', h('span', { class: 'landing-btn-arrow', 'aria-hidden': 'true' }, '→')),
        h('a', { class: 'btn ghost landing-btn-lg landing-login', href:'#/login' }, 'Log in')),
      h('div',{class:'landing-guest'},
        h('button', { type: 'button', class: 'practice-jump', onclick: () => scrollToId('lan-demo') }, 'Try a free demo'),
        h('a',{href:'#/recall',class:'practice-jump'},'Try Recall Lab'),
        h('button', { type: 'button', class: 'practice-jump','aria-label':'See the new practice tools', onclick: () => scrollToId('practice-tools') }, 'Practice tools ↓'))),
    h('div', { class: 'landing-hero-art' }, roomCard),
    h('ul', { class: 'landing-curriculum', 'aria-label': 'Built for these curricula' }, CURRICULA.map((c) => h('li', null, c))));

  // ---- sections ----
  const secHead = (id, kicker, title, sub) => h('div', { class: 'landing-sechead' },
    h('p', { class: 'landing-kicker' }, icon('spark', 13), kicker), h('h2', { id }, title), sub ? h('p', { class: 'landing-sub' }, sub) : null);

  const trial = h('section', { id: 'lan-demo', class: 'landing-section', 'aria-labelledby': 'demo-title' },
    secHead('demo-title', 'No account needed', 'Try three questions.', 'Pick a subject, check your reasoning and retry anything you missed.'), demo());
  const science = h('section', { id: 'lan-science', class: 'landing-section', 'aria-labelledby': 'science-title' },
    secHead('science-title', 'Learning science', 'Why practise this way?'),
    h('div', { class: 'landing-grid' }, [
      ['Recall before revealing', 'Try answering from memory. A review of 222 studies found that classroom quizzes generally improved learning.', 'https://pubmed.ncbi.nlm.nih.gov/33683913/', 'Yang et al.'],
      ['Space your reviews', 'Come back after a gap. A useful gap depends on how long you want to remember something.', 'https://pubmed.ncbi.nlm.nih.gov/19076480/', 'Cepeda et al.'],
      ['Look past the score', 'Read the explanation, then try another problem. The information in feedback matters.', 'https://www.frontiersin.org/journals/psychology/articles/10.3389/fpsyg.2019.03087/full', 'Wisniewski et al.']
    ].map(([title, text, href, author]) => h('article', { class: 'card stack' }, h('h3', null, title), h('p', null, text), h('a', { href, target: '_blank', rel: 'noopener noreferrer' }, 'Read ' + author + ' ↗')))));
  const faq = h('section', { id: 'lan-faq', class: 'landing-section landing-faq', 'aria-labelledby': 'faq-title' },
    secHead('faq-title', 'FAQ', 'Before you start'),
    [
      ['Can I try it for free?', 'Yes. Try the sample questions here, or create a free account to keep your own work.'],
      ['What should I add first?', 'Start with one subject and a question you missed recently. Add an exam date if you have one.'],
      ['Do I need an internet connection?', 'Download a text deck from Flashcards to practise offline. Your account needs a connection to the Lumen server. On a local installation, keep the server window open.'],
      ['Does Lumen predict my marks?', 'Progress estimates use your recorded practice. They cannot guarantee an exam result.']
    ].map(([q, a]) => h('details', null, h('summary', null, q), h('p', null, a))),
    h('button', { type: 'button', class: 'btn soft', onclick: () => scrollToId('lan-science') }, 'Explore the learning science'));

  const features = h('section', { class: 'landing-section', id: 'lan-features', 'aria-labelledby': 'lan-features-title' },
    secHead('lan-features-title', 'Everything you need', 'From your first note to your last exam.', 'Plan a brief, collect sources, draft your argument and take a practice pack offline.'),
    h('div', { class: 'landing-grid' }, FEATURES.map(([dept, ic, title, text, color, soft]) =>
      h('article', { class: 'landing-feature', style: { '--dept': color, '--dept-soft': soft } },
        h('div', { class: 'landing-feature-ico' }, icon(ic, 22)),
        h('p', { class: 'lf-kicker' }, dept),
        h('h3', null, title),
        h('p', null, text)))));

  const worlds = h('section', { class: 'landing-section', id: 'lan-worlds', 'aria-labelledby': 'lan-worlds-title' },
    secHead('lan-worlds-title', 'Make it yours', 'Pick a world and watch Lumen change.', 'Choose a theme to redecorate the room and give Lumi a new outfit. You can try all ten before you sign up.'),
    roomHost,
    h('div', { class: 'landing-worlds-wrap' },
      h('div', { class: 'landing-worlds', role: 'group', 'aria-label': 'Preview a world' }, options.map((w) => {
        const on = w.key === selected;
        return h('button', { type: 'button', class: 'landing-world' + (on ? ' on' : ''), 'data-world-pick': w.key, 'aria-pressed': on ? 'true' : 'false', onclick: () => pickWorld(w.key) },
          h('span', { class: 'lw-thumb' + (w.key === 'none' ? ' lw-classic' : ''), 'aria-hidden': 'true', style: w.key === 'none' ? null : { backgroundImage: 'url(/worlds/' + w.key + '.svg)' } },
            w.key === 'none' ? icon('spark', 28) : null,
            h('span', { class: 'lw-on' }, icon('check', 12), 'On')),
          h('span', { class: 'lw-name' }, w.name),
          h('span', { class: 'lw-tag' }, w.tagline),
          h('span', { class: 'world-swatches', 'aria-hidden': 'true' }, w.swatch.map((c) => h('i', { style: { background: c } }))));
      })),
      status));

  const tenets = h('section', { class: 'landing-section', 'aria-labelledby': 'lan-tenets-title' },
    secHead('lan-tenets-title', 'Stay motivated, without the pressure', 'Progress that feels good, never pushy.', 'Optional levels, quests and badges reward real study. They sit apart from your marks, never punish a missed day, and can be switched off completely.'),
    h('div', { class: 'landing-tenets' }, TENETS.map(([ic, title, text]) =>
      h('article', { class: 'landing-tenet' },
        h('div', { class: 'landing-tenet-ico' }, icon(ic, 21)),
        h('h3', null, title), h('p', null, text)))));

  const day = h('section', { class: 'landing-section', id: 'lan-day', 'aria-labelledby': 'lan-day-title' },
    secHead('lan-day-title', 'A day with Lumen', 'Small steps, all day long.', 'Not a productivity contest. Just a calm place to plan a little, learn a little and review a little.'),
    h('div', { class: 'landing-day' }, DAY.map(([when, title, text], i) =>
      h('article', { class: 'landing-moment' },
        h('p', { class: 'landing-moment-when' }, h('span', { class: 'landing-moment-num', 'aria-hidden': 'true' }, String(i + 1)), when),
        h('h3', null, title), h('p', null, text)))));

  const trust = h('section', { class: 'landing-section', id: 'lan-trust', 'aria-labelledby': 'lan-trust-title' },
    h('div', { class: 'landing-trust' },
      h('div', { class: 'landing-trust-deco', 'aria-hidden': 'true' },
        h('span', { class: 'lt-orb o1' }), h('span', { class: 'lt-orb o2' }),
        h('span', { class: 'lt-spark s1' }, icon('spark', 26)), h('span', { class: 'lt-spark s2' }, icon('spark', 15))),
      secHead('lan-trust-title', 'About us', 'Why we built Lumen', 'We built Lumen for students who sit down to revise and spend the first ten minutes finding their notes. Our goal is to put everything you need for your next study session in one place.'),
      h('div', { class: 'landing-trust-grid' }, TRUST.map(([title, text]) =>
        h('div', { class: 'landing-trust-item' },
          h('span', { class: 'landing-trust-ico' }, icon('check', 18)),
          h('div', null, h('h3', null, title), h('p', null, text)))))));

  const finalCta = h('section', { class: 'landing-final', 'aria-labelledby': 'lan-final-title' },
    h('span', { class: 'landing-final-deco f1', 'aria-hidden': 'true' }, icon('spark', 28)),
    h('span', { class: 'landing-final-deco f2', 'aria-hidden': 'true' }, icon('spark', 18)),
    ctaLumi,
    h('h2', { id: 'lan-final-title' }, 'Ready for a calmer way to study?'),
    h('p', null, 'Start free with one subject. Add notes, cards and a plan at your own pace.'),
    h('div', { class: 'landing-ctas' },
      h('a', { class: 'btn landing-btn-lg landing-btn-main', href: '#/register' }, 'Start for free', h('span', { class: 'landing-btn-arrow', 'aria-hidden': 'true' }, '→')),
      h('a', { class: 'btn ghost landing-btn-lg', href: '#/login' }, 'I already have an account')));

  const foot = h('footer', { class: 'landing-foot' },
    h('span', { class: 'landing-foot-brand' }, h('span', { class: 'logo' }, icon('spark', 16)), 'Lumen · Your whole study life, in one cosy place.'),
    h('span', null, h('a', { href: '/privacy.html', target: '_blank', rel: 'noopener' }, 'Privacy notice')));

  const wrap = h('div', { class: 'landing-wrap' }, nav, hero, practiceLauncher(null, () => scrollToId('lan-demo')), trial, features, worlds, day, science, tenets, trust, faq, finalCta, foot);
  const root = h('div', { class: 'landing' }, wrap);
  syncWorld();

  storageNotice(root,bar=>wrap.insertBefore(bar,nav.nextSibling));

  return root;
}
