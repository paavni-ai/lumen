import {h} from '../ui.js';

export function recallSheet(cards, title, back) {
  const key=h('input',{type:'checkbox'});
  const space=h('select',{'aria-label':'Writing space'},[2,4,6].map(n=>h('option',{value:n},n+' lines')));
  const sheet=h('article',{class:'psheet fs-m rl-paper'});
  function render(){
    sheet.replaceChildren(h('h3',null,title||'Recall Lab'),
      h('p',null,'Name __________________________    Date ______________'),
      ...cards.map((card,i)=>h('div',{class:'pentry'},h('b',null,(i+1)+'. '+card.front),
        Array.from({length:Number(space.value)},()=>h('div',{class:'rl-line'})))),
      key.checked?h('section',{class:'rl-key'},h('h3',null,'Answer key'),
        cards.map((card,i)=>h('p',{class:'pentry'},(i+1)+'. '+card.back))):'');
  }
  key.onchange=space.onchange=render;
  render();
  return h('div',{class:'pview rl-worksheet'},
    h('div',{class:'ptool'},h('button',{type:'button',class:'btn',onclick:()=>window.print()},'Print or save PDF'),
      h('label',{class:'check'},key,'Include answer key'),space,
      h('button',{type:'button',class:'btn ghost',onclick:back},'Back')),sheet);
}
