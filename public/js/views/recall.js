import { mistakeForm } from './mistake-form.js';
import { h, api, field, safeFragment, subjectName, confirmDialog, act } from '../kit.js';
import { onLeave } from '../state.js';
import { recallSheet } from './recall-sheet.js';
import { choicesFor, parseLines, matches, csvText, shuffle, limit } from '../recall.mjs';

const example = [
  'What is the unit of force? → newton',
  'Speed equals distance divided by {{time}}.',
  'What quantity measures the rate of change of velocity? → acceleration',
  'A push or pull is a {{force}}.'
].join('\n');
const btn = (label,fn,style='soft') => h('button',{type:'button',class:'btn '+style,onclick:fn},label);
const row = (...items)=>h('div',{class:'row wrap'},items);
const hint = text=>h('p',{class:'small muted'},text);

function downloadText(name,contents,type='text/plain') {
  const url=URL.createObjectURL(new Blob(['\ufeff',contents],{type:type+';charset=utf-8'}));
  h('a',{href:url,download:name}).click();
  setTimeout(()=>URL.revokeObjectURL(url),30000);
}

function noteText(body) {
  const el=h('div',null,safeFragment(body));
  for (const node of el.querySelectorAll('p,div,li,br,h1,h2,h3,blockquote,pre')) node.after('\n');
  return el.textContent.replace(/\n{2,}/g,'\n').trim();
}

