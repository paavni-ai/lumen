import {h,S,api,modal,field,query,toast} from '../kit.js';

function reference(n){
  return n.title+' · '+(n.kind==='page'?'Page':n.unit_label||'Part')+' '+n.unit;
}
export function cardButton(note){
  return h('button',{class:'btn sm soft',onclick:()=>makeCard(note)},'Make flashcard');
}
function makeCard(n){
  const source=reference(n);
  const front=h('textarea',{rows:3,maxlength:1000,required:true,value:n.quote&&n.comment.length<=1000?n.comment:''});
  const back=h('textarea',{rows:4,maxlength:2000,required:true,value:n.quote||n.comment});
  const deck=h('input',{maxlength:60,value:'Reading notes'});
  const error=h('p',{role:'alert'});
  const submit=h('button',{type:'submit',class:'btn'},'Save flashcard');
  const form=h('form',{class:'stack',onsubmit:async e=>{
    e.preventDefault();
    submit.disabled=true;
    try{
      await api.post('/api/subjects/'+n.subject_id+'/flashcards',{front:front.value,back:back.value,deck:deck.value});
      close();toast('Flashcard saved');
    }catch(e){error.textContent=e.message;submit.disabled=false;}
  }},h('p',{class:'muted small'},source),field('Question',front),field('Answer',back),field('Deck',deck),error,submit);
  const close=modal('Create a flashcard',form);
}
function download(items){
  const text=items.map(n=>[n.subject+' / '+reference(n),n.quote,n.comment].filter(Boolean).join('\n')).join('\n\n———\n\n');
  const url=URL.createObjectURL(new Blob([text],{type:'text/plain;charset=utf-8'}));
  h('a',{href:url,download:'Lumen reading notes.txt'}).click();
  setTimeout(()=>URL.revokeObjectURL(url),2000);
}
export function notebookView(){
  const initial=Number(query().subject);
  let offset=0,seq=0,timer;
  const subject=h('select',{onchange:reset},h('option',{value:''},'All subjects'),S.subjects.map(s=>h('option',{value:s.id,selected:s.id===initial},s.name)));
  const search=h('input',{type:'search',maxlength:160,placeholder:'Passage, note or file',oninput:()=>{
    clearTimeout(timer);seq++;timer=setTimeout(reset,180);
  }});
  const select=(all,entries)=>h('select',{onchange:reset},h('option',{value:''},all),entries.map(([v,name])=>h('option',{value:v},name)));
  const color=select('All colours',[['gold','Gold'],['mint','Mint'],['rose','Rose']]);
  const kind=select('All highlights',[['text','Text'],['page','PDF areas']]);
  const content=h('div',{class:'stack'}),status=h('p',{role:'status'}),controls=h('div',{class:'row wrap controls'});
  function reset(){offset=0;load();}
  async function load(){
    const my=++seq;
    const params=new URLSearchParams({subject:subject.value,color:color.value,kind:kind.value,q:search.value,offset});
    content.replaceChildren();controls.replaceChildren();status.textContent='Finding notes…';
    try{
      const {items,more}=await api.get('/api/reading-notebook?'+params);
      if(my!==seq)return;
      status.textContent=items.length?'Showing '+(offset+1)+'–'+(offset+items.length)+(more?' · More available':''):'No highlights found. Try a different filter or annotate a file in Reading desk.';
      if(offset)controls.append(h('button',{class:'btn sm ghost',onclick:()=>{offset-=40;load();}},'Previous 40'));
      if(more)controls.append(h('button',{class:'btn sm ghost',onclick:()=>{offset+=40;load();}},'Next 40'));
      if(items.length)controls.append(h('button',{class:'btn sm soft',onclick:()=>download(items)},'Download displayed notes'),
        h('button',{class:'btn sm ghost',onclick:()=>window.print()},'Print displayed notes'));
      for(const n of items){
        const params=new URLSearchParams({doc:n.document_id,subject:n.subject_id,[n.kind==='page'?'page':'unit']:n.unit});
        content.append(h('section',{class:'card stack notebook-entry'},h('b',null,n.subject+' · '+reference(n)),
          h('div',null,h('mark',{class:n.color},n.quote||'PDF area · '+n.color)),
          n.comment?h('p',null,n.comment):null,
          h('div',{class:'row wrap controls'},h('a',{class:'btn sm ghost',href:'#/reader?'+params},'Open source'),cardButton(n))));
      }
    }catch(e){if(my===seq)status.textContent=e.message;}
  }
  load();
  return h('div',{class:'view stack reading notebook'},h('h1',null,'Reading notebook'),
    h('div',{class:'card stack controls'},h('a',{href:'#/reader'},'Back to Reading desk'),field('Search notes',search),
      h('div',{class:'sq-fields'},field('Subject',subject),field('Type',kind),field('Colour',color))),status,controls,content);
}
