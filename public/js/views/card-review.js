import { h, api, live, pageHead, field, query, niceDay, emptyState } from '../kit.js';
import { go } from '../state.js';
import { studyMode, clozeBlank } from './study.js';

const modes = [
  ['balanced','Recommended','Overdue first, then due today, then unseen. Subjects take turns within each group.'],
  ['due','Due only','Review scheduled cards without introducing new ones.'],
  ['tricky','Tricky cards','Due cards you forgot at least twice, or felt certain about on a recent miss.'],
  ['new','Unseen only','Meet new material without repeating previous cards.']
];
const option = (value,label,current) => h('option',{value,selected:String(current)===String(value)},label);
const link = (href,text) => h('a',{class:'btn soft sm',href},text);
const weekday = day => new Date(day+'T12:00:00').toLocaleDateString(undefined,{weekday:'short'});
function reason(c,day) {
  const parts=[c.kind==='new'?'Unseen':c.kind==='overdue'?'Due '+niceDay(c.due_at):'Due today'];
  if(c.blind) parts.push('Missed when certain');
  if(c.lapses) parts.push(c.lapses+' previous '+(c.lapses===1?'miss':'misses'));
  if(c.exam_date && c.exam_date>=day) parts.push('Exam '+niceDay(c.exam_date));
  return parts.join(' · ');
}

export function cardReview() {
  const q=query();
  const sid=Number(q.subject)||0;
  const [mode,,description]=modes.find(([key])=>key===q.mode)||modes[0];
  const limit=['5','10','20'].includes(q.limit)?q.limit:'10';
  function route(subject=sid,type=mode,size=limit) {
    return '?mode='+type+'&limit='+size+(subject?'&subject='+subject:'')+(q.step&&Number(subject)===sid?'&step='+encodeURIComponent(q.step):'');
  }
  const base='#/review';
  const root=h('div',{class:'view stack cr-view'});
  root.append(pageHead({dept:'studio',title:'Card review',sub:'Choose a short round across your subjects or focus on one exam.',
    actions:[link('#/studio/cards'+(sid?'?subject='+sid:''),'Manage cards'),link('#/planner/smart','Smart plan')]}));
  root.append(live(()=>api.get('/api/card-review'+route()),data=>{
    const {days,day,subjects,totals,breakdown,queue}=data;
    if(!subjects.length) return emptyState('pen','Start with a subject','Add a subject, then create cards from your notes.',link('#/academics','Add subject'));
    const subject=h('select',{onchange:e=>go(base+route(e.target.value))},option('','All active subjects',sid||''),
      subjects.map(s=>option(s.id,[s.name,s.course].filter(Boolean).join(' · '),sid)));
    const length=h('select',{onchange:e=>go(base+route(sid,mode,e.target.value))},[5,10,20].map(n=>option(n,'Up to '+n+' cards',limit)));
    const controls=h('div',{class:'card stack'},
      h('div',{class:'cr-options'},field('Review subject',subject),field('Round size',length)),
      h('div',{class:'row wrap',role:'group','aria-label':'Review type'},modes.map(([value,label])=>
        h('a',{class:'chip'+(mode===value?' on':''),href:base+route(sid,value),'aria-current':mode===value?'page':null},label))),
      h('p',{class:'small muted'},description));
    const hero=h('div',{class:'cr-hero'},
      [[totals.due,'Due now'],[totals.overdue,'Overdue'],[totals.tricky,'Tricky and due'],[totals.fresh,'Unseen']].map(([n,label])=>
        h('div',null,h('b',null,String(n)),h('span',null,label))));
    const max=Math.max(1,...days.map(d=>d.count));
    const forecast=h('section',{class:'card stack'},h('h2',null,'Next seven days'),
      h('div',{class:'cr-days'},days.map((d,i)=>h('div',{title:d.date},
        h('b',null,String(d.count)),h('div',{class:'cr-track'},h('span',{style:{height:(d.count/max*100)+'%'}})),
        h('span',null,i?weekday(d.date):'Today')))),
      h('p',{class:'muted small'},'Today includes overdue reviews. Future counts reflect current dates and change when you rate cards.'));
    const panel=h('div',{class:'stack'});
    const browse=h('div',{class:'stack'},hero,controls);
    if(queue.length) {
      const selected=subjects.find(s=>s.id===sid);
      const begin=()=>{
        const study=studyMode(queue,()=>go(location.hash),'Back to review',selected?.exam_date>day?selected.exam_date:null);
        panel.replaceChildren(study);
        window.scrollTo(0,0);
        const title=root.querySelector('h1');
        title.tabIndex=-1;
        title.focus();
      };
      browse.append(h('section',{class:'card stack cr-list'},
        h('div',{class:'row between wrap'},h('h2',null,'Your round'),
          h('button',{class:'btn',type:'button',onclick:begin},'Review '+queue.length+(queue.length===1?' card':' cards'))),
        h('p',{class:'small muted'},'Exams in the next seven days get priority within each group. Rating a card updates its next review date.'),
        h('ol',null,queue.map(c=>h('li',null,
          h('b',null,c.subject_name+(c.topic?' · '+c.topic:'')),h('div',null,clozeBlank(c.front)),
          h('span',{class:'small muted'},reason(c,day)))))));
    } else {
      browse.append(h('section',{class:'card stack'},h('h2',null,totals.total?'Nothing in this round':'Add your first cards'),
        h('p',null,totals.total?'Try a different filter or return when more cards are due.':'Turn a saved note or pasted text into a deck.'),
        h('div',{class:'row wrap'},mode!=='balanced'?link(base+route(sid,'balanced'),'Recommended round'):null,
          link('#/studio/recall'+(sid?'?subject='+sid:''),'Open Recall Lab'))));
    }
    browse.append(forecast);
    if(!sid&&breakdown.length)browse.append(h('section',{class:'card stack'},h('h2',null,'By subject'),breakdown.map(s=>
      h('a',{class:'cr-subject',href:base+route(s.id)},h('b',null,[s.name,s.course].filter(Boolean).join(' · ')),
        h('span',null,s.due+' due · '+s.fresh+' unseen →')))));
    panel.append(browse);
    return panel;
  }));
  return root;
}
