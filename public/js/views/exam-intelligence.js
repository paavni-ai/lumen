import {api, h, live, section, field, subjectName, query, errorBox, loading} from '../kit.js';
import {key, finalPapers, breakdown, delta, compareRows, paperSources, sourceChoice,
  priorities, paperSpec} from '../exam-intelligence.mjs';

const pct=n=>n==null?'Awaiting evidence':Math.round(n*100)+'%';
const small=text=>h('p',{class:'small muted'},text);
const option=(value,label)=>h('option',{value},label);
const link=(href,title)=>h('a',{href,class:'btn sm soft'},title);
const stack=(...nodes)=>h('div',{class:'stack'},nodes);
const row=(...nodes)=>h('div',{class:'row wrap'},nodes);
const plural=(n,name)=>n+' '+name+(n===1?'':'s');
const statusLabel={weak:'Needs attention',partial:'Developing',strong:'Strong',insufficient:'Early evidence',unassessed:'Unassessed'};
const byMastery=(a,b)=>(a.mastery??2)-(b.mastery??2)||a.topic.localeCompare(b.topic);

function readinessPanel(readiness,subject) {
  const {score,range,inputs,components}=readiness;
  const measured=components.filter(c=>c.value!==null).length;
  const confidence=range?
    'Readiness range '+pct(range.low)+'–'+pct(range.high):
    'A range appears after 5 practice samples and 3 measured areas.';
  const details=h('details',{class:'ei-details'},
    h('summary',null,'How much confidence to place in this estimate'),
    stack(small('The range allows for missing measures and a smaller sample. It gives a rough guide to study readiness. Actual exam marks may differ.'),
      small('Same-day repeats of a mock prompt count once. Several questions on a shared passage or problem family count as one sample per day.'),
      inputs.mock.count?small('Mock history includes '+plural(inputs.mock.unique_sources,'source')+' over '+plural(inputs.mock.days,'day')+
        ' · '+inputs.mock.self_marked+' self-marked · '+inputs.mock.unanswered+' unanswered.'):null,
      components.map(c=>h('div',null,h('b',null,c.label+' · '+pct(c.value)),small(c.detail))),
      link('#/performance/mastery?subject='+subject,'See readiness evidence')));
  return h('section',{class:'card ei-readiness stack'},
    h('div',{class:'ei-top'},
      h('div',null,h('span',{class:'small'},subjectName(subject)+' · practice estimate'),
        h('h2',null,'Exam Intelligence')),
      h('div',{class:'ei-score'},h('b',null,score==null?'No estimate yet':pct(score)+' ready'),h('p',null,confidence))),
    h('div',{class:'ei-facts'},
      h('span',null,plural(inputs.effective_samples,'practice sample')),
      h('span',null,measured+' / '+components.length+' areas measured'),
      h('span',null,inputs.counted_topics+' / '+inputs.topics_total+' topics assessed')),
    details);
}

