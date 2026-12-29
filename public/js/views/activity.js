import { h, api, live, S, query, setQuery, subjectOptions, section, subjectName, niceDay, addDays, todayStr } from '../kit.js';
import { taskForm } from './planner.js';

const pct = x => x.possible ? Math.round(100*x.earned/x.possible) + '%' : '—';
const rounded = n => Number(n.toFixed(2));
const minute = seconds => Math.round(seconds / 60);
const weekday = date => new Date(date+'T12:00:00').toLocaleDateString(undefined, {weekday:'short'});

export function activityView() {
  const q = query(), days = [7,28,84].includes(+q.days) ? +q.days : 28;
  const subject = S.subjects.find(s => !s.archived && s.id===+q.subject)?.id;
  const filter = h('select', { 'aria-label':'Activity subject',
    onchange:e=>setQuery('#/performance/activity',{subject:e.target.value,days}) },
    subjectOptions(S.subjects,'All subjects').map(([value,label])=>h('option',{value,selected:+value===subject},label)));
  const controls = h('div',{class:'row between wrap'},filter,
    h('div',{class:'row wrap'},[7,28,84].map(n=>h('button',{class:'btn sm '+(days===n?'':'soft'),
      'aria-pressed':String(days===n),onclick:()=>setQuery('#/performance/activity',{subject,days:n})},n+' days'))));
  return h('div',{class:'stack ins-panel'},controls,
    live(()=>api.get('/api/insights?days='+days+(subject?'&subject='+subject:'')),(d,reload)=>{
      const comparison = (title,key,format=x=>x) => {
        const now = format(d.current[key]), then = format(d.previous[key]);
        return h('div', {class:'ins-stat'}, h('span',null,title),h('strong',null,now),
          h('small',null, (now>then?'+':'')+(now-then)+' vs previous '+days+' days'));
      };
      const summary = h('div',{class:'ins-stats'},comparison('Active days','active'),comparison('Scored responses','answers'),
        comparison('Focus minutes','seconds',minute),comparison('Tasks done','tasks'));
      const detail = h('div',{class:'ins-detail',role:'status'});
      const next = addDays(todayStr(),1);
      const plan = (sid,topic) => taskForm(null,sid,reload,next,topic);
      const selectDay = item => {
        cells.forEach((b,i)=>b.setAttribute('aria-pressed',String(d.days[i]===item)));
        detail.replaceChildren(h('b',null,weekday(item.date)+' · '+niceDay(item.date)),
          h('p',null,item.active ? item.answers+' scored responses including '+item.cards+' card reviews · '+
            minute(item.seconds)+' focus min · '+item.tasks+' tasks done' : 'No recorded study or completed tasks.'),
          h('div',{class:'row wrap'},h('a',{class:'btn sm soft',href:'#/planner/month?day='+item.date+(subject?'&subject='+subject:'')},'Open day in planner'),
          h('button',{class:'btn sm ghost',onclick:()=>plan(subject)},'Plan tomorrow')));
      };
      const cells = d.days.map(item=>h('button', { type:'button',class:'ins-day',
        'data-level':item.answers>=10?3:item.answers>=3?2:item.active?1:0,
        'data-date':item.date,
        onclick:()=>selectDay(item)}, h('span',null,item.date.slice(8)),
        h('small',null,item.active ? item.answers || '•' : '–'),
        h('span',{class:'sr-only'},' · '+item.date+', '+item.answers+' responses, '+minute(item.seconds)+' focus minutes, '+item.tasks+' tasks done')));
      selectDay(d.days.find(day=>day.date===q.day) || d.days.at(-1));
      const calendar = section('Study calendar', h('div',{class:'stack ins-panel'},
        h('p',{class:'small muted'},niceDay(d.start)+' – '+niceDay(d.end)+'. Select a day to see details. The lower number counts responses. A dot means focus or tasks only.'),
        h('div',{class:'ins-calendar'},d.days.slice(0,7).map(x=>h('b',null,weekday(x.date))),cells),detail));
      const earned = d.milestones.filter(m=>m.value>=m.target).length;
      const achievements = section('Practice milestones',h('div',{class:'stack ins-panel'},
        h('p',{class:'small muted'},earned+' of '+d.milestones.length+' reached across all dates for this selection. Practice days require a scored response.'),
        h('div',{class:'ins-stats'},d.milestones.map(m=>h('div',{class:'ins-stat','data-earned':String(m.value>=m.target)},
          h('b',null,m.title),h('small',null,m.value>=m.target?'✓ Reached':'In progress'),
          h('progress',{max:m.target,value:Math.min(m.value,m.target),'aria-label':m.title}),
          h('small',null,m.value+' / '+m.target+' '+m.unit))))));
      const topics = section('Where marks were missed',h('div',{class:'stack ins-panel'},
        h('p',{class:'small muted'},'Up to ten topics ordered by points missed. More practice can mean more missed points.'),
        d.topics.length?d.topics.map(t=>h('div',{class:'ins-topic'},
          h('div',null,h('b',null,t.topic),h('p',{class:'small'},subjectName(t.subject_id)+' · '+t.n+' responses · '+rounded(t.earned)+' / '+rounded(t.possible)+' points')),
          h('button',{class:'btn sm soft',onclick:()=>plan(t.subject_id,t.topic)},'Plan review'))):h('p',null,'Finish a practice question to see topic results.')));
      const sources = section('Results by activity',h('div',{class:'stack ins-panel'},
        d.sources.map(s=>h('div',{class:'row between wrap'},h('b',null,s.source.replaceAll('_',' ')),h('span',null,s.n+' responses · '+pct(s)))),
        h('p',{class:'small muted'},'Points earned divided by available points. Includes repeats, self-ratings and recorded history from removed attempts. These figures describe practice, not predicted grades.')));
      return h('div',{class:'stack ins-panel'},summary,calendar,h('div',{class:'split'},topics,sources),achievements);
    }));
}
