const {all,get,run,tx}=require('./db');

const tools=new Set(['pairs','workbench','reader','pathways','session','academic-lab','decks','review','booklet']);
const path='/study-queue';
const validMinutes=n=>Number.isInteger(n)&&n>0&&n<=240;
const validLabel=s=>typeof s==='string'&&s.length<=100&&!s.includes('\0');
const list=uid=>all(`SELECT q.id,q.subject_id,q.document_id,q.sheet_id,q.tool,q.label,q.minutes,q.done,q.revision,
  s.name AS subject,s.archived,COALESCE(d.title,d.filename,w.title) AS resource
  FROM study_queue q JOIN subjects s ON q.subject_id=s.id AND s.user_id=q.user_id
  LEFT JOIN documents d ON d.id=q.document_id AND d.user_id=q.user_id
  LEFT JOIN workbench_sheets w ON w.id=q.sheet_id AND w.user_id=q.user_id
  WHERE q.user_id=? ORDER BY q.position,q.id`,uid);

exports.mount=(api,{bad})=>{
  require('./study-routines').mount(api,{bad,list});
  api.get(path,(req,res)=>res.json({items:list(req.user.id)}));
  api.post(path,(req,res)=>{
    const uid=req.user.id;
    const {subject_id,document_id=null,sheet_id=null,tool,label='',minutes}=req.body||{};
    if(!tools.has(tool)||!validMinutes(minutes)||!validLabel(label)||!Number.isSafeInteger(subject_id))
      return bad(res,'Choose a subject, activity and 1 to 240 minutes.');
    if(!get('SELECT id FROM subjects WHERE id=? AND user_id=? AND archived=0',subject_id,uid))
      return bad(res,'Subject not found.',404);
    if(document_id!==null&&(tool!=='reader'||!Number.isSafeInteger(document_id)||
      !get('SELECT id FROM documents WHERE id=? AND user_id=? AND subject_id=?',document_id,uid,subject_id)))
      return bad(res,'Document not found.',404);
    if(sheet_id!==null&&(tool!=='workbench'||!Number.isSafeInteger(sheet_id)||
      !get('SELECT id FROM workbench_sheets WHERE id=? AND user_id=? AND subject_id=?',sheet_id,uid,subject_id)))
      return bad(res,'Sheet not found.',404);
    const {n,last}=get('SELECT COUNT(*) n,COALESCE(MAX(position),0) last FROM study_queue WHERE user_id=?',uid);
    if(n>=50)return bad(res,'Remove a step before adding more. Your queue holds up to 50 steps.');
    run('INSERT INTO study_queue(user_id,subject_id,document_id,sheet_id,tool,label,minutes,position) VALUES (?,?,?,?,?,?,?,?)',
      uid,subject_id,document_id,sheet_id,tool,label.trim(),minutes,last+1);
    res.status(201).json({items:list(uid)});
  });
  api.put(path+'/:id',(req,res)=>{
    const uid=req.user.id,id=Number(req.params.id);
    const {action,revision,minutes,label}=req.body||{};
    if(!['earlier','later','complete','reopen','remove','edit'].includes(action)||
      action==='edit'&&(!validMinutes(minutes)||!validLabel(label)))return bad(res,'Invalid change.');
    const result=tx(()=>{
      const rows=all('SELECT id,position,revision FROM study_queue WHERE user_id=? ORDER BY position,id',uid);
      const i=rows.findIndex(x=>x.id===id);
      if(i<0)return 404;
      if(revision!==rows[i].revision)return 409;
      if(action==='remove')run('DELETE FROM study_queue WHERE id=? AND user_id=?',id,uid);
      else if(action==='edit')run('UPDATE study_queue SET label=?,minutes=?,revision=revision+1 WHERE id=? AND user_id=?',label.trim(),minutes,id,uid);
      else if(action==='earlier'||action==='later'){
        const other=rows[i+(action==='earlier'?-1:1)];
        if(!other||req.body.neighbor!==other.id)return 409;
        const swap='UPDATE study_queue SET position=?,revision=revision+1 WHERE id=? AND user_id=?';
        run(swap,other.position,id,uid);run(swap,rows[i].position,other.id,uid);
      }else run('UPDATE study_queue SET done=?,revision=revision+1 WHERE id=? AND user_id=?',Number(action==='complete'),id,uid);
      return 200;
    });
    if(result!==200)return bad(res,result===404?'Step not found.':'Your queue changed. Refresh to continue.',result);
    res.json({items:list(uid)});
  });
};
