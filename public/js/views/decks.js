import {studyMode,clozeBlank} from './study.js';
import {csvText} from '../recall.mjs';
import {h,S,api,query,live,field,toast} from '../kit.js';

export function decksView(){
  const subjects=S.subjects.filter(x=>!x.archived);
  const subject=subjects.find(x=>x.id===Number(query().subject))||subjects[0];
  if(!subject)return h('div',{class:'view card'},h('h1',null,'Deck manager'),h('a',{href:'#/academics'},'Add a subject to begin'));
  const url='/api/subjects/'+subject.id+'/flashcards';
  let undo=[];
  return live(()=>api.get(url),({cards,today,blindSpots},reload)=>{
    const chosen=new Set();
    const picker=h('select',{onchange:e=>location.hash='#/decks?subject='+e.target.value},subjects.map(s=>h('option',{value:s.id,selected:s===subject},s.name)));
    const search=h('input',{type:'search',placeholder:'Question, answer, topic or deck',oninput:draw});
    const list=h('div',{class:'batch-list'}), count=h('p',{role:'status'});
    const deck=h('input',{type:'text',maxlength:60,placeholder:'Leave unchanged'});
    const topic=h('input',{type:'text',maxlength:120,placeholder:'Leave unchanged'});
    const difficulty=h('select',null,h('option',{value:''},'Leave unchanged'),['easy','medium','hard'].map(x=>h('option',{value:x},x)));
    const clearDeck=h('input',{type:'checkbox',onchange:()=>deck.disabled=clearDeck.checked});
    const clearTopic=h('input',{type:'checkbox',onchange:()=>topic.disabled=clearTopic.checked});
    const flagged=new Set(blindSpots);
    const normalize=s=>s.normalize('NFC').trim().replace(/\s+/g,' ').toLowerCase();
    const seen=new Map();
    for(const c of cards){
      const key=normalize(c.front);
      seen.set(key,(seen.get(key)||0)+1);
    }
    const deckNames=[...new Set(cards.map(c=>c.deck).filter(Boolean))].sort();
    const filter=h('select',{onchange:draw},h('option',{value:''},'Every deck'),h('option',{value:'none'},'Unassigned'),
      deckNames.map((name,i)=>h('option',{value:String(i)},name)));
    const groups=[
      ['All cards',()=>true],['Due now',c=>c.last_reviewed&&c.due_at<=today],['Unreviewed',c=>!c.last_reviewed],
      ['Repeated misses',c=>c.lapses>=2],['Confident misses',c=>flagged.has(c.id)],
      ['Repeated questions',c=>seen.get(normalize(c.front))>1],['With pictures',c=>!!c.image_id],
      ['Selected only',c=>chosen.has(c.id)]
    ];
    const linked=Number(query().card);
    if(linked)groups.push(['Linked card',c=>c.id===linked]);
    const status=h('select',{onchange:draw},groups.map(([name],i)=>h('option',{value:i},name)));
    if(linked)status.value=String(groups.length-1);
    const visible=()=>{
      const q=normalize(search.value);
      return cards.filter(c=>(!filter.value||(filter.value==='none'?!c.deck:c.deck===deckNames[Number(filter.value)]))&&
        groups[Number(status.value)][1](c)&&normalize([c.front,c.back,c.deck,c.topic].join(' ')).includes(q));
    };
    const selected=()=>cards.filter(c=>chosen.has(c.id));
    const download=h('button',{class:'btn sm ghost',onclick:()=>{
      const csv=['front,back,topic,deck',...selected().map(c=>csvText([c],c.topic||'',c.deck||'').split('\r\n').slice(1).join('\r\n'))].join('\r\n');
      const url=URL.createObjectURL(new Blob(['\uFEFF',csv],{type:'text/csv;charset=utf-8'}));
      h('a',{href:url,download:'Selected cards.csv'}).click();
      setTimeout(()=>URL.revokeObjectURL(url),2000);
    }},'Download text CSV');
    const session=h('div',{class:'stack'});
    const study=h('button',{class:'btn sm soft',onclick:()=>{
      const round=studyMode(selected(),reload,'Back to deck manager',subject.exam_date>today?subject.exam_date:null);
      session.replaceChildren(round);session.scrollIntoView({block:'start'});
    }},'Study selected');
    const conceal=h('input',{type:'checkbox',onchange:draw});

    const apply=h('button',{class:'btn',onclick:()=>{
      const changes=cards.filter(c=>chosen.has(c.id)).map(({id,topic:t,deck:d,difficulty:f})=>({
        id,before:{topic:t,deck:d,difficulty:f},after:{topic:clearTopic.checked?null:topic.value.trim()||t,deck:clearDeck.checked?null:deck.value.trim()||d,difficulty:difficulty.value||f}
      })).filter(x=>JSON.stringify(x.before)!==JSON.stringify(x.after));
      if(!changes.length)return toast('Choose a change first.');
      save(changes);
    }},'Apply changes');
    const revert=h('button',{class:'btn ghost',onclick:()=>save(undo,true)},'Undo last batch');
    let busy=false;
    async function save(changes,reversing=false){
      if(busy)return;
      busy=true;
      try{
        await api.post(url+'/bulk',{changes});
        undo=reversing?[]:changes.map(({id,before,after})=>({id,before:after,after:before}));
        toast(reversing?'Batch undone':changes.length+' cards updated');
        await reload();
      }catch(e){toast(e.message);}finally{busy=false;}
    }
    function update(){
      const matches=visible(),hidden=chosen.size-matches.filter(c=>chosen.has(c.id)).length;
      count.textContent=chosen.size+' selected · '+matches.length+' matches'+(hidden?' · '+hidden+' selected outside this filter':'');
      study.disabled=download.disabled=!chosen.size||chosen.size>500;
      apply.disabled=!chosen.size||chosen.size>500;
    }
    function draw(){
      list.replaceChildren(...visible().map(c=>h('label',null,h('input',{type:'checkbox',checked:chosen.has(c.id),onchange:e=>{if(e.target.checked)chosen.add(c.id);else chosen.delete(c.id);if(status.value==='7')draw();else update();}}),
        h('span',null,h('b',null,conceal.checked?clozeBlank(c.front):c.front),h('div',{class:'small muted'},[c.deck||'No deck',c.topic,c.difficulty].filter(Boolean).join(' · '))))));
      update();
    }
    draw();
    session.append(h('div',{class:'view stack batch'},h('h1',null,'Deck manager'),field('Subject',picker),h('a',{href:'#/pairs?subject='+subject.id},'Play Match pairs'),
      undo.length?revert:null,
      !cards.length?h('a',{href:'#/studio/recall?subject='+subject.id},'Create your first cards in Recall Lab'):
      [h('div',{class:'card stack'},field('Filter cards',search),h('div',{class:'row wrap'},field('Deck filter',filter),field('Study status',status)),
        h('label',null,conceal,' Hide fill-in answers'),h('div',{class:'row wrap'},
        h('button',{class:'btn soft sm',onclick:()=>{visible().forEach(c=>{if(chosen.size<500)chosen.add(c.id);});draw();}},'Select matches (up to 500)'),
        h('button',{class:'btn ghost sm',onclick:()=>{chosen.clear();draw();}},'Clear selection')),count,list,h('div',{class:'row wrap'},study,download),
        h('p',{class:'muted small'},'Reviews update your schedule. CSV includes questions, answers, topics and decks.')),
      h('div',{class:'card stack'},h('h2',null,'Edit selected cards'),field('New deck',deck),h('label',null,clearDeck,' Remove deck'),
        field('New topic',topic),h('label',null,clearTopic,' Remove topic'),field('Difficulty',difficulty),
        h('p',{class:'small muted'},'Review dates and history stay the same. Undo is available until you leave this page.'),apply)]));
    return session;
  });
}
