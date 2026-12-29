// A read-only cross-subject view. Ratings still use the normal review endpoint.
const { all } = require('./db');
const { today, addDays } = require('./twin');

const modes = ['balanced', 'due', 'tricky', 'new'];
function choose(rows, day, mode, limit) {
  const selected = [];
  const nextExam = addDays(day, 7);
  const urgency = card => card.exam_date >= day && card.exam_date <= nextExam ? card.exam_date : '9999-12-31';
  const compare = (a,b) => urgency(a).localeCompare(urgency(b)) ||
    b.blind - a.blind || b.lapses - a.lapses || (a.due_at || '').localeCompare(b.due_at || '') || a.id - b.id;
  // Overdue reviews before today's reviews, then unseen cards. Rotate subjects inside each group.
  for (const which of ['overdue','due','new']) {
    if ((mode === 'new' && which !== 'new') || (which === 'new' && mode !== 'balanced' && mode !== 'new')) continue;
    const group = rows.filter(c => c.kind === which && (mode !== 'tricky' || c.blind || c.lapses >= 2));
    const subjects = new Map();
    for (const card of group.sort(compare)) {
      if (!subjects.has(card.subject_id)) subjects.set(card.subject_id, []);
      subjects.get(card.subject_id).push(card);
    }
    for (let i=0; subjects.size && selected.length<limit; i++) {
      for (const [id, cards] of subjects) {
        if (i === cards.length) subjects.delete(id);
        else selected.push(cards[i]);
        if (selected.length === limit) break;
      }
    }
  }
  return selected;
}

function review(uid, day, sid, mode, limit) {
  const subjects = all('SELECT id,name,course,exam_date FROM subjects WHERE user_id=? AND archived=0 ORDER BY name,id',uid);
  if (sid && !subjects.some(s=>s.id===sid)) return null;
  const rows = all(`WITH latest AS (
      SELECT subject_id,ref_id,MAX(id) AS id FROM evidence
      WHERE user_id=? AND source='flashcard' GROUP BY subject_id,ref_id
    ) SELECT c.id,c.subject_id,c.last_reviewed,c.due_at,c.lapses,s.exam_date,
      COALESCE(e.confidence=5 AND e.awarded<e.max,0) AS blind
    FROM flashcards c JOIN subjects s ON s.id=c.subject_id AND s.user_id=c.user_id AND s.archived=0
    LEFT JOIN latest l ON l.ref_id=c.id AND l.subject_id=c.subject_id
    LEFT JOIN evidence e ON e.id=l.id
    WHERE c.user_id=? AND (? IS NULL OR s.id=?)`,uid,uid,sid,sid);
  const days=Array.from({length:7},(_,i)=>({date:addDays(day,i),count:0}));
  const totals={due:0,overdue:0,fresh:0,tricky:0,total:rows.length};
  const counts=new Map(subjects.map(s=>[s.id,{...s,due:0,fresh:0,total:0}]));
  for (const c of rows) {
    const sub=counts.get(c.subject_id);
    sub.total++;
    if (!c.last_reviewed) {
      c.kind='new'; totals.fresh++; sub.fresh++;
    } else if (c.due_at && c.due_at<=day) {
      c.kind=c.due_at<day?'overdue':'due';
      if (c.kind==='overdue') totals.overdue++;
      if (c.lapses>=2 || c.blind) totals.tricky++;
      totals.due++; sub.due++; days[0].count++;
    } else {
      const entry=days.find(d=>d.date===c.due_at);
      if (entry) entry.count++;
    }
  }
  const picks=choose(rows,day,mode,limit);
  const ids=picks.map(c=>c.id);
  const full=ids.length?all('SELECT id,front,back,image_id,topic FROM flashcards WHERE user_id=? AND id IN ('+
    ids.map(()=>'?').join(',')+')',uid,...ids):[];
  const byId=new Map(full.map(c=>[c.id,c]));
  const queue=picks.map(c=>({...c,...byId.get(c.id),subject_name:counts.get(c.subject_id).name}));
  return {day,days,totals,subjects,breakdown:[...counts.values()].filter(s=>s.total),queue};
}
function mount(api,{bad}) {
  api.get('/card-review',(req,res)=>{
    const {subject,mode='balanced',limit='10'}=req.query;
    if (!modes.includes(mode)||!['5','10','20'].includes(limit)) return bad(res,'Choose a review type and a round of 5, 10 or 20.');
    if (subject!==undefined && (typeof subject!=='string'||!/^\d+$/.test(subject)||!Number.isSafeInteger(+subject)||+subject<1)) return bad(res,'Choose a valid subject.');
    const result=review(req.user.id,today(req.tz||0),subject?+subject:null,mode,+limit);
    if (!result) return bad(res,'Active subject not found.',404);
    res.json(result);
  });
}
module.exports={mount,choose,review};
