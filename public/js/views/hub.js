import {h,api,S,live,query,icon,todayStr,dayDiff,field} from '../kit.js';
import {features,toolLink} from '../tools.js';
import {G} from '../game.js';
import {challengeBanner} from './challenges.js';

const groups=[
  ['Create',['assignments','research','write','workbench','reader','notebook']],
  ['Plan',['schedule','exam-hub','connections','planner/smart','queue','academic-lab']],
  ['Practise',['arcade','offline','pathways','review','decks','pairs','studio/recall']],
  ['Reflect',['trends','challenges','exams/intelligence','?report=weekly']]
];
function feature(path){return features.find(row=>row[4]===path);}
function available(path){return path!=='challenges'||G.summary?.prefs?.enabled!==false;}
function tile(row,sid){
  const [symbol,name,summary,,path]=row;
  return h('a',{class:'v7-tile',href:toolLink(path,sid)},h('span',{class:'v7-symbol'},icon(symbol,21)),h('span',null,h('b',null,name),h('span',{class:'small muted'},summary)));
}
function activity(sid,mini=false){
  return live(()=>api.get('/api/workspace'+(sid?'?subject='+sid:'')),({recent,assignments,banner})=>{
    const open=x=>'#/'+x.tool+'?subject='+x.subject_id+'&'+(x.tool==='workbench'?'sheet':'id')+'='+x.id;
    if(mini){
      const x=recent[0];
      const resume=x?h('a',{class:'v7-resume',href:open(x)},icon('history',18),'Continue · '+x.title):null;
      return banner?h('div',{class:'stack'},challengeBanner(banner),resume):resume||h('span',{hidden:true});
    }
    return h('div',{class:'v7-duo'},
      h('section',{class:'card stack'},h('h2',null,'Recent work'),recent.length?recent.map(x=>
        h('a',{class:'v7-item',href:open(x)},h('b',null,x.title),h('span',{class:'small muted'},feature(x.tool)[1]+' · '+x.subject))):
        h('p',null,'Start a draft, assignment, source or Workbench sheet to see it here.')),
      h('section',{class:'card stack'},h('h2',null,'Open assignments'),assignments.length?assignments.map(x=>{
        const days=x.due_date?dayDiff(x.due_date,todayStr()):null;
        const when=days===null?'No deadline':days===0?'Due today':days===1?'Due tomorrow':days<0?Math.abs(days)+' days overdue':days+' days left';
        return h('a',{class:'v7-item',href:open({...x,tool:'assignments'})},h('b',null,x.title),h('span',{class:'small muted'},x.subject+' · '+when));
      }):h('p',null,'No open assignments. Add a brief and due date to plan your next submission.'),
      h('a',{class:'btn soft sm',href:toolLink('assignments',sid)},'Manage assignments')));
  });
}
export function homeLaunch(){
  const headings=['From brief to final draft','Make time for the next deadline','Practise with your own material','See how your study is going'];
  const heading=h('h2');
  const tiles=h('div',{class:'v7-grid'});
  const choices=groups.map(([label],index)=>h('button',{type:'button',onclick:()=>show(index)},label));
  function show(index){
    heading.textContent=headings[index];
    choices.forEach((choice,i)=>choice.setAttribute('aria-pressed',String(i===index)));
    tiles.replaceChildren(...groups[index][1].filter(available).slice(0,3).map(path=>tile(feature(path))));
  }
  show(0);
  return h('section',{class:'v7-launch card stack','aria-label':'New study tools'},
    h('div',{class:'row wrap between'},h('div',null,h('b',{class:'v7-kicker'},'LUMEN  7.2'),heading),
      h('a',{class:'btn sm soft',href:'#/hub'},'All study tools →')),
    h('div',{class:'v7-choices',role:'group','aria-label':'Choose study tools'},choices),tiles,activity(null,true));
}
export function hubView(){
  const subjects=S.subjects.filter(x=>!x.archived);
  const sid=subjects.find(x=>x.id===Number(query().subject))?.id;
  const select=h('select',{onchange:e=>location.hash=toolLink('hub',e.target.value)},h('option',{value:''},'All subjects'),subjects.map(s=>h('option',{value:s.id,selected:s.id===sid},s.name)));
  const search=h('input',{type:'search',oninput:draw,placeholder:'Try “exam” or “draft”'});
  let category='';
  const filters=h('div',{class:'v7-filters',role:'group','aria-label':'Tool categories'},
    ['',...groups.map(([name])=>name)].map(name=>h('button',{type:'button',class:'btn soft sm','aria-pressed':String(!name),
      onclick:e=>{
        category=name;
        for(const b of filters.children)b.setAttribute('aria-pressed',String(b===e.currentTarget));
        draw();
      }},name||'All')));
  const result=h('div',{class:'stack'});
  const count=h('span',{role:'status',class:'small muted'});
  function draw(){
    const term=search.value.toLowerCase().trim();
    result.replaceChildren();
    for(const [label,paths] of groups){
      if(category && label!==category)continue;
      const rows=paths.filter(available).map(feature).filter(row=>row&&row.slice(1,4).join(' ').toLowerCase().includes(term));
      if(rows.length)result.append(h('section',{class:'stack'},h('h2',null,label),h('div',{class:'v7-grid'},rows.map(row=>tile(row,sid)))));
    }
    count.textContent=result.querySelectorAll('.v7-tile').length+' tools shown';
    if(!result.childElementCount)result.append(h('p',{role:'status'},'No matching tools. Try All or a shorter term.'));
  }
  draw();
  return h('div',{class:'view stack v7-hub'},
    h('section',{class:'v7-launch card stack'},h('b',{class:'v7-kicker'},'LUMEN  7.2'),h('h1',null,'Study hub'),
      h('div',{class:'v7-duo'},field('Open tools for',select),field('Find a tool',search)),filters,count,
      !subjects.length?h('a',{class:'btn soft',href:'#/academics'},'Add your first subject'):null),
    result,activity(sid));
}
