import { api } from '../kit.js';
import { clozeBlank, clozeFilled, hasCloze } from './study.js';
import { bookletRows } from '../pathway-booklet.mjs';

// Both paper and guided practice draw from the same subject and selected bank.
export async function material(plan, {graph, cards}, bank) {
  const [{ mistakes }, { questions }] = await Promise.all([
    api.get('/api/mistakes?subject_id=' + graph.subject.id + '&status=open'),
    bank ? api.get('/api/banks/' + bank.id + '/questions') : { questions:[] }
  ]);
  const deck = cards.cards.map(c => ({
    ...c, prompt:clozeBlank(c.front), answer:hasCloze(c.front) ? clozeFilled(c.front) : c.back,
    overdue:c.last_reviewed && c.due_at <= cards.today
  }));
  return bookletRows(plan, deck, mistakes, questions);
}
