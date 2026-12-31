import { h, icon, S, field } from '../kit.js';

import {features, toolLink} from '../tools.js';

export function whatsNew(signedIn) {
  const subjects = signedIn ? S.subjects.filter(s=>!s.archived) : [];
  const picker=h('select',{onchange:update}, h('option',{value:''},'Default selection'),
    subjects.map(s=>h('option',{value:s.id},[s.name,s.course].filter(Boolean).join(' · '))));
  const links=[];
  const list=[...features.slice(13),...features.slice(0,13)].map(([symbol,name,title,text,path,label])=>{
    const action=h('a',{class:'btn soft sm'},label+' →');
    links.push({action,path});
    return h('article',{class:'v5-entry'},
      h('div',{class:'v5-name'},h('span',{class:'v5-glyph'},icon(symbol,22)),name),
      h('div',{class:'v5-info'},h('h2',null,title),h('p',null,text),
        signedIn || path==='studio/recall' ? action : null));
  });
  function update(){
    for(const {action,path} of links){
      if (!signedIn){action.href='#/recall';continue;}
      action.href=toolLink(path,picker.value);
    }
  }
  update();
  const nav=h('div',{class:'row between wrap'},
    h('a',{href:'#/',class:'btn ghost'},signedIn?'← Home':'← Back to Lumen'),
    signedIn&&subjects.length?field('Open tools for',picker):null);
  return h('div',{class:'view stack v5-new'},nav,
    h('header',{class:'v5-intro'},h('b',null,'Lumen 7.2'),
      h('h1',null,'What’s new'),
      h('p',null,signedIn?'Plan an assignment, collect evidence and write your draft. Open Study hub to find your recent work.':'Try Recall Lab without an account. Sign in to plan your week and use your own results.'),
      h('p',null,'Save your place in an offline pack, compare drafts and try Pair repair or Echo. Today’s session suggests how to use spare time when an assignment is due.'),
      !signedIn?h('div',{class:'row wrap'},
        h('a',{href:'#/recall',class:'btn'},'Try a quiz'),
        h('a',{href:'#/login',class:'btn ghost'},'Sign in'),
        h('a',{href:'#/register',class:'btn ghost'},'Create account')):
        !subjects.length?h('a',{class:'btn',href:'#/academics'},'Add your first subject'):null),
    h('div',{class:'card v5-updates'},list));
}
