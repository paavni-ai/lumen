const {all,get,run,tx}=require('./db');
const path='/study-routines';
const signature=steps=>steps.map(x=>[x.id,x.subject_id,x.minutes,x.label]);
const matches=(expected,actual)=>JSON.stringify(expected)===JSON.stringify(actual);
const queueVersion=rows=>rows.map(x=>[x.id,x.revision]);
function routines(uid){
  const rows=all(`SELECT r.id,r.name FROM study_routines r WHERE user_id=? ORDER BY r.id DESC`,uid);
  const steps=all(`SELECT t.id,t.routine_id,t.subject_id,t.label,t.minutes,t.tool,s.name AS subject,
      s.archived,COALESCE(d.title,d.filename,w.title) AS resource
    FROM routine_steps t JOIN subjects s ON s.id=t.subject_id AND s.user_id=t.user_id
    LEFT JOIN documents d ON d.id=t.document_id AND d.user_id=t.user_id
    LEFT JOIN workbench_sheets w ON w.id=t.sheet_id AND w.user_id=t.user_id
    WHERE t.user_id=? ORDER BY t.position,t.id`,uid);
  return rows.map(r=>{
    const items=steps.filter(t=>t.routine_id===r.id);
    return {...r,items,version:signature(items)};
  });
}
exports.mount=(api,{bad,list})=>{
  api.get(path,(req,res)=>res.json({routines:routines(req.user.id)}));
  api.post(path,(req,res)=>{
    const uid=req.user.id;
    const {name,queue}=req.body||{};
    if(typeof name!=='string'||!name.trim()||name.length>60||name.includes('\0'))
      return bad(res,'Enter a routine name of up to 60 characters.');
    const rows=list(uid);
    if(!matches(queue,queueVersion(rows)))return bad(res,'Your queue changed. Refresh before saving.',409);
    if(!rows.length||rows.some(x=>x.archived))return bad(res,'Use at least one step and only active subjects.');
    if(get('SELECT COUNT(*) AS n FROM study_routines WHERE user_id=?',uid).n>=20)
      return bad(res,'You can keep up to 20 routines.');
    if(get('SELECT id FROM study_routines WHERE user_id=? AND name=?',uid,name.trim()))
      return bad(res,'Choose another routine name.',409);
    tx(()=>{
      const id=run('INSERT INTO study_routines(user_id,name) VALUES(?,?)',uid,name.trim()).lastInsertRowid;
      run(`INSERT INTO routine_steps(user_id,routine_id,subject_id,document_id,sheet_id,tool,label,minutes,position)
        SELECT user_id,?,subject_id,document_id,sheet_id,tool,label,minutes,position FROM study_queue WHERE user_id=?`,id,uid);
    });
    res.status(201).json({routines:routines(uid)});
  });
  api.post(path+'/:id/append',(req,res)=>{
    const uid=req.user.id;
    const r=routines(uid).find(row=>row.id===Number(req.params.id));
    if(!r)return bad(res,'Routine not found.',404);
    const rows=list(uid);
    if(!matches(req.body?.version,r.version)||!matches(req.body?.queue,queueVersion(rows)))
      return bad(res,'This plan changed. Refresh before adding.',409);
    if(!r.items.length||r.items.some(x=>x.archived))return bad(res,'This routine needs active subjects and at least one step.');
    if(rows.length+r.items.length>50)return bad(res,'The combined queue would have more than 50 steps.');
    const last=get('SELECT COALESCE(MAX(position),0) AS last FROM study_queue WHERE user_id=?',uid).last;
    run(`INSERT INTO study_queue(user_id,subject_id,document_id,sheet_id,tool,label,minutes,position)
      SELECT user_id,subject_id,document_id,sheet_id,tool,label,minutes,?+ROW_NUMBER() OVER (ORDER BY position,id)
      FROM routine_steps WHERE user_id=? AND routine_id=?`,last,uid,r.id);
    res.json({items:list(uid)});
  });
  api.delete(path+'/:id',(req,res)=>{
    const uid=req.user.id;
    if(!run('DELETE FROM study_routines WHERE user_id=? AND id=?',uid,Number(req.params.id)).changes)
      return bad(res,'Routine not found.',404);
    res.json({routines:routines(uid)});
  });
  api.post('/study-queue/quick',async(req,res,next)=>{
    try{
      const {planSteps}=await import('../public/js/queue-plan.mjs');
      const {pattern,minutes,subject_id,queue}=req.body||{};
      const steps=planSteps(pattern,minutes);
      if(!steps.length||!Number.isSafeInteger(subject_id))return bad(res,'Select a plan and 10 to 240 minutes.');
      const uid=req.user.id;
      if(!get('SELECT id FROM subjects WHERE id=? AND user_id=? AND archived=0',subject_id,uid))
        return bad(res,'Subject not found.',404);
      const rows=list(uid);
      if(!matches(queue,queueVersion(rows)))return bad(res,'The queue changed. Try again.',409);
      if(rows.length+steps.length>50)return bad(res,'Make room for three steps first.');
      let position=get('SELECT COALESCE(MAX(position),0) AS last FROM study_queue WHERE user_id=?',uid).last;
      tx(()=>{
        for(const step of steps)run('INSERT INTO study_queue(user_id,subject_id,tool,label,minutes,position) VALUES(?,?,?,?,?,?)',
          uid,subject_id,step.tool,step.label,step.minutes,++position);
      });
      res.status(201).json({items:list(uid)});
    }catch(e){next(e);}
  });
  api.post('/study-queue/restart',(req,res)=>{
    const uid=req.user.id,rows=list(uid);
    if(!matches(req.body?.queue,queueVersion(rows)))return bad(res,'Your queue changed. Refresh to continue.',409);
    run('UPDATE study_queue SET done=0,revision=revision+1 WHERE user_id=? AND done=1',uid);
    res.json({items:list(uid)});
  });
};
