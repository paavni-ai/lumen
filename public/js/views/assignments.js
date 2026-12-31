import {submission} from './submission.js';
import {h,S,api,pageHead,field,query,live,formModal,emptyState,toast,confirmDialog,
  todayStr,addDays,dayDiff,act} from '../kit.js';

const row=(...kids)=>h('div',{class:'row wrap as-actions'},...kids);
const spread=(...kids)=>h('div',{class:'row wrap between'},...kids);
const note=text=>h('p',{class:'muted small'},text);
const action=(label,fn,style='ghost sm',attrs={})=>h('button',{type:'button',class:'btn '+style,onclick:e=>act(e.currentTarget,fn),...attrs},label);
const link=(label,href,style='ghost sm')=>h('a',{class:'btn '+style,href},label);
const indexLink=id=>'#/assignments?subject='+id;
const detailLink=a=>indexLink(a.subject_id)+'&id='+a.id;
const collection=id=>'/api/subjects/'+id+'/assignments';
const item=id=>'/api/assignments/'+id;
const pending=a=>[...a.milestones,...a.checklist].filter(x=>!x.done);
const percent=(n,total)=>total?Math.round(100*n/total):0;
const dueLabel=day=>new Date(day+'T12:00:00').toLocaleDateString(undefined,{day:'numeric',month:'short',year:'numeric'});
const dateLink=(day,sid)=>day?h('a',{class:'as-date',href:'#/planner/month?subject='+sid+'&day='+day,title:'View this date in Planner'},dueLabel(day)):null;
const groups={
  milestones:{title:'Milestones',single:'milestone',help:'Split the work into steps. Click a date to see that day in Planner.'},
  rubric:{title:'Rubric',single:'criterion',help:'Use your marking guide. Self-scores stay separate from recorded grades.'},
  checklist:{title:'Submission checklist',single:'check',help:'Check the details before you hand in your work.'}
};
const starters={
  essay:{name:'Essay',steps:['Agree on a central argument','Collect evidence','Write a first draft','Revise and proofread'],rubric:['Argument','Evidence and analysis','Structure','Expression']},
  report:{name:'Research report',steps:['Define a question','Gather and evaluate sources','Analyse findings','Complete report'],rubric:['Question and method','Evidence','Interpretation','Communication']},
  talk:{name:'Presentation',steps:['Map the main ideas','Build slides','Rehearse with a timer','Check the presentation setup'],rubric:['Content','Visual aids','Delivery','Timing']}
};
function template(key,due) {
  const start=starters[key];
  if(!start)return {};
  const today=todayStr();
  const days=due?dayDiff(due,today):0;
  return {
    milestones:start.steps.map((label,i)=>({label,done:false,due_date:due&&days>=0?addDays(today,Math.floor(days*(i+1)/start.steps.length)):null})),
    rubric:start.rubric.map(label=>({label,points:5,score:null,evidence:''})),
    checklist:['Check every part of the brief','Credit sources and images','Verify the file name and format'].map(label=>({label,done:false}))
  };
}

