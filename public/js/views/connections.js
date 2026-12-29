import {h,S,api,field,live,pageHead,query,emptyState} from '../kit.js';
import {onLeave} from '../state.js';
import {buildGraph,key,labels,destination} from '../connections.mjs';

const option=(value,text,selected=false)=>h('option',{value,selected},text);
const control=(text,run)=>h('button',{type:'button',class:'btn sm soft',onclick:run},text);
const hint=text=>h('p',{class:'muted small'},text);
const pageSize=6;

// Edges stay decorative. Labels, destinations and reasons are always in the DOM.
function lines(surface,center,targets){
  const element=document.createElementNS('http://www.w3.org/2000/svg','svg');
  element.setAttribute('aria-hidden','true');
  surface.prepend(element);
  const position=()=>{
    const parent=surface.getBoundingClientRect(),base=center.getBoundingClientRect();
    const paths=targets.map(({button,suggested})=>{
      const child=button.getBoundingClientRect();
      const branch=document.createElementNS(element.namespaceURI,'path');
      const y2=child.top+child.height/2-parent.top;
      const x2=child.left-parent.left;
      if(child.left>base.right){
        const x1=base.right-parent.left,y1=base.top+base.height/2-parent.top,mid=(x1+x2)/2;
        branch.setAttribute('d','M '+x1+' '+y1+' C '+mid+' '+y1+' '+mid+' '+y2+' '+x2+' '+y2);
      }else{
        const x1=base.left-parent.left+12,y1=base.bottom-parent.top;
        branch.setAttribute('d','M '+x1+' '+y1+' V '+(y2-7)+' Q '+x1+' '+y2+' '+(x1+7)+' '+y2+' H '+x2);
      }
      if(suggested)branch.setAttribute('stroke-dasharray','4 5');
      return branch;
    });
    element.replaceChildren(...paths);
  };
  const observer=new ResizeObserver(position);
  for(const el of [surface,center,...targets.map(x=>x.button)])observer.observe(el);
  return ()=>observer.disconnect();
}

