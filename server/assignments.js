const { get, all, run } = require('./db');
const { isDate } = require('./util');

const fields = 'id,subject_id,title,due_date,brief,rubric,milestones,checklist,submitted_at,revision,updated_at';
const groupNames = ['rubric','milestones','checklist'];
const validText = (s,max) => typeof s === 'string' && s.length<=max && !s.includes('\0');
const validDate = s => s === null || isDate(s);

function validRow(key,row) {
  if (!row || !validText(row.label,200) || !row.label.trim()) return false;
  if (key==='rubric') {
    return Number.isInteger(row.points) && row.points>=1 && row.points<=1000 &&
      (row.score===null || Number.isInteger(row.score) && row.score>=0 && row.score<=row.points) &&
      validText(row.evidence,1000);
  }
  return typeof row.done==='boolean' && (key!=='milestones' || validDate(row.due_date));
}

function normalized(key,row) {
  const label=row.label.trim();
  if (key==='rubric') return { label, points:row.points, score:row.score, evidence:row.evidence.trim() };
  if (key==='milestones') return { label, due_date:row.due_date, done:row.done };
  return { label, done:row.done };
}

function data(body, before) {
  const record = { due_date:null,brief:'',milestones:[],checklist:[],rubric:[],...before,...body };
  if (!validText(record.title,140) || !record.title.trim()) return { error:'Enter an assignment title up to 140 characters.' };
  if (!validDate(record.due_date)) return { error:'Choose a valid due date.' };
  if (!validText(record.brief,20000)) return { error:'Keep the brief under 20,001 characters.' };
  if (Object.hasOwn(record,'submitted') && typeof record.submitted!=='boolean') return { error:'Invalid submission status.' };
  const values = [record.title.trim(),record.due_date,record.brief.trim()];
  for (const key of groupNames) {
    const list=record[key];
    if (!Array.isArray(list) || list.length>50 || !list.every(r=>validRow(key,r))) {
      return { error:key==='rubric'?'Use up to 50 criteria, each with 1–1,000 points and an optional whole score in range.':
        'Use up to 50 labelled items per section and check dates.' };
    }
    values.push(JSON.stringify(list.map(row=>normalized(key,row))));
  }
  const submitted=record.submitted ?? !!before?.submitted_at;
  values.push(submitted ? before?.submitted_at || new Date().toISOString() : null);
  return { values };
}

function decoded(row) {
  if (!row) return null;
  for (const key of groupNames) row[key]=JSON.parse(row[key]);
  return row;
}

exports.mount=(api,H)=>{
  const find=(id,uid)=>decoded(get('SELECT '+fields+' FROM assignments WHERE id=? AND user_id=?',Number(id),uid));
  const missing=res=>H.bad(res,'Assignment not found.',404);
  const conflict=res=>H.bad(res,'This assignment changed elsewhere. Refresh before editing again.',409);
  const collection='/subjects/:id/assignments';
  const item='/assignments/:id';
  api.get(collection,(req,res)=>{
    const s=H.ownSubject(req,res);
    if(!s)return;
    const rows=all('SELECT '+fields+' FROM assignments WHERE user_id=? AND subject_id=? ORDER BY submitted_at IS NOT NULL,due_date IS NULL,due_date,id DESC',req.user.id,s.id);
    res.json({assignments:rows.map(decoded)});
  });
  api.post(collection,(req,res)=>{
    const s=H.ownSubject(req,res);
    if(!s)return;
    const {error,values}=data(req.body);
    if(error)return H.bad(res,error);
    const result=run('INSERT INTO assignments(user_id,subject_id,title,due_date,brief,rubric,milestones,checklist,submitted_at) VALUES(?,?,?,?,?,?,?,?,?)',req.user.id,s.id,...values);
    res.status(201).json({assignment:find(result.lastInsertRowid,req.user.id)});
  });
  api.get(item,(req,res)=>{
    const assignment=find(req.params.id,req.user.id);
    if(!assignment)return missing(res);
    res.json({assignment});
  });
  api.put(item,(req,res)=>{
    const before=find(req.params.id,req.user.id);
    if(!before)return missing(res);
    if(req.body?.revision!==before.revision)return conflict(res);
    const {error,values}=data(req.body,before);
    if(error)return H.bad(res,error);
    const result=run("UPDATE assignments SET title=?,due_date=?,brief=?,rubric=?,milestones=?,checklist=?,submitted_at=?,revision=revision+1,updated_at=datetime('now') WHERE id=? AND user_id=? AND revision=?",...values,before.id,req.user.id,before.revision);
    if(!result.changes)return conflict(res);
    res.json({assignment:find(before.id,req.user.id)});
  });
  api.delete(item,(req,res)=>{
    const before=find(req.params.id,req.user.id);
    if(!before)return missing(res);
    if(req.body?.revision!==before.revision || !run('DELETE FROM assignments WHERE id=? AND user_id=? AND revision=?',before.id,req.user.id,before.revision).changes)return conflict(res);
    res.json({ok:true});
  });
};