export function recallLab(subject, initialNote, savedDeck=null) {
  const saved=savedDeck!==null;
  const canSave=subject&&!saved;
  const root=h('div',{class:'recall-lab stack'});
  const head=h('div',{class:'rl-banner'},
    h('div',null,h('b',{class:'small'},subject?subjectName(subject):'Free practice · no account needed'),
      h(subject?'h2':'h1',null,'Recall Lab')),
    h('span',{class:'rl-step'},'1 / 3 · Prepare'));
  const stage=h('div',{class:'stack rl-stage'});
  root.append(head,stage);
  const timer=h('select',{'aria-label':'Round length'},[0,1,5,10,15,25].map(n=>h('option',{value:n},n?n+(n===1?' minute':' minutes'):'Untimed')));
  const choice=h('input',{type:'checkbox'});
  const ignoreCase=h('input',{type:'checkbox'});
  const random=h('input',{type:'checkbox'});
  const source=h('textarea',{'aria-label':'Study material',rows:7,maxlength:50000,placeholder:'What is the unit of force? → newton\nSpeed equals distance divided by {{time}}.'});
  const topic=h('input',{type:'text','aria-label':'Card topic',maxlength:120,placeholder:'Optional topic'});
  const deck=h('input',{type:'text','aria-label':'Deck name',maxlength:60,value:'Recall Lab'});
  const preview=h('div',{class:'stack rl-cards'});
  const status=h('p',{role:'status',class:'small muted'});
  let cards=[], tick, detached=false, version=0, round=0;
  const logged=new Set();
  const stop=()=>{ clearInterval(tick); tick=null; };
  onLeave(()=>{detached=true;stop();});
  const step=text=>{ head.querySelector('.rl-step').textContent=text; };
  function focusHeading() {
    const title=stage.querySelector('h3');
    if (title) { title.tabIndex=-1; title.focus(); }
  }
  function build() {
    const result=parseLines(source.value);
    cards=result.cards.map((c,i)=>({...c,selected:i<limit}));
    status.textContent=[
      cards.length+(cards.length===1?' question found.':' questions found.'),
      result.rejected.length?'Check line numbers '+result.rejected.slice(0,12).join(', ')+(result.rejected.length>12?' and more.':'.'):'',
      result.duplicates.length?result.duplicates.length+(result.duplicates.length===1?' repeated prompt skipped.':' repeated prompts skipped.'):'',
      cards.length>limit?'Only the first '+limit+' are selected.':''
    ].filter(Boolean).join(' ');
    renderPreview();
    if(cards.length)status.scrollIntoView({block:'start'});
  }
  const selected=()=>cards.filter(c=>c.selected);
  function renderPreview() {
    preview.replaceChildren();
    if (!cards.length) return;
    const count=h('b',{role:'status'});
    const launch=btn('Start recall',()=>start(selected()),'');
    const print=btn('Make worksheet',()=>{
      version++;
      stage.replaceChildren(recallSheet(selected(),deck.value,prepare));
      focusHeading();
    });
    const options=h('span',{class:'small muted'});
    const grading=h('div',{class:'stack'},
      h('label',{class:'check'},ignoreCase,'Ignore capital letters in typed answers'),
      hint('Capital letters count by default. Keep this off for symbols like Co and CO. You can accept equivalent answers during review.'));
    choice.onchange=()=>{grading.hidden=choice.checked;};
    const save=btn(canSave?'Save flashcards':'Download flashcards',()=>saveCards(selected()));
    function refresh() {
      const selection=selected();
      const n=selection.length;
      count.textContent=n+' selected'+(n>limit?' · choose up to '+limit:'');
      launch.disabled=save.disabled=print.disabled=!n||n>limit;
      choice.disabled=!selection.some(c=>!matches(c.back,selection[0].back));
      if(choice.disabled)choice.checked=false;
      grading.hidden=choice.checked;
      options.textContent=choice.disabled?'Select two different answers to enable multiple choice.':'Multiple choice uses answers from your selection.';
    }
    const list=h('div',{class:'rl-list'},cards.map(c=>h('label',{class:'rl-item'},
      h('input',{type:'checkbox',checked:c.selected,onchange:e=>{c.selected=e.target.checked;refresh();}}),
      h('span',null,h('b',null,c.front),h('span',{class:'muted'},c.back)))));
    preview.append(row(count,btn('Select first '+Math.min(cards.length,limit),()=>{cards.forEach((c,i)=>c.selected=i<limit);renderPreview();},'ghost sm'),
      btn('Clear selection',()=>{cards.forEach(c=>c.selected=false);renderPreview();},'ghost sm')),list,
      row(field('Round length',timer),h('label',{class:'check'},random,'Shuffle questions')),
      row(h('label',{class:'check'},choice,'Multiple choice'),options),
      grading,row(launch,save,print));
    refresh();
  }
  function invalidate() {
    version++;
    cards=[];
    preview.replaceChildren();
    status.textContent='Build questions to preview your changes.';
  }
  source.oninput=invalidate;
  function blank() {
    const a=source.selectionStart,b=source.selectionEnd;
    const text=source.value.slice(a,b);
    if (!text.trim() || text.length>200 || /[{}\n]/.test(text)) {
      status.textContent='Select a word or short phrase on one line first.';return;
    }
    if(source.value.length+4>source.maxLength){status.textContent='Shorten the text before adding a blank.';return;}
    source.setRangeText('{{'+text+'}}',a,b,'end');
    invalidate();source.focus();
  }
  const file=h('input',{type:'file',accept:'.txt,.md,.tsv,text/plain,text/markdown',hidden:true});
  file.onchange=async()=>{
    const selectedFile=file.files[0];
    if(!selectedFile)return;
    file.value='';
    const stamp=++version;
    if(selectedFile.size>200000){status.textContent='Choose a text file under 200 KB.';return;}
    let text;
    try { text=await selectedFile.text(); }
    catch { status.textContent='Could not read that file.';return; }
    if(detached||stamp!==version)return;
    if(!text.trim()||text.length>50000||text.includes('\0')){
      status.textContent='Choose a non-empty text file of up to 50,000 characters.';return;
    }
    if(source.value && !(await confirmDialog('Open text file?','Replace the study material in this tab?','Replace text')))return;
    if(detached||stamp!==version)return;
    source.value=text;
    deck.value=selectedFile.name.replace(/\.[^.]+$/,'').slice(0,60)||'Recall Lab';
    invalidate();build();
  };
  const notePicker=h('div',{class:'row wrap'});
  async function openNote(id) {
    const stamp=++version;
    const {note}=await api.get('/api/notes/'+id);
    if (detached || stamp!==version || note.subject_id!==subject) return;
    const text=noteText(note.body);
    if(text.length>source.maxLength){
      status.textContent='This note exceeds 50,000 characters. Paste a shorter section.';
      return;
    }
    if (source.value && !(await confirmDialog('Replace study material?','This only changes the lab. The saved note stays as it is.','Replace text'))) return;
    if (detached || stamp!==version) return;
    source.value=text;
    deck.value=note.title.slice(0,60);invalidate();
    status.textContent='Loaded a text copy. Select a phrase to turn it into a blank.';
  }
  if (subject&&!saved) api.get('/api/notes?subject_id='+subject).then(async ({notes})=>{
    if(detached) return;
    if (!notes.length) { notePicker.append(h('a',{href:'#/studio/notes?subject='+subject},'Write a note'));return; }
    const picker=h('select',{'aria-label':'Saved note'},notes.map(n=>h('option',{value:n.id,selected:n.id===initialNote},n.title)));
    notePicker.append(picker,btn('Load note',e=>act(e.currentTarget,()=>openNote(picker.value))));
    if (initialNote && notes.some(n=>n.id===initialNote) && !source.value) await openNote(initialNote);
  }).catch(()=>{if(!detached) notePicker.replaceChildren(hint('Notes unavailable. You can still paste text.'));});
  function prepare() {
    stop();step('1 / 3 · Prepare');
    if(saved) {
      stage.replaceChildren(h('div',{class:'card stack'},
        h('h3',null,savedDeck||'All flashcards'),status,
        hint('For several blanks, separate answers with a slash surrounded by spaces. Quiz results leave review dates unchanged.'),
        h('a',{href:'#/studio/cards?subject='+subject+'&deck='+encodeURIComponent(savedDeck)},'Back to flashcards')),preview);
      renderPreview();
      if(root.isConnected)focusHeading();
      return;
    }
    stage.replaceChildren(h('div',{class:'card stack rl-editor'},
      h('h3',null,'Turn notes into questions'),notePicker,
      hint('Use one question and answer per line, separated by →, a tab or a colon and space. For a blank, select a phrase and choose Hide selection.'),
      source,file,row(btn('Hide selection',blank,'soft sm'),
        btn('Open text file',()=>file.click(),'ghost sm'),
        btn('Save text',()=>{
          if(source.value.trim())downloadText('recall.txt',source.value);
          else status.textContent='Add study material before saving text.';
        },'ghost sm'),
        btn('Use example',async()=>{
        if(source.value && !(await confirmDialog('Load example?','This replaces the text in this lab.','Load example')))return;
        source.value=example;deck.value='Recall Lab';invalidate();build();
      },'ghost sm')),row(btn('Build questions',build,''),status),
      hint(subject?'Practice clears when you leave. You can log individual mistakes or preview selected cards with Lumen before saving.':'Your text stays in this tab. Download your cards before leaving.')),preview);
    renderPreview();
    if(root.isConnected)focusHeading();
  }
  function start(batch) {
    stop();version++;round++;
    const pool=choice.checked?selected():[];
    const items=(random.checked?shuffle(batch):batch.slice()).map(c=>({...c,response:''}));
    const end=+timer.value?Date.now()+Number(timer.value)*60000:null;
    let closed=false;
    const time=h('b',{role:'timer',class:'rl-clock'},'Untimed');
    const progress=h('progress',{max:items.length,value:0,'aria-label':'Questions answered'});
    const label=h('span',null);
    const jump=btn('Next blank',()=>{
      const index=items.findIndex(x=>!x.response.trim());
      if(index<0)return;
      const input=answers[index].querySelector('input,textarea');
      input.scrollIntoView({block:'center'});
      input.focus({preventScroll:true});
    },'soft sm');
    function finish(expired=false) {
      if(closed)return;
      closed=true;stop();
      review(items,expired);
    }
    function update() {
      if(!end)return;
      const seconds=Math.max(0,Math.ceil((end-Date.now())/1000));
      time.textContent=Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0');
      if(!seconds)finish(true);
    }
    const answers=items.map((item,i)=>{
      const prompt=(i+1)+'. '+item.front;
      function record(value){
        if(end && Date.now()>=end){finish(true);return;}
        item.response=value;
        progress.value=items.filter(x=>x.response.trim()).length;
        jump.disabled=progress.value===items.length;
        label.textContent=progress.value+' / '+items.length+' answered';
      }
      if(choice.checked){
        return h('fieldset',{class:'rl-choices'},h('legend',null,prompt),
          choicesFor(item.back,pool).map(value=>h('label',{class:'check'},
            h('input',{type:'radio',name:'recall-'+i,onchange:()=>record(value)}),value)));
      }
      const input=h('textarea',{rows:2,maxlength:2000,autocomplete:'off',spellcheck:'false',
        oninput:()=>record(input.value)});
      return field(prompt,input);
    });
    step('2 / 3 · Recall');
    label.textContent='0 / '+items.length+' answered';
    stage.replaceChildren(h('div',{class:'card stack rl-sticky'},row(h('h3',null,'Round '+round),time,label,jump),progress),
      h('div',{class:'card stack rl-answers'},answers),
      row(btn('Check my answers',()=>finish(!!end&&Date.now()>=end),''),
        btn('End round',async()=>{if(await confirmDialog('End practice?','This discards your answers and keeps the question list.','End round')&&!closed){closed=true;prepare();}},'ghost')));
    if(end)tick=setInterval(update,250);
    update();focusHeading();
  }
  function review(items,expired) {
    step('3 / 3 · Review');
    const score=h('h3',{role:'status'});
    const filter=h('input',{type:'checkbox',onchange:refresh});
    const missed=()=>items.filter(x=>!x.correct);
    const foldCase=!choice.checked&&ignoreCase.checked;
    const retry=btn('Retry misses',()=>start(missed()),'');
    const save=btn(canSave?'Save missed cards':'Download missed cards',()=>saveCards(missed(),restore));
    function refresh(){
      const n=missed().length;
      score.textContent=(items.length-n)+' / '+items.length+' correct';
      retry.disabled=save.disabled=!n;
      list.forEach((card,i)=>{
        card.classList.toggle('rl-hide',filter.checked&&items[i].correct);
        const log=card.querySelector('.rl-log');
        if(log)log.classList.toggle('rl-hide',items[i].correct);
        card.querySelector('.rl-mark').textContent=items[i].correct?'Correct':items[i].response.trim()?'Review':'Unanswered';
      });
    }
    const list=items.map((x,i)=>{
      x.correct=foldCase?matches(x.response.toLowerCase(),x.back.toLowerCase()):matches(x.response,x.back);
      const log=subject?btn('Log mistake',()=>mistakeForm(subject,()=>{
        logged.add(x.front);
        showLogged();
      },null,{
        question:x.front, student_answer:x.response, correct_answer:x.back,
        topic:x.topic||topic.value, error_type:'recall'
      }),'soft sm rl-log'):null;
      function showLogged(){
        log.disabled=true;
        log.textContent='Logged in Mistake log';
      }
      if(log&&logged.has(x.front))showLogged();
      return h('div',{class:'card stack rl-result'},row(h('b',null,(i+1)+'. '+x.front),h('span',{class:'rl-mark'})),
        h('div',null,'Your answer · '+(x.response.trim()||'Unanswered')),
        h('div',null,'Reference · ',h('strong',null,x.back)),
        h('label',{class:'check'},h('input',{type:'checkbox',checked:x.correct,disabled:!x.response.trim(),
          onchange:e=>{ x.correct=e.target.checked;refresh(); }}),'Count as correct'),log);
    });
    const summary=h('div',{class:'rl-review card stack'},score,
      expired?h('b',null,'Time is up.'):null,
      hint((foldCase?'Capital letters were ignored.':'Matching is case-sensitive.')+' Tick equivalent answers before retrying. This practice does not change your marks.'),
      row(retry,save,btn('Repeat round',()=>start(items)),btn(saved?'Choose cards':'Edit questions',prepare,'ghost')),
      row(h('label',{class:'check'},filter,'Show misses only'),
        btn('Download results',()=>{
          const results=items.map((x,i)=>[(i+1)+'. '+x.front,'Your answer · '+(x.response.trim()||'Unanswered'),
            'Reference · '+x.back,x.correct?'Correct':'Review'].join('\n'));
          downloadText('recall-results.txt',[score.textContent,...results].join('\n\n'));
        },'ghost sm')));
    function restore(){stage.replaceChildren(summary,...list,row(btn('Review score',focusHeading,'soft')));refresh();focusHeading();}
    restore();
  }
  function saveCards(batch,back=prepare) {
    version++;
    const csv=()=>csvText(batch,topic.value,deck.value);
    const result=h('div',{class:'stack',role:'status'});
    const download=btn('Download CSV',()=>downloadText('recall.csv',csv(),'text/csv'));
    const cancel=btn('Back',back,'ghost');
    const check=btn('Preview import',()=>submit(csv(),true),'');
    const list=h('div',{class:'rl-list'},batch.map(c=>h('div',{class:'rl-item'},h('span',null,h('b',null,c.front),c.back))));
    deck.oninput=topic.oninput=()=>result.replaceChildren();
    async function submit(data,dry_run) {
      const controls=[cancel,check,deck,topic];
      controls.forEach(el=>el.disabled=true);
      result.replaceChildren(hint(dry_run?'Checking…':'Saving…'));
      try {
        const res=await api.post('/api/subjects/'+subject+'/flashcards/import',{csv:data,dry_run});
        if(detached)return;
        if(dry_run) {
          const {ok,duplicate,error}=res.counts;
          result.replaceChildren(h('b',null,ok+' ready · '+duplicate+' duplicates · '+error+' errors'));
          for(const c of res.preview.filter(x=>x.status!=='ok'))result.append(hint(c.error+' · '+c.front));
          if(ok)result.append(btn('Confirm save',()=>submit(data,false),''));
        } else {
          result.replaceChildren(h('b',null,res.imported+' saved · '+res.skipped.length+' skipped'),
            h('a',{href:'#/studio/cards?subject='+subject+'&deck='+encodeURIComponent(deck.value.trim())},'Open flashcards'));
          check.remove();
        }
      } catch(e){result.replaceChildren(hint(e.message||'Could not save. Try again.'));}
      finally {controls.forEach(el=>el.disabled=false);}
    }
    stage.replaceChildren(h('div',{class:'card stack'},h('h3',null,'Export '+batch.length+' flashcards'),
      row(field('Deck name',deck),field('Card topic',topic)),
      row(canSave?check:null,download,cancel),result,list));
    focusHeading();
  }
  prepare();
  if(saved) {
    status.textContent='Loading cards…';
    deck.value=savedDeck;
    Promise.all([api.get('/api/subjects/'+subject+'/flashcards'),import('./study.js')])
      .then(([data,{clozeParts,clozeBlank,hasCloze}])=>{
        if(detached)return;
        const set=data.cards.filter(c=>!savedDeck||(c.deck||'').toLowerCase()===savedDeck.toLowerCase());
        cards=set.filter(c=>!c.image_id).map(c=>({
          front:clozeBlank(c.front),topic:c.topic,
          back:hasCloze(c.front)?clozeParts(c.front).filter(p=>p.answer).map(p=>p.answer).join(' / '):c.back
        })).filter(c=>c.front.trim()&&c.back?.trim()&&c.back.length<=2000);
        cards.forEach((c,i)=>c.selected=i<limit);
        status.textContent=cards.length+' available. '+(set.length>cards.length?(set.length-cards.length)+' image or unsupported cards skipped. ':'')+
          (cards.length>limit?'Only the first '+limit+' are selected.':'');
        renderPreview();
      }).catch(()=>{status.textContent='Could not load this deck. Return to flashcards to try again.';});
  }
  return root;
}
