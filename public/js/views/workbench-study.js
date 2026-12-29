import { h, api, field, toast, confirmDialog, modal, safeFragment } from '../kit.js';
import { blankRow, outline, pairs, newRound, invalidContent } from '../workbench.mjs';
import { matches } from '../recall.mjs';
import { clozeParts, clozeBlank, hasCloze } from './study.js';
import { bar, button, options, hint, download } from './workbench-ui.js';
import { preview } from './workbench-visual.js';

function area(label,value,placeholder,limit,rows,change) {
  return h('textarea',{'aria-label':label,value,placeholder,rows,maxlength:limit,oninput:e=>change(e.target.value)});
}

function noteBlocks(c) {
  const root = h('div');
  function paragraph(text) {
    const p = h('p');
    text.split('\n').forEach((line,i)=>{ if(i) p.append(h('br')); p.append(line); });
    root.append(p);
  }
  for (const r of c.rows) {
    if (r.cue.trim()) root.append(h('h2',{},r.cue));
    if (r.note.trim()) paragraph(r.note);
  }
  if (c.summary.trim()) { root.append(h('h2',{},'Summary')); paragraph(c.summary); }
  return root;
}

export function cornellView({content:c,name,changed,mode,subject}) {
  const root = h('div',{class:'wb-stack'});
  let hidden = false;
  const removed = [];
  function insert(row, index=c.rows.length) {
    if (c.rows.length>=80) return toast('This sheet already has 80 rows.',true);
    if (c.rows.length===1 && !c.rows[0].cue && !c.rows[0].note && row.cue) c.rows[0]=row;
    else c.rows.splice(index,0,row);
    hidden = false;
    changed(); draw();
    root.querySelectorAll('.wb-cue textarea')[Math.min(index,c.rows.length-1)]?.focus();
  }
  async function importNote() {
    const {notes} = await api.get('/api/notes?subject_id='+subject);
    if (!root.isConnected) return;
    if (!notes.length) return toast('Save a note in this subject first.');
    const select = options('Saved note',notes.map(n=>[n.id,n.title]),notes[0].id,()=>{});
    const close = modal('Bring in a note',h('div',{class:'wb-stack'},select,
      hint('Copies the title and plain text into one row. Images and formatting stay in Notes.'),
      button('Insert text',async e=>{
        const btn = e.currentTarget;
        btn.disabled = true;
        try {
          const {note} = await api.get('/api/notes/'+select.value);
          if (!btn.isConnected || !root.isConnected || note.subject_id!==subject) return;
          const text = safeFragment(note.body);
          text.querySelectorAll('p,br,h1,h2,h3,li,pre,blockquote').forEach(block=>block.after('\n'));
          const body = text.textContent.trim();
          if (!body || body.length>8000) return toast('Choose a note with 1 to 8,000 characters of text.',true);
          close(); insert({cue:note.title.slice(0,500),note:body});
        } finally { btn.disabled=false; }
      },'')));
  }
  async function publish(e) {
    const btn = e.currentTarget;
    const blocks = noteBlocks(c);
    if (!blocks.textContent.trim() || blocks.innerHTML.length>200000) return toast('Enter some text and keep this copy under 200,000 HTML characters.',true);
    btn.disabled = true;
    try {
      const {note} = await api.post('/api/notes',{title:name(),subject_id:subject,body:blocks.innerHTML});
      if (!root.isConnected) return;
      const close = modal('Copy saved',h('div',{class:'wb-stack'},
        hint('This note is a separate copy. Future sheet edits stay here.'),
        h('a',{class:'btn',onclick:()=>close(),href:'#/studio/notes/'+note.id+'?subject='+subject},'Open in Notes')));
    } finally {btn.disabled=false;}
  }
  function draw() {
    const rows = c.rows.map((r,i)=>{
      const move = delta=>{
        c.rows.splice(i,1);
        c.rows.splice(i+delta,0,r);
        changed(); draw();
        root.querySelectorAll('.wb-cue textarea')[i+delta]?.focus();
      };
      return h('div',{class:'wb-row'},
        h('div',{class:'wb-cue'},field('Cue '+(i+1),area('Cue '+(i+1),r.cue,'Ask a question',500,3,v=>{r.cue=v;changed();}))),
        hidden ? button('Reveal notes',e=>{
          e.currentTarget.replaceWith(h('div',{class:'wb-text'},r.note || 'No notes yet.'));
        },'soft') : field('Notes '+(i+1),area('Notes '+(i+1),r.note,'Record the key details',8000,4,v=>{r.note=v;changed();})),
        h('div',{class:'wb-actions'},
          button('↑',()=>move(-1),'ghost',{disabled:!i,'aria-label':'Move row '+(i+1)+' up'}),
          button('↓',()=>move(1),'ghost',{disabled:i===c.rows.length-1,'aria-label':'Move row '+(i+1)+' down'}),
          button('Remove',()=>{
            removed.push({r,i});
            c.rows.splice(i,1);
            if (!c.rows.length) c.rows.push(blankRow());
            changed(); draw();
          },'ghost',{'aria-label':'Remove row '+(i+1)})));
    });
    root.replaceChildren(
      bar(button(hidden?'Show all notes':'Cover notes',()=>{hidden=!hidden;draw();},'soft'),
        button('Import note',importNote),button('Copy to Notes',publish),
        button('Download text',()=>download(name(),'.txt',[name(),...c.rows.map(r=>r.cue+'\n'+r.note),'Summary\n'+c.summary].join('\n\n'),'text/plain'))),
      ...rows,bar(button('Add row',()=>insert(blankRow()),'soft',{disabled:c.rows.length>=80}),
        removed.length?button('Restore row',()=>{ const {r,i}=removed.pop();insert(r,i); },'ghost',{disabled:c.rows.length>=80}):null,
        button('Split practice →',()=>mode('practice'),'')),
      hidden ? hint('Summary covered. Show all notes to continue editing.') :
        field('Summary',area('Summary',c.summary,'Explain the main idea in your own words',8000,4,v=>{c.summary=v;changed();})),
      hint('Each completed cue and note becomes a practice question and answer.'));
  }
  draw();
  return root;
}

