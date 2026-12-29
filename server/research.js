const { randomUUID } = require('node:crypto');
const { all, get, run } = require('./db');

const fields = 'id,subject_id,collection,title,details,revision,updated_at';
const unpack = row => ({ ...row,details:JSON.parse(row.details) });
const source = (id,uid) => get('SELECT '+fields+' FROM research_sources WHERE id=? AND user_id=?',id,uid);

exports.mount = (api,H) => {
  const list = '/subjects/:id/research', item = '/research/:id';
  const missing = res => H.bad(res,'Source not found.',404);
  const conflict = res => H.bad(res,'This source changed elsewhere. Copy your edits, refresh and try again.',409);
  async function fieldsFrom(req,res) {
    const {sourceFields} = await import('../public/js/research.mjs');
    const s = sourceFields(req.body);
    if (s.error) {H.bad(res,s.error);return null;}
    return [s.collection,s.title,JSON.stringify(s.details),randomUUID()];
  }

  api.get(list,(req,res)=>{
    const s = H.ownSubject(req,res);
    if (!s) return;
    res.json({sources:all('SELECT '+fields+' FROM research_sources WHERE user_id=? AND subject_id=? ORDER BY updated_at DESC,id DESC',req.user.id,s.id).map(unpack)});
  });

  api.post(list,H.wrap(async(req,res)=>{
    const s = H.ownSubject(req,res);
    if (!s) return;
    const data = await fieldsFrom(req,res);
    if (!data) return;
    const uid = req.user.id;
    const id = run('INSERT INTO research_sources (user_id,subject_id,collection,title,details,revision) VALUES(?,?,?,?,?,?)',uid,s.id,...data).lastInsertRowid;
    res.status(201).json({source:unpack(source(id,uid))});
  }));

  api.get(item,(req,res)=>{
    const row = source(Number(req.params.id),req.user.id);
    if (!row) return missing(res);
    res.json({source:unpack(row)});
  });

  api.put(item,H.wrap(async(req,res)=>{
    const uid=req.user.id,id=Number(req.params.id);
    if (!source(id,uid)) return missing(res);
    const data=await fieldsFrom(req,res);
    if (!data) return;
    const rev=req.body.revision;
    if (typeof rev!=='string' || !run("UPDATE research_sources SET collection=?,title=?,details=?,revision=?,updated_at=datetime('now') WHERE id=? AND user_id=? AND revision=?",...data,id,uid,rev).changes) return conflict(res);
    res.json({source:unpack(source(id,uid))});
  }));

  api.delete(item,(req,res)=>{
    const uid=req.user.id,id=Number(req.params.id),rev=req.body?.revision;
    if (!source(id,uid)) return missing(res);
    if (typeof rev!=='string' || !run('DELETE FROM research_sources WHERE id=? AND user_id=? AND revision=?',id,uid,rev).changes) return conflict(res);
    res.json({ok:true});
  });
};