function briefForm(sid,a,update) {
  const fields=[
    {key:'title',label:'Assignment title',type:'text',value:a?.title,required:true,max:140},
    {key:'due_date',label:'Due date',type:'date',value:a?.due_date},
    {key:'brief',label:'Assignment brief',type:'textarea',value:a?.brief,max:20000,rows:5,placeholder:'What should you hand in?'}
  ];
  if(!a)fields.push({key:'starter',type:'select',label:'Starting point',options:[['','Blank assignment'],...Object.entries(starters).map(([k,v])=>[k,v.name])],
    hint:'Templates include editable milestones, sample criteria and checks. A future due date spreads the milestones across your available days.'});
  let base=a;
  const review=h('div',{class:'stack',tabindex:-1});
  const conflicts=new Set();
  formModal(a?'Edit brief':'New assignment',fields,async (v,inputs)=>{
    const props={title:v.title,brief:v.brief,due_date:v.due_date||null};
    if(a){
      try{return await update(props,base.revision);}
      catch(e){
        if(e.status!==409)throw e;
        const {assignment:latest}=await api.get(item(a.id));
        if(base.revision===latest.revision)throw e;
        review.replaceChildren();
        for(const {key,label} of fields){
          const input=inputs[key].el;
          const saved=latest[key]??'';
          if(saved===input.value){conflicts.delete(key);continue;}
          if(saved===(base[key]??'')&&!conflicts.has(key))continue;
          if(input.value===(base[key]??'')){
            conflicts.delete(key);
            input.value=saved;
            review.append(note(label+' updated from the saved version.'));
          }else{
            conflicts.add(key);
            const line=h('div',{class:'callout stack'},h('b',null,'Saved '+label.toLowerCase()),
              h('div',{style:{whiteSpace:'pre-wrap',overflowWrap:'anywhere',maxHeight:'10rem',overflow:'auto'}},saved||'(empty)'),
              action('Use saved '+label.toLowerCase(),()=>{conflicts.delete(key);input.value=saved;line.remove();input.focus();},'soft sm'));
            review.append(line);
          }
        }
        const form=inputs.brief.el.form;
        form.querySelector('[role=alert]').after(review);
        if(review.childElementCount)review.focus();
        base=latest;
        throw Error('This assignment changed elsewhere. Review the fields and saved changes below. Save again to keep the values in the form.');
      }
    }
    const result=await api.post(collection(sid),{...props,...template(v.starter,v.due_date)});
    location.hash=detailLink(result.assignment);
  },{submit:a?'Save brief':'Create assignment'});
}
function editRow(key,existing,save) {
  const scoring=key==='rubric';
  const fields=[{key:'label',type:'text',label:scoring?'Criterion':key==='milestones'?'Milestone':'Check',max:200,required:true,value:existing?.label}];
  if(scoring)fields.push(
    {key:'points',type:'number',label:'Maximum points',min:1,max:1000,value:existing?.points??5,required:true},
    {key:'score',type:'number',label:'Self-score',min:0,max:1000,value:existing?.score,hint:'Leave blank until you assess this criterion.'},
    {key:'evidence',type:'textarea',label:'Evidence or improvement',max:1000,value:existing?.evidence});
  else if(key==='milestones')fields.push({key:'due_date',type:'date',label:'Target date',value:existing?.due_date});
  const single=groups[key].single;
  formModal((existing?'Edit ':'Add ')+single,fields,async v=>{
    if(!scoring)v.done=existing?.done||false;
    if(key==='milestones')v.due_date=v.due_date||null;
    if(scoring&&v.score!==null&&v.score>v.points)throw new Error('The self-score cannot exceed the maximum points.');
    await save(v);
  },{submit:'Save '+single});
}
function progress(rows) {
  const n=rows.filter(x=>x.done).length;
  return h('div',{class:'as-progress'},h('progress',{max:rows.length||1,value:n,'aria-label':n+' of '+rows.length+' steps complete'}),h('b',null,n+' / '+rows.length));
}
function state(a) {
  if(a.submitted_at)return 'Submitted';
  const n=a.due_date?dayDiff(a.due_date,todayStr()):null;
  if(n===null)return 'No deadline';
  if(n<0)return 'Overdue';
  return n===0?'Due today':n===1?'Due tomorrow':'Due in '+n+' days';
}
function status(a) {
  const text=state(a);
  return h('b',{class:'as-tag'+(text==='Overdue'?' as-late':a.submitted_at?' as-done':'')},text);
}
function library(subject,assignments) {
  const cards=h('div',{class:'as-grid'});
  const count=h('p',{class:'muted small',role:'status'});
  const filter=h('select',{onchange:render},[['all','All assignments'],['active','In progress'],['submitted','Submitted'],['late','Overdue']].map(([value,label])=>h('option',{value},label)));
  const search=h('input',{type:'search',maxlength:140,oninput:render,placeholder:'Search title or brief'});
  function render(){
    const words=search.value.trim().toLowerCase();
    const selected=assignments.filter(a=>(a.title+' '+a.brief).toLowerCase().includes(words)&&
      (filter.value==='all'||filter.value==='active'&&!a.submitted_at||filter.value==='submitted'&&a.submitted_at||filter.value==='late'&&state(a)==='Overdue'));
    count.textContent=selected.length+' of '+assignments.length+' shown';
    cards.replaceChildren(...selected.map(a=>{
      const next=pending(a)[0];
      return h('article',{class:'card stack as-preview'},
        spread(status(a),a.due_date?h('span',{class:'small'},dueLabel(a.due_date)):null),
        h('h2',null,a.title),
        note(a.submitted_at?'Recorded as submitted':next?'Next · '+next.label:'Review your brief and rubric.'),
        progress([...a.milestones,...a.checklist]),
        link('Open assignment',detailLink(a),'soft sm'));
    }));
  }
  if(!assignments.length)return emptyState('pen','Start an assignment for '+subject.name,
    'Bring the task sheet, marking guide and submission checks together. Choose a blank plan or adapt a template.',
    action('Create your first assignment',()=>briefForm(subject.id),'soft'));
  render();
  return h('div',{class:'stack as-list'},h('div',{class:'as-filters'},field('Search assignments',search),field('Status',filter)),count,cards);
}

