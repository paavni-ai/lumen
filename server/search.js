// Search everything: one query across the learner's own notes, flashcards, files (names, tags and extracted text),
// questions, tasks, journal entries and mistakes, in every subject. Literal (LIKE, escaped) and private to the owner.
// Card backs are searched (the learner's own text). Bank question answer keys are never searched or returned.
const { all, get, run, rows } = require('./db');

const PER_TYPE = 8;
const esc = (q) => '%' + q.replace(/[\\%_]/g, (c) => '\\' + c) + '%';
const plain = (html) => String(html || '').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/\s+/g, ' ').trim();
// a short window of text around the first match, so the learner sees why it matched
function snippet(text, q, width = 70) {
  const t = plain(text); if (!t) return '';
  const i = t.toLowerCase().indexOf(q.toLowerCase());
  if (i < 0) return t.slice(0, width * 2) + (t.length > width * 2 ? '...' : '');
  const a = Math.max(0, i - width), b = Math.min(t.length, i + q.length + width);
  return (a > 0 ? '...' : '') + t.slice(a, b) + (b < t.length ? '...' : '');
}
const enc = encodeURIComponent;

async function search(uid,q,sid=null,category='') {
  const like = esc(q), out = [];
  const add = (type, rows, map) => { for (const r of rows) out.push({ type, ...map(r) }); };
  if(!category||category==='note')add('note', all("SELECT n.id, n.title, n.body, n.updated_at, s.name AS subject FROM notes n LEFT JOIN subjects s ON s.id=n.subject_id WHERE n.user_id=? AND (? IS NULL OR s.id=?) AND (n.title LIKE ? ESCAPE '\\' OR n.body LIKE ? ESCAPE '\\') ORDER BY (n.title LIKE ? ESCAPE '\\') DESC, n.updated_at DESC LIMIT ?", uid, sid, sid, like, like, like, PER_TYPE),
    (r) => ({ id: r.id, title: r.title, subject: r.subject, snippet: snippet(r.title.toLowerCase().includes(q.toLowerCase()) ? r.body || r.title : r.body, q), link: '#/studio/notes/' + r.id }));
  if(!category||category==='card')add('card', all("SELECT f.id, f.front, f.back, f.topic, f.subject_id, s.name AS subject FROM flashcards f JOIN subjects s ON s.id=f.subject_id WHERE f.user_id=? AND (? IS NULL OR s.id=?) AND (f.front LIKE ? ESCAPE '\\' OR f.back LIKE ? ESCAPE '\\' OR f.topic LIKE ? ESCAPE '\\') ORDER BY (f.front LIKE ? ESCAPE '\\') DESC, f.id DESC LIMIT ?", uid, sid, sid, like, like, like, like, PER_TYPE),
    (r) => ({ id: r.id, title: plain(require('./util').clozeBlank(r.front)).slice(0, 160), subject: r.subject, snippet: (r.topic ? r.topic + ' - ' : '') + snippet(r.back, q, 50), link: '#/studio/cards?subject=' + r.subject_id }));
  if(!category||category==='file')add('file', all("SELECT d.id, COALESCE(d.title, d.filename) AS name, d.tags, s.name AS subject, (SELECT c.text FROM chunks c WHERE c.document_id=d.id AND c.text LIKE ? ESCAPE '\\' LIMIT 1) AS hit FROM documents d JOIN subjects s ON s.id=d.subject_id WHERE d.user_id=? AND (? IS NULL OR s.id=?) AND (d.filename LIKE ? ESCAPE '\\' OR d.title LIKE ? ESCAPE '\\' OR d.tags LIKE ? ESCAPE '\\' OR EXISTS (SELECT 1 FROM chunks c WHERE c.document_id=d.id AND c.text LIKE ? ESCAPE '\\')) ORDER BY d.id DESC LIMIT ?", like, uid, sid, sid, like, like, like, like, PER_TYPE),
    (r) => ({ id: r.id, title: r.name, subject: r.subject, snippet: r.hit ? snippet(r.hit, q) : 'Matched the file name or tags', link: '#/library?q=' + enc(q) }));
  if(!category||category==='question')add('question', all("SELECT b.id, b.stem, b.topic, b.subject_id, s.name AS subject FROM bank_questions b JOIN subjects s ON s.id=b.subject_id WHERE b.user_id=? AND (? IS NULL OR s.id=?) AND (b.stem LIKE ? ESCAPE '\\' OR b.topic LIKE ? ESCAPE '\\') ORDER BY b.id DESC LIMIT ?", uid, sid, sid, like, like, PER_TYPE),
    (r) => ({ id: r.id, title: plain(r.stem).slice(0, 160), subject: r.subject, snippet: r.topic ? 'Topic: ' + r.topic : '', link: '#/exams?subject=' + r.subject_id }));
  if(!category||category==='task')add('task', all("SELECT t.id, t.title, t.notes, t.due_date, t.status, s.name AS subject FROM tasks t LEFT JOIN subjects s ON s.id=t.subject_id WHERE t.user_id=? AND (? IS NULL OR s.id=?) AND (t.title LIKE ? ESCAPE '\\' OR t.notes LIKE ? ESCAPE '\\') ORDER BY t.status='done', t.due_date LIMIT ?", uid, sid, sid, like, like, PER_TYPE),
    (r) => ({ id: r.id, title: r.title, subject: r.subject, snippet: (r.status === 'done' ? 'Done' : r.due_date ? 'Due ' + r.due_date : 'No date') + (r.notes ? ' - ' + snippet(r.notes, q, 40) : ''), link: '#/planner/tasks' }));
  if(!category||category==='journal')add('journal', all("SELECT j.id, j.day, j.kind, j.body, s.name AS subject FROM journal_entries j LEFT JOIN subjects s ON s.id=j.subject_id WHERE j.user_id=? AND (? IS NULL OR s.id=?) AND j.body LIKE ? ESCAPE '\\' ORDER BY j.day DESC LIMIT ?", uid, sid, sid, like, PER_TYPE),
    (r) => ({ id: r.id, title: r.kind[0].toUpperCase() + r.kind.slice(1) + ' - ' + r.day, subject: r.subject, snippet: snippet(r.body, q), link: '#/studio/journal' }));
  if(!category||category==='mistake')add('mistake', all("SELECT m.id, m.question, m.correct_answer, m.topic, m.subject_id, s.name AS subject FROM mistakes m JOIN subjects s ON s.id=m.subject_id WHERE m.user_id=? AND (? IS NULL OR s.id=?) AND (m.question LIKE ? ESCAPE '\\' OR m.correct_answer LIKE ? ESCAPE '\\' OR m.topic LIKE ? ESCAPE '\\') ORDER BY m.resolved, m.id DESC LIMIT ?", uid, sid, sid, like, like, like, PER_TYPE),
    (r) => ({ id: r.id, title: plain(r.question).slice(0, 160), subject: r.subject, snippet: r.topic ? 'Topic: ' + r.topic : '', link: '#/studio/mistakes?subject=' + r.subject_id + '&q=' + enc(q) }));
  for(const [type,table,column,view] of [
    ['assignment','assignments','brief','assignments'],['draft','writing_drafts','content','write'],
    ['source','research_sources','details','research'],['sheet','workbench_sheets','content','workbench']
  ]){
    if(category&&category!==type)continue;
    // Match the text the learner sees. Searching raw JSON would match property
    // names and drawing coordinates, and miss text split by inline formatting.
    const draftText=type==='draft'?(await import('../public/js/writing.mjs')).plain:null;
    const strings=x=>typeof x==='string'?[x]:Array.isArray(x)?x.flatMap(strings):
      x&&typeof x==='object'?Object.values(x).flatMap(strings):[];
    const sql=`SELECT a.id,a.subject_id,s.name AS subject,a.title,a.${column} AS body
      ${type==='source'?',a.collection':''} FROM ${table} a JOIN subjects s ON s.id=a.subject_id AND a.user_id=s.user_id
      WHERE a.user_id=? AND (? IS NULL OR s.id=?) ORDER BY a.updated_at DESC,a.id DESC`;
    let hits=0;
    const term=q.toLowerCase();
    for(const r of rows(sql,uid,sid,sid)){
      let content=r.body;
      if(type!=='assignment'){
        const data=JSON.parse(r.body);
        if(type==='sheet')data.strokes=data.strokes.map(stroke=>stroke.label);
        content=draftText?draftText(data):strings([r.collection,data]).join(' ');
      }
      if(!r.title.toLowerCase().includes(term)&&!content.toLowerCase().includes(term))continue;
      out.push({type,id:r.id,title:r.title,subject:r.subject,snippet:snippet(content,q),
        link:'#/'+view+'?subject='+r.subject_id+'&'+(type==='sheet'?'sheet':'id')+'='+r.id});
      if(++hits===PER_TYPE)break;
    }
  }
  return out;
}

