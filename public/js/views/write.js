import {h,api,S,pageHead,query,toast,field,modal,formModal,confirmDialog,emptyState,errorBox,loading,niceDay} from '../kit.js';
import {onLeave} from '../state.js';
import {wordCount,plain,validateDraft,validNodes,compareText} from '../writing.mjs';
import {btn,nodesFromDOM,renderNodes,writingEditor} from './writing-editor.js';

const endpoint=id=>'/api/writing/'+id;
const row=(...nodes)=>h('div',{class:'wr-row'},nodes);
const stamp=value=>new Date(value.replace(' ','T')+'Z').toLocaleString();
function download(name,blob,suffix) {
  const url=URL.createObjectURL(blob);
  h('a',{href:url,download:(name.replace(/[^\p{L}\p{N} -]/gu,'').trim()||'Lumen draft')+suffix}).click();
  setTimeout(()=>URL.revokeObjectURL(url),5000);
}

export function writeView(){
  const q=query(),uid=S.user.id;
  const subjects=S.subjects.filter(s=>!s.archived);
  const root=h('div',{class:'view stack wr-root'});
  const titleBar=pageHead({dept:'studio',title:'Writing desk',sub:'Draft, cite sources and keep versions as you revise.'});
  root.append(titleBar);
  if(!subjects.length){
    root.append(emptyState('pen','Add a subject first','Each document belongs to a subject.',h('a',{class:'btn',href:'#/academics'},'Add a subject')));
    return root;
  }
  let left=false,cleanup=()=>{};
  onLeave(()=>{left=true;cleanup();});
  async function load(){
    const wait=loading('Opening the writing desk…');
    root.replaceChildren(titleBar,wait);
    try{
      const requested=q.id?(await api.get(endpoint(Number(q.id)))).draft:null;
      const assigned=!requested&&q.assignment&&!q.subject?(await api.get('/api/assignments/'+Number(q.assignment))).assignment:null;
      const id=requested?.subject_id||assigned?.subject_id||Number(q.subject)||subjects[0].id;
      const subject=subjects.find(s=>s.id===id);
      if(!subject)throw Error('This subject is unavailable. Check your archived subjects.');
      const base='/api/subjects/'+id;
      const [{drafts},{assignments}]=await Promise.all([api.get(base+'/writing'),api.get(base+'/assignments')]);
      const assignment=q.assignment&&!requested?assignments.find(a=>a.id===Number(q.assignment)):null;
      if(!requested&&q.assignment&&!assignment)throw Error('Assignment not found in this subject.');
      const first=requested||(!q.new&&(assignment?drafts.find(d=>d.assignment_id===assignment.id):drafts[0]));
      const draft=requested||(first&&(await api.get(endpoint(first.id))).draft);
      if(left)return;
      wait.remove();
      cleanup=desk(root,uid,subject,subjects,drafts,assignments,draft,assignment,()=>left);
    }catch(e){
      if(!left)root.replaceChildren(titleBar,errorBox(e,load),h('a',{href:'#/write?new=1'},'Start a new document'));
    }
  }
  load();return root;
}

