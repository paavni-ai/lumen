import { h, S, api, pageHead, field, live, query, modal, toast, confirmDialog } from '../kit.js';
import { kinds, styles, maxQuotes, limits, citation, inText, quotation, bibliography, researchText } from '../research.mjs';

const button = (label, onclick, type='ghost sm') => h('button',{type:'button',class:'btn '+type,onclick},label);
const row = (...kids) => h('div',{class:'row wrap'},kids);
const hint = s => h('p',{class:'small muted'},s);
const options = (pairs,selected) => pairs.map(([value,label])=>h('option',{value,selected:value===selected},label));
const itemPath = s => '/api/research/'+s.id;
const plural = (n,word) => n+' '+word+(n===1?'':'s');

async function copy(text) {
  try { await navigator.clipboard.writeText(text); toast('Copied'); }
  catch {
    const box=h('textarea',{readonly:true,rows:7,value:text,'aria-label':'Text to copy'});
    modal('Copy this text',box);
    box.select();
  }
}

function download(title,contents) {
  const url=URL.createObjectURL(new Blob([contents+'\n'],{type:'text/plain;charset=utf-8'}));
  h('a',{href:url,download:title+'.txt'}).click();
  setTimeout(()=>URL.revokeObjectURL(url),2000);
}

function editor(title,label,children,save) {
  const err=h('p',{class:'err',role:'alert'});
  const submit=h('button',{type:'submit',class:'btn'},label);
  const body=h('form',{class:'stack rs-form',onsubmit:async e=>{
    e.preventDefault();
    if (submit.disabled) return;
    submit.disabled=true;
    err.textContent='';
    try { await save(); close(); }
    catch (e) { err.textContent=e.message; submit.disabled=false; }
  }},children,err,row(submit,button('Cancel',()=>close())));
  const close=modal(title,body,{wide:true});
}

function editSource(s,collections,group,save){
  const d=s?.details||{};
  const input=(key,value,attrs={})=>h('input',{name:key,value:value||'',maxlength:limits[key],...attrs});
  const title=input('title',s?.title,{required:true});
  const kind=h('select',null,options(kinds,d.kind));
  const collection=input('collection',s?.collection||group,{list:'rs-groups',placeholder:'General'});
  const author=input('author',d.author,{placeholder:'Chen, L. or organisation name'});
  const publisher=input('publisher',d.publisher);
  const year=input('year',d.year,{inputmode:'numeric',placeholder:'YYYY'});
  const url=input('url',d.url,{type:'url',placeholder:'https://'});
  const notes=h('textarea',{rows:3,maxlength:limits.notes,value:d.notes||''});
  editor(s?.id?'Edit source':'Add a source','Save source',[
    field('Title',title),
    h('div',{class:'rs-duo'},field('Source type',kind),field('Collection',collection)),
    h('datalist',{id:'rs-groups'},collections.map(v=>h('option',{value:v},v))),
    h('div',{class:'rs-duo'},field('Author or organisation',author),field('Year published',year)),
    field('Publisher, journal or website',publisher),field('Source URL',url),field('Source notes',notes),
    !s?.id && d.quotes?.length ? h('div',{class:'rs-quote'},h('b',null,'Imported quotation'),h('blockquote',null,d.quotes[0].text),hint('Check the title and publication details before saving.')) : null,
    hint('Only the title is required. Type a collection name to start a group, or reuse one from this subject.')
  ],()=>save({...s,title:title.value,collection:collection.value,details:{
    kind:kind.value,author:author.value,publisher:publisher.value,year:year.value,url:url.value,
    notes:notes.value,quotes:d.quotes||[]
  }}));
}

function quoteEditor(s,index,save,initial){
  const q=s.details.quotes[index] || initial;
  const text=h('textarea',{rows:5,maxlength:limits.text,required:true,value:q?.text||''});
  const page=h('input',{maxlength:limits.page,placeholder:'12, 18–19 or Chapter 4',value:q?.page||''});
  const note=h('textarea',{rows:3,maxlength:limits.note,value:q?.note||''});
  editor(index>=0?'Edit quotation':'Add a quotation','Save quotation',[
    h('strong',null,s.title),field('Quoted text',text),field('Page or location',page),field('How will you use it?',note)
  ],()=>{
    const quotes=s.details.quotes.slice();
    quotes[index>=0?index:quotes.length]={text:text.value,page:page.value,note:note.value};
    return save({...s,details:{...s.details,quotes}});
  });
}

