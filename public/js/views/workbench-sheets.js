import { h, modal, field } from '../kit.js';
import { templates, fromTemplate, duplicateContent, nextCopyTitle } from '../workbench-templates.mjs';
import { boardImage, mapImage } from './workbench-visual.js';
import { bar, button, hint } from './workbench-ui.js';

function topicInput(label, value, maxlength) {
  return h('input',{type:'text','aria-label':label,value,maxlength});
}

export function chooseTemplate(start) {
  let chosen = templates[0];
  const topic = topicInput('Topic','',60);
  topic.placeholder = 'Optional, e.g. renewable energy';
  const list = h('div',{class:'wb-template-list'});
  const details = h('div',{class:'wb-template-preview'});
  const cards = templates.map(spec=>button(spec.name,()=>show(spec)));
  list.append(...cards);
  function show(spec) {
    chosen = spec;
    cards.forEach((card,i)=>card.setAttribute('aria-pressed',String(templates[i]===spec)));
    const content = fromTemplate(spec.id);
    const board = boardImage(content);
    board.setAttribute('aria-label',spec.name+' board layout');
    details.replaceChildren(
      h('h3',{},spec.name),hint(spec.purpose),board,
      h('details',{},h('summary',{},spec.cues.length+' Cornell prompts · '+spec.branches.length+' map branches'),
        h('ul',{},spec.cues.map(cue=>h('li',{},cue))),
        hint('Map branches · '+spec.branches.join(' · '))));
  }
  show(chosen);
  const close = modal('New sheet from template',h('div',{class:'wb-stack'},
    field('Topic',topic),
    h('div',{class:'wb-template-grid'},list,details),
    hint('Creates a separate sheet in this subject. Edit the board labels, branches and prompts as you study.'),
    bar(button('Create from template',()=>{
      close();
      const title = topic.value.trim()?topic.value.trim()+' · '+chosen.name:chosen.name;
      return start(title,fromTemplate(chosen.id,topic.value));
    },''),button('Cancel',()=>close()))),{wide:true});
}

export function duplicateSheet(name, sheets, content, start) {
  const title = topicInput('Duplicate title',nextCopyTitle(name,sheets),120);
  const include = h('input',{type:'checkbox',checked:true});
  const close = modal('Duplicate sheet',h('div',{class:'wb-stack'},
    field('Duplicate title',title),
    hint('Copy this board, map and notes to a new sheet in the same subject. The two sheets can be edited independently.'),
    content.practice?h('label',{class:'wb-choice'},include,'Include practice questions, answers and score'):null,
    bar(button('Create duplicate',()=>{
      if (!title.value.trim()) { title.focus(); throw Error('Enter a title for the duplicate.'); }
      close();
      return start(title.value.trim(),duplicateContent(content,include.checked));
    },''),button('Cancel',()=>close()))));
  title.select();
}

function writingLines(count) {
  return h('div',{class:'wb-write','aria-label':'Writing space'},Array.from({length:count},()=>h('div')));
}

function cornellSection(content, worksheet) {
  const rows = content.rows.filter(r=>r.cue.trim() || r.note.trim());
  const section = h('section',{class:'wb-note-print'},h('h2',{},'Cornell notes'));
  for (const [index,row] of rows.entries()) {
    section.append(h('div',{class:'wb-print-row'},
      h('h3',{},row.cue.trim() || 'Note '+(index+1)),
      worksheet || !row.note.trim()?writingLines(4):h('div',{class:'wb-text'},row.note)));
  }
  if (content.summary.trim() || worksheet || !rows.length) section.append(
    h('h3',{},'Summary'),worksheet || !content.summary.trim()?writingLines(4):h('div',{class:'wb-text'},content.summary));
  return section;
}

function practiceSection(round, worksheet) {
  const checked = round.items.filter(q=>q.correct!==null);
  const score = checked.filter(q=>q.correct).length;
  return h('section',{},h('h2',{},round.source+' practice'),
    worksheet?null:h('p',{},score+' correct · '+(checked.length-score)+' missed · '+(round.items.length-checked.length)+' unchecked'),
    round.items.map((q,i)=>h('div',{class:'wb-print-answer'},
      h('h3',{},(i+1)+'. '+q.front),
      worksheet?writingLines(4):[
        h('div',{class:'wb-text'},h('strong',{},q.correct===null?'Unchecked':q.correct?'Correct':'Missed'),' · ',q.answer || 'No response'),
        h('div',{class:'wb-text'},h('strong',{},'Key'),' · ',q.back)
      ])));
}

function paper({subject,title,content},selected) {
  return h('article',{class:'psheet fs-m wb-summary'},
    h('header',{},h('span',{},subject+' · '+(selected.worksheet?'Worksheet':'Study summary')),h('h1',{},title)),
    selected.board?h('section',{class:'wb-picture'},h('h2',{},'Whiteboard'),boardImage(content)):null,
    selected.map?h('section',{class:'wb-map-print'},h('h2',{},'Mind map'),mapImage(content.nodes)):null,
    selected.notes?cornellSection(content,selected.worksheet):null,
    selected.practice && content.practice?practiceSection(content.practice,selected.worksheet):null);
}

const defaults = ()=>({board:true,map:true,notes:true,practice:false,worksheet:false});

// Keep a single paper snapshot outside the editing area. Native Ctrl/Cmd+P
// prints the same content, even when the user skipped the preview button.
export function printSummary(snapshot, reader, onClose) {
  const selected = defaults();
  const article = h('div',{class:'wb-pages'});
  const controls = h('div',{class:'ptool'});
  const preview = h('div',{class:'pview wb-preview'},controls,article);
  const print = button('Print or save PDF',()=>window.print(),'');
  const back = button('Back to editor',onClose);
  function draw() {
    const active = selected.board || selected.map || selected.notes || selected.practice;
    print.disabled = !active;
    article.replaceChildren(active?paper(snapshot,selected):hint('Choose at least one section to print.'));
  }
  function choice(key,label) {
    return h('label',{class:'wb-choice'},h('input',{type:'checkbox',checked:selected[key],onchange:e=>{
      selected[key]=e.target.checked;
      draw();
    }}),label);
  }
  controls.append(bar(back,print),bar(
    choice('board','Whiteboard'),choice('map','Mind map'),choice('notes','Cornell notes'),
    snapshot.content.practice?choice('practice','Practice round'):null,
    choice('worksheet','Blank answer spaces')),
    hint('Blank spaces hide notes, the summary and practice answers. The whiteboard and map stay visible when selected.'));
  draw();
  reader.replaceChildren(preview);
  back.focus();
}

export function defaultPaper(snapshot) {
  return paper(snapshot,defaults());
}