function explore(data,subject,initial,release){
  const {nodes,capped,limit}=data;
  const materials=nodes.filter(n=>n.kind!=='subject');
  if(!materials.length)return emptyState('layers','Add something to connect','Tag a note or card with a topic, or link a draft to an assignment.',
    h('a',{class:'btn',href:'#/studio/notes'+(subject?'?subject='+subject:'')},'Open notes'));
  const {neighbors,byKey}=buildGraph(nodes);
  const subjectName=n=>byKey.get('subject-'+n.subject_id)?.title||'';
  const historyStack=[];
  const first=materials.find(x=>x.kind==='topic')||materials[0];
  let focus=byKey.get(initial)||first,page=0,edges=neighbors(key(focus)),list=false;
  const history=control('Back one step',()=>jump(historyStack.pop(),false));
  const selected=h('select',{'aria-label':'Focus record',onchange:e=>jump(byKey.get(e.target.value))});
  const search=h('input',{type:'search',placeholder:'Find a title or subject',oninput:choices,'aria-label':'Find a record'});
  const count=h('span',{class:'small muted',role:'status'});
  const go=control('Explore match',()=>jump(byKey.get(selected.value)));
  const searchArea=h('div',{class:'cx-picker'},search,selected,go);
  function choices(){
    const q=search.value.trim().toLowerCase();
    const matches=nodes.filter(n=>(n.title+' '+subjectName(n)).toLowerCase().includes(q));
    const filtered=matches.slice(0,150);
    selected.disabled=go.disabled=!filtered.length;
    const keep=filtered.includes(focus);
    selected.replaceChildren(...(!keep&&!q?[option(key(focus),labels[focus.kind]+' · '+focus.title,true)]:[]),
      ...filtered.map(n=>option(key(n),labels[n.kind]+' · '+n.title+(n.kind==='subject'?'':' · '+subjectName(n)),n===focus)));
    count.textContent=matches.length?(matches.length>150?'Showing the first 150 of '+matches.length+'. Narrow your search.':matches.length+' records'):'No matching records. Try another title.';
  }
  search.onkeydown=e=>{if(e.key==='Enter'&&!go.disabled){e.preventDefault();go.click();}};
  const kind=h('select',{'aria-label':'Related material type',onchange:filter},option('','All types'),Object.entries(labels)
    .filter(([k])=>nodes.some(n=>n.kind===k)).map(([k,label])=>option(k,label)));
  const relation=h('select',{'aria-label':'Connection filter',onchange:filter},option('','All connections'),
    option('explicit','Saved links and tags'),option('suggested','Title suggestions'),
    subject?null:option('across','Across subjects'));
  const switchView=control('List view',()=>{list=!list;switchView.textContent=list?'Graph view':'List view';paint();});
  const surface=h('div'),summary=h('p',{class:'small',role:'status'}),pages=h('div',{class:'row wrap'});
  const panel=h('div',{class:'card stack cx-panel'},h('div',{class:'row between wrap'},
    h('h2',null,'Explore connections'),history),searchArea,count,
    h('div',{class:'cx-picker'},kind,relation,switchView),summary,surface,pages);
  function filter(){page=0;paint();}
  function jump(n,save=true){
    if(!n)return;
    if(n===focus){surface.querySelector('.cx-center').focus();return;}
    if(save){historyStack.push(focus);if(historyStack.length>100)historyStack.shift();}
    focus=n;page=0;edges=neighbors(key(n));
    search.value='';kind.value='';relation.value='';
    choices();paint(true);
    const params=new URLSearchParams();
    if(subject)params.set('subject',subject);
    params.set('focus',key(n));
    window.history.replaceState(window.history.state,'','#/connections?'+params);
  }
  function paint(move=false){
    history.disabled=!historyStack.length;
    const matches=edges.filter(e=>(!kind.value||e.item.kind===kind.value)&&
      (relation.value==='explicit'?!e.suggested:relation.value==='suggested'?e.suggested:relation.value==='across'?e.different:true));
    const start=page*pageSize;
    const visible=matches.slice(start,start+pageSize);
    summary.textContent=matches.length?'Showing '+(start+1)+'–'+(start+visible.length)+' of '+matches.length+' connections. Choose a record to centre it.':'No matching connections.';
    const center=h('div',{class:'cx-center',tabindex:-1},
      h('span',{class:'small'},labels[focus.kind]+(focus.kind==='subject'?'':' · '+subjectName(focus))),
      h('h3',null,focus.title),
      h('a',{class:'btn sm',href:destination(focus)},focus.kind==='topic'?'Open in Pathways':'Open '+labels[focus.kind].toLowerCase()));
    const targets=visible.map(({item,reason,suggested})=>({
      suggested,
      button:h('button',{type:'button',class:'cx-node'+(suggested?' cx-suggested':''),onclick:()=>jump(item)},
        h('span',{class:'small muted'},labels[item.kind]+(item.kind==='subject'?'':' · '+subjectName(item))),
        h('b',null,item.title),
        h('span',{class:'small'},(suggested?'Suggested · ':'')+reason))
    }));
    const group=h('div',{class:'cx-neighbors'},targets.map(t=>t.button));
    if(!targets.length)group.append(edges.length?control('Clear filters',()=>{kind.value='';relation.value='';filter();surface.querySelector('.cx-center').focus();}):
      hint('Attach a file to a note, tag a card with a topic or start a draft from an assignment.'));
    surface.className=list?'cx-list':'cx-graph';
    surface.replaceChildren(center,group);
    release(!list&&targets.length?lines(surface,center,targets):null);
    pages.replaceChildren();
    function flip(step){page+=step;paint();surface.querySelector('.cx-node')?.focus();}
    if(start)pages.append(control('Previous connections',()=>flip(-1)));
    if(start+pageSize<matches.length)pages.append(control('More connections',()=>flip(1)));
    if(move)center.focus();
  }
  choices();paint();
  return h('div',{class:'stack'},panel,
    h('details',{class:'card cx-method'},h('summary',null,'How these connections work'),
      hint('Solid lines represent subject membership, topic tags, attached files, linked assignments or shared source collections.'),
      hint('Dashed lines suggest a link when titles share two words of at least four characters or one of at least five. Common words are skipped. These suggestions do not change your records.'),
      hint('Only active subjects and their records appear. Flashcards show the question with blanks. Search and title suggestions use up to 180 characters.')),
    capped.length?hint('Only the newest '+limit+' per type are shown for '+capped.map(k=>labels[k]).join(', ')+'. Choose one subject to narrow the results.'):null);
}

export function connectionsView(){
  const subjects=S.subjects.filter(s=>!s.archived);
  const q=query(),subject=subjects.find(s=>s.id===Number(q.subject))?.id;
  const picker=h('select',{'aria-label':'Connection subject',onchange:e=>location.hash='#/connections'+(e.target.value?'?subject='+e.target.value:'')},
    option('','All active subjects'),subjects.map(s=>option(s.id,[s.name,s.course].filter(Boolean).join(' · '),s.id===subject)));
  const root=h('div',{class:'view stack cx-view'},pageHead({dept:'academics',title:'Knowledge graph',
    sub:'Trace your study materials across subjects. Dashed lines suggest possible links from similar titles.',actions:subjects.length?[picker]:[]}));
  if(!subjects.length){
    root.append(emptyState('layers','Add a subject first','Create a subject to connect your materials.',h('a',{class:'btn',href:'#/academics'},'Add subject')));
    return root;
  }
  let cleanup,closed=false;
  onLeave(()=>{closed=true;cleanup?.();});
  root.append(live(()=>api.get('/api/connections'+(subject?'?subject='+subject:'')),data=>explore(data,subject,q.focus,fn=>{
    cleanup?.();cleanup=fn;if(closed)cleanup?.();
  })));
  return root;
}
