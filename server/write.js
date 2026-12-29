const {randomUUID}=require('node:crypto');
const {all,get,run,tx}=require('./db');
const {wordFile}=require('./writing-docx');
const meta='id,subject_id,assignment_id,title,goal,updated_at,revision';
const byId=(id,uid)=>get('SELECT '+meta+' FROM writing_drafts WHERE id=? AND user_id=?',id,uid);
const draft=(id,uid)=>get('SELECT '+meta+',content FROM writing_drafts WHERE id=? AND user_id=?',id,uid);
const version=(vid,id,uid)=>get('SELECT id,title,label,content,goal,created_at FROM writing_versions WHERE id=? AND draft_id=? AND user_id=?',vid,id,uid);
const decode=row=>({...row,content:JSON.parse(row.content)});
const revisionLimit=30;

exports.mount=(api,H)=>{
  const {bad,wrap}=H;
  const missing=res=>bad(res,'Draft not found.',404);
  const stale=res=>bad(res,'A newer draft is saved. Save your edits as a copy or reload the latest version.',409);
  const invalidLink=res=>bad(res,'Assignment not found in this subject.',404);
  const path='/writing/:id';
  const versions=path+'/versions';
  const collection='/subjects/:id/writing';
  function validateLink(body,subject,uid,res,id=null) {
    if(body.assignment_id==null)return true;
    if(!Number.isSafeInteger(body.assignment_id)||!get('SELECT id FROM assignments WHERE id=? AND user_id=? AND subject_id=?',body.assignment_id,uid,subject)){
      invalidLink(res);return false;
    }
    const other=get('SELECT id FROM writing_drafts WHERE assignment_id=? AND user_id=?',body.assignment_id,uid);
    if(other&&other.id!==id){
      bad(res,'That assignment already has a draft. Choose a different assignment or save a separate copy.',409);return false;
    }
    return true;
  }
  function own(req,res,checkRevision=false) {
    const row=draft(Number(req.params.id),req.user.id);
    if(!row){missing(res);return;}
    if(checkRevision&&req.body?.revision!==row.revision){stale(res);return;}
    return row;
  }
  function room(row,uid,res){
    if(get('SELECT COUNT(*) n FROM writing_versions WHERE user_id=? AND draft_id=?',uid,row.id).n>=revisionLimit){
      bad(res,'Remove a saved version first. Each draft can hold 30 versions.');return false;
    }
    return true;
  }
  function snapshot(row,uid,label) {
    return run('INSERT INTO writing_versions(user_id,draft_id,label,title,goal,content) VALUES (?,?,?,?,?,?)',uid,row.id,label,row.title,row.goal,row.content).lastInsertRowid;
  }
  api.get(collection,(req,res)=>{
    const s=H.ownSubject(req,res);
    if(s)res.json({drafts:all('SELECT '+meta+' FROM writing_drafts WHERE user_id=? AND subject_id=? ORDER BY updated_at DESC,id DESC',req.user.id,s.id)});
  });
  api.post(collection,wrap(async(req,res)=>{
    const {validateDraft}=await import('../public/js/writing.mjs');
    const s=H.ownSubject(req,res);if(!s)return;
    const data=req.body,uid=req.user.id;
    const error=validateDraft(data);if(error)return bad(res,error);
    if(!validateLink(data,s.id,uid,res))return;
    const id=run('INSERT INTO writing_drafts(user_id,subject_id,assignment_id,title,goal,content,revision) VALUES (?,?,?,?,?,?,?)',
      uid,s.id,data.assignment_id??null,data.title.trim(),data.goal,JSON.stringify(data.content),randomUUID()).lastInsertRowid;
    res.status(201).json({draft:byId(id,uid)});
  }));
  api.get(path,(req,res)=>{
    const row=own(req,res);if(row)res.json({draft:decode(row)});
  });
  api.put(path,wrap(async(req,res)=>{
    const {validateDraft}=await import('../public/js/writing.mjs');
    const row=own(req,res,true);if(!row)return;
    const data=req.body,uid=req.user.id;
    const error=validateDraft(data);if(error)return bad(res,error);
    if(!validateLink(data,row.subject_id,uid,res,row.id))return;
    const link=Object.hasOwn(data,'assignment_id')?data.assignment_id:row.assignment_id;
    run("UPDATE writing_drafts SET title=?,goal=?,content=?,assignment_id=?,revision=?,updated_at=datetime('now') WHERE id=? AND user_id=?",
      data.title.trim(),data.goal,JSON.stringify(data.content),link,randomUUID(),row.id,uid);
    res.json({draft:byId(row.id,uid)});
  }));
  api.delete(path,(req,res)=>{
    const row=own(req,res,true);if(!row)return;
    run('DELETE FROM writing_drafts WHERE id=? AND user_id=?',row.id,req.user.id);
    res.json({ok:true});
  });
  api.get(versions,(req,res)=>{
    const row=own(req,res);if(!row)return;
    res.json({versions:all('SELECT id,title,label,goal,created_at FROM writing_versions WHERE user_id=? AND draft_id=? ORDER BY id DESC',req.user.id,row.id)});
  });
  api.post(versions,(req,res)=>{
    const row=own(req,res,true);if(!row)return;
    const label=req.body.label,uid=req.user.id;
    if(typeof label!=='string'||!label.trim()||label.includes('\0')||label.length>80)return bad(res,'Give the version a name of up to 80 characters.');
    if(!room(row,uid,res))return;
    res.status(201).json({id:snapshot(row,uid,label.trim())});
  });
  api.get(versions+'/:vid',(req,res)=>{
    const row=own(req,res);if(!row)return;
    const old=version(Number(req.params.vid),row.id,req.user.id);
    if(!old)return bad(res,'Version not found.',404);
    res.json({version:decode(old)});
  });
  api.delete(versions+'/:vid',(req,res)=>{
    const row=own(req,res);if(!row)return;
    const result=run('DELETE FROM writing_versions WHERE id=? AND draft_id=? AND user_id=?',Number(req.params.vid),row.id,req.user.id);
    if(!result.changes)return bad(res,'Version not found.',404);
    res.json({ok:true});
  });
  api.post(versions+'/:vid/restore',(req,res)=>{
    const row=own(req,res,true);if(!row)return;
    const uid=req.user.id,old=version(Number(req.params.vid),row.id,uid);
    if(!old)return bad(res,'Version not found.',404);
    if(!room(row,uid,res))return;
    tx(()=>{
      snapshot(row,uid,'Before restoring '+old.label.slice(0,60));
      run("UPDATE writing_drafts SET title=?,goal=?,content=?,revision=?,updated_at=datetime('now') WHERE id=? AND user_id=?",
        old.title,old.goal,old.content,randomUUID(),row.id,uid);
    });
    res.json({draft:decode(draft(row.id,uid))});
  });
  api.get(path+'/word',wrap(async(req,res)=>{
    const row=own(req,res);if(!row)return;
    if(req.query.rev&&req.query.rev!==row.revision)return stale(res);
    const file=await wordFile(decode(row));
    const name=row.title.replace(/[^a-z0-9 -]/gi,'').trim().slice(0,90)||'Lumen draft';
    res.set({'Cache-Control':'private, no-store','Content-Disposition':'attachment; filename="'+name+'.docx"',
      'Content-Type':'application/vnd.openxmlformats-officedocument.wordprocessingml.document'}).send(file);
  }));
};
