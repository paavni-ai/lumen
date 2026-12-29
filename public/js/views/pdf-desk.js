import {h,api,field,toast} from '../kit.js';
import {onLeave} from '../state.js';

export function pdfDesk(url,initial){
  const root=h('section',{class:'card stack pdf-desk'});
  const endpoint=url+'/regions';
  const status=h('p',{role:'status'},'Opening PDF…');
  const stage=h('div',{class:'pdf-stage'});
  const list=h('div',{class:'stack'});
  const comment=h('textarea',{maxlength:2000,rows:2});
  const color=h('select',null,['gold','mint','rose'].map(x=>h('option',{value:x},x)));
  const number=h('input',{type:'number',min:'1',value:'1',onchange:()=>display(Number(number.value))});
  let closed=false,loading,doc,page=1,sequence=0,areas=[],selection,start,busy=false;
  const back=h('button',{class:'btn sm soft',onclick:()=>display(page-1)},'Previous page');
  const next=h('button',{class:'btn sm soft',onclick:()=>display(page+1)},'Next page');
  const mark=h('button',{class:'btn sm soft','aria-pressed':'false',onclick:()=>{
    const enabled=stage.classList.toggle('drawing');
    mark.setAttribute('aria-pressed',String(enabled));
    mark.textContent=enabled?'Finish drawing':'Draw a highlight';
  }},'Draw a highlight');
  const save=h('button',{class:'btn',disabled:true,onclick:async()=>{
    if(!selection||busy)return;
    busy=true; save.disabled=true;
    try{
      await api.post(endpoint,{...selection,comment:comment.value,color:color.value});
      await refresh(); choose(null);
    }catch(e){toast(e.message);}finally{busy=false;save.disabled=!selection;}
  }},'Save page note');
  root.append(status);
  onLeave(()=>{closed=true;loading?.destroy().catch(()=>{});});
  function box(r,active){
    return h('div',{class:'pdf-box '+(active?color.value:r.color)+(active?' selected':''),style:{
      left:r.x*100+'%',top:r.y*100+'%',width:r.w*100+'%',height:r.h*100+'%'
    }});
  }
  function overlay(){
    stage.querySelectorAll('.pdf-box').forEach(el=>el.remove());
    for(const area of areas)if(area.page===page&&area.id!==selection?.id)stage.append(box(area,false));
    if(selection)stage.append(box(selection,true));
  }
  function choose(r){
    selection=r;comment.value=r?.comment||'';color.value=r?.color||'gold';
    save.disabled=!r||busy;overlay();
  }
  color.onchange=overlay;
  function point(e){
    const b=stage.getBoundingClientRect(),clamp=v=>Math.min(1,Math.max(0,v));
    return [clamp((e.clientX-b.left)/b.width),clamp((e.clientY-b.top)/b.height)];
  }
  stage.onpointerdown=e=>{
    if(!stage.classList.contains('drawing')||!e.isPrimary||e.button!==0)return;
    stage.setPointerCapture(e.pointerId);start=point(e);choose(null);
  };
  stage.onpointermove=e=>{
    if(!start||!e.isPrimary)return;
    const [a,b]=start,[x,y]=point(e);
    selection={page,x:Math.min(a,x),y:Math.min(b,y),w:Math.abs(x-a),h:Math.abs(y-b)};
    overlay();
  };
  stage.onpointercancel=()=>{start=null;choose(null);};
  stage.onpointerup=e=>{
    if(!start||!e.isPrimary)return;
    stage.onpointermove(e);start=null;
    if(selection.w<0.003||selection.h<0.003)choose(null);
    else save.disabled=false;
  };
  async function display(n,area=null){
    if(!Number.isInteger(n)||n<1||n>doc.numPages){number.value=page;return;}
    const my=++sequence;
    start=null;choose(null);stage.replaceChildren();stage.hidden=true;
    page=n;number.value=n;back.disabled=n===1;next.disabled=n===doc.numPages;
    status.textContent='Loading page '+n+'…';
    try{
      const pdfPage=await doc.getPage(n);
      if(closed||my!==sequence)return;
      const natural=pdfPage.getViewport({scale:1});
      const viewport=pdfPage.getViewport({scale:Math.min(1800/natural.width,3000/natural.height)});
      const canvas=h('canvas',{'aria-label':'PDF page '+n});
      canvas.width=Math.ceil(viewport.width);canvas.height=Math.ceil(viewport.height);
      await pdfPage.render({canvasContext:canvas.getContext('2d'),viewport}).promise;
      if(closed||my!==sequence)return;
      stage.replaceChildren(canvas);stage.hidden=false;choose(area);
      status.textContent='Page '+n+' of '+doc.numPages+' · Draw a rectangle or mark the whole page.';
    }catch(e){if(!closed&&my===sequence)status.textContent='Unable to render this page. Try the extracted text below.';}
  }
  async function refresh(){
    areas=(await api.get(endpoint)).regions;
    list.replaceChildren(...areas.map(a=>h('div',null,h('b',null,'Page '+a.page),h('p',null,a.comment||'Highlighted area'),
      h('div',{class:'controls row wrap'},h('button',{class:'btn sm soft',onclick:async()=>{await display(a.page,a);stage.scrollIntoView({block:'center'});}},'Show and edit'),
        h('button',{class:'btn sm ghost',onclick:async()=>{
          try{await api.del(endpoint+'/'+a.id);await refresh();choose(null);}catch(e){toast(e.message);}
        }},'Remove page note')))));
    overlay();
  }
  async function open(){
    const pdf=await import('/pdfjs/pdf.mjs');
    if(closed)return;
    pdf.GlobalWorkerOptions.workerSrc='/pdfjs/pdf.worker.mjs';
    loading=pdf.getDocument({url:url+'/file',isEvalSupported:false,useWasm:false});
    doc=await loading.promise;
    if(closed)return;
    number.max=doc.numPages;
    await refresh();
    root.replaceChildren(h('h2',null,'PDF pages'),h('div',{class:'stack controls'},status,
      h('div',{class:'row wrap'},back,field('Page number',number),next,mark,
        h('button',{class:'btn sm ghost',onclick:()=>choose({page,x:0,y:0,w:1,h:1})},'Mark whole page')),
      stage,field('Page note',comment),field('Page colour',color),save),list);
    await display(Number.isInteger(initial)&&initial>=1&&initial<=doc.numPages?initial:1);
  }
  open().catch(()=>{if(!closed)status.textContent='Could not open this PDF. Download the original or use the extracted text.';});
  return root;
}
