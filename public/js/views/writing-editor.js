import {h,api,field,modal,toast} from '../kit.js';
import {allowedTag,validNodes} from '../writing.mjs';
import {citation,inText,quotation,bibliography,styles} from '../research.mjs';

const aliases={div:'p',b:'strong',i:'em',strike:'s',h1:'h2'};
export const btn=(label,run,style='ghost sm')=>h('button',{type:'button',class:'btn '+style,onclick:run},label);
const opts=(label,rows,draw)=>h('select',{'aria-label':label,onchange:draw},rows.map(([value,text])=>h('option',{value},text)));

export function nodesFromDOM(parent){
  const nodes=[];
  for(const item of parent.childNodes){
    if(item.nodeType===3)nodes.push(item.textContent);
    else if(item.nodeType===1){
      const tag=aliases[item.localName]||item.localName;
      const children=nodesFromDOM(item);
      if(allowedTag(tag))nodes.push([tag,children]);
      else nodes.push(...children);
    }
  }
  return nodes;
}

export function renderNodes(nodes){
  if(!validNodes(nodes))throw Error('Invalid document formatting.');
  const wrap=list=>list.map(n=>typeof n==='string'?document.createTextNode(n):h(n[0],null,wrap(n[1])));
  return wrap(nodes);
}

async function sourceDialog(sid,paste,active){
  const {sources}=await api.get('/api/subjects/'+sid+'/research');
  if(!active())return;
  const manage=h('a',{href:'#/research?subject='+sid,onclick:()=>close()},'Open Research Centre');
  const root=h('div',{class:'stack wr-cite'});
  const close=modal('Cite a source',root);
  if(!sources.length){
    root.append(h('p',null,'Add your first source to this subject to use citations and quotations.'),manage);
    return;
  }
  const picker=opts('Research source',sources.map((s,i)=>[i,s.title]),refresh);
  const style=opts('Citation style',styles,draw);
  const format=opts('Insert as',[['short','In-text citation'],['full','Full reference'],['all','All sources in this subject']],draw);
  const page=h('input',{type:'text',maxlength:80,oninput:draw,placeholder:'e.g. 12'});
  const pageField=field('Page or location',page);
  const preview=h('p',{class:'wr-example'});
  function refresh(){
    const source=sources[picker.value];
    for(const old of [...format.options].slice(3))old.remove();
    source.details.quotes.forEach((q,i)=>format.append(h('option',{value:'q'+i},'Quote '+(i+1)+' · '+q.text.slice(0,60))));
    draw();
  }
  function draw(){
    const source=sources[picker.value];
    const type=format.value;
    pageField.hidden=type!=='short';
    picker.disabled=type==='all';
    preview.textContent=type==='short'?inText(source,style.value,page.value):
      type==='full'?citation(source,style.value):
      type==='all'?bibliography(sources,style.value):
      quotation(source,source.details.quotes[Number(type.slice(1))],style.value);
  }
  refresh();
  root.append(field('Research source',picker),field('Citation style',style),field('Insert as',format),pageField,preview,
    h('p',{class:'small muted'},'Check the citation against your style guide. Inserted text stays the same if you later edit the source.'),
    h('div',{class:'row wrap between'},manage,btn('Insert into draft',()=>{close();if(active())paste(preview.textContent);},'')));
  picker.focus();
}

export function writingEditor(subject,changed){
  let savedRange=null;
  const body=h('div',{class:'wr-body',contenteditable:'true',role:'textbox','aria-label':'Document body','aria-multiline':'true',
    spellcheck:'true',oninput:changed,onfocus:()=>document.execCommand('defaultParagraphSeparator',false,'p'),
    onpaste:e=>{e.preventDefault();document.execCommand('insertText',false,e.clipboardData.getData('text/plain'));},
    ondrop:e=>e.preventDefault()});
  const remember=()=>{
    const selection=getSelection();
    if(selection.rangeCount&&body.contains(selection.getRangeAt(0).commonAncestorContainer))savedRange=selection.getRangeAt(0).cloneRange();
  };
  for(const event of ['pointerup','keyup','input','blur'])body.addEventListener(event,remember);
  function command(cmd,value){
    if(!body.isConnected)return;
    const target=savedRange?.cloneRange();
    body.focus();
    if(target&&body.contains(target.commonAncestorContainer)){
      const s=getSelection();s.removeAllRanges();s.addRange(target);
    }
    if(!document.execCommand(cmd,false,value))toast('This action is unavailable at the current cursor position.');
    remember();
  }
  const toolbar=h('div',{class:'wr-toolbar',role:'group','aria-label':'Text formatting'});
  for(const [name,cmd,arg,style] of [
    ['Paragraph','formatBlock','p'],['Heading','formatBlock','h2'],['Subheading','formatBlock','h3'],
    ['Bold','bold',null,'strong'],['Italic','italic',null,'em'],['Underline','underline',null,'u'],
    ['Bullets','insertUnorderedList'],['Numbered list','insertOrderedList'],['Quote','formatBlock','blockquote'],
    ['Undo','undo'],['Redo','redo']
  ])toolbar.append(h('button',{type:'button',onmousedown:e=>e.preventDefault(),onclick:()=>command(cmd,arg)},style?h(style,null,name):name));
  toolbar.append(h('button',{type:'button',class:'wr-source',onmousedown:e=>e.preventDefault(),onclick:()=>{
    sourceDialog(subject.id,text=>command('insertText',text),()=>body.isConnected).catch(e=>toast(e.message,true));
  }},'Cite source'));
  return {body,toolbar,load(nodes){savedRange=null;body.replaceChildren(...renderNodes(nodes));}};
}
