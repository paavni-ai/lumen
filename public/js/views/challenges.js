import {h,api,S,live,pageHead,act,icon} from '../kit.js';
import {landscape,downloadBanner} from '../challenge-art.js';

const link=(href,label)=>h('a',{href,class:'btn soft sm'},label);
const button=(label,onclick,extra={})=>h('button',{type:'button',class:'btn soft sm',onclick,...extra},label);
const row=(...children)=>h('div',{class:'row wrap'},children);
const status=item=>item.claimed?'Collected':item.complete?'Ready':'In progress';
const mixed='Due card reviews, practice papers, mistake reviews, subject notes, focus sessions, diagnostics and quizzes count.';

export function challengeBanner(banner){
  if(!banner||!S.gam?.enabled)return null;
  return h('a',{class:'ch7-home',href:'#/challenges','aria-label':banner.title+' banner. Open challenges'},
    landscape(banner.key),h('span',null,banner.title,icon('edit',15)));
}

function task({target,label,path,action,value},showCounts){
  return h('div',{class:'ch7-task'},
    h('div',{class:'ch7-copy'},h('span',null,label),showCounts?h('b',null,value+' / '+target):null),
    showCounts?h('progress',{'aria-label':label,max:target,value}):null,
    showCounts&&value<target?h('a',{href:'#/'+path},action+' →'):null);
}

function gallery(initial){
  let items=initial.items;
  let filter='All',busy=false;
  const head=pageHead({dept:'play',title:'Challenges',sub:'Earn banners for Home as you study across subjects.'});
  const summary=h('div',{class:'ch7-intro stack'});
  const list=h('div',{class:'ch7-gallery'});
  const tabs=h('div',{class:'ch7-filters',role:'group','aria-label':'Filter challenges'});
  const message=h('p',{class:'ch7-message',role:'status','aria-live':'polite'});
  const labels=['All','In progress','Ready','Collected'];
  const filters=labels.map(label=>button(label,()=>{
    if(busy)return;
    filter=label;
    draw();
    message.textContent='';
  }));
  tabs.append(...filters);

  async function apply(item,command){
    if(busy)return;
    busy=true;
    list.setAttribute('aria-busy','true');
    for(const el of [...filters,...list.querySelectorAll('button')])el.setAttribute('aria-disabled','true');
    const key=command==='clear'?null:item.key;
    try{
      const data=command==='claim'?await api.post('/api/challenges/'+item.key+'/claim'):
        await api.put('/api/challenges/banner',{key});
      items=data.items;
      if(command==='claim'&&filter==='Ready')filter='Collected';
      draw();
      message.textContent=item.title+(command==='claim'?' collected.':key?' is now on Home.':' removed from Home.');
      list.querySelector('[data-key="'+item.key+'"] button')?.focus({preventScroll:true});
    }catch(error){
      message.textContent=error.message;
      message.scrollIntoView({block:'nearest'});
    }finally{
      busy=false;
      list.removeAttribute('aria-busy');
      for(const el of [...filters,...list.querySelectorAll('button')])el.removeAttribute('aria-disabled');
    }
  }
  function card(item){
    const {key,title,claimed,complete,equipped}=item;
    const collect=button('Collect banner',()=>apply(item,'claim'),{class:'btn sm','aria-label':'Collect banner · '+title});
    const equip=equipped?'Remove from Home':'Show on Home';
    const controls=claimed?row(
      button(equip,()=>apply(item,equipped?'clear':'equip'),{'aria-label':equip+' · '+title}),
      button('Save PNG',e=>!busy&&act(e.currentTarget,()=>downloadBanner(key)),{class:'btn ghost sm','aria-label':'Save PNG · '+title})
    ):complete?row(collect):null;
    return h('article',{class:'card ch7-card','data-key':key},
      h('div',{class:'ch7-scene'},landscape(key),
        h('span',{class:'ch7-tag'},equipped?'On Home':complete&&!claimed?'Ready to collect':status(item))),
      h('div',{class:'stack ch7-inner'},
        h('h2',null,title),
        claimed?h('p',{class:'small'},'Collected '+new Date(claimed.replace(' ','T')+'Z').toLocaleDateString(undefined,{year:'numeric',month:'short',day:'numeric'})):null,
        item.goals.map(g=>task(g,!claimed)),
        key==='dunes'?h('p',{class:'small'},mixed):null,
        controls));
  }
  function draw(){
    const count=label=>items.filter(item=>status(item)===label).length;
    const n=count('Collected');
    summary.replaceChildren(h('div',{class:'row between wrap'},h('b',null,n+' of '+items.length+' collected'),
      h('span',{class:'small'},count('Ready')+' ready to collect')),
      h('div',{class:'ch7-stamps','aria-hidden':'true'},items.map(item=>h('span',{class:item.claimed?'ch7-done':item.complete?'ch7-ready':''},item.claimed?icon('check',16):null))));
    filters.forEach((el,i)=>{
      const label=labels[i];
      el.textContent=label+' ('+(i?count(label):items.length)+')';
      el.setAttribute('aria-pressed',String(filter===label));
    });
    const visible=items.filter(item=>filter==='All'||status(item)===filter);
    list.replaceChildren(...visible.map(card));
    if(!visible.length)list.append(h('div',{class:'ch7-nothing card'},filter==='Ready'?'No banners are waiting to be collected.':
      filter==='Collected'?'Collect a banner to keep it here.':'You have completed every challenge.',button('See all challenges',()=>{filters[0].click();filters[0].focus();})));
  }
  draw();
  return h('div',{class:'view stack ch7-root'},head,summary,tabs,message,list,
    h('section',{class:'card stack'},h('h2',null,'How collecting works'),
      h('p',null,'Activity already recorded by Lumen counts, including work from before this visit. Source and draft challenges use your currently saved work. Collect a banner to keep it even if you later remove that work.'),
      h('p',null,'These challenges have no deadlines. Collecting a banner gives you a picture for Home or a PNG download. Your marks and XP stay the same.'),
      row(link('#/quests','Quests and progress'),link('#/settings','Progression settings'),link('#/','Visit Home'))));
}

export function challengesView(){
  return live(()=>api.get('/api/challenges'),data=>data.enabled?gallery(data):
    h('div',{class:'view stack ch7-root'},h('h1',null,'Challenges'),
      h('p',null,'Progression is switched off. Your banners stay hidden until you switch it back on.'),
      row(link('#/settings','Progression settings'))));
}