function builder(subject,sources,report,latest,reload) {
  const {twin,readiness}=report;
  const initial=sourceChoice(sources,subjectName(subject),readiness.inputs.mock.pack,latest,twin);
  const source=h('select',{'aria-label':'Question source'},option('','Choose a pack'),
    sources.map(s=>option(s.id,s.name)));
  source.value=initial?.id||'';
  const topic=h('select',{'aria-label':'Focus topic'});
  const count=h('select',{'aria-label':'Paper length'});
  const timer=h('select',{'aria-label':'Paper timer'},[0,5,10,15,20,30,45,60,90,120].map(n=>option(n,n?n+' minutes':'Untimed')));
  const fresh=h('input',{type:'checkbox'});
  const freshWrap=h('label',{class:'check ei-fresh'},fresh,'Use only unopened sources');
  const advice=h('div',{class:'ei-advice',role:'status'});
  const error=h('div',{role:'alert',class:'err'});
  const start=h('button',{class:'btn',type:'submit'},'Start focused paper');
  let chosen,topics=[],focus,launching=false;
  const chosenId=()=>sources.find(s=>s.id===source.value);

  function updateLength(previous=5) {
    error.replaceChildren();
    const available=focus?(fresh.checked?focus.fresh:focus.total):0;
    const max=Math.min(30,available);
    count.replaceChildren(...Array.from({length:max},(_,i)=>option(i+1,plural(i+1,'question'))));
    count.value=String(Math.min(previous,max));
    start.disabled=timer.disabled=count.disabled=!max;
    if (!focus) {
      advice.replaceChildren('Choose a pack that matches your subject, or add questions to a bank.');
      return;
    }
    const reason=focus.lost>0 ? 'You missed '+plural(focus.lost,'mark')+' out of '+focus.marks.max+' on this topic in your latest paper.' :
      focus.mastery!=null?'Current topic mastery is '+pct(focus.mastery)+'.':
      focus.suggested?'Lumen flagged this topic from past practice or open mistakes.':
      'Start with a short set to collect evidence for this topic.';
    const remaining=chosen.id==='bank'?plural(available,'question')+' available from your banks.':
      focus.fresh+' of '+focus.total+' sources unopened.';
    advice.replaceChildren(h('b',null,focus.topic),h('p',null,reason),small(remaining+
      (timer.value!=='0'?' The timer starts when you launch the paper.':'')));
  }
  function setFocus() {
    focus=topics[topic.selectedIndex];
    freshWrap.hidden=!focus||chosen.id==='bank';
    fresh.disabled=!focus?.fresh;
    fresh.checked=!fresh.disabled;
    updateLength();
  }
  function setSource(requested) {
    chosen=chosenId();
    topics=chosen?priorities(chosen,twin,latest):[];
    topic.replaceChildren(...topics.map(t=>option(t.topic,t.topic)));
    if (requested) topic.value=requested;
    topic.disabled=!chosen;
    setFocus();
  }
  source.onchange=()=>setSource();
  topic.onchange=setFocus;
  timer.onchange=fresh.onchange=()=>updateLength(Number(count.value)||5);
  setSource();

  const form=h('form',{class:'stack ei-form'},h('div',{class:'ei-fields'},
    field('Question source',source),field('Focus topic',topic),field('Paper length',count),field('Paper timer',timer)),
    freshWrap,advice,error,row(start,link('#/exams/banks?subject='+subject,'My banks')));
  form.onsubmit=async event=>{
    event.preventDefault();
    if (launching||start.disabled||!focus) return;
    launching=true;
    error.replaceChildren();
    const controls=[...form.elements].filter(el=>!el.disabled);
    controls.forEach(el=>el.disabled=true);
    try {
      const spec=paperSpec(chosen,focus,Number(count.value),Number(timer.value),fresh.checked);
      const {attempt}=await api.post('/api/subjects/'+subject+'/attempts',spec);
      if (form.isConnected) location.hash='#/exams/attempt/'+attempt.id;
    } catch(e) {
      launching=false;
      controls.forEach(el=>el.disabled=false);
      error.replaceChildren(h('p',null,e.message),h('button',{type:'button',class:'btn ghost sm',onclick:reload},'Refresh availability'));
    }
  };
  function action(name,label='Practise') {
    const target=key(name);
    const match=s=>s.topics.find(t=>key(t.topic)===target);
    const matching=sources.filter(match);
    if (!matching.length) return null;
    return h('button',{type:'button',class:'btn soft sm','aria-label':label+' '+name,onclick:()=>{
      if(launching) return;
      const s=matching.includes(chosen)?chosen:matching[0];
      source.value=s.id;
      setSource(match(s).topic);
      form.scrollIntoView({block:'center'});
      topic.focus({preventScroll:true});
    }},label);
  }
  return {panel:section('Build a focused paper',form),action};
}

