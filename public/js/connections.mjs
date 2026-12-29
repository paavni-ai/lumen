// Build neighbours only when a record is selected. Popular topics and large
// collections need one index entry per member, not every pair of members.
export const labels={subject:'Subject',topic:'Topic',note:'Note',file:'File',card:'Flashcard',assignment:'Assignment',draft:'Draft',source:'Source'};
export const key=n=>n.kind+'-'+n.id;
const normal=s=>String(s||'').normalize('NFC').toLowerCase().trim().replace(/\s+/g,' ');
const stop=new Set('what which where should these those explain about before after would their there using introduction essay report assignment notes draft untitled question example study review template research source guide define describe topic practice test revision chapter lesson'.split(' '));
const words=title=>new Set((normal(title).match(/[\p{L}\p{N}]+/gu)||[]).filter(w=>w.length>=4&&/\p{L}/u.test(w)&&!stop.has(w)));

export function buildGraph(nodes){
  const byKey=new Map(nodes.map(n=>[key(n),n]));
  const tags=new Map(),terms=new Map(),direct=new Map(),topics=new Map();
  function connect(a,b,reason){
    if(!byKey.has(b))return;
    for(const [left,right] of [[a,b],[b,a]]){
      if(!direct.has(left))direct.set(left,new Map());
      direct.get(left).set(right,reason);
    }
  }
  for(const n of nodes)if(n.kind==='topic')topics.set(n.subject_id+'/'+normal(n.title),n);
  for(const n of nodes){
    const id=key(n);
    terms.set(id,words(n.title));
    if(n.kind!=='subject')connect(id,'subject-'+n.subject_id,'Subject membership');
    const topic=n.topic?topics.get(n.subject_id+'/'+normal(n.topic)):byKey.get('topic-'+n.topic_id);
    if(topic&&topic.subject_id===n.subject_id)connect(id,key(topic),'Topic tag');
    if(n.topic||topic)tags.set(id,normal(n.topic||topic.title));
    if(n.assignment_id)connect(id,'assignment-'+n.assignment_id,'Draft for this assignment');
    if(n.source_doc_id)connect(id,'file-'+n.source_doc_id,'Flashcard from this file');
    for(const file of n.attachments||[])connect(id,'file-'+file,'Attached to this note');
  }
  function neighbors(id){
    const n=byKey.get(id);
    if(!n)return [];
    const result=[];
    for(const item of nodes){
      const k=key(item);
      if(k===id)continue;
      const fixed=direct.get(id)?.get(k);
      const different=item.subject_id!==n.subject_id;
      let reason=fixed,rank=fixed==='Subject membership'?2:0;
      if(!reason&&tags.get(id)&&tags.get(id)===tags.get(k)){
        reason='Same topic tag · '+tags.get(id);rank=1;
      }
      if(!reason&&!different&&n.collection&&normal(n.collection)===normal(item.collection)){
        reason='Same collection · '+n.collection;rank=1;
      }
      if(!reason&&n.kind!=='subject'&&item.kind!=='subject'){
        const overlap=[...terms.get(k)].filter(w=>terms.get(id).has(w)).sort();
        if(overlap.length>=2||overlap.some(w=>w.length>=5)){
          reason='Similar titles · '+overlap.slice(0,3).join(', ');rank=3;
        }
      }
      if(reason)result.push({item,reason,rank,different,suggested:rank===3});
    }
    return result.sort((a,b)=>a.rank-b.rank||a.item.title.localeCompare(b.item.title));
  }
  return {byKey,neighbors};
}

export function destination(n){
  const sid=n.subject_id;
  switch(n.kind){
    case 'subject': return '#/academics/'+sid;
    case 'topic': return '#/pathways?subject='+sid+'&topic='+encodeURIComponent(n.title);
    case 'file': return '#/reader?subject='+sid+'&doc='+n.id;
    case 'note': return '#/studio/notes/'+n.id+'?subject='+sid;
    case 'card': return '#/decks?subject='+sid+'&card='+n.id;
    case 'assignment': return '#/assignments?subject='+sid+'&id='+n.id;
    case 'source': return '#/research?subject='+sid+'&id='+n.id;
    case 'draft': return '#/write?subject='+sid+'&id='+n.id;
  }
}
