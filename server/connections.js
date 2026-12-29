// Read only a bounded set of titles and link metadata. Never send answer keys,
// private document text, essay bodies or research notes to the graph.
const {all,get}=require('./db');
const {clozeBlank}=require('./util');

const limit=400;
const records=[
  ['topic','topics','a.name AS title','AND a.archived=0'],
  ['note','notes','a.title,a.topic_id'],
  ['file','documents','COALESCE(a.title,a.filename) AS title,a.topic_id'],
  ['card','flashcards','a.front AS title,a.topic,a.source_doc_id'],
  ['assignment','assignments','a.title'],
  ['draft','writing_drafts','a.title,a.assignment_id'],
  ['source','research_sources','a.title,a.collection']
];

exports.mount=(api,{bad})=>{
  api.get('/connections',(req,res)=>{
    const uid=req.user.id,sid=req.query.subject===undefined?null:Number(req.query.subject);
    if(sid!==null&&(!Number.isSafeInteger(sid)||!get('SELECT id FROM subjects WHERE user_id=? AND id=? AND archived=0',uid,sid)))
      return bad(res,'Subject not found.',404);
    const args=[uid,sid,sid];
    const nodes=all('SELECT id,name AS title FROM subjects WHERE user_id=? AND archived=0 AND (? IS NULL OR id=?) ORDER BY name,id',...args)
      .map(r=>({id:r.id,title:r.title,kind:'subject',subject_id:r.id}));
    const capped=[];
    for(const [kind,table,columns,extra=''] of records){
      const rows=all(`SELECT a.id,a.subject_id,${columns} FROM ${table} a
        JOIN subjects s ON s.id=a.subject_id AND s.user_id=a.user_id
        WHERE a.user_id=? AND s.archived=0 AND (? IS NULL OR a.subject_id=?) ${extra}
        ORDER BY a.id DESC LIMIT ?`,...args,limit+1);
      if(rows.length>limit){capped.push(kind);rows.pop();}
      for(const row of rows){
        const title=kind==='card'?clozeBlank(row.title):row.title;
        const chars=Array.from(title);
        nodes.push({...row,kind,title:chars.length>180?chars.slice(0,179).join('')+'…':title});
      }
    }
    const byNote=new Map(nodes.filter(n=>n.kind==='note').map(n=>[n.id,n]));
    const files=new Set(nodes.filter(n=>n.kind==='file').map(n=>n.id));
    if(byNote.size&&files.size){
      const ids=[...byNote.keys()];
      const links=all(`SELECT note_id,document_id FROM note_resources WHERE note_id IN (${ids.map(()=>'?').join(',')})`,...ids);
      for(const link of links)if(files.has(link.document_id)){
        const note=byNote.get(link.note_id);
        (note.attachments ||= []).push(link.document_id);
      }
    }
    res.json({nodes,limit,capped});
  });
};
