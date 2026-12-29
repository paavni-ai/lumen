// Play hub: gamified quizzes built from your own material, and short games to blow off steam.
// Optional and private, like all of the gamification layer: nothing here changes a grade.
import { h, icon, pageHead, tabsBar, emptyState } from '../kit.js';

const TABS = [['quiz', 'Quiz'], ['games', 'Games']];
export function playView(parts) {
  const tab = parts[0] === 'games' ? 'games' : 'quiz';
  const body = h('div', { class: 'stack', style: { gap: '18px' } }, h('div', { class: 'spinner', style: { margin: '30px auto' } }));
  const root = h('div', { class: 'view stack', style: { gap: '18px' } },
    pageHead({ dept: 'play', title: 'Play', sub: 'Quizzes from your own cards and questions, and short games for a breather. Optional, and never part of your grades.', actions: [h('a',{class:'btn soft',href:'#/arcade'},'Study arcade')] }),
    tabsBar(TABS, tab, '#/play'), body);
  const load = tab === 'games' ? import('./games.js').then((m) => m.gamesView(parts.slice(1))) : import('./quiz.js').then((m) => m.quizView(parts.slice(1)));
  load.then((node) => body.replaceChildren(node), () => body.replaceChildren(emptyState('play', 'Coming soon', 'This part of Play is still being built.')));
  return root;
}
