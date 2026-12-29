import {api,h,modal,field} from '../kit.js';
import {bibliography,styles} from '../research.mjs';

export async function submission(a){
  const path='/api/subjects/'+a.subject_id+'/';
  const [{drafts},{sources}]=await Promise.all([api.get(path+'writing'),api.get(path+'research')]);
  const draft=drafts.find(d=>d.assignment_id===a.id);
  const link=h('a',{class:'btn sm soft',href:'#/write?subject='+a.subject_id+'&assignment='+a.id,onclick:()=>close()},'Review draft');
  const root=h('div',{class:'stack v7-pack'});
  const close=modal('Prepare submission',root,{wide:true});
  if(!draft){root.append(h('p',null,'Save a linked draft before creating your package.'),link);return;}
  const picked=new Set();
  const style=h('select',{onchange:draw},styles.map(([v,name])=>h('option',{value:v},name)));
  const preview=h('p',{style:{whiteSpace:'pre-wrap'}});
  const contents=h('strong',{role:'status'});
  const choices=h('div',{class:'v7-material'},sources.map(source=>h('label',null,
    h('input',{type:'checkbox',onchange:e=>{if(e.target.checked)picked.add(source);else picked.delete(source);draw();}}),
    h('span',null,source.title,' · ',source.details.author||source.collection||'Unfiled'))));
  const error=h('p',{role:'alert'});
  const filter=h('input',{type:'search',oninput:()=>{
    const term=filter.value.toLowerCase().trim();
    sources.forEach((s,i)=>{choices.children[i].hidden=![s.title,s.details.author,s.collection].join(' ').toLowerCase().includes(term);});
  }});
  const download=h('button',{class:'btn',onclick:async()=>{
    download.disabled=true;
    try{
      const res=await fetch('/api/assignments/'+a.id+'/package',{method:'POST',headers:{'Content-Type':'application/json','X-Requested-With':'lumen'},
        body:JSON.stringify({revision:draft.revision,style:style.value,sources:[...picked].map(({id,revision})=>({id,revision}))})});
      if(!res.ok)throw Error((await res.json()).error||'Could not prepare package.');
      const url=URL.createObjectURL(await res.blob());
      h('a',{href:url,download:'Assignment-package.zip'}).click();
      setTimeout(()=>URL.revokeObjectURL(url),30000);close();
    }catch(e){error.textContent=e.message;download.disabled=false;}
  }},'Download ZIP');
  function draw(){
    contents.textContent=picked.size?'Assignment.docx + References.txt · '+picked.size+(picked.size===1?' reference':' references'):'Assignment.docx only';
    preview.textContent=picked.size?bibliography([...picked],style.value):'';
    download.disabled=picked.size>100;
    error.textContent=download.disabled?'Select up to 100 sources.':'';
  }
  const pending=a.checklist.filter(x=>!x.done);
  root.append(h('div',{class:'stack'},h('b',null,draft.title),link,
    pending.length?h('details',null,h('summary',null,pending.length+' unchecked submission '+(pending.length===1?'item':'items')),h('ul',null,pending.map(x=>h('li',null,x.label)))):null,
    sources.length?[field('Reference format',style),h('p',null,'Choose sources to include in a separate text bibliography. Check citation formatting before submitting.'),
      sources.length>5?field('Filter by title, author or collection',filter):null,choices,preview]:null,
    contents,h('p',{class:'small muted'},'This downloads the saved draft. Rubric scores, private notes and prior versions are excluded. Submit your work separately through your school.'),error,download));
  draw();
}