function masteryPanel({twin},action,subject) {
  const topics=twin.topics.slice().sort(byMastery);
  const filter=h('select',{'aria-label':'Filter mastery map'},option('all','All topics'),
    option('review','Needs work'),option('new','Needs evidence'),option('strong','Strong'));
  const grid=h('div',{class:'ei-map'});
  const tally=h('p',{role:'status',class:'small muted'});
  function draw() {
    const visible=topics.filter(t=>filter.value==='all' ||
      (filter.value==='review'&&['weak','partial'].includes(t.status)) ||
      (filter.value==='new'&&t.mastery===null)||filter.value===t.status);
    tally.textContent=visible.length+' of '+topics.length+' topics · lowest mastery first';
    grid.replaceChildren(...visible.map(t=>h('article',{class:'ei-topic', 'data-level':t.status},
      h('div',{class:'row wrap between'},h('b',null,t.topic),h('strong',null,t.mastery===null?'—':pct(t.mastery))),
      t.mastery==null?null:h('progress',{max:1,value:t.mastery,'aria-label':t.topic+' mastery'}),
      h('p',{class:'small'},statusLabel[t.status]+' · '+plural(t.n,'scored item')+(t.trend?' · '+t.trend:'')),
      t.foundation_gap?.length?small('Review first · '+t.foundation_gap.join(', ')):null,
      action(t.topic)||link('#/studio/recall?subject='+subject,'Quiz from notes'))));
    if (!visible.length) grid.append(small('No topics in this group yet.'));
  }
  filter.onchange=draw;
  draw();
  return section('Subject mastery map',topics.length?stack(tally,grid,
    h('details',{class:'ei-details'},h('summary',null,'How mastery is calculated'),small(twin.method))):
    stack(small('Add a topic or finish a practice paper to start mapping your progress.'),
      row(link('#/academics/'+subject,'Open subject'))),topics.length?filter:null);
}

function paperLabel(a) {
  const date=new Date(a.final_at.replace(' ','T')+'Z');
  return '#'+a.id+' · '+a.name+' · '+date.toLocaleDateString(undefined,{day:'numeric',month:'short',year:'numeric'});
}
const markText=value=>value?value.earned+'/'+value.max+' ('+pct(value.earned/value.max)+')':'—';
const changeText=value=>value==null?'—':(value>0?'+':'')+value+' pp';

function markingTable(before,after) {
  const rows=compareRows(before||new Map(),after);
  return h('table',{class:'ei-table'},
    h('thead',null,h('tr',null,['Area',...(before?['Baseline']:[]),'Selected',...(before?['Change']:[])].map(text=>h('th',{scope:'col'},text)))),
    h('tbody',null,rows.map(r=>h('tr',null,h('th',{scope:'row'},r.label),
      before?h('td',null,markText(r.before)):null,
      h('td',null,markText(r.after)),
      before?h('td',null,changeText(r.delta)):null))));
}

function historyChart(finals,primary) {
  const recent=finals.slice(0,6).reverse();
  const bars=recent.map(paper=>{
    const score=paper.total/paper.max;
    const label=pct(score)+' '+paperLabel(paper);
    return h('button',{
      class:'ei-history-button',type:'button','aria-label':label,title:label,
      onclick:()=>{primary.value=String(paper.id);primary.dispatchEvent(new Event('change'));}
    },h('strong',null,pct(score)),
      h('span',{class:'ei-history-track','aria-hidden':'true'},
        h('span',{style:{height:pct(score)}})),
      h('span',null,'#'+paper.id));
  });
  const reflect=()=>bars.forEach((btn,i)=>btn.setAttribute('aria-pressed',String(recent[i].id===Number(primary.value))));
  primary.addEventListener('change',reflect);
  reflect();
  return stack(small('Select a bar to compare a recent result. Papers are ordered by marking date, oldest first.'),
    h('div',{class:'ei-history',role:'group','aria-label':'Recent scores'},bars));
}

