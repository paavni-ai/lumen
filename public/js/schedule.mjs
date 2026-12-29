// Scheduling uses local calendar dates and whole wall-clock minutes. Both the browser
// preview and the server's transactional recheck use this implementation.
export const mins = t => +t.slice(0,2)*60 + +t.slice(3);
export const clock = n => String(Math.floor(n/60)).padStart(2,'0')+':'+String(n%60).padStart(2,'0');
const validTime=t=>typeof t==='string'&&/^([01]\d|2[0-3]):[0-5]\d$/.test(t);

export function defaults(data) {
  return {limit:30, gap:5, windows:data.days.slice(0,7).map(d=>({
    day:d.day,enabled:!d.rest,start:'16:00',end:'18:00'
  })), jobs:data.jobs.map(j=>({key:j.key,minutes:j.estimate,enabled:true}))};
}

export function settingsError(data,opts){
  if(!opts||![15,20,25,30,45,60].includes(opts.limit)||![0,5,10,15].includes(opts.gap))
    return 'Choose a block length and a break.';
  if(!Array.isArray(opts.windows)||![3,7,14].includes(opts.windows.length))return 'Choose a valid date range.';
  for(const [i,w] of opts.windows.entries()){
    if(!w||w.day!==data.days[i].day||typeof w.enabled!=='boolean')return 'Refresh to load the new dates.';
    if(w.enabled&&(!validTime(w.start)||!validTime(w.end)||w.end<=w.start))return 'On '+w.day+', choose an end time after the start time.';
  }
  if(!Array.isArray(opts.jobs)||opts.jobs.length!==data.jobs.length)return 'Refresh to load your latest work.';
  for(const [i,j] of opts.jobs.entries()){
    if(!j||j.key!==data.jobs[i].key||typeof j.enabled!=='boolean')return 'Refresh to load your latest work.';
    if(j.enabled&&(!Number.isInteger(j.minutes)||j.minutes<5||j.minutes>1440))return 'Each estimate must be 5–1,440 whole minutes.';
  }
  return null;
}

export const signature=b=>JSON.stringify([b.key,b.sid,b.title,b.day,b.start,b.end,b.deadline,b.version]);

// Merge overlapping commitments by advancing the cursor to the latest occupied endpoint.
function slots(day,w,now){
  let cursor=Math.max(now,mins(w.start));
  const end=mins(w.end),free=[];
  for(const e of day.events){
    const start=e.start?mins(e.start):0,stop=e.end?mins(e.end):1440;
    if(start>cursor)free.push([cursor,Math.min(start,end)]);
    cursor=Math.max(cursor,stop);
    if(cursor>=end)break;
  }
  if(cursor<end)free.push([cursor,end]);
  return free.filter(([a,b])=>b-a>=5);
}

export function buildSchedule(data,opts){
  const jobs=data.jobs.map((j,i)=>({...j,enabled:opts.jobs[i].enabled,minutes:opts.jobs[i].minutes,
    remaining:opts.jobs[i].enabled?Math.max(0,opts.jobs[i].minutes-j.booked):0,placed:0}));
  const blocks=[],days=[];
  for(const [i,w] of opts.windows.entries()){
    const d=data.days[i],day=d.day;
    const spans=w.enabled&&!d.rest?slots(d,w,i===0?data.now:0):[];
    const free=spans.reduce((n,[a,b])=>n+b-a,0);
    const entry={...d,free,blocks:[]};
    days.push(entry);
    let earliest=0;
    for(const [from,to] of spans){
      let cursor=Math.max(from,earliest);
      while(cursor+5<=to&&blocks.length<100){
        let job=null,duration=0;
        for(const j of jobs){
          if(!j.enabled||!j.remaining||j.deadline&&j.deadline<day)continue;
          const stop=j.deadline===day&&j.time?Math.min(to,mins(j.time)):to;
          let len=Math.min(j.remaining,opts.limit,stop-cursor);
          if(len<5||j.remaining<10&&len<j.remaining)continue;
          // Avoid a 1–4 minute remainder if a slightly shorter block would let it fit later.
          if(j.remaining>len&&j.remaining-len<5&&j.remaining>=10)len=j.remaining-5;
          if(!job||j.deadline===job.deadline&&j.time===job.time&&j.priority===job.priority&&j.placed<job.placed){
            job=j;duration=len;
          }
        }
        if(!job)break;
        const {key,title,sid,deadline,version,subject}=job;
        const b={key,title,sid,day,subject,deadline,version,start:clock(cursor),end:clock(cursor+duration),duration};
        blocks.push(b);entry.blocks.push(b);
        job.placed+=duration;
        job.remaining-=duration;
        earliest=cursor+duration+opts.gap;
        cursor=earliest;
      }
    }
  }
  return {days,jobs,blocks};
}
