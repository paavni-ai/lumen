import { h, api, S, pageHead, query, toast, confirmDialog, emptyState } from '../kit.js';
import { onLeave } from '../state.js';
import { blankContent, invalidContent, sheetLimit, byteSize } from '../workbench.mjs';
import { bar, button, options, download } from './workbench-ui.js';
import { chooseTemplate, defaultPaper, duplicateSheet, printSummary } from './workbench-sheets.js';
import { boardView, mapView } from './workbench-visual.js';
import { cornellView, practiceView } from './workbench-study.js';

const modes = [
  ['board','Whiteboard',boardView], ['map','Mind map',mapView],
  ['cornell','Cornell notes',cornellView], ['practice','Split practice',practiceView]
];

export function workbenchView() {
  const q = query(), subjects = S.subjects.filter(s=>!s.archived);
  const subject = subjects.find(s=>s.id===Number(q.subject)) || subjects[0];
  const root = h('div',{class:'view stack wb-root'});
  let tool = modes.find(m=>m[0]===q.tool) || modes[0];
  const choose = subject && options('Subject', subjects.map(s=>[s.id,s.name]), subject.id, value=>{
    choose.value = subject.id;
    locked(async ()=>{
      if (await save()) location.hash = '#/workbench?subject='+value+'&tool='+tool[0];
    });
  });
  root.append(pageHead({dept:'studio', title:'Workbench', sub:'Sketch, connect ideas and practise from one saved sheet.',actions:choose?[choose]:[]}));
  if (!subject) {
    root.append(emptyState('pen','Add a subject first','Each sheet belongs to a subject.',h('a',{class:'btn',href:'#/academics'},'Add a subject')));
    return root;
  }

  const collection = '/api/subjects/'+subject.id+'/workbench';
  const endpoint = id => '/api/workbench/'+id;
  const picker = h('select',{'aria-label':'Open sheet',onchange:()=>{
    const id = Number(picker.value);
    picker.value = current.id || '';
    locked(async ()=>{ if (await save()) await open(id); });
  }});
  const title = h('input',{type:'text','aria-label':'Sheet title',maxlength:120,placeholder:'Untitled sheet',oninput:changed});
  const name = () => title.value.trim() || 'Untitled sheet';
  const status = h('span',{class:'wb-status',role:'status'});
  const capacity = h('span',{class:'wb-status',hidden:true});
  const recovery = h('div',{class:'wb-alert',role:'alert',hidden:true});
  const panel = h('section',{class:'wb-panel'});
  const tabs = h('nav',{class:'wb-tabs','aria-label':'Workbench tools'});
  let sheets = [], current = {}, content, timer, pending, dirty = false, left = false;
  const file = h('input',{type:'file',accept:'.json',hidden:true,'aria-label':'Import sheet',onchange:()=>{
    const source = file.files[0];
    file.value = '';
    if (!source) return;
    locked(async ()=>{
      if (source.size>1000000) throw Error('Choose a Workbench backup under 1 MB.');
      let backup;
      try { backup = JSON.parse(await source.text()); } catch { throw Error('Choose a valid Workbench JSON backup.'); }
      const error = invalidContent(backup?.content);
      if (error || typeof backup.title !== 'string') throw Error(error || 'Missing sheet title.');
      if (await save()) await create(backup.title,backup.content);
    });
  }});
  const remove = button('Delete',async ()=>{
    if (!await confirmDialog('Delete sheet?', 'All four tools in “'+name()+'” will be permanently deleted.')) return;
    await locked(async ()=>{
      clearTimeout(timer);
      if (pending) await pending;
      if (current.id) await api.del(endpoint(current.id),{revision:current.revision});
      sheets = sheets.filter(s=>s.id!==current.id);
      display();
    });
  });
  const newFromTemplate = button('Templates',()=>chooseTemplate((title,data)=>locked(async()=>{
    if (!await save()) return;
    await create(title,data);
    mode('cornell');
  })),'soft');
  const duplicate = button('Duplicate sheet',()=>duplicateSheet(name(),sheets,content,(title,data)=>locked(async()=>{
    if (await save()) await create(title,data);
  })));
  const queueUrl = ()=>'#/queue?tool=workbench&subject='+subject.id+'&sheet='+current.id;
  const queue = h('a',{class:'btn sm soft',hidden:true,onclick:e=>{
    e.preventDefault();
    locked(async()=>{
      if (current.id && await save() && !left) location.hash=queueUrl();
    });
  }},'Add to study queue');
  const reader = h('div',{class:'wb-reader',hidden:true});
  const snapshotForPrint = ()=>({subject:subject.name,title:name(),content});
  const print = button('Print summary',()=>{
    printSummary(snapshotForPrint(),reader,()=>{
      drafts.hidden=!drafts.childElementCount;
      reader.hidden=true;
      reader.replaceChildren();
      desk.hidden=false;
      print.focus();
    });
    drafts.hidden=true;
    desk.hidden=true;
    reader.hidden=false;
    reader.querySelector('button').focus();
  });
  const desk = h('div',{class:'wb-desk',hidden:true},
    bar(picker,title,button('New sheet',()=>locked(async()=>{if (await save()) display();}),'soft'),
      button('Save now',()=>save(true),''),status),
    bar(newFromTemplate,duplicate,print,queue,button('Download sheet',()=>{
      download(name(),'.lumen.json',JSON.stringify({ title:name(),content }),'application/json');
    }),file,button('Import copy',()=>file.click()),remove),
    capacity,recovery,tabs,panel);
  const loading = h('div',{role:'status'},'Opening sheets…');
  const drafts = h('div',{class:'wb-stack',hidden:true});
  const paper = h('div',{class:'wb-print-only'});
  root.append(drafts,loading,desk,reader,paper);
  const preparePaper = ()=>{
    if (content && reader.hidden) paper.replaceChildren(defaultPaper(snapshotForPrint()));
  };
  const clearPaper = ()=>paper.replaceChildren();
  window.addEventListener('beforeprint',preparePaper);
  window.addEventListener('afterprint',clearPaper);

  // Use one key per mounted editor so a delayed save on leaving the route
  // cannot clear newer changes made after navigating back.
  const userId = S.user.id;
  const prefix = 'lumen:workbench:'+userId+':'+subject.id+':';
  const localKey = prefix+Date.now()+'-'+Math.random().toString(36).slice(2);
  function forget(key) {
    try { sessionStorage.removeItem(key); } catch { /* storage may be disabled */ }
  }
  function showCapacity() {
    const bytes = byteSize(content);
    capacity.hidden = bytes < sheetLimit * 0.75;
    if (!capacity.hidden) capacity.textContent = Math.ceil(bytes/1000)+' / '+(sheetLimit/1000)+' KB · Download a backup before starting a fresh sheet.';
  }
  function snapshot() {
    if (S.user?.id!==userId) return false;
    try {
      sessionStorage.setItem(localKey,JSON.stringify({title:name(),content,id:current.id,revision:current.revision,tool:tool[0]}));
      return true;
    } catch { return false; }
  }
  function offerDrafts() {
    drafts.replaceChildren();
    let keys;
    try { keys=Object.keys(sessionStorage).filter(k=>k.startsWith(prefix) && k!==localKey); }
    catch { keys=[]; }
    for (const key of keys) {
      let draft;
      try { draft=JSON.parse(sessionStorage.getItem(key)); } catch { continue; }
      if (typeof draft?.title!=='string' || invalidContent(draft.content,{allowOversize:true})) continue;
      const oversized = byteSize(draft.content)>sheetLimit;
      const stale = draft.id && !sheets.some(s=>s.id===draft.id && s.revision===draft.revision);
      const restore = async()=>{
        if (!await save()) return;
        // Restoring always forks, including when a write raced the load.
        const restored = ('Recovered '+draft.title).slice(0,120);
        if (oversized) {
          display({title:restored,content:draft.content});
          changed();
          if (!snapshot()) return;
        } else await create(restored,draft.content);
        forget(key);
        mode(draft.tool);
        offerDrafts();
      };
      drafts.append(h('div',{class:'wb-alert'},h('span',{},
        'Unsaved draft in this tab · '+draft.title+(stale?' · The saved sheet changed or was removed.':'')),
        button(oversized?'Trim a new copy':'Recover as copy',()=>locked(restore),'soft'),
        button('Download draft',()=>download(draft.title,'.lumen.json',JSON.stringify({title:draft.title,content:draft.content}),'application/json')),
        button('Discard draft',async()=>{
          if (await confirmDialog('Discard this draft?', 'Only this tab’s unsaved draft will be discarded.', 'Discard')) {
            forget(key);
            offerDrafts();
          }
        })));
    }
    drafts.hidden = !drafts.childElementCount;
  }

  async function locked(fn) {
    if (root.inert || left) return;
    root.inert = true;
    try { await fn(); } catch(e) { toast(e.message,true); }
    finally { root.inert = false; }
  }
  function syncUrl() {
    if (!left && location.hash.split('?')[0]==='#/workbench')
      history.replaceState(history.state,'','#/workbench?subject='+subject.id+'&tool='+tool[0]+(current.id?'&sheet='+current.id:'')+(q.step&&(!q.sheet||Number(q.sheet)===current.id)?'&step='+encodeURIComponent(q.step):''));
  }
  function refresh() {
    picker.replaceChildren(...(current.id?[]:[h('option',{value:''},'New sheet')]),
      ...sheets.map(s=>h('option',{value:s.id,selected:s.id===current.id},s.title)));
    queue.hidden = !current.id;
    if (current.id) queue.setAttribute('href',queueUrl());
    else queue.removeAttribute('href');
    remove.disabled = !current.id && !dirty;
    syncUrl();
  }
  function mode(key) {
    tool = modes.find(m=>m[0]===key) || tool;
    tabs.replaceChildren(...modes.map(m=>button(m[1],()=>mode(m[0]),'ghost',{'aria-pressed':String(m===tool)})));
    panel.replaceChildren(tool[2]({content,subject:subject.id,name,changed,mode}));
    syncUrl();
  }
  function display(sheet) {
    clearTimeout(timer);
    dirty = false;
    forget(localKey);
    current = sheet || {};
    content = sheet?.content || blankContent();
    title.value = sheet?.title || '';
    showCapacity();
    status.textContent = sheet?'Saved':'Saves as you edit';
    recovery.hidden = true;
    refresh();
    mode(tool[0]);
    loading.hidden = true;
    desk.hidden = false;
  }
  async function open(id) {
    const sheet = (await api.get(endpoint(id))).sheet;
    if (sheet.subject_id !== subject.id) throw Error('Choose a sheet in this subject.');
    if (!left) display(sheet);
  }
  function remember(sheet) {
    sheets = [sheet,...sheets.filter(s=>s.id!==sheet.id)];
  }
  async function create(title,data) {
    const {sheet} = await api.post(collection,{title,content:data});
    remember(sheet);
    display({...sheet,content:data});
  }
  async function copy() {
    clearTimeout(timer);
    if (pending) await pending;
    await create(('Copy of '+name()).slice(0,120),content);
  }
  function changed() {
    dirty = true;
    showCapacity();
    remove.disabled = false;
    status.textContent = snapshot()?'Unsaved changes':'Unsaved · local recovery unavailable';
    clearTimeout(timer);
    timer = setTimeout(save,700);
  }
  // Keep one request in flight. An edit during a request schedules a second write
  // against the revision returned by the first.
  function save(force=false) {
    clearTimeout(timer);
    if (pending) return pending;
    if (!dirty && !(force && !current.id)) return Promise.resolve(true);
    pending = Promise.resolve().then(async ()=>{
      do {
        dirty = false;
        status.textContent = 'Saving…';
        const error = invalidContent(content);
        if (error) throw Error(error);
        const data = { title:name(),content,revision:current.revision };
        const result = current.id ? await api.put(endpoint(current.id),data) : await api.post(collection,data);
        current = result.sheet;
        remember(current);
        refresh();
      } while (dirty);
      forget(localKey);
      status.textContent = 'Saved';
      recovery.hidden = true;
      return true;
    }).catch(e=>{
      dirty = true;
      status.textContent = 'Unsaved';
      recovery.hidden = false;
      recovery.replaceChildren(e.message+(snapshot()?' Draft kept in this tab until you sign out or close it.':' Download the sheet before leaving.'));
      if (current.id) recovery.append(button('Save a copy',()=>locked(copy),'soft'),button('Reload saved version',async()=>{
        if (await confirmDialog('Discard local edits?', 'The stored copy will replace your changes.', 'Reload')) await locked(()=>open(current.id));
      }));
      if (left) toast('Workbench could not save. '+e.message,true);
      return false;
    }).finally(()=>{ pending = null; });
    return pending;
  }
  async function load() {
    try {
      sheets = (await api.get(collection)).sheets;
      if (left) return;
      offerDrafts();
      const sheet = sheets.find(s=>s.id===Number(q.sheet)) || sheets[0];
      if (q.sheet && sheet?.id!==Number(q.sheet)) toast('That sheet is unavailable. Opened this subject’s workbench.',true);
      if (sheet) await open(sheet.id);
      else display();
    } catch (err) { loading.replaceChildren(err.message,button('Retry',load)); }
  }
  const flush = ()=>{ if(document.hidden) save(); };
  const warn = e=>{ if (S.user?.id===userId && (dirty || pending)) { e.preventDefault(); e.returnValue = ''; } };
  document.addEventListener('visibilitychange',flush);
  window.addEventListener('beforeunload',warn);
  onLeave(()=>{
    left = true;
    window.removeEventListener('beforeprint',preparePaper);
    window.removeEventListener('afterprint',clearPaper);
    document.removeEventListener('visibilitychange',flush);
    window.removeEventListener('beforeunload',warn);
    if (S.user?.id===userId) save();
    else { clearTimeout(timer); forget(localKey); }
  });
  load();
  return root;
}
