// Banner challenges use recorded activity. Only an explicit claim or Home
// selection can change the learner's rewards. Neither action awards XP.
const {get, all, run, tx} = require('./db');

const gallery = [
  {key:'coast', title:'First light', goals:[
    ['cards',3,'Review three different cards when due.','review','Review cards']
  ]},
  {key:'forest', title:'Field notes', goals:[
    ['sources',2,'Save two sources with at least one quotation each.','research','Collect sources']
  ]},
  {key:'peaks', title:'Second draft', goals:[
    ['versions',1,'Name a version of a draft linked to an assignment.','assignments','Open assignments']
  ]},
  {key:'harbour', title:'Changing course', goals:[
    ['practice',1,'Finish a practice paper.','exams','Start a paper'],
    ['mistakes',1,'Review a mistake.','studio/mistakes','Revisit mistakes']
  ]},
  {key:'aurora', title:'Quiet hours', goals:[
    ['minutes',30,'Log 30 minutes in completed focus sessions.','focus','Start focus'],
    ['notes',1,'Write an original subject note of at least 40 words.','studio/notes','Write a note']
  ]},
  {key:'dunes', title:'Across the map', goals:[
    ['mixed',3,'On three different days, combine at least two activities from the list below.','hub','Find an activity']
  ]}
];
const reward = key => 'banner_'+key;
const find = key => gallery.find(item=>item.key===key);
function enabled(uid) {
  const prefs = get('SELECT gam FROM profiles WHERE user_id=?',uid);
  if (!prefs) return false;
  try { return JSON.parse(prefs.gam || '{}')?.enabled !== false; } catch { return false; }
}

function progress(uid) {
  // These seven activity kinds are immutable. Skip reversible credit for
  // completed tasks and topics so reopening an item cannot inflate a total.
  const counts = get(`SELECT
    COUNT(DISTINCT CASE WHEN kind='card_review' THEN source_id END) AS cards,
    COUNT(*) FILTER (WHERE kind='practice') AS practice,
    COUNT(*) FILTER (WHERE kind='mistake_review') AS mistakes,
    COUNT(*) FILTER (WHERE kind='note') AS notes,
    COALESCE(ROUND(SUM(qty) FILTER (WHERE kind='focus'),1),0) AS minutes
    FROM xp_ledger WHERE user_id=? AND source_type IS NOT 'reversal'`,uid);
  counts.mixed = get(`SELECT COUNT(*) AS n FROM (
    SELECT day FROM xp_ledger WHERE user_id=? AND source_type IS NOT 'reversal'
      AND kind IN ('card_review','practice','mistake_review','note','focus','diagnostic','quiz')
    GROUP BY day HAVING COUNT(DISTINCT kind)>=2)`,uid).n;
  counts.sources = get(`SELECT COUNT(*) AS n FROM research_sources WHERE user_id=?
    AND json_array_length(details,'$.quotes')>0`,uid).n;
  counts.versions = get(`SELECT COUNT(*) AS n FROM writing_versions v
    JOIN writing_drafts d ON d.id=v.draft_id AND d.user_id=v.user_id
    WHERE v.user_id=? AND d.assignment_id IS NOT NULL`,uid).n;
  return counts;
}

function equipped(uid) {
  const row = get(`SELECT reward_key FROM user_rewards WHERE user_id=? AND equipped=1
    AND reward_key GLOB 'banner_*'`,uid);
  if (!row || !enabled(uid)) return null;
  const item = find(row.reward_key.slice(7));
  return item ? {key:item.key, title:item.title} : null;
}

function collection(uid) {
  if (!enabled(uid)) return {enabled:false};
  const counts = progress(uid);
  const owned = all("SELECT reward_key,earned_at,equipped FROM user_rewards WHERE user_id=? AND reward_key GLOB 'banner_*'",uid);
  const items = gallery.map(({key,title,goals})=>{
    const record = owned.find(r=>r.reward_key===reward(key));
    const tasks = goals.map(([metric,target,label,path,action])=>({
      target,label,path,action,value:Math.min(counts[metric],target)
    }));
    return {key,title,goals:tasks,complete:tasks.every(t=>t.value>=t.target),
      claimed:record?.earned_at||null,equipped:!!record?.equipped};
  });
  return {enabled:true,items};
}

function mount(api,{bad}) {
  api.get('/challenges',(req,res)=>res.json(collection(req.user.id)));
  api.post('/challenges/:key/claim',(req,res)=>{
    const uid=req.user.id, key=req.params.key;
    const item=find(key);
    if (!item) return bad(res,'Challenge not found.',404);
    if (!enabled(uid)) return bad(res,'Progression is off.',403);
    const owned=get('SELECT 1 FROM user_rewards WHERE user_id=? AND reward_key=?',uid,reward(key));
    if (!owned) {
      const counts=progress(uid);
      if (!item.goals.every(([metric,target])=>counts[metric]>=target))
        return bad(res,'This challenge is incomplete. Refresh your progress and try again.',409);
      run('INSERT OR IGNORE INTO user_rewards (user_id,reward_key,seen) VALUES (?,?,1)',uid,reward(key));
    }
    res.json(collection(uid));
  });
  api.put('/challenges/banner',(req,res)=>{
    const uid=req.user.id,key=req.body?.key;
    if (!enabled(uid)) return bad(res,'Progression is off.',403);
    if (key!==null && !find(key)) return bad(res,'Choose a banner or clear the selection.');
    if (key!==null && !get('SELECT 1 FROM user_rewards WHERE user_id=? AND reward_key=?',uid,reward(key)))
      return bad(res,'Collect the banner first.',409);
    tx(()=>{
      run("UPDATE user_rewards SET equipped=0 WHERE user_id=? AND reward_key GLOB 'banner_*' AND equipped=1",uid);
      if (key!==null) run('UPDATE user_rewards SET equipped=1 WHERE user_id=? AND reward_key=?',uid,reward(key));
    });
    res.json(collection(uid));
  });
}

module.exports={mount,equipped};
