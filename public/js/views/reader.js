import {cardButton} from './notebook.js';
import {pdfDesk} from './pdf-desk.js';
import {h,api,query,live,field,toast} from '../kit.js';

export function readerView(){
  const {subject,doc,step}=query();
  const url='/api/documents/'+Number(doc);
  let pdf=null,index=null,filter='';
  return live(()=>doc?Promise.all([api.get(url),api.get(url+'/annotations')]):api.get('/api/library'+(subject?'?subject_id='+encodeURIComponent(subject):'')),(data,reload)=>{
    const home='#/reader'+(subject?'?subject='+encodeURIComponent(subject):'');
    const title=h('h1',null,'Reading desk');
    const notebook=h('a',{class:'btn soft sm',href:'#/notebook'+(subject?'?subject='+encodeURIComponent(subject):'')},'Reading notebook');
    const library=h('a',{href:'#/library'},'Open library');
    if(!doc)return h('div',{class:'view stack reading'},title,h('p',null,'Choose a document to highlight its extracted text. Your original file stays unchanged.'),h('div',{class:'row wrap'},notebook,library),
      data.documents.length?data.documents.map(x=>h('a',{class:'card',href:home+(subject?'&':'?')+'doc='+x.id+(step?'&step='+encodeURIComponent(step):'')},x.title||x.filename)):h('p',null,'Upload a text document or searchable PDF to get started.'));
    const [{document:d,text},{notes}]=data;
    if(index===null)index=Math.max(0,text.findIndex(x=>x.unit===Number(query().unit)));
    const current=text[index]||text[0];
    const article=h('article',{tabindex:0});
    const comment=h('textarea',{maxlength:2000,rows:3});
    const color=h('select',null,['gold','mint','rose'].map(x=>h('option',{value:x},x)));
    let selected=null;
    const preview=h('p',{role:'status'},'Select text above or use the whole passage button.');
    function choose(x){
      selected=x;preview.textContent=x.quote.slice(0,180)+(x.quote.length>180?'…':'');
      comment.value=x.comment||'';color.value=x.color||'gold';
    }
    function selection(){
      const s=window.getSelection();
      if(!s.rangeCount||s.isCollapsed)return;
      const range=s.getRangeAt(0);
      if(!article.contains(range.commonAncestorContainer))return;
      const prefix=document.createRange();prefix.selectNodeContents(article);
      prefix.setEnd(range.startContainer,range.startOffset);
      const quote=range.toString();
      if(!quote.trim()||quote.length>2000){selected=null;preview.textContent='Select 1 to 2,000 characters.';return;}
      choose({quote,unit:current.unit,position:prefix.toString().length});
    }
    article.addEventListener('pointerup',selection);
    article.addEventListener('keyup',selection);
    article.addEventListener('touchend',()=>setTimeout(selection,100));
    if(current){
      let cursor=0;
      for(const n of notes.filter(x=>x.unit===current.unit)){
        const end=n.position+n.quote.length;
        if(current.text.slice(n.position,end)!==n.quote||end<=cursor)continue;
        if(n.position>cursor)article.append(current.text.slice(cursor,n.position));
        article.append(h('mark',{class:n.color,title:n.comment},current.text.slice(Math.max(cursor,n.position),end)));
        cursor=end;
      }
      article.append(current.text.slice(cursor));
    }
    async function change(fn){
      try{await fn();await reload();}catch(e){toast(e.message);}
    }
    const results=h('div',{class:'stack'});
    function draw(){
      const matches=notes.filter(n=>(n.quote+' '+n.comment).toLowerCase().includes(filter.toLowerCase()));
      results.replaceChildren(...matches.map(n=>h('section',{class:'card'},h('b',null,(d.unit_label||'Part')+' '+n.unit),
        h('p',null,h('mark',{class:n.color},n.quote)),h('p',null,n.comment),h('div',{class:'controls row wrap'},
          cardButton({...n,subject_id:d.subject_id,title:d.title||d.filename,unit_label:d.unit_label}),
          h('button',{class:'btn sm soft',onclick:()=>{choose(n);comment.focus();}},'Edit note'),
          h('button',{class:'btn sm ghost',onclick:()=>change(()=>api.del(url+'/annotations/'+n.id))},'Remove highlight')))));
      if(!matches.length)results.append('No matching highlights.');
    }
    draw();
    return h('div',{class:'view stack reading'},title,h('h2',null,d.title||d.filename),
      h('div',{class:'controls row wrap'},h('a',{href:home},'Choose another file'),notebook,library,
        h('a',{href:'#/queue?tool=reader&subject='+d.subject_id+'&doc='+d.id},'Add to study queue'),h('a',{href:url+'/file'},'Download original')),
      d.ftype==='pdf'?(pdf ||= pdfDesk(url,Number(query().page))):null,
      current?h('div',{class:'card stack controls'},
        field('Extracted text',h('select',{onchange:e=>{index=Number(e.target.value);reload();}},text.map((x,i)=>h('option',{value:i,selected:x===current},(d.unit_label||'Part')+' '+x.unit)))),
        article,h('button',{class:'btn ghost sm',onclick:()=>choose({unit:current.unit,position:0,quote:current.text.slice(0,2000)})},current.text.length>2000?'Use first 2,000 characters':'Use whole passage'),
        preview,field('Note',comment),field('Highlight colour',color),
        h('button',{class:'btn',onclick:()=>selected?change(()=>api.post(url+'/annotations',{unit:selected.unit,position:selected.position,quote:selected.quote,comment:comment.value,color:color.value})):toast('Select a passage first.')},'Save highlight')):
        h('p',null,'No extracted text available. Check processing in the library or use a searchable document.'),
      h('h2',null,'Highlights · '+notes.length),h('div',{class:'controls row wrap'},field('Search highlights',h('input',{type:'search',value:filter,oninput:e=>{filter=e.target.value;draw();}})),
        h('button',{class:'btn soft',onclick:()=>window.print()},'Print highlights')),results);
  });
}
