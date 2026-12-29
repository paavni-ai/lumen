import {h,live,api,S,field,query} from '../kit.js';
import {playable,shuffle,newRound} from '../pairs.mjs';

const example=[
  ['Evaporation','Liquid becomes gas'],['Condensation','Gas becomes liquid'],
  ['Melting','Solid becomes liquid'],['Freezing','Liquid becomes solid'],
  ['Sublimation','Solid becomes gas'],['Deposition','Gas becomes solid']
].map(([front,back])=>({front,back}));
const button=(text,fn)=>h('button',{class:'btn soft sm',onclick:fn},text);

export function pairsView(){
  const subjects=S.subjects.filter(x=>!x.archived);
  const subject=subjects.find(s=>s.id===Number(query().subject))||subjects[0];
  const sample=!subject||query().sample==='1';
  return live(()=>sample?{cards:example}:api.get('/api/subjects/'+subject.id+'/flashcards'),({cards})=>{
    const select=h('select',{onchange:e=>location.hash='#/pairs?'+(e.target.value==='sample'?'sample=1':'subject='+e.target.value)},
      subjects.map(x=>h('option',{value:x.id,selected:x===subject&&!sample},x.name)),h('option',{value:'sample',selected:sample},'Example · States of matter'));
    const deck=h('select',{onchange:setup},h('option',{value:''},'All decks'),
      [...new Set(cards.map(x=>x.deck).filter(Boolean))].sort().map(v=>h('option',{value:v},v)));
    const size=h('select',{onchange:setup},[4,6,8].map(n=>h('option',{value:n},'Up to '+n+' pairs')));
    const panel=h('div',{class:'card stack pair-panel'});
    const controls=h('div',{class:'sq-fields'},field('Card source',select),field('Match deck',deck),field('Round size',size));
    let pool;
    function setup(){
      controls.hidden=false;
      pool=playable(cards.filter(c=>!deck.value||c.deck===deck.value));
      panel.replaceChildren(h('h2',null,pool.length+' playable pairs'),
        h('p',null,'Select a question and its answer in either order. Match every pair to finish.'),
        pool.length>=2?button('Start matching',start):h('div',{class:'stack'},
          h('p',null,'Choose a different deck or add at least two distinct text pairs.'),
          h('a',{href:'#/pairs?sample=1'},'Play the example')),
        h('p',{class:'small muted'},'Each side needs a unique answer of up to 140 characters. Pictures, fill-in blanks and ambiguous matches are skipped.'));
    }
    function start(){play(shuffle(pool).slice(0,Number(size.value)));}
    function play(round){
      controls.hidden=true;
      const game=newRound(round);
      const progress=h('b',null,'0 of '+round.length+' matched');
      const status=h('p',{role:'status'},'Choose any tile.');
      const grid=h('div',{class:'pairs-grid'});
      const selected={front:null,back:null};
      function tile(c,side){
        const el=h('button',{class:'pair-tile','aria-pressed':'false',onclick:()=>{
          const old=selected[side];
          old?.el.setAttribute('aria-pressed','false');
          selected[side]=old?.el===el?null:{el,c};
          el.setAttribute('aria-pressed',String(!!selected[side]));
          const {front,back}=selected;
          if(!front||!back){
            status.textContent=front?'Choose an answer.':back?'Choose a question.':'Choose any tile.';
            return;
          }
          const right=game.tryPair(front.c,back.c);
          for(const item of [front,back]){
            item.el.setAttribute('aria-pressed','false');
            if(right){item.el.disabled=true;item.el.prepend('✓ ');}
          }
          selected.front=selected.back=null;
          status.textContent=right?'Correct. Choose another pair.':'Those don’t match. Try another combination.';
          progress.textContent=game.count+' of '+round.length+' matched · '+game.attempts+' attempts';
          if(game.count===round.length){
            const result=h('h2',{tabindex:-1},'Round complete');
            panel.replaceChildren(result,progress,h('p',null,game.retry.length?game.retry.length+' pairs were involved in a miss.':'Every match was correct.'),
              h('div',{class:'row wrap'},game.retry.length?button('Retry missed pairs',()=>play(shuffle(game.retry))):null,
                button('New round',start),button('Change cards',setup)),
              h('ol',null,round.map(x=>h('li',null,h('b',null,x.front),' — ',x.back))));
            result.focus();
          }else if(right)grid.querySelector('button:not(:disabled)').focus({preventScroll:true});
        }},c[side]);
        return el;
      }
      for(const side of ['front','back']){
        const title=side==='front'?'Questions':'Answers';
        grid.append(h('div',{class:'pair-column',role:'group','aria-label':title},h('h2',null,title),
          (side==='front'?round:shuffle(round)).map(c=>tile(c,side))));
      }
      panel.replaceChildren(h('div',{class:'row wrap between'},progress,button('Change cards',setup)),status,grid);
      grid.querySelector('button').focus();
    }
    setup();
    return h('div',{class:'view stack pairs-view'},h('h1',null,'Match pairs'),
      h('p',{class:'muted'},'Practise at your own pace. Matches don’t change grades or review dates.'),controls,panel,
      !sample?h('a',{href:'#/decks?subject='+subject.id},'Manage these cards'):null);
  });
}