function comparison(finals,chosenId,loadPaper,action) {
  if (!finals.length) return section('Compare marking',small('Finish a paper to see marks by topic and question type. Complete a second one to compare them.'));
  const primary=h('select',{'aria-label':'Selected paper'},finals.map(a=>option(a.id,paperLabel(a))));
  if (finals.some(a=>a.id===chosenId)) primary.value=String(chosenId);
  const baseline=h('select',{'aria-label':'Baseline paper'});
  const display=h('div',{class:'stack ei-report','aria-live':'polite'});
  const group=h('select',{'aria-label':'Group marks by'},option('topics','Topic'),option('types','Question type'));
  const table=h('div',{class:'ei-table-wrap'});
  let revision=0;
  function summary(label,paper,marks) {
    return h('article',{class:'ei-summary'},
      h('b',null,label+' · '+markText(marks)),
      h('p',null,marks.blank+' marks left blank · '+marks.missed+' missed on attempted questions'),
      small(marks.manual+' self-marked · '+(paper.mode==='timed'?'timed':'untimed')+(paper.timed_out?' · time expired':'')),
      h('a',{href:'#/exams/attempt/'+paper.id},'Review paper #'+paper.id));
  }
  async function draw() {
    const current=++revision;
    display.replaceChildren(loading('Comparing papers…'));
    try {
      const [a,b]=await Promise.all([loadPaper(Number(primary.value)),baseline.value?loadPaper(Number(baseline.value)):null]);
      if (current!==revision) return;
      const selected=breakdown(a), prior=b?breakdown(b):null;
      const change=delta(prior,selected);
      const misses=[...selected.topics.values()].filter(t=>t.earned<t.max)
        .sort((x,y)=>(y.max-y.earned)-(x.max-x.earned));
      const repair=misses.map(t=>action(t.label,'Focus on')).filter(Boolean).slice(0,3);
      const update=()=>table.replaceChildren(markingTable(prior?.[group.value],selected[group.value]));
      group.onchange=update;
      update();
      display.replaceChildren(h('div',{class:'ei-summaries'},
        b?summary('Baseline',b,prior):null,summary('Selected',a,selected)),
        b?stack(h('b',{class:'ei-change'},'Score change · '+changeText(change)),
          small('Changes use percentage points (pp). Difficulty and timing can differ. A dash means that area was absent from one paper.')):
          small('Complete another paper to compare scores.'),
        row(field('Group marks by',group)),table,
        repair.length?row(...repair):document.createTextNode(''));
    } catch (e) {
      if (current===revision) display.replaceChildren(errorBox(e,draw));
    }
  }
  function updateBaseline() {
    const choices=finals.filter(a=>String(a.id)!==primary.value);
    baseline.replaceChildren(...choices.map(a=>option(a.id,paperLabel(a))));
    const index=finals.findIndex(a=>String(a.id)===primary.value);
    if (finals[index+1]) baseline.value=String(finals[index+1].id);
    draw();
  }
  primary.onchange=updateBaseline;
  baseline.onchange=draw;
  updateBaseline();
  return section('Compare marking',stack(finals.length>1?historyChart(finals,primary):null,
    h('div',{class:'ei-fields'},field('Selected paper',primary),
    finals.length>1?field('Baseline paper',baseline):null),display));
}

export function examIntelligence(subject) {
  const path='/api/subjects/'+subject;
  const chosenId=Number(query().attempt);
  return live(async()=>{
    // Fetch summaries first so timed papers that have expired are marked before
    // loading the corresponding mastery and source availability.
    const {attempts}=await api.get(path+'/attempts');
    const finals=finalPapers(attempts);
    const cache=new Map();
    function loadPaper(id) {
      if (!cache.has(id)) cache.set(id,api.get('/api/attempts/'+id).then(({attempt})=>{
        if (attempt.subject_id!==subject || attempt.state!=='final') throw new Error('This result is no longer available.');
        return attempt;
      }).catch(error=>{cache.delete(id);throw error;}));
      return cache.get(id);
    }
    const [report,banks,{packs},latest]=await Promise.all([
      api.get(path+'/twin'),api.get(path+'/banks'),api.get(path+'/mock-exams'),
      finals[0]?loadPaper(finals[0].id):null
    ]);
    return {attempts,finals,report,sources:paperSources(banks,packs),latest,loadPaper};
  },({attempts,finals,report,sources,latest,loadPaper},reload)=>{
    const {panel,action}=builder(subject,sources,report,latest?breakdown(latest):null,reload);
    const pending=attempts.filter(a=>a.state!=='final');
    return h('div',{class:'stack exam-intelligence'},
      readinessPanel(report.readiness,subject),
      pending.length?h('div',{class:'card row between wrap'},h('div',null,h('b',null,'Unfinished practice'),
        small(pending[0].name+' · excluded from comparisons')),
        link('#/exams/attempt/'+pending[0].id,pending[0].state==='pending_marking'?'Finish marking':'Resume paper')):null,
      panel,comparison(finals,chosenId,loadPaper,action),masteryPanel(report,action,subject));
  });
}