function pickHighlight(subject,sources,edit,save) {
  const content=h('div',{class:'stack rs-form'});
  const close=modal('Use a notebook highlight',content);
  const show=offset=>{
    content.replaceChildren(live(()=>api.get('/api/reading-notebook?kind=text&subject='+subject.id+'&offset='+offset),
      ({items,more})=>h('div',{class:'stack'},
        hint('Copy a text highlight from '+subject.name+'. Its original note stays in your notebook.'),
        !items.length ? hint('Add a text highlight in Reading desk first.') : null,
        items.map(n=>{
          const page=n.unit_label?.toLowerCase()==='page'?String(n.unit):[n.unit_label,n.unit].filter(Boolean).join(' ');
          const quote={text:n.quote,page,note:n.comment};
          const existing=sources.filter(s=>s.title===n.title && s.details.quotes.length<maxQuotes);
          return h('section',{class:'card stack'},h('b',null,n.title),h('p',null,n.quote),
            n.comment?hint(n.comment):null,row(
              button('New source',()=>{close();edit({title:n.title,details:{kind:'other',quotes:[quote]}});},'soft sm'),
              existing.map(s=>button('Add to '+s.collection,()=>{close();quoteEditor(s,-1,save,quote);}))));
        }),
        row(offset?button('Previous highlights',()=>show(offset-40)):null,more?button('Next highlights',()=>show(offset+40)):null,
          h('a',{class:'btn ghost sm',href:'#/reader?subject='+subject.id,onclick:close},'Reading desk')))));
  };
  show(0);
}