function detail(a,subject){
  const root=h('div',{class:'stack as-detail'});
  let busy=false;
  async function update(patch,revision=a.revision){
    if(busy)throw new Error('Wait for the previous save to finish.');
    busy=true;
    try{
      const data=await api.put(item(a.id),{...patch,revision});
      a=data.assignment;
      draw();
    } finally {busy=false;}
  }
  function section(key){
    const rows=a[key], {title,single,help}=groups[key];
    const replace=(i,r)=>update({[key]:rows.map((x,j)=>j===i?r:x)});
    const scoring=key==='rubric';
    const scored=scoring?rows.filter(x=>x.score!==null):[];
    const max=scored.reduce((n,x)=>n+x.points,0);
    const earned=scored.reduce((n,x)=>n+x.score,0);
    return h('section',{class:'card stack as-section as-'+key},
      spread(h('h2',null,title),action('Add '+single,()=>editRow(key,null,r=>update({[key]:[...rows,r]})),'soft sm',{disabled:rows.length>=50})),
      note(help),
      rows.length===50?note('Section full. Remove an item to add another.'):null,
      !rows.length?null:scoring?h('div',{class:'as-scores'},h('b',null,scored.length+' / '+rows.length+' assessed'),
          max?h('span',null,earned+' / '+max+' points · '+percent(earned,max)+'% on assessed criteria'):null):progress(rows),
      rows.map((r,i)=>{
        const remove=async()=>{
          if(await confirmDialog('Remove '+single+'?',r.label,'Remove item'))await update({[key]:rows.filter((_,j)=>j!==i)});
        };
        const content=scoring?spread(h('b',null,r.label),h('b',{class:'as-tag'},(r.score??'—')+' / '+r.points)):
          h('label',{class:'as-tick'},h('input',{type:'checkbox',checked:r.done,onchange:async e=>{
            const input=e.target;
            input.disabled=true;
            try{
              await replace(i,{...r,done:input.checked});
              root.querySelectorAll('.as-'+key+' input')[i]?.focus({preventScroll:true});
            }catch(error){input.checked=r.done;input.disabled=false;toast(error.message,true);}
          }}),h('span',null,r.label));
        return h('div',{class:'as-item'},content,
          r.evidence?h('p',{class:'as-copy small'},r.evidence):null,
          r.due_date?spread(dateLink(r.due_date,subject.id),a.due_date&&r.due_date>a.due_date?note('After the assignment deadline'):
            !r.done&&!a.submitted_at&&r.due_date<todayStr()?note('Overdue'):null):null,
          row(action('Edit',()=>editRow(key,r,v=>replace(i,v)),'ghost sm',{'aria-label':'Edit '+single+' '+(i+1)}),
            action('Remove',remove,'ghost sm',{'aria-label':'Remove '+single+' '+(i+1)})));
      })
    );
  }
  async function record(){
    const left=pending(a).length;
    const message=(left?left+' milestone or checklist items remain open. ':'')+'This only records your status in Lumen. Hand in your work through your school first.';
    if(a.submitted_at||await confirmDialog('Already handed in?',message,'Record submission'))await update({submitted:!a.submitted_at});
  }
  async function discard(){
    if(await confirmDialog('Delete this assignment?','Its brief, criteria, milestones and checks will be removed permanently. The linked writing draft will remain in the editor.','Delete permanently')){
      await api.del(item(a.id),{revision:a.revision});
      location.hash=indexLink(subject.id);
    }
  }
  function draw(){
    const count=[...a.milestones,...a.checklist];
    root.replaceChildren(
      h('section',{class:'card stack as-brief'},
        spread(status(a),dateLink(a.due_date,subject.id)),
        h('h2',null,a.title),
        a.brief?h('p',{class:'as-copy'},a.brief):note('Use Edit brief to add instructions.'),
        progress(count),
        row(link('Open writing draft','#/write?subject='+subject.id+'&assignment='+a.id,'sm'),
          link('Research Centre','#/research?subject='+subject.id,'soft sm'),action('Prepare submission',()=>submission(a),'soft sm'),action('Edit brief',()=>briefForm(subject.id,a,update)))),
      h('div',{class:'as-grid'},section('milestones'),section('rubric')),
      section('checklist'),
      h('section',{class:'card stack as-submit'},
        h('h2',null,'Hand-in record'),
        note(a.submitted_at?'Marked submitted on '+new Date(a.submitted_at).toLocaleDateString()+'.':'Hand in your work through your school. You can record that here.'),
        row(action(a.submitted_at?'Reopen assignment':'Mark as submitted',record,'sm'),action('Print plan',()=>window.print()),action('Delete assignment',discard))));
  }
  draw();
  return root;
}

export function assignmentsView(){
  const q=query();
  const subjects=S.subjects.filter(s=>!s.archived);
  const subject=subjects.find(s=>s.id===Number(q.subject))||subjects[0];
  const root=h('div',{class:'view stack as-root'});
  if(!subject){
    root.append(pageHead({title:'Assignment Studio',dept:'academics'}),emptyState('book','Choose a subject first','Add an active subject to keep your assignments organised.',link('My Academics','#/academics','soft')));
    return root;
  }
  const picker=h('select',{'aria-label':'Assignment subject',onchange:e=>location.hash=indexLink(e.target.value)},
    subjects.map(x=>h('option',{value:x.id,selected:x===subject},x.name)));
  root.append(pageHead({dept:'academics',title:'Assignment Studio',sub:subject.name,
    actions:q.id?[link('All assignments',indexLink(subject.id)),picker]:[picker,action('New assignment',()=>briefForm(subject.id),'sm')]}));
  root.append(live(()=>api.get(q.id?item(q.id):collection(subject.id)),data=>{
    if(!q.id)return library(subject,data.assignments);
    if(data.assignment.subject_id!==subject.id){
      const actual=subjects.find(s=>s.id===data.assignment.subject_id);
      return actual?link('Open in '+actual.name,detailLink(data.assignment),'soft'):note('Restore the archived subject to edit this assignment.');
    }
    return detail(data.assignment,subject);
  }));
  return root;
}
