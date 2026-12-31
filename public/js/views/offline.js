import {h,S,query,field,live,api,todayStr,safeFragment} from '../kit.js';
import {packHTML} from '../offline-pack.mjs';
import {clozeBlank,clozeFilled,hasCloze} from './study.js';

function plain(html){
  const frag=safeFragment(html);
  frag.querySelectorAll('br,p,div,li,h1,h2,h3,blockquote').forEach(el=>el.after('\n'));
  return frag.textContent.trim();
}
export function offlineView(){
  const subjects=S.subjects.filter(x=>!x.archived);
  const subject=subjects.find(x=>x.id===Number(query().subject))||subjects[0];
  const title=h('h1',null,'Offline study');
  if(!subject)return h('div',{class:'view stack'},title,h('a',{href:'#/academics'},'Add a subject to begin'));
  return live(()=>Promise.all([api.get('/api/subjects/'+subject.id+'/flashcards'),api.get('/api/notes?subject_id='+subject.id)]),([{cards},{notes}])=>{
    const picker=h('select',{onchange:e=>location.hash='#/offline?subject='+e.target.value},subjects.map(s=>h('option',{value:s.id,selected:s===subject},s.name)));
    const deck=h('select',{onchange:draw},h('option',{value:''},'All decks'),[...new Set(cards.map(c=>c.deck).filter(Boolean))].map(d=>h('option',{value:d},d)));
    const search=h('input',{type:'search',oninput:draw});
    const results=h('div',{class:'v7-material'}),status=h('p',{role:'status'});
    const chosen=new Set();
    const all=[...cards.filter(c=>!c.image_id).map(c=>({label:clozeBlank(c.front),c})),...notes.map(n=>({label:n.title,n}))];
    const filtered=()=>all.filter(x=>(!deck.value||x.c?.deck===deck.value)&&x.label.toLowerCase().includes(search.value.toLowerCase().trim()));
    const generate=h('button',{class:'btn',onclick:async()=>{
      generate.disabled=true;
      const selected=[...chosen];
      const data={name:subject.name,date:todayStr(),cards:[],notes:[]};
      try{
        const ids=[];
        for(const {c,n} of selected){
          if(c)data.cards.push({front:clozeBlank(c.front),back:hasCloze(c.front)?clozeFilled(c.front):c.back});
          else ids.push(n.id);
        }
        while(ids.length && results.isConnected){
          const batch=await api.get('/api/subjects/'+subject.id+'/offline-notes?ids='+ids.splice(0,10).join(','));
          for(const note of batch.notes)data.notes.push({title:note.title,body:plain(note.body)});
        }
        if(!results.isConnected)return;
        const url=URL.createObjectURL(new Blob([packHTML(data)],{type:'text/html;charset=utf-8'}));
        h('a',{href:url,download:'Lumen-offline-'+todayStr()+'.html'}).click();
        setTimeout(()=>URL.revokeObjectURL(url),30000);
        status.textContent='Pack ready. Open the downloaded HTML file in your browser.';
      }catch(e){status.textContent=e.message;}
      finally{generate.disabled=!chosen.size||chosen.size>200;}
    }},'Download offline pack');
    function update(){
      generate.disabled=!chosen.size||chosen.size>200;
      status.textContent=chosen.size+' selected across all filters · '+filtered().length+' matches'+(chosen.size>200?' · Choose up to 200':'');
    }
    function draw(){
      results.replaceChildren(...filtered().map(x=>h('label',null,h('input',{type:'checkbox',checked:chosen.has(x),onchange:e=>{
        if(e.target.checked)chosen.add(x);else chosen.delete(x);update();
      }}),h('span',null,h('b',null,x.c?'Card · ':'Note · '),x.label))));
      update();
    }
    draw();
    return h('div',{class:'view stack v7-offline'},title,
      h('p',null,'Download one self-contained HTML file. Review cards, retry misses and search your notes with no connection. Use Save progress file to resume later. The new file keeps the material, your place and missed cards. Typed answers stay on the page. Offline practice never changes your account.'),
      h('section',{class:'card stack'},field('Subject',picker),field('Deck',deck),field('Find a question or note title',search),
        h('div',{class:'row wrap'},h('button',{class:'btn sm soft',onclick:()=>{for(const x of filtered())if(chosen.size<200)chosen.add(x);draw();}},'Select matches up to 200'),
          h('button',{class:'btn sm ghost',onclick:()=>{chosen.clear();draw();}},'Clear selection')),
        results,!all.length?h('a',{href:'#/studio/recall?subject='+subject.id},'Make your first cards'):null,
        h('p',{class:'small muted'},'Text only. Picture cards and attachments are excluded. Shows your first 300 notes. Anyone with the file can read the selected material, even after you sign out.'),
        status,generate));
  });
}