function manage(subject,sources,selected){
  const route='/api/subjects/'+subject.id+'/research';
  const picker=h('select',{'aria-label':'Research subject',onchange:e=>location.hash='#/research?subject='+e.target.value},
    options(S.subjects.filter(s=>!s.archived).map(s=>[s.id,s.name]),subject.id));
  const search=h('input',{type:'search',placeholder:'Title, author, notes or quote',oninput:paint});
  const group=h('select',{onchange:paint});
  const style=h('select',{onchange:paint},options(styles,'author-date'));
  const summary=h('p',{role:'status',class:'small muted'});
  const list=h('div',{class:'rs-list'});
  const detail=h('div',{class:'rs-detail stack'});
  const exports=h('div',{class:'card stack rs-export'});
  const print=h('div',{class:'rs-print'});
  const groups=()=>[...new Set(sources.map(s=>s.collection))].sort((a,b)=>a.localeCompare(b));

  function updateGroup(value){
    group.replaceChildren(...options([['','All collections'],...groups().map(v=>[v,v])],value));
  }
  function remember(){
    if(list.isConnected)history.replaceState(history.state,'','#/research?subject='+subject.id+(selected?'&id='+selected:''));
  }
  async function save(s){
    const result=s.id?await api.put(itemPath(s),s):await api.post(route,s);
    const next=result.source;
    sources=[next,...sources.filter(x=>x.id!==next.id)];
    selected=next.id;
    search.value='';
    updateGroup(group.value?next.collection:'');
    remember();
    paint();
    toast('Saved to Research Centre');
  }
  function edit(s){editSource(s,groups(),group.value,save);}
  async function remove(s){
    if(!await confirmDialog('Delete this source?','This removes “'+s.title+'” and its quotations permanently. Text already copied into a draft stays there.'))return;
    try{
      await api.del(itemPath(s),{revision:s.revision});
      sources=sources.filter(x=>x.id!==s.id);
      updateGroup(group.value);
      selected=null;
      remember();
      paint();
      toast('Source deleted');
    }catch(e){toast(e.message,true);}
  }
  async function removeQuote(s,i){
    if(!await confirmDialog('Delete this quotation?','Its note will also be deleted.'))return;
    try{await save({...s,details:{...s.details,quotes:s.details.quotes.filter((_,k)=>i!==k)}});}
    catch(e){toast(e.message,true);}
  }

  function sourceCard(s){
    const d=s.details, current=style.value;
    const gaps=[!d.author&&'author',!d.year&&'year',!d.publisher&&'publisher or site',d.kind==='web'&&!d.url&&'URL'].filter(Boolean);
    return h('section',{class:'card stack'},
      h('div',{class:'rs-tag'},s.collection+' · '+kinds.find(([id])=>id===d.kind)[1]),
      h('h2',{tabindex:-1},s.title),
      row(button('Edit source',()=>edit(s),'soft sm'),d.url?h('a',{href:d.url,class:'btn ghost sm',target:'_blank',rel:'noopener noreferrer'},'Open original ↗'):null,button('Delete source',()=>remove(s))),
      h('div',{class:'rs-cite stack'},h('b',null,'Reference draft'),h('p',null,citation(s,current)),
        h('p',null,'In text · '+inText(s,current)),
        row(button('Copy reference',()=>copy(citation(s,current)),'soft sm'),button('Copy in-text citation',()=>copy(inText(s,current))))),
      gaps.length?hint('Check missing details · '+gaps.join(', ')):null,
      d.notes?h('p',{class:'rs-notes'},d.notes):null,
      h('div',{class:'row wrap between'},h('h3',null,'Quotations · '+d.quotes.length),
        d.quotes.length<maxQuotes?button('Add quotation',()=>quoteEditor(s,-1,save),'sm'):hint('30 quotations saved')),
      !d.quotes.length?hint('Save an exact passage with its page and a note about why it matters.'):null,
      d.quotes.map((q,i)=>h('div',{class:'rs-quote stack'},
        h('blockquote',null,quotation(s,q,current)),q.note?h('p',{class:'rs-notes'},q.note):null,
        row(button('Copy quotation',()=>copy(quotation(s,q,current)),'soft sm'),button('Edit quotation',()=>quoteEditor(s,i,save)),button('Delete quotation',()=>removeQuote(s,i))))));
  }

  function paint(){
    const term=search.value.trim().toLowerCase();
    const matches=sources.filter(s=>{
      if(group.value&&group.value!==s.collection)return false;
      const d=s.details;
      return !term||[s.title,s.collection,d.author,d.year,d.publisher,d.url,d.notes,...d.quotes.flatMap(q=>[q.text,q.note,q.page])]
        .some(t=>t.toLowerCase().includes(term));
    });
    const current=matches.find(s=>s.id===selected)||matches[0];
    const count=matches.reduce((n,s)=>n+s.details.quotes.length,0);
    summary.textContent=plural(matches.length,'source')+' · '+plural(count,'quotation');
    list.replaceChildren(...matches.map(s=>h('button',{type:'button',class:'rs-choice','aria-pressed':String(s===current),onclick:()=>{
      selected=s.id;remember();paint();detail.querySelector('h2').focus();
    }},h('strong',null,s.title),h('span',{class:'small muted'},[s.details.author,s.details.year,s.collection].filter(Boolean).join(' · ')))));
    detail.replaceChildren(current?sourceCard(current):h('div',{class:'card stack'},
      h('h2',null,sources.length?'No matching sources':'Start a source collection'),
      hint(sources.length?'Clear the search or choose a different collection.':'Add a book, article or website. Organise quotations here, then insert them in the writing editor.'),
      sources.length?button('Clear filters',()=>{search.value='';group.value='';paint();}):button('Add first source',()=>edit(null),'soft sm')));
    const title=style.value==='mla'?'Works cited':'References';
    const refs=bibliography(matches,style.value);
    const paper=h('div',{class:'rs-paper'},h('h2',null,title),h('p',null,refs));
    print.replaceChildren(paper);
    exports.replaceChildren(h('h2',null,title),hint('Based on the '+plural(matches.length,'source')+' shown. Check author names, publication details, punctuation and italics against your course guide.'),
      matches.length?row(button('Copy bibliography',()=>copy(refs),'soft sm'),button('Download bibliography',()=>download(title,refs)),
        button('Download notes',()=>download('Research notes',researchText(matches,style.value))),button('Print references',()=>window.print())):hint('Add or select a source to export.'),
      matches.length?h('details',null,h('summary',null,'Preview bibliography'),paper.cloneNode(true)):null);
  }

  updateGroup('');
  paint();
  return h('div',{class:'view stack research-centre'},
    pageHead({dept:'studio',title:'Research Centre',sub:'Keep the evidence for each assignment together.',actions:[picker,button('Add source',()=>edit(null),'sm')]}),
    h('div',{class:'card stack rs-tools'},
      h('div',{class:'rs-filters'},field('Search sources',search),field('Collection filter',group),field('Citation style',style)),
      h('div',{class:'row wrap between'},summary,row(button('Use highlight',()=>pickHighlight(subject,sources,edit,save),'soft sm'),h('a',{class:'btn ghost sm',href:'#/notebook?subject='+subject.id},'Reading notebook'),h('a',{class:'btn soft sm',href:'#/write?subject='+subject.id},'Open editor')))),
    h('div',{class:'rs-layout'},list,detail),exports,print);
}

export function researchView(){
  const q=query(), selected=Number(q.id)||null;
  const active=S.subjects.filter(s=>!s.archived);
  if(!active.length)return h('div',{class:'view card stack research-centre'},h('h1',null,'Research Centre'),
    hint('Start with a subject to organise your sources.'),h('a',{class:'btn',href:'#/academics'},'Add a subject'));
  return live(async()=>{
    const sid=Number(q.subject)||(selected?(await api.get('/api/research/'+selected)).source.subject_id:null);
    const subject=active.find(s=>s.id===sid)||active[0];
    const {sources}=await api.get('/api/subjects/'+subject.id+'/research');
    return {subject,sources};
  },({subject,sources})=>manage(subject,sources,selected));
}
