const {get,all,run,tx}=require('./db');
exports.mount=(api,H,ownDoc)=>{
  const {bad}=H;
  api.get('/reading-notebook',(req,res)=>{
    const {subject,q,color,kind}=req.query;
    const offset=Number(req.query.offset||0);
    if(!Number.isSafeInteger(offset)||offset<0||offset>1000000||subject&&!Number.isSafeInteger(Number(subject)))
      return bad(res,'Invalid notebook page.');
    const conditions=['n.user_id=?'],args=[req.user.id];
    if(subject){conditions.push('d.subject_id=?');args.push(Number(subject));}
    if(color){conditions.push('n.color=?');args.push(String(color));}
    if(kind){conditions.push('n.kind=?');args.push(String(kind));}
    if(q){
      conditions.push("instr(lower(n.comment||' '||n.quote||' '||COALESCE(d.title,d.filename)||' '||s.name),lower(?))>0");
      args.push(String(q).trim().slice(0,160));
    }
    const rows=all(`SELECT n.id,n.document_id,n.kind,n.unit,n.quote,n.comment,n.color,
        d.subject_id,d.unit_label,COALESCE(d.title,d.filename) AS title,s.name AS subject
      FROM (SELECT id,user_id,document_id,'text' AS kind,unit,quote,comment,color FROM reading_annotations
        UNION ALL SELECT id,user_id,document_id,'page',page,'',comment,color FROM pdf_regions) n
      JOIN documents d ON d.id=n.document_id AND d.user_id=n.user_id
      JOIN subjects s ON s.id=d.subject_id AND s.user_id=n.user_id
      WHERE ${conditions.join(' AND ')}
      ORDER BY d.id DESC,n.unit,n.kind,n.id LIMIT 41 OFFSET ?`,...args,offset);
    res.json({items:rows.slice(0,40),more:rows.length>40});
  });
  const regions='/documents/:id/regions';
  api.get(regions,(req,res)=>{
    const d=ownDoc(req,res); if(!d)return;
    res.json({regions:all('SELECT id,page,x,y,w,h,comment,color FROM pdf_regions WHERE user_id=? AND document_id=? ORDER BY page,y,x',req.user.id,d.id)});
  });
  api.post(regions,(req,res)=>{
    const d=ownDoc(req,res); if(!d)return;
    const {page,x,y,w,h,comment,color}=req.body||{};
    if(d.ftype!=='pdf'||!Number.isInteger(page)||page<1||page>100000||
      ![x,y,w,h].every(Number.isFinite)||x<0||y<0||w<=0||h<=0||x+w>1.000001||y+h>1.000001||
      typeof comment!=='string'||comment.length>2000||!['gold','mint','rose'].includes(color))
      return bad(res,'Select a valid area on a PDF page.');
    run('INSERT INTO pdf_regions(user_id,document_id,page,x,y,w,h,comment,color) VALUES(?,?,?,?,?,?,?,?,?) ON CONFLICT(user_id,document_id,page,x,y,w,h) DO UPDATE SET comment=excluded.comment,color=excluded.color',req.user.id,d.id,page,x,y,w,h,comment.trim(),color);
    res.json({ok:true});
  });
  api.delete(regions+'/:region',(req,res)=>{
    const d=ownDoc(req,res); if(!d)return;
    const r=run('DELETE FROM pdf_regions WHERE user_id=? AND document_id=? AND id=?',req.user.id,d.id,Number(req.params.region));
    if(!r.changes)return bad(res,'Area not found.',404);
    res.json({ok:true});
  });
  const path='/documents/:id/annotations';
  api.get(path,(req,res)=>{
    const d=ownDoc(req,res); if(!d)return;
    res.json({notes:all('SELECT id,unit,position,quote,comment,color FROM reading_annotations WHERE user_id=? AND document_id=? ORDER BY unit,position',req.user.id,d.id)});
  });
  api.post(path,(req,res)=>{
    const d=ownDoc(req,res); if(!d)return;
    const {unit,position,quote,comment,color}=req.body||{};
    if(!Number.isSafeInteger(unit)||!Number.isSafeInteger(position)||position<0||
      typeof quote!=='string'||!quote.trim()||quote.length>2000||typeof comment!=='string'||comment.length>2000||
      !['gold','mint','rose'].includes(color))return bad(res,'Select up to 2,000 characters and enter a shorter note.');
    const text=all('SELECT text FROM chunks WHERE user_id=? AND document_id=? AND unit=? ORDER BY idx',req.user.id,d.id,unit).map(x=>x.text).join('\n');
    if(text.slice(position,position+quote.length)!==quote)return bad(res,'This passage changed. Reload the document.',409);
    run('INSERT INTO reading_annotations(user_id,document_id,unit,position,quote,comment,color) VALUES(?,?,?,?,?,?,?) ON CONFLICT(user_id,document_id,unit,position,quote) DO UPDATE SET comment=excluded.comment,color=excluded.color',req.user.id,d.id,unit,position,quote,comment.trim(),color);
    res.json({ok:true});
  });
  api.delete(path+'/:note',(req,res)=>{
    const d=ownDoc(req,res); if(!d)return;
    const r=run('DELETE FROM reading_annotations WHERE user_id=? AND document_id=? AND id=?',req.user.id,d.id,Number(req.params.note));
    if(!r.changes)return bad(res,'Note not found.',404);
    res.json({ok:true});
  });
  api.post('/subjects/:id/flashcards/bulk',(req,res)=>{
    const s=H.ownSubject(req,res); if(!s)return;
    const changes=req.body?.changes;
    const valid=x=>x&&['easy','medium','hard'].includes(x.difficulty)&&
      [ ['deck',60],['topic',120] ].every(([k,n])=>x[k]===null||typeof x[k]==='string'&&x[k].length<=n&&x[k].trim()&&!x[k].includes('\0'));
    if(!Array.isArray(changes)||!changes.length||changes.length>500||
      changes.some(x=>!Number.isSafeInteger(x?.id)||!valid(x.before)||!valid(x.after))||
      new Set(changes.map(x=>x.id)).size!==changes.length)return bad(res,'Choose 1 to 500 distinct cards with valid details.');
    const ok=tx(()=>{
      for(const {id,before} of changes){
        const row=get('SELECT deck,topic,difficulty FROM flashcards WHERE id=? AND user_id=? AND subject_id=?',id,req.user.id,s.id);
        if(!row||['deck','topic','difficulty'].some(k=>row[k]!==before[k]))return false;
      }
      for(const {id,after} of changes)run('UPDATE flashcards SET deck=?,topic=?,difficulty=? WHERE id=? AND user_id=? AND subject_id=?',after.deck,after.topic,after.difficulty,id,req.user.id,s.id);
      return true;
    });
    if(!ok)return bad(res,'Some cards changed or are unavailable. Reload and try again.',409);
    res.json({updated:changes.length});
  });
};