function desk(root,uid,subject,subjects,drafts,assignments,draft,assignment,left) {
  const base='/api/subjects/'+subject.id+'/writing';
  const saveKey='lumen:writing:'+uid+':'+subject.id+':';
  const local=saveKey+Date.now()+'-'+Math.random().toString(36).slice(2);
  const selectSubject=h('select',{'aria-label':'Writing subject',onchange:()=>{
    const next=selectSubject.value;selectSubject.value=subject.id;
    lock(async()=>{if(await save()&&!left())location.hash='#/write?subject='+next;});
  }},subjects.map(s=>h('option',{selected:s.id===subject.id,value:s.id},s.name)));
  const picker=h('select',{'aria-label':'Open draft',onchange:()=>{
    const next=Number(picker.value);picker.value=current.id||'';
    lock(async()=>{if(await save())show((await api.get(endpoint(next))).draft);});
  }});
  const title=h('input',{type:'text','aria-label':'Draft title',class:'wr-title',maxlength:160,placeholder:'Untitled draft',oninput:changed});
  const goal=h('input',{type:'number',min:0,max:100000,step:1,'aria-label':'Word goal',placeholder:'Optional',oninput:changed});
  const assignmentPicker=h('select',{'aria-label':'Linked assignment',onchange:()=>{briefing();changed();}});
  const brief=h('div',{class:'wr-brief'});
  const editor=writingEditor(subject,changed);
  const stat=h('span',{class:'wr-stat'}),meter=h('progress',{'aria-label':'Word goal progress'});
  const status=h('span',{role:'status',class:'wr-state'});
  const errors=h('div',{class:'wr-error',role:'alert',hidden:true});
  const versions=h('section',{class:'card stack wr-versions',hidden:true});
  const recovery=h('div',{class:'stack wr-recovery',hidden:true});
  const paper=h('div',{class:'wr-print'});
  let current={},timer,dirty=false,pending,blocked=false;
  const link=()=>Number(assignmentPicker.value)||null;
  const name=()=>title.value.trim()||'Untitled draft';
  const read=()=>({title:name(),goal:goal.validity.badInput?-1:Number(goal.value),assignment_id:link(),content:nodesFromDOM(editor.body)});
  const remove=btn('Delete draft',async()=>{
    if(!current.id||!await confirmDialog('Delete draft?','Permanently remove “'+name()+'” and all its saved versions?'))return;
    lock(async()=>{
      clearTimeout(timer);
      if(pending)await pending;
      await api.del(endpoint(current.id),{revision:current.revision});
      drafts=drafts.filter(d=>d.id!==current.id);show();
    });
  });
  const copy=()=>lock(async()=>{
    clearTimeout(timer);if(pending)await pending;
    const data={...read(),title:('Copy of '+name()).slice(0,160),assignment_id:null};
    const {draft}=await api.post(base,data);
    remember(draft);show({...draft,content:data.content});
  });
  async function compare(url,versionLabel){
    const id=current.id;
    try{
      const result=await api.get(url);
      if(left()||current.id!==id||S.user?.id!==uid)return;
      const saved=result.version||result.draft;
      const localData=read();
      const diff=compareText(plain(localData.content),plain(saved.content));
      function column(label,data,parts){
        return h('section',{class:'wr-column stack'},
          h('h3',null,label),h('b',null,data.title),
          h('p',{class:'small muted'},wordCount(plain(data.content))+' words · '+(data.goal?'Goal '+data.goal:'No word goal')),
          h('div',{class:'wr-compare-text',tabindex:0,role:'region','aria-label':label+' text'},
            parts[0],parts[1]?h('mark',null,parts[1]):null,parts[2]));
      }
      const close=modal('Compare drafts',h('div',{class:'stack'},
        h('p',null,diff.equal?'The wording matches. Check titles, goals and formatting separately.':
          'The highlight spans the first through last wording change. Formatting is hidden.'),
        h('div',{class:'wr-comparison'},column('In this tab',localData,diff.local),column(versionLabel,saved,diff.saved)),
        row(btn('Keep editing',()=>close()),btn('Download my text',()=>textFile(localData)),
          btn('Save my draft as a copy',()=>{close();copy();},'soft sm'))),{wide:true});
    }catch(e){if(!left())toast(e.message,true);}
  }
  const settings=h('details',{class:'wr-options',open:!matchMedia('(max-width:620px)').matches},
    h('summary',null,'Documents and settings'),
    row(field('Subject',selectSubject),field('Open draft',picker),btn('New document',()=>lock(async()=>{if(await save())show();}),'soft sm')),
    row(field('Linked assignment',assignmentPicker),field('Word goal',goal)));
  const div=h('section',{class:'wr-pad'},settings,brief,title,
    row(stat,meter,status,btn('Save now',()=>save(true),'sm')),errors,
    editor.toolbar,editor.body,
    row(btn('Name a version',snapshot,'soft sm'),btn('Version history',()=>lock(historyPanel)),btn('Save a copy',copy),
      btn('Word file',()=>lock(word)),btn('Text file',()=>textFile(read())),btn('Print',()=>window.print()),remove));
  root.append(recovery,div,versions,paper);

  async function lock(fn){
    if(blocked||left())return;
    blocked=true;root.inert=true;
    try{await fn();}catch(e){toast(e.message,true);}
    finally{blocked=false;root.inert=false;}
  }
  function updateStats(){
    const count=wordCount(editor.body.isConnected?editor.body.innerText:plain(nodesFromDOM(editor.body)));
    const target=Number(goal.value);
    meter.hidden=!(target>0&&goal.validity.valid);
    if(!meter.hidden){meter.max=target;meter.value=Math.min(target,count);}
    stat.textContent=count.toLocaleString()+' word'+(count===1?'':'s')+
      (meter.hidden?'':count>=target?' · Goal reached':' · '+(target-count).toLocaleString()+' to go');
  }
  function briefing(){
    const a=assignments.find(a=>a.id===link());
    brief.replaceChildren();brief.hidden=!a;
    if(!a)return;
    brief.append(h('details',null,h('summary',null,'Assignment brief'+(a.due_date?' · Due '+niceDay(a.due_date):'')),
      h('p',null,a.brief||'No instructions yet.'),
      a.rubric.length?h('ul',null,a.rubric.map(r=>h('li',null,r.label+' · '+r.points+' points'))):null,
      h('a',{href:'#/assignments?subject='+subject.id+'&id='+a.id},'Open assignment')));
  }
  function refresh(){
    picker.replaceChildren(...(current.id?[]:[h('option',{value:''},'New draft')]),
      ...drafts.map(d=>h('option',{value:d.id,selected:d.id===current.id},d.title)));
    remove.disabled=!current.id;
    if(!left()&&location.hash.split('?')[0]==='#/write'){
      const params=new URLSearchParams({subject:subject.id});
      if(current.id)params.set('id',current.id);
      else if(link())params.set('assignment',link());
      else params.set('new','1');
      history.replaceState(history.state,'','#/write?'+params);
    }
  }
  function show(data={},linked=null){
    if(left())return;
    clearTimeout(timer);dirty=false;forget(local);
    current=data;
    title.value=data.title||linked?.title||'';
    goal.value=data.goal||'';
    const aid=data.assignment_id||linked?.id;
    assignmentPicker.replaceChildren(h('option',{value:''},'No assignment'),
      ...assignments.map(a=>h('option',{value:a.id,selected:a.id===aid,disabled:drafts.some(d=>d.id!==current.id&&d.assignment_id===a.id)},a.title)));
    briefing();
    editor.load(data.content||[]);
    status.textContent=current.id?'Saved':'Saves as you edit';
    versions.hidden=true;errors.hidden=true;
    refresh();updateStats();
  }
  function remember(meta){drafts=[meta,...drafts.filter(d=>d.id!==meta.id)];}
  function forget(key){try{sessionStorage.removeItem(key);}catch{}}
  function backup(){
    if(S.user?.id!==uid)return false;
    try{
      const data=read();
      sessionStorage.setItem(local,JSON.stringify(data));
      return true;
    }catch{return false;}
  }
  function changed(){
    dirty=true;
    clearTimeout(timer);
    updateStats();
    const backed=backup();
    status.textContent=backed?'Unsaved changes':'Unsaved · local recovery unavailable';
    timer=setTimeout(save,750);
  }
  function save(force=false){
    clearTimeout(timer);
    if(pending)return pending;
    if(!dirty&&!(force&&!current.id))return Promise.resolve(true);
    pending=Promise.resolve().then(async()=>{
      do{
        dirty=false;
        status.textContent='Saving…';
        const data=read();
        const error=validateDraft(data);if(error)throw Error(error);
        const result=current.id
          ?await api.put(endpoint(current.id),{...data,revision:current.revision})
          :await api.post(base,data);
        current=result.draft;remember(current);refresh();
      }while(dirty);
      forget(local);
      status.textContent='Saved';
      errors.hidden=true;return true;
    }).catch(e=>{
      dirty=true;status.textContent='Unsaved';
      errors.hidden=false;
      errors.replaceChildren(h('p',null,e.message+(backup()?' Recovery is available in this tab until sign-out.':' Download a text copy before leaving.')));
      if(current.id && e.status===409)errors.append(btn('Compare drafts',()=>compare(endpoint(current.id),'Saved online'),'soft sm'));
      if(current.id)errors.append(btn('Reload saved version',async()=>{
        if(await confirmDialog('Discard local edits?','The saved version will replace these edits.','Reload'))
          lock(async()=>show((await api.get(endpoint(current.id))).draft));
      }));
      return false;
    }).finally(()=>{pending=null;});
    return pending;
  }
  function recover(){
    recovery.replaceChildren();
    let keys=[];
    try{keys=Object.keys(sessionStorage).filter(k=>k.startsWith(saveKey)&&k!==local);}catch{}
    for(const key of keys){
      let data;
      try{data=JSON.parse(sessionStorage.getItem(key));}catch{continue;}
      if(!data||typeof data.title!=='string'||!validNodes(data.content))continue;
      const discard=()=>{forget(key);recover();};
      recovery.append(h('div',{class:'wr-error'},'Unsaved changes in this tab · '+data.title,
        row(btn('Recover as copy',()=>lock(async()=>{
          if(!await save())return;
          const copy={...data,assignment_id:null,title:('Recovered '+data.title).slice(0,160)};
          const error=validateDraft(copy);if(error)throw Error(error);
          const {draft}=await api.post(base,copy);
          remember(draft);show({...draft,content:copy.content});discard();
        }),'soft sm'),btn('Download text',()=>textFile(data)),btn('Discard',async()=>{
          if(await confirmDialog('Discard this local copy?','Only unsaved edits in this tab will be removed.','Discard'))discard();
        }))));
    }
    recovery.hidden=!recovery.childElementCount;
  }
  function textFile(data){
    download(data.title,new Blob([data.title+'\n\n'+plain(data.content)],{type:'text/plain;charset=utf-8'}),'.txt');
  }
  async function word(){
    if(!await save(true))return;
    const file=await fetch(endpoint(current.id)+'/word?rev='+encodeURIComponent(current.revision));
    if(!file.ok)throw Error('Could not export this revision. Refresh the saved version and try again.');
    download(name(),await file.blob(),'.docx');
  }
  function snapshot(){
    formModal('Name a version',[{key:'label',type:'text',label:'Version name',max:80,required:true}],async({label})=>{
      if(!await save(true))throw Error('Save the draft before naming a version.');
      await api.post(endpoint(current.id)+'/versions',{label,revision:current.revision});
      toast('Version saved');await historyPanel();
    },{submit:'Save version',note:'Use a name you will recognise, such as First draft or After feedback.'});
  }
  async function historyPanel(){
    const rows=current.id?(await api.get(endpoint(current.id)+'/versions')).versions:[];
    versions.hidden=false;
    versions.replaceChildren(row(h('h2',null,'Version history'),btn('Hide history',()=>{versions.hidden=true;})),
      h('p',{class:'small muted'},rows.length?rows.length+' of 30 versions · Restoring also saves the current draft.':'Choose Name a version to keep a point you can return to.'));
    for(const v of rows){
      const url=endpoint(current.id)+'/versions/'+v.id;
      const preview=btn('Preview',async()=>{
        try{
          const {version}=await api.get(url);
          if(!left())modal(v.label,h('article',{class:'wr-sample'},h('h3',null,version.title),renderNodes(version.content)),{wide:true});
        }catch(e){toast(e.message,true);}
      });
      const restore=btn('Restore',async()=>{
        if(!await confirmDialog('Restore “'+v.label+'”?','Your current draft will be saved as another version. The linked assignment stays the same.','Restore version'))return;
        lock(async()=>{
          if(!await save())return;
          const {draft}=await api.post(url+'/restore',{revision:current.revision});
          remember(draft);show(draft);toast('Version restored');
        });
      },'soft sm');
      const del=btn('Delete version',async()=>{
        if(!await confirmDialog('Delete “'+v.label+'”?','This version will be permanently removed.'))return;
        lock(async()=>{await api.del(url);await historyPanel();});
      });
      versions.append(h('div',{class:'wr-version'},h('div',null,h('b',null,v.label),h('div',{class:'small muted'},stamp(v.created_at))),row(preview,btn('Compare',()=>compare(url,v.label)),restore,del)));
    }
    versions.scrollIntoView({block:'nearest'});
  }
  const print=()=>paper.replaceChildren(h('h1',null,name()),...renderNodes(nodesFromDOM(editor.body)));
  const clear=()=>paper.replaceChildren();
  const flush=()=>{if(document.hidden)save();};
  const key=e=>{
    if((e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==='s'&&!blocked){e.preventDefault();save(true);}
  };
  show(draft||{},assignment);
  recover();
  window.addEventListener('beforeprint',print);
  window.addEventListener('afterprint',clear);
  document.addEventListener('keydown',key);
  document.addEventListener('visibilitychange',flush);
  return ()=>{
    window.removeEventListener('beforeprint',print);
    window.removeEventListener('afterprint',clear);
    document.removeEventListener('keydown',key);
    document.removeEventListener('visibilitychange',flush);
    if(S.user?.id===uid)save();
    else {clearTimeout(timer);forget(local);}
  };
}
