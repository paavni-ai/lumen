import {queuePreview} from './views/study-queue.js';
import {h, S, icon, field} from './kit.js';
import {features, toolLink} from './tools.js';

export function workspace(){
  const key='lumen:desk:'+S.user.id;
  const tools=features.slice(0,5);
  const presets={Study:[0,1,2,3,4],Reading:[3,0,4],Exams:[1,2,4,0]};
  let order=presets.Study, compact=false;
  try {
    const saved=JSON.parse(localStorage.getItem(key));
    if(saved?.order?.length && Array.isArray(saved.order) && saved.order.every(i=>Number.isInteger(i)&&tools[i])) {
      order=[...new Set(saved.order)]; compact=!!saved.compact;
    }
  } catch {}
  const quick=h('div',{class:'row wrap desk-quick'});
  const grid=h('div'), settings=h('details'), warning=h('span',{role:'status'});
  const subject=h('select',{'aria-label':'Workspace subject', onchange:()=>{try{sessionStorage.setItem(key+':subject',subject.value);}catch{} draw(false);}},h('option',{value:''},'All / default subject'),
    S.subjects.filter(x=>!x.archived).map(x=>h('option',{value:x.id},x.name)));
  try{
    const previous=sessionStorage.getItem(key+':subject');
    if([...subject.options].some(x=>x.value===previous))subject.value=previous;
  }catch{}
  function draw(save=true){
    quick.replaceChildren(...[['pairs','Match pairs'],['pathways?session=1','Guided revision'],['notebook','Reading notebook'],['pathways?booklet=1','Revision booklet']].map(([path,label])=>h('a',{href:toolLink(path,subject.value),class:'btn sm soft'},label)));
    grid.className='desk-grid'+(compact?' compact':'');
    grid.replaceChildren(...order.map(i=>{
      const [symbol,name,title,,path]=tools[i];
      return h('a',{href:toolLink(path,subject.value)},icon(symbol,21),h('b',null,name),compact?null:h('span',{class:'small muted'},title));
    }));
    if(save)try{localStorage.setItem(key,JSON.stringify({order,compact}));}catch{warning.textContent='Layout is temporary on this browser.';}
  }
  const choices=h('div',{class:'row wrap'});
  function configure(){
    choices.replaceChildren(...tools.map(([,name],i)=>h('button',{class:'btn sm soft','aria-pressed':String(order.includes(i)),disabled:order.length===1&&order.includes(i),onclick:()=>{
      order=order.includes(i)?order.filter(n=>n!==i):[...order,i]; draw(); configure();
    }},(order.includes(i)?(order.indexOf(i)+1)+' · ':'+ ')+name)));
  }
  settings.append(h('summary',null,'Edit layout'),h('div',{class:'row wrap'},Object.keys(presets).map(name=>h('button',{class:'btn sm ghost',onclick:()=>{order=presets[name]; draw(); configure();}},name)),
    h('label',null,h('input',{type:'checkbox',checked:compact,onchange:e=>{compact=e.target.checked;draw();}}),' Compact')),
    h('p',{class:'small muted'},'Choose a preset or remove and re-add a tool to move it to the end. Saved on this browser.'),choices,warning);
  configure();draw(false);
  return h('section',{class:'card stack desk'},h('div',{class:'row wrap between'},h('h2',null,'My workspace'),subject),grid,quick,settings,queuePreview());
}

// Store only known tool paths and numeric selectors, never a search or draft.
export function recentTabs(){
  const current=location.hash.slice(2).split('?')[0];
  const tools=features.filter(x=>!x[4].startsWith('?'));
  const resolve=path=>tools.find(x=>x[4]===path);
  if(!resolve(current)&&current!=='')return null;
  const key='lumen:recent:'+S.user.id;
  let paths=[];
  try{
    const saved=JSON.parse(sessionStorage.getItem(key));
    if(Array.isArray(saved))paths=saved.filter(x=>typeof x==='string'&&resolve(x.split('?')[0])&&/^[a-z/-]+(?:\?(?:subject|sheet|doc|session|booklet|unit|page|step|assignment|id|card)=\d+(?:&(?:subject|sheet|doc|session|booklet|unit|page|step|assignment|id|card)=\d+)*)?$/.test(x));
  }catch{}
  if(current){
    const params=new URLSearchParams(location.hash.split('?')[1]||'');
    const safe=new URLSearchParams();
    for(const k of ['subject','sheet','doc','session','booklet','unit','page','step','assignment','id','card'])if(/^\d+$/.test(params.get(k)))safe.set(k,params.get(k));
    paths=[current+(safe.size?'?'+safe:''),...paths.filter(x=>x.split('?')[0]!==current)].slice(0,5);
  }
  const nav=h('nav',{class:'recent-tools','aria-label':'Recent study tools'});
  function draw(){
    try{sessionStorage.setItem(key,JSON.stringify(paths));}catch{}
    nav.replaceChildren(...paths.map(path=>{
      const [,title]=resolve(path.split('?')[0]);
      return h('span',null,h('a',{href:'#/'+path,'aria-current':path.split('?')[0]===current?'page':null},title),
        h('button',{'aria-label':'Remove '+title+' from recent tools',onclick:()=>{paths=paths.filter(x=>x!==path);draw();}},'×'));
    }));
    nav.hidden=!paths.length;
  }
  draw();return nav;
}
