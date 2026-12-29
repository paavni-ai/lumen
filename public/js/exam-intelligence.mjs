// Interpret only final marks and existing mastery/readiness data. No estimates
// are calculated from unfinished papers, and attempts stay on the server.
export const key = value => String(value ?? '').trim().replace(/\s+/g, ' ').toLowerCase();
const TYPE = {mcq:'Multiple choice',truefalse:'True or false',numeric:'Numeric',short:'Short answer',long:'Extended answer'};

export function finalPapers(attempts) {
  return attempts.filter(a=>a.state==='final' && a.max>0 && Number.isFinite(a.total))
    .sort((a,b)=>b.final_at.localeCompare(a.final_at) || b.id-a.id);
}

export function breakdown(attempt) {
  if (attempt.state!=='final') throw new Error('Complete marking before comparing papers.');
  const topics=new Map(), types=new Map();
  let blank=0, manual=0;
  for (const q of attempt.questions) {
    const score=q.score;
    if (!Number.isFinite(score?.awarded) || !(q.marks>0)) continue;
    const unanswered=score.status==='unanswered';
    if (unanswered) blank+=q.marks;
    if (score.status==='manual') manual++;
    for (const [group,label] of [[topics,q.topic||'Untagged'],[types,TYPE[q.type]||q.type]]) {
      const name=key(label);
      const row=group.get(name)||{label,earned:0,max:0,count:0,blank:0};
      row.earned+=score.awarded;
      row.max+=q.marks;
      row.count++;
      if (unanswered) row.blank+=q.marks;
      group.set(name,row);
    }
  }
  const first=attempt.questions[0]?.id;
  const source=typeof first==='number'?'bank':/^x-([a-z]+)-/.exec(first)?.[1];
  return {topics,types,blank,manual,source,earned:attempt.total,max:attempt.max,
    missed:attempt.max-attempt.total-blank};
}

export function delta(before,after) {
  if (!before?.max || !after?.max) return null;
  return Math.round(1000*(after.earned/after.max-before.earned/before.max))/10;
}

export function compareRows(before,after) {
  const keys=new Set([...after.keys(),...before.keys()]);
  return [...keys].map(k=>{
    const a=before.get(k), b=after.get(k);
    return {label:(b||a).label,before:a,after:b,delta:delta(a,b)};
  }).sort((a,b)=>Number(!a.after)-Number(!b.after) ||
    (b.after?.max-b.after?.earned)-(a.after?.max-a.after?.earned) || a.label.localeCompare(b.label));
}

// A source has a finite capacity per topic. Mock capacity counts distinct
// problem families so adaptive selection never has to fill with another topic.
export function paperSources(banks,packs) {
  const sources=packs.map(p=>({
    id:p.key,name:p.name,topics:p.topics.map(topic=>({topic,...p.byTopic[topic],suggested:p.focus.includes(topic)}))
  }));
  if (banks.topics.length) sources.unshift({
    id:'bank', name:'My question banks', topics:banks.topics.map(t=>({topic:t.topic,total:t.n}))
  });
  return sources;
}

export function sourceChoice(sources,subjectName,latestPack,latest,twin) {
  const subject=key(subjectName);
  // Limit automatic suggestions to bank questions and packs the learner used
  // here or named in this subject. Never match an arbitrary shared topic.
  const candidates=[...new Set([
    sources.find(s=>s.id===latest?.source),
    sources.find(s=>s.id==='bank'),
    sources.find(s=>s.id===latestPack),
    sources.find(s=>subject===key(s.name)||subject.split(/[^a-z]+/).includes(s.id))
  ].filter(Boolean))];
  if (!twin || candidates.length<2) return candidates[0];
  return candidates.map(source=>({source,best:priorities(source,twin,latest)[0]}))
    .filter(candidate=>candidate.best)
    .sort((a,b)=>a.best.priority-b.best.priority||b.best.lost-a.best.lost)[0]?.source;
}

export function priorities(source,twin,latest) {
  const assessed=new Map(twin.topics.map(t=>[key(t.topic),t]));
  return source.topics.map(item=>{
    const topicKey=key(item.topic);
    const t=assessed.get(topicKey==='untagged'?'general':topicKey);
    const marks=latest?.topics.get(topicKey);
    const lost=marks?marks.max-marks.earned:0;
    const priority=lost>0?0:t?.status==='weak'?1:item.suggested?2:
      t?.status==='partial'?3:t?.mastery==null?4:5;
    return {...item,lost,marks,mastery:t?.mastery??null,priority};
  }).sort((a,b)=>a.priority-b.priority || b.lost-a.lost ||
    (a.mastery??1)-(b.mastery??1) || a.topic.localeCompare(b.topic));
}

export function paperSpec(source,topic,count,minutes,fresh) {
  const capacity=fresh?topic.fresh:topic.total;
  if (!Number.isInteger(count)||count<1||count>30||!capacity||count>capacity)
    throw new Error('Choose a question count within the available range.');
  if (!Number.isInteger(minutes)||minutes<0||minutes>360)
    throw new Error('Choose a valid number of minutes.');
  const timing=minutes?{mode:'timed',duration_min:minutes}:{mode:'untimed'};
  if (source.id==='bank') return {...timing,count,topics:[topic.topic],shuffle:true,name:'Focused practice · '+topic.topic};
  return {...timing,mock:{pack:source.id,topic:topic.topic,count,style:fresh?'fresh':'adaptive'}};
}