function cardPairs(cards) {
  return cards.filter(card=>!card.image_id).map(card=>{
    const gap = hasCloze(card.front);
    return {front:gap?clozeBlank(card.front):card.front,
      back:gap?clozeParts(card.front).filter(p=>p.answer).map(p=>p.answer).join(' / '):card.back};
  }).filter(q=>q.front?.trim() && q.back?.trim() && q.front.length<=2000 && q.back.length<=8000);
}

export function practiceView({content:c,changed,subject,mode}) {
  const root = h('div',{class:'wb-split'});
  const reference = h('div',{class:'wb-stack wb-reference'});
  const quiz = h('div',{class:'wb-stack wb-quiz'});
  const sources = ['Cornell','Mind map','Flashcards'];
  let source = c.practice?.source || (pairs(c,'Cornell').length?'Cornell':c.nodes.length>1?'Mind map':'Cornell');
  let resource = c.practice?'Hidden':source==='Mind map'?'Mind map':'Cornell';
  function show() {
    const choose = options('Reference',['Cornell','Mind map','Whiteboard','Hidden'].map(x=>[x,x]),resource,v=>{resource=v;show();});
    const body = h('div',{class:'wb-text'});
    if (resource==='Cornell') {
      const notes = noteBlocks(c);
      body.append(notes.textContent?notes:hint('Add cues and notes to use this reference.'));
    } else if (resource==='Mind map') {
      body.append(...outline(c.nodes).map(n=>h('div',{},'› '.repeat(Math.min(n.depth,8)),n.label)));
    } else if (resource==='Whiteboard') body.append(preview(c));
    else body.append(hint('Reference hidden. Try recalling the answer before you check it.'));
    reference.replaceChildren(bar(h('strong',{},'Reference'),choose),body);
  }
  function update() {changed();draw();}
  async function start(questions,kind) {
    if (!questions.length) return toast('No eligible questions in this source.',true);
    const round = newRound(kind,questions);
    const error = invalidContent({...c,practice:round});
    if (error) return toast(error,true);
    if (c.practice && !await confirmDialog('Replace practice?', 'This replaces the current answers and score.', 'Start round')) return;
    if (!root.isConnected) return;
    source=kind;
    c.practice=round;
    resource='Hidden';show();update();
  }
  async function begin(e) {
    if (source!=='Flashcards') return start(pairs(c,source),source);
    const btn = e.currentTarget;
    btn.disabled=true;
    try {
      const {cards} = await api.get('/api/subjects/'+subject+'/flashcards');
      if (btn.isConnected) await start(cardPairs(cards),'Flashcards');
    } finally {btn.disabled=false;}
  }
  function draw() {
    const round = c.practice;
    const count = source==='Flashcards'?null:pairs(c,source).length;
    quiz.replaceChildren(bar(options('Question source',sources.map(s=>[s,s]),source,v=>{source=v;draw();}),
      button(round?'New round':'Start round',begin,'',{disabled:count===0})));
    if (!count && count!==null) quiz.append(
      hint(source==='Cornell'?'Complete a cue and its note to start.':'Add a child idea to your map to start.'),
      button(source==='Cornell'?'Edit Cornell notes':'Edit mind map',()=>mode(source==='Cornell'?'cornell':'map'),'soft'));
    else quiz.append(hint(source==='Flashcards'?'Uses up to 30 recent text cards. Separate multiple gaps with / surrounded by spaces.':Math.min(count,30)+(count===1?' question':' questions')+' from up to 30 complete entries.'));
    if (round) {
      const {items,index} = round;
      const q = items[index];
      const score = items.filter(item=>item.correct).length;
      quiz.append(h('strong',{role:'status'},round.source+' · '+(q?'Question '+(index+1)+' of '+items.length:'Finished')+' · '+score+' correct'));
      if (q) {
        const answer = area('Your answer',q.answer,'Write what you remember',4000,5,v=>{q.answer=v;changed();});
        answer.readOnly = q.correct!==null;
        quiz.append(h('div',{class:'wb-text wb-question'},q.front),field('Your answer',answer));
        if (q.correct===null) {
          quiz.append(button('Check answer',()=>{q.correct=matches(q.answer,q.back);update();},'soft'),
            hint('Exact check keeps case and signs. Review equivalent wording yourself.'));
        } else {
          quiz.append(h('div',{class:'wb-text wb-key'},h('strong',{},q.correct?'Correct':'Review answer'),'\n',q.back),
            bar(button(q.correct?'Mark missed':'Count as correct',()=>{q.correct=!q.correct;update();}),
              button(index===items.length-1?'Finish':'Next question',()=>{round.index++;update();},'')));
        }
      } else {
        const missed = items.filter(item=>!item.correct);
        quiz.append(h('progress',{max:items.length,value:score,'aria-label':'Correct answers'}),
          ...missed.map(item=>h('details',{},h('summary',{},item.front),h('div',{class:'wb-text'},'Your answer\n'+(item.answer||'—')+'\n\nAnswer key\n'+item.back))),
          missed.length?button('Retry missed',()=>start(missed,round.source),'soft'):hint('Every answer correct.'));
      }
      quiz.append(button('Clear round',async()=>{
        if (await confirmDialog('Clear practice?', 'Forget this round and its answers.', 'Clear')) { c.practice=null;update(); }
      }));
    }
    quiz.append(hint('Your latest round saves with this sheet. Practice leaves grades and review dates unchanged.'));
  }
  show(); draw();
  root.append(reference,quiz);
  return root;
}
