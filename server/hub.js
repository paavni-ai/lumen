const {all,get}=require('./db');

exports.mount=api=>{
  api.get('/workspace',(req,res)=>{
    const uid=req.user.id;
    const subject=req.query.subject?Number(req.query.subject):null;
    if(subject!==null&&(!Number.isSafeInteger(subject)||!get('SELECT id FROM subjects WHERE id=? AND user_id=?',subject,uid)))
      return res.status(404).json({error:'Subject not found.'});
    const args=[uid,subject,subject];
    const active=' JOIN subjects s ON s.id=a.subject_id AND s.user_id=a.user_id WHERE a.user_id=? AND (? IS NULL OR a.subject_id=?) AND s.archived=0 ';
    const assignments=all('SELECT a.id,a.title,a.subject_id,s.name AS subject,a.due_date FROM assignments a'+active+
      'AND a.submitted_at IS NULL ORDER BY a.due_date IS NULL,a.due_date,a.id DESC LIMIT 5',...args);
    const recent=[];
    for(const [table,tool] of [['writing_drafts','write'],['research_sources','research'],['workbench_sheets','workbench'],['assignments','assignments']]){
      for(const row of all('SELECT a.id,a.title,a.subject_id,s.name AS subject,a.updated_at FROM '+table+' a'+active+
        'ORDER BY a.updated_at DESC,a.id DESC LIMIT 5',...args))recent.push({...row,tool});
    }
    recent.sort((a,b)=>b.updated_at.localeCompare(a.updated_at));
    res.json({assignments,recent:recent.slice(0,5),banner:require('./challenges').equipped(uid)});
  });
};