function mount(api, H) {
  const categories=['','note','card','file','question','task','journal','mistake','assignment','draft','source','sheet'];
  const saved=uid=>all('SELECT id,term,category,subject_id FROM saved_searches WHERE user_id=? ORDER BY id DESC',uid);
  api.get('/saved-searches',(req,res)=>res.json({saved:saved(req.user.id)}));
  api.post('/saved-searches',(req,res)=>{
    const {term,category='',subject_id=null}=req.body||{},uid=req.user.id;
    if(typeof term!=='string'||term.trim().length<2||term.length>80||term.trim().startsWith('>')||!categories.includes(category))
      return H.bad(res,'Enter a search of 2 to 80 characters.');
    if(subject_id!==null&&(!Number.isSafeInteger(subject_id)||!get('SELECT id FROM subjects WHERE user_id=? AND id=?',uid,subject_id)))
      return H.bad(res,'Subject not found.',404);
    if(saved(uid).length>=20)return H.bad(res,'Remove a saved search to make room.');
    run('INSERT OR IGNORE INTO saved_searches(user_id,term,category,subject_id) VALUES(?,?,?,?)',uid,term.trim(),category,subject_id);
    res.json({saved:saved(uid)});
  });
  api.delete('/saved-searches/:id',(req,res)=>{
    if(!run('DELETE FROM saved_searches WHERE user_id=? AND id=?',req.user.id,Number(req.params.id)).changes)return H.bad(res,'Search not found.',404);
    res.json({saved:saved(req.user.id)});
  });
  api.get('/search', async (req, res) => {
    const q = String(req.query.q || '').trim().slice(0, 80);
    if (q.length < 2) return res.json({ q, results: [], counts: {}, note: 'Type at least 2 characters.' });
    const sid=req.query.subject?Number(req.query.subject):null,category=req.query.category||'';
    if((sid!==null&&!Number.isSafeInteger(sid))||!categories.includes(category))return H.bad(res,'Invalid search filter.');
    const results = await search(req.user.id,q,sid,category), counts = {};
    for (const r of results) counts[r.type] = (counts[r.type] || 0) + 1;
    res.json({ q, results, counts, per_type: PER_TYPE });
  });
}
module.exports = { mount, search, snippet };
